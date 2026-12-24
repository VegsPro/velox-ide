use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, AUTHORIZATION, USER_AGENT};
use serde_json::{json, Value};
use std::time::Duration;

use super::{CreateIssueRequest, CreatePrRequest, CreateRepoRequest, GithubUser, UpsertFileRequest};
use crate::proxy::{ProxyScope, ProxyState};

const API_VERSION: &str = "2022-11-28";
const BASE: &str = "https://api.github.com";

fn build_headers(token: &str) -> Result<HeaderMap, String> {
    let mut headers = HeaderMap::new();
    headers.insert(
        AUTHORIZATION,
        HeaderValue::from_str(&format!("Bearer {token}"))
            .map_err(|e| format!("invalid token header: {e}"))?,
    );
    headers.insert(ACCEPT, HeaderValue::from_static("application/vnd.github+json"));
    headers.insert(USER_AGENT, HeaderValue::from_static("Velox-IDE"));
    headers.insert(
        "X-GitHub-Api-Version",
        HeaderValue::from_static(API_VERSION),
    );
    Ok(headers)
}

async fn request(
    proxy: &ProxyState,
    token: &str,
    method: reqwest::Method,
    path: &str,
    body: Option<Value>,
) -> Result<Value, String> {
    let client = proxy.build_client(ProxyScope::Github, Duration::from_secs(60))?;
    let url = if path.starts_with("http") {
        path.to_string()
    } else {
        format!("{BASE}{path}")
    };
    let headers = build_headers(token)?;
    let mut builder = client.request(method.clone(), &url).headers(headers);
    if let Some(b) = body {
        builder = builder.json(&b);
    }
    let resp = builder
        .send()
        .await
        .map_err(|e| format!("GitHub request failed: {e}"))?;

    let status = resp.status();
    let text = resp.text().await.unwrap_or_default();

    if status.as_u16() == 401 {
        return Err("GitHub authentication failed (401). Reconnect in Settings → GitHub.".into());
    }
    if status.as_u16() == 403 {
        return Err(format!("GitHub forbidden (403): {text}"));
    }
    if status.as_u16() == 404 {
        return Err(format!("GitHub resource not found (404): {path}"));
    }
    if status.as_u16() == 429 {
        return Err("GitHub rate limit exceeded (429). Try again later.".into());
    }
    if !status.is_success() {
        return Err(format!("GitHub HTTP {status}: {text}"));
    }

    if text.trim().is_empty() {
        return Ok(json!({ "ok": true }));
    }
    serde_json::from_str(&text).map_err(|e| format!("Invalid JSON from GitHub: {e}"))
}

pub async fn fetch_user(proxy: &ProxyState, token: &str) -> Result<GithubUser, String> {
    let val = request(proxy, token, reqwest::Method::GET, "/user", None).await?;
    Ok(GithubUser {
        login: val
            .get("login")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        id: val.get("id").and_then(|v| v.as_i64()).unwrap_or(0),
        name: val
            .get("name")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
        avatar_url: val
            .get("avatar_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        html_url: val
            .get("html_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        public_repos: val.get("public_repos").and_then(|v| v.as_i64()),
        total_private_repos: val.get("total_private_repos").and_then(|v| v.as_i64()),
    })
}

pub async fn fetch_scopes(proxy: &ProxyState, token: &str) -> Result<Vec<String>, String> {
    let client = proxy.build_client(ProxyScope::Github, Duration::from_secs(30))?;
    let headers = build_headers(token)?;
    let resp = client
        .get(format!("{BASE}/user"))
        .headers(headers)
        .send()
        .await
        .map_err(|e| format!("{e}"))?;
    let mut scopes = Vec::new();
    if let Some(val) = resp.headers().get("x-oauth-scopes") {
        if let Ok(s) = val.to_str() {
            scopes = s
                .split(',')
                .map(|p| p.trim().to_string())
                .filter(|p| !p.is_empty())
                .collect();
        }
    }
    // Fine-grained PATs don't expose classic scopes; mark generically
    if scopes.is_empty() {
        scopes.push("fine-grained-or-none".to_string());
    }
    Ok(scopes)
}

pub async fn list_repos(
    proxy: &ProxyState,
    token: &str,
    page: u32,
    per_page: u32,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::GET,
        &format!("/user/repos?sort=updated&per_page={per_page}&page={page}&affiliation=owner,collaborator,organization_member"),
        None,
    )
    .await
}

pub async fn search_repos(proxy: &ProxyState, token: &str, query: &str) -> Result<Value, String> {
    let q = urlencoding::encode(query);
    request(
        proxy,
        token,
        reqwest::Method::GET,
        &format!("/search/repositories?q={q}&sort=updated&per_page=20"),
        None,
    )
    .await
}

pub async fn get_repo(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::GET,
        &format!("/repos/{owner}/{repo}"),
        None,
    )
    .await
}

pub async fn create_repo(
    proxy: &ProxyState,
    token: &str,
    req: &CreateRepoRequest,
) -> Result<Value, String> {
    let mut body = json!({
        "name": req.name,
        "private": req.private.unwrap_or(false),
        "auto_init": req.auto_init.unwrap_or(false),
    });
    if let Some(d) = &req.description {
        body["description"] = json!(d);
    }
    if let Some(g) = &req.gitignore_template {
        body["gitignore_template"] = json!(g);
    }
    if let Some(l) = &req.license_template {
        body["license_template"] = json!(l);
    }
    request(proxy, token, reqwest::Method::POST, "/user/repos", Some(body)).await
}

pub async fn delete_repo(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::DELETE,
        &format!("/repos/{owner}/{repo}"),
        None,
    )
    .await
}

pub async fn get_contents(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    path: &str,
    ref_name: Option<&str>,
) -> Result<Value, String> {
    let mut url = format!("/repos/{owner}/{repo}/contents/{path}");
    if let Some(r) = ref_name {
        url.push_str(&format!("?ref={}", urlencoding::encode(r)));
    }
    request(proxy, token, reqwest::Method::GET, &url, None).await
}

pub async fn get_file(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    path: &str,
    ref_name: Option<&str>,
) -> Result<Value, String> {
    let mut val = get_contents(proxy, token, owner, repo, path, ref_name).await?;
    if let Some(encoded) = val.get("content").and_then(|c| c.as_str()) {
        let clean: String = encoded.chars().filter(|c| !c.is_whitespace()).collect();
        use base64::{engine::general_purpose::STANDARD, Engine as _};
        if let Ok(bytes) = STANDARD.decode(&clean) {
            if let Ok(text) = String::from_utf8(bytes) {
                val["decoded_content"] = json!(text);
            }
        }
    }
    Ok(val)
}

pub async fn upsert_file(
    proxy: &ProxyState,
    token: &str,
    req: &UpsertFileRequest,
) -> Result<Value, String> {
    use base64::{engine::general_purpose::STANDARD, Engine as _};
    let encoded = STANDARD.encode(req.content.as_bytes());
    let mut body = json!({
        "message": req.message,
        "content": encoded,
    });
    if let Some(sha) = &req.sha {
        body["sha"] = json!(sha);
    }
    if let Some(branch) = &req.branch {
        body["branch"] = json!(branch);
    }
    request(
        proxy,
        token,
        reqwest::Method::PUT,
        &format!("/repos/{}/{}/contents/{}", req.owner, req.repo, req.path),
        Some(body),
    )
    .await
}

pub async fn delete_file(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    path: &str,
    message: &str,
    sha: &str,
    branch: Option<&str>,
) -> Result<Value, String> {
    let mut body = json!({
        "message": message,
        "sha": sha,
    });
    if let Some(b) = branch {
        body["branch"] = json!(b);
    }
    request(
        proxy,
        token,
        reqwest::Method::DELETE,
        &format!("/repos/{owner}/{repo}/contents/{path}"),
        Some(body),
    )
    .await
}

pub async fn list_branches(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::GET,
        &format!("/repos/{owner}/{repo}/branches?per_page=100"),
        None,
    )
    .await
}

pub async fn create_branch(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    branch: &str,
    from_ref: Option<&str>,
) -> Result<Value, String> {
    let base_ref = from_ref.unwrap_or("heads/main");
    let ref_path = if base_ref.starts_with("heads/") || base_ref.starts_with("refs/") {
        format!("/repos/{owner}/{repo}/git/ref/{base_ref}")
    } else {
        format!("/repos/{owner}/{repo}/git/ref/heads/{base_ref}")
    };
    let base = request(proxy, token, reqwest::Method::GET, &ref_path, None).await?;
    let sha = base
        .get("object")
        .and_then(|o| o.get("sha"))
        .and_then(|s| s.as_str())
        .ok_or_else(|| "Could not resolve base ref SHA".to_string())?;

    request(
        proxy,
        token,
        reqwest::Method::POST,
        &format!("/repos/{owner}/{repo}/git/refs"),
        Some(json!({
            "ref": format!("refs/heads/{branch}"),
            "sha": sha,
        })),
    )
    .await
}

pub async fn delete_branch(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    branch: &str,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::DELETE,
        &format!("/repos/{owner}/{repo}/git/refs/heads/{branch}"),
        None,
    )
    .await
}

pub async fn list_commits(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    sha: Option<&str>,
    per_page: u32,
) -> Result<Value, String> {
    let mut url = format!("/repos/{owner}/{repo}/commits?per_page={per_page}");
    if let Some(s) = sha {
        url.push_str(&format!("&sha={}", urlencoding::encode(s)));
    }
    request(proxy, token, reqwest::Method::GET, &url, None).await
}

pub async fn get_commit(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    sha: &str,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::GET,
        &format!("/repos/{owner}/{repo}/commits/{sha}"),
        None,
    )
    .await
}

pub async fn list_issues(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    state: &str,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::GET,
        &format!("/repos/{owner}/{repo}/issues?state={state}&per_page=30"),
        None,
    )
    .await
}

pub async fn create_issue(
    proxy: &ProxyState,
    token: &str,
    req: &CreateIssueRequest,
) -> Result<Value, String> {
    let mut body = json!({ "title": req.title });
    if let Some(b) = &req.body {
        body["body"] = json!(b);
    }
    if let Some(labels) = &req.labels {
        body["labels"] = json!(labels);
    }
    if let Some(assignees) = &req.assignees {
        body["assignees"] = json!(assignees);
    }
    request(
        proxy,
        token,
        reqwest::Method::POST,
        &format!("/repos/{}/{}/issues", req.owner, req.repo),
        Some(body),
    )
    .await
}

pub async fn update_issue(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    number: u64,
    title: Option<&str>,
    body: Option<&str>,
    state: Option<&str>,
) -> Result<Value, String> {
    let mut payload = json!({});
    if let Some(t) = title {
        payload["title"] = json!(t);
    }
    if let Some(b) = body {
        payload["body"] = json!(b);
    }
    if let Some(s) = state {
        payload["state"] = json!(s);
    }
    request(
        proxy,
        token,
        reqwest::Method::PATCH,
        &format!("/repos/{owner}/{repo}/issues/{number}"),
        Some(payload),
    )
    .await
}

pub async fn comment_issue(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    number: u64,
    body: &str,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::POST,
        &format!("/repos/{owner}/{repo}/issues/{number}/comments"),
        Some(json!({ "body": body })),
    )
    .await
}

pub async fn list_pull_requests(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    state: &str,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::GET,
        &format!("/repos/{owner}/{repo}/pulls?state={state}&per_page=30"),
        None,
    )
    .await
}

pub async fn get_pull_request(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    number: u64,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::GET,
        &format!("/repos/{owner}/{repo}/pulls/{number}"),
        None,
    )
    .await
}

pub async fn create_pull_request(
    proxy: &ProxyState,
    token: &str,
    req: &CreatePrRequest,
) -> Result<Value, String> {
    let body = json!({
        "title": req.title,
        "body": req.body.clone().unwrap_or_default(),
        "head": req.head,
        "base": req.base,
        "draft": req.draft.unwrap_or(false),
    });
    request(
        proxy,
        token,
        reqwest::Method::POST,
        &format!("/repos/{}/{}/pulls", req.owner, req.repo),
        Some(body),
    )
    .await
}

pub async fn merge_pull_request(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    number: u64,
    merge_method: &str,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::PUT,
        &format!("/repos/{owner}/{repo}/pulls/{number}/merge"),
        Some(json!({ "merge_method": merge_method })),
    )
    .await
}

pub async fn list_workflow_runs(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    per_page: u32,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::GET,
        &format!("/repos/{owner}/{repo}/actions/runs?per_page={per_page}"),
        None,
    )
    .await
}

pub async fn get_workflow_run(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    run_id: u64,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::GET,
        &format!("/repos/{owner}/{repo}/actions/runs/{run_id}"),
        None,
    )
    .await
}

pub async fn get_workflow_jobs(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    run_id: u64,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::GET,
        &format!("/repos/{owner}/{repo}/actions/runs/{run_id}/jobs"),
        None,
    )
    .await
}

pub async fn rerun_workflow(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    run_id: u64,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::POST,
        &format!("/repos/{owner}/{repo}/actions/runs/{run_id}/rerun"),
        None,
    )
    .await
}

pub async fn cancel_workflow(
    proxy: &ProxyState,
    token: &str,
    owner: &str,
    repo: &str,
    run_id: u64,
) -> Result<Value, String> {
    request(
        proxy,
        token,
        reqwest::Method::POST,
        &format!("/repos/{owner}/{repo}/actions/runs/{run_id}/cancel"),
        None,
    )
    .await
}
