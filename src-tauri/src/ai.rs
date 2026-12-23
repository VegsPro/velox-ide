use futures_util::StreamExt;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, State};

use crate::proxy::{ProxyScope, ProxyState};

#[cfg(windows)]
use std::os::windows::process::CommandExt;

pub struct AiState {
    cancellations: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

impl AiState {
    pub fn new() -> Self {
        Self {
            cancellations: Mutex::new(HashMap::new()),
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AiStreamEvent {
    request_id: String,
    kind: String,
    text: Option<String>,
    tool_calls: Option<Value>,
    error: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AiChatRequest {
    pub request_id: String,
    pub provider: String,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    pub messages: Vec<Value>,
    pub tools: Vec<Value>,
}

#[derive(Default)]
struct PartialToolCall {
    id: String,
    name: String,
    arguments: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandExecResult {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
}

#[tauri::command]
pub fn ai_chat_cancel(state: State<'_, AiState>, request_id: String) -> Result<(), String> {
    if let Ok(map) = state.cancellations.lock() {
        if let Some(flag) = map.get(&request_id) {
            flag.store(true, Ordering::SeqCst);
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn ai_chat_stream(
    app: AppHandle,
    state: State<'_, AiState>,
    proxy_state: State<'_, ProxyState>,
    req: AiChatRequest,
) -> Result<(), String> {
    let client = proxy_state.build_client(ProxyScope::Ai, Duration::from_secs(120))?;
    let cancel_flag = Arc::new(AtomicBool::new(false));
    {
        let mut map = state
            .cancellations
            .lock()
            .map_err(|_| "AI state lock poisoned".to_string())?;
        map.insert(req.request_id.clone(), Arc::clone(&cancel_flag));
    }

    let request_id = req.request_id.clone();

    let result = if req.provider == "anthropic" {
        run_anthropic_stream(&app, &client, req, &cancel_flag).await
    } else {
        run_openai_compat_stream(&app, &client, req, &cancel_flag).await
    };

    if let Ok(mut map) = state.cancellations.lock() {
        map.remove(&request_id);
    }

    if let Err(err) = result {
        let _ = app.emit(
            "ai-stream",
            AiStreamEvent {
                request_id,
                kind: "error".to_string(),
                text: None,
                tool_calls: None,
                error: Some(err.clone()),
            },
        );
        return Err(err);
    }

    Ok(())
}

async fn run_openai_compat_stream(
    app: &AppHandle,
    client: &Client,
    req: AiChatRequest,
    cancel_flag: &AtomicBool,
) -> Result<(), String> {
    let base = req.base_url.trim_end_matches('/');
    let url = format!("{base}/chat/completions");

    let mut body = json!({
        "model": req.model,
        "messages": req.messages,
        "stream": true,
    });
    if !req.tools.is_empty() {
        body["tools"] = Value::Array(req.tools);
        body["tool_choice"] = json!("auto");
    }

    let mut builder = client.post(&url).json(&body);
    if !req.api_key.trim().is_empty() {
        builder = builder.bearer_auth(req.api_key.trim());
    }

    let response = builder
        .send()
        .await
        .map_err(|e| format!("Request failed: {e}"))?;

    if !response.status().is_success() {
        let status = response.status();
        let err_text = response.text().await.unwrap_or_default();
        return Err(format!("HTTP {status}: {err_text}"));
    }

    let mut stream = response.bytes_stream();
    let mut line_buf = String::new();
    let mut tool_calls_acc: HashMap<usize, PartialToolCall> = HashMap::new();

    while let Some(chunk_res) = stream.next().await {
        if cancel_flag.load(Ordering::SeqCst) {
            break;
        }
        let chunk = chunk_res.map_err(|e| format!("Stream read error: {e}"))?;
        let text = String::from_utf8_lossy(&chunk);
        line_buf.push_str(&text);

        while let Some(pos) = line_buf.find('\n') {
            let line = line_buf[..pos].trim().to_string();
            line_buf.drain(..=pos);

            if line.is_empty() || !line.starts_with("data:") {
                continue;
            }
            let data = line.trim_start_matches("data:").trim();
            if data == "[DONE]" {
                continue;
            }

            let Ok(parsed) = serde_json::from_str::<Value>(data) else {
                continue;
            };
            let Some(choice) = parsed.get("choices").and_then(|c| c.get(0)) else {
                continue;
            };
            let Some(delta) = choice.get("delta") else {
                continue;
            };

            if let Some(reasoning) = delta
                .get("reasoning_content")
                .or_else(|| delta.get("reasoning"))
                .and_then(|r| r.as_str())
            {
                if !reasoning.is_empty() {
                    let _ = app.emit(
                        "ai-stream",
                        AiStreamEvent {
                            request_id: req.request_id.clone(),
                            kind: "reasoning".to_string(),
                            text: Some(reasoning.to_string()),
                            tool_calls: None,
                            error: None,
                        },
                    );
                }
            }

            if let Some(content) = delta.get("content").and_then(|c| c.as_str()) {
                if !content.is_empty() {
                    let _ = app.emit(
                        "ai-stream",
                        AiStreamEvent {
                            request_id: req.request_id.clone(),
                            kind: "text".to_string(),
                            text: Some(content.to_string()),
                            tool_calls: None,
                            error: None,
                        },
                    );
                }
            }

            if let Some(tc_list) = delta.get("tool_calls").and_then(|t| t.as_array()) {
                for tc in tc_list {
                    let idx = tc.get("index").and_then(|i| i.as_u64()).unwrap_or(0) as usize;
                    let entry = tool_calls_acc.entry(idx).or_default();
                    if let Some(id) = tc.get("id").and_then(|v| v.as_str()) {
                        entry.id = id.to_string();
                    }
                    if let Some(func) = tc.get("function") {
                        if let Some(name) = func.get("name").and_then(|v| v.as_str()) {
                            entry.name.push_str(name);
                        }
                        if let Some(args) = func.get("arguments").and_then(|v| v.as_str()) {
                            entry.arguments.push_str(args);
                        }
                    }
                }
            }
        }
    }

    let mut ordered_indices: Vec<usize> = tool_calls_acc.keys().copied().collect();
    ordered_indices.sort_unstable();
    let final_tool_calls: Vec<Value> = ordered_indices
        .into_iter()
        .filter_map(|idx| tool_calls_acc.remove(&idx))
        .map(|tc| {
            json!({
                "id": if tc.id.is_empty() { format!("call_{}", tc.name) } else { tc.id },
                "type": "function",
                "function": {
                    "name": tc.name,
                    "arguments": tc.arguments
                }
            })
        })
        .collect();

    let _ = app.emit(
        "ai-stream",
        AiStreamEvent {
            request_id: req.request_id,
            kind: "done".to_string(),
            text: None,
            tool_calls: if final_tool_calls.is_empty() {
                None
            } else {
                Some(Value::Array(final_tool_calls))
            },
            error: None,
        },
    );

    Ok(())
}

async fn run_anthropic_stream(
    app: &AppHandle,
    client: &Client,
    req: AiChatRequest,
    cancel_flag: &AtomicBool,
) -> Result<(), String> {
    let base = req.base_url.trim_end_matches('/');
    let url = format!("{base}/messages");

    let mut system_prompt = String::new();
    let mut anthropic_messages: Vec<Value> = Vec::new();

    for msg in req.messages {
        let role = msg.get("role").and_then(|r| r.as_str()).unwrap_or("user");
        if role == "system" {
            if let Some(txt) = msg.get("content").and_then(|c| c.as_str()) {
                if !system_prompt.is_empty() {
                    system_prompt.push_str("\n\n");
                }
                system_prompt.push_str(txt);
            }
            continue;
        }
        if role == "tool" {
            let tool_use_id = msg
                .get("tool_call_id")
                .and_then(|v| v.as_str())
                .unwrap_or("tool");
            let content = msg.get("content").and_then(|c| c.as_str()).unwrap_or("");
            anthropic_messages.push(json!({
                "role": "user",
                "content": [{
                    "type": "tool_result",
                    "tool_use_id": tool_use_id,
                    "content": content
                }]
            }));
            continue;
        }
        if role == "assistant" {
            if let Some(tcs) = msg.get("tool_calls").and_then(|v| v.as_array()) {
                let mut blocks: Vec<Value> = Vec::new();
                if let Some(txt) = msg.get("content").and_then(|c| c.as_str()) {
                    if !txt.is_empty() {
                        blocks.push(json!({ "type": "text", "text": txt }));
                    }
                }
                for tc in tcs {
                    let id = tc.get("id").and_then(|v| v.as_str()).unwrap_or("call");
                    let name = tc
                        .get("function")
                        .and_then(|f| f.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let args_str = tc
                        .get("function")
                        .and_then(|f| f.get("arguments"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("{}");
                    let input: Value =
                        serde_json::from_str(args_str).unwrap_or_else(|_| json!({}));
                    blocks.push(json!({
                        "type": "tool_use",
                        "id": id,
                        "name": name,
                        "input": input
                    }));
                }
                anthropic_messages.push(json!({ "role": "assistant", "content": blocks }));
                continue;
            }
        }
        anthropic_messages.push(msg);
    }

    let anthropic_tools: Vec<Value> = req
        .tools
        .iter()
        .filter_map(|t| {
            let func = t.get("function")?;
            Some(json!({
                "name": func.get("name")?,
                "description": func.get("description").cloned().unwrap_or_else(|| json!("")),
                "input_schema": func.get("parameters").cloned().unwrap_or_else(|| json!({ "type": "object" }))
            }))
        })
        .collect();

    let mut body = json!({
        "model": req.model,
        "max_tokens": 4096,
        "messages": anthropic_messages,
        "stream": true,
    });
    if !system_prompt.is_empty() {
        body["system"] = json!(system_prompt);
    }
    if !anthropic_tools.is_empty() {
        body["tools"] = Value::Array(anthropic_tools);
    }

    let response = client
        .post(&url)
        .header("x-api-key", req.api_key.trim())
        .header("anthropic-version", "2023-06-01")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Anthropic request failed: {e}"))?;

    if !response.status().is_success() {
        let status = response.status();
        let err_text = response.text().await.unwrap_or_default();
        return Err(format!("HTTP {status}: {err_text}"));
    }

    let mut stream = response.bytes_stream();
    let mut line_buf = String::new();
    let mut tool_calls_acc: HashMap<usize, PartialToolCall> = HashMap::new();

    while let Some(chunk_res) = stream.next().await {
        if cancel_flag.load(Ordering::SeqCst) {
            break;
        }
        let chunk = chunk_res.map_err(|e| format!("Stream read error: {e}"))?;
        line_buf.push_str(&String::from_utf8_lossy(&chunk));

        while let Some(pos) = line_buf.find('\n') {
            let line = line_buf[..pos].trim().to_string();
            line_buf.drain(..=pos);
            if !line.starts_with("data:") {
                continue;
            }
            let data = line.trim_start_matches("data:").trim();
            let Ok(parsed) = serde_json::from_str::<Value>(data) else {
                continue;
            };
            let ev_type = parsed.get("type").and_then(|t| t.as_str()).unwrap_or("");
            if ev_type == "content_block_start" {
                let idx = parsed.get("index").and_then(|i| i.as_u64()).unwrap_or(0) as usize;
                if let Some(block) = parsed.get("content_block") {
                    if block.get("type").and_then(|t| t.as_str()) == Some("tool_use") {
                        let entry = tool_calls_acc.entry(idx).or_default();
                        entry.id = block
                            .get("id")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        entry.name = block
                            .get("name")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                    }
                }
            } else if ev_type == "content_block_delta" {
                let idx = parsed.get("index").and_then(|i| i.as_u64()).unwrap_or(0) as usize;
                if let Some(delta) = parsed.get("delta") {
                    let dtype = delta.get("type").and_then(|t| t.as_str()).unwrap_or("");
                    if dtype == "thinking_delta" {
                        if let Some(txt) = delta.get("thinking").and_then(|t| t.as_str()) {
                            if !txt.is_empty() {
                                let _ = app.emit(
                                    "ai-stream",
                                    AiStreamEvent {
                                        request_id: req.request_id.clone(),
                                        kind: "reasoning".to_string(),
                                        text: Some(txt.to_string()),
                                        tool_calls: None,
                                        error: None,
                                    },
                                );
                            }
                        }
                    } else if dtype == "text_delta" {
                        if let Some(txt) = delta.get("text").and_then(|t| t.as_str()) {
                            let _ = app.emit(
                                "ai-stream",
                                AiStreamEvent {
                                    request_id: req.request_id.clone(),
                                    kind: "text".to_string(),
                                    text: Some(txt.to_string()),
                                    tool_calls: None,
                                    error: None,
                                },
                            );
                        }
                    } else if dtype == "input_json_delta" {
                        if let Some(partial) = delta.get("partial_json").and_then(|t| t.as_str()) {
                            let entry = tool_calls_acc.entry(idx).or_default();
                            entry.arguments.push_str(partial);
                        }
                    }
                }
            }
        }
    }

    let mut ordered_indices: Vec<usize> = tool_calls_acc.keys().copied().collect();
    ordered_indices.sort_unstable();
    let final_tool_calls: Vec<Value> = ordered_indices
        .into_iter()
        .filter_map(|idx| tool_calls_acc.remove(&idx))
        .map(|tc| {
            json!({
                "id": tc.id,
                "type": "function",
                "function": {
                    "name": tc.name,
                    "arguments": if tc.arguments.is_empty() { "{}".to_string() } else { tc.arguments }
                }
            })
        })
        .collect();

    let _ = app.emit(
        "ai-stream",
        AiStreamEvent {
            request_id: req.request_id,
            kind: "done".to_string(),
            text: None,
            tool_calls: if final_tool_calls.is_empty() {
                None
            } else {
                Some(Value::Array(final_tool_calls))
            },
            error: None,
        },
    );

    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FimRequest {
    pub provider: String,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    pub language: String,
    pub prefix: String,
    pub suffix: String,
}

#[tauri::command]
pub async fn ai_complete_fim(
    proxy_state: State<'_, ProxyState>,
    req: FimRequest,
) -> Result<String, String> {
    let client = proxy_state.build_client(ProxyScope::Ai, Duration::from_secs(30))?;
    let base = req.base_url.trim_end_matches('/');

    let prompt = format!(
        "Complete the code at <CURSOR> in {}. Return ONLY the exact code to insert at <CURSOR>, without markdown fences or explanations.\n\n<PREFIX>\n{}\n<CURSOR>\n<SUFFIX>\n{}",
        req.language, req.prefix, req.suffix
    );

    if req.provider == "anthropic" {
        let url = format!("{base}/messages");
        let body = json!({
            "model": req.model,
            "max_tokens": 120,
            "temperature": 0.1,
            "messages": [{ "role": "user", "content": prompt }]
        });
        let resp = client
            .post(&url)
            .timeout(Duration::from_secs(6))
            .header("x-api-key", req.api_key.trim())
            .header("anthropic-version", "2023-06-01")
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("FIM request failed: {e}"))?;
        let val: Value = resp.json().await.map_err(|e| format!("Invalid JSON: {e}"))?;
        let text = val
            .get("content")
            .and_then(|c| c.get(0))
            .and_then(|b| b.get("text"))
            .and_then(|t| t.as_str())
            .unwrap_or("")
            .to_string();
        return Ok(clean_fim_output(&text));
    }

    let url = format!("{base}/chat/completions");
    let body = json!({
        "model": req.model,
        "max_tokens": 120,
        "temperature": 0.1,
        "messages": [
            { "role": "system", "content": "You are an ultra-fast inline code autocomplete engine. Output only raw completion code to insert at the cursor, no markdown code blocks." },
            { "role": "user", "content": prompt }
        ]
    });

    let mut builder = client
        .post(&url)
        .timeout(Duration::from_secs(6))
        .json(&body);
    if !req.api_key.trim().is_empty() {
        builder = builder.bearer_auth(req.api_key.trim());
    }
    let resp = builder
        .send()
        .await
        .map_err(|e| format!("FIM request failed: {e}"))?;
    let val: Value = resp.json().await.map_err(|e| format!("Invalid JSON: {e}"))?;
    let text = val
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(|t| t.as_str())
        .unwrap_or("")
        .to_string();
    Ok(clean_fim_output(&text))
}

fn clean_fim_output(raw: &str) -> String {
    let mut s = raw.trim_matches('\r').to_string();
    if s.starts_with("```") {
        if let Some(first_nl) = s.find('\n') {
            s = s[first_nl + 1..].to_string();
        }
        if let Some(end_fence) = s.rfind("```") {
            s = s[..end_fence].to_string();
        }
    }
    s.trim_end().to_string()
}

#[tauri::command]
pub async fn ai_run_command(
    cwd: Option<String>,
    command: String,
) -> Result<CommandExecResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut cmd = if cfg!(windows) {
            let mut c = Command::new("powershell.exe");
            c.args(["-NoProfile", "-Command", &command]);
            #[cfg(windows)]
            {
                const CREATE_NO_WINDOW: u32 = 0x08000000;
                c.creation_flags(CREATE_NO_WINDOW);
            }
            c
        } else {
            let mut c = Command::new("sh");
            c.args(["-c", &command]);
            c
        };

        if let Some(dir) = cwd {
            if !dir.trim().is_empty() && Path::new(&dir).exists() {
                cmd.current_dir(dir);
            }
        }

        let output = cmd
            .output()
            .map_err(|e| format!("Failed to run command: {e}"))?;

        Ok(CommandExecResult {
            exit_code: output.status.code().unwrap_or(-1),
            stdout: String::from_utf8_lossy(&output.stdout).into_owned(),
            stderr: String::from_utf8_lossy(&output.stderr).into_owned(),
        })
    })
    .await
    .map_err(|e| format!("Command task failed: {e}"))?
}
