use base64::Engine;
use serde::Serialize;
use std::path::Path;
use std::process::Command;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitFileStatus {
    pub path: String,
    pub index_status: String,
    pub worktree_status: String,
    pub staged: bool,
    pub unstaged: bool,
    pub untracked: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitStatusSummary {
    pub is_repo: bool,
    pub branch: String,
    pub files: Vec<GitFileStatus>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitDiffResult {
    pub file_path: String,
    pub staged: bool,
    pub diff: String,
}

fn run_git(root_path: &str, args: &[&str]) -> Result<std::process::Output, String> {
    let bin = crate::git_env::resolved_git_bin();
    let mut cmd = Command::new(&bin);
    cmd.args(args).current_dir(root_path);
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.output()
        .map_err(|e| format!("Failed to run git command: {e}"))
}

#[tauri::command]
pub fn git_status(root_path: String) -> Result<GitStatusSummary, String> {
    if !Path::new(&root_path).exists() {
        return Ok(GitStatusSummary {
            is_repo: false,
            branch: String::new(),
            files: Vec::new(),
        });
    }

    let check = run_git(&root_path, &["rev-parse", "--is-inside-work-tree"]);
    let is_repo = match check {
        Ok(out) => out.status.success() && String::from_utf8_lossy(&out.stdout).trim() == "true",
        Err(_) => false,
    };

    if !is_repo {
        return Ok(GitStatusSummary {
            is_repo: false,
            branch: String::new(),
            files: Vec::new(),
        });
    }

    let branch_out = run_git(&root_path, &["rev-parse", "--abbrev-ref", "HEAD"])?;
    let branch = if branch_out.status.success() {
        String::from_utf8_lossy(&branch_out.stdout)
            .trim()
            .to_string()
    } else {
        "HEAD".to_string()
    };

    let status_out = run_git(&root_path, &["status", "--porcelain=v1", "-uall"])?;
    if !status_out.status.success() {
        return Err(String::from_utf8_lossy(&status_out.stderr).into_owned());
    }

    let stdout = String::from_utf8_lossy(&status_out.stdout);
    let mut files = Vec::new();

    for line in stdout.lines() {
        if line.len() < 4 {
            continue;
        }
        let chars: Vec<char> = line.chars().collect();
        let x = chars[0];
        let y = chars[1];
        let raw_path = line[3..].trim();
        let clean_path = raw_path
            .strip_prefix('"')
            .and_then(|s| s.strip_suffix('"'))
            .unwrap_or(raw_path)
            .replace('\\', "/");

        let untracked = x == '?' && y == '?';
        let staged = !untracked && x != ' ';
        let unstaged = untracked || y != ' ';

        files.push(GitFileStatus {
            path: clean_path,
            index_status: x.to_string(),
            worktree_status: y.to_string(),
            staged,
            unstaged,
            untracked,
        });
    }

    Ok(GitStatusSummary {
        is_repo: true,
        branch,
        files,
    })
}

#[tauri::command]
pub fn git_diff(root_path: String, file_path: String, staged: bool) -> Result<GitDiffResult, String> {
    let mut args = vec!["diff", "--no-color"];
    if staged {
        args.push("--cached");
    }
    args.push("--");
    args.push(&file_path);

    let out = run_git(&root_path, &args)?;
    let mut diff = String::from_utf8_lossy(&out.stdout).into_owned();

    // For untracked files, synthesize a clean unified diff preview from file contents
    if diff.trim().is_empty() && !staged {
        let full = Path::new(&root_path).join(&file_path);
        if full.is_file() {
            if let Ok(content) = std::fs::read_to_string(&full) {
                let lines: Vec<&str> = content.lines().collect();
                let mut preview = format!(
                    "--- /dev/null\n+++ b/{file_path}\n@@ -0,0 +1,{} @@\n",
                    lines.len()
                );
                for line in lines {
                    preview.push('+');
                    preview.push_str(line);
                    preview.push('\n');
                }
                diff = preview;
            }
        }
    }

    Ok(GitDiffResult {
        file_path,
        staged,
        diff,
    })
}

#[tauri::command]
pub fn git_stage(root_path: String, file_path: String) -> Result<(), String> {
    let out = run_git(&root_path, &["add", "--", &file_path])?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).into_owned());
    }
    Ok(())
}

#[tauri::command]
pub fn git_unstage(root_path: String, file_path: String) -> Result<(), String> {
    let out = run_git(&root_path, &["restore", "--staged", "--", &file_path])?;
    if !out.status.success() {
        // Fallback for initial commit with no HEAD
        let rm_out = run_git(&root_path, &["rm", "--cached", "--", &file_path])?;
        if !rm_out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).into_owned());
        }
    }
    Ok(())
}

#[tauri::command]
pub fn git_stage_all(root_path: String) -> Result<(), String> {
    let out = run_git(&root_path, &["add", "-A"])?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).into_owned());
    }
    Ok(())
}

#[tauri::command]
pub fn git_discard(root_path: String, file_path: String, untracked: bool) -> Result<(), String> {
    if untracked {
        let full = Path::new(&root_path).join(&file_path);
        if full.exists() {
            std::fs::remove_file(&full).map_err(|e| format!("Failed to remove untracked file: {e}"))?;
        }
        return Ok(());
    }
    let out = run_git(&root_path, &["restore", "--", &file_path])?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).into_owned());
    }
    Ok(())
}

#[tauri::command]
pub fn git_commit(root_path: String, message: String) -> Result<String, String> {
    let trimmed = message.trim();
    if trimmed.is_empty() {
        return Err("Commit message cannot be empty".to_string());
    }
    let out = run_git(&root_path, &["commit", "-m", trimmed])?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let stdout = String::from_utf8_lossy(&out.stdout);
        return Err(format!("{stderr}\n{stdout}").trim().to_string());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitRemoteInfo {
    pub is_repo: bool,
    pub branch: String,
    pub remotes: Vec<GitRemoteEntry>,
    pub upstream: Option<String>,
    pub ahead: i64,
    pub behind: i64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitRemoteEntry {
    pub name: String,
    pub url: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitOpResult {
    pub ok: bool,
    pub stdout: String,
    pub stderr: String,
}

fn run_git_env(root_path: &str, args: &[&str], extra_env: &[(&str, &str)]) -> Result<std::process::Output, String> {
    let bin = crate::git_env::resolved_git_bin();
    let mut cmd = Command::new(&bin);
    cmd.args(args).current_dir(root_path);
    for (k, v) in extra_env {
        cmd.env(k, v);
    }
    // Prevent interactive prompts
    cmd.env("GIT_TERMINAL_PROMPT", "0");
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.output()
        .map_err(|e| format!("Failed to run git command: {e}"))
}

#[tauri::command]
pub fn git_remote_info(root_path: String) -> Result<GitRemoteInfo, String> {
    let status = git_status(root_path.clone())?;
    if !status.is_repo {
        return Ok(GitRemoteInfo {
            is_repo: false,
            branch: String::new(),
            remotes: vec![],
            upstream: None,
            ahead: 0,
            behind: 0,
        });
    }

    let remotes_out = run_git(&root_path, &["remote", "-v"])?;
    let mut remotes = Vec::new();
    let mut seen = std::collections::HashSet::new();
    for line in String::from_utf8_lossy(&remotes_out.stdout).lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() >= 2 && parts.get(2).map(|s| *s == "(fetch)").unwrap_or(false) {
            if seen.insert(parts[0].to_string()) {
                remotes.push(GitRemoteEntry {
                    name: parts[0].to_string(),
                    url: parts[1].to_string(),
                });
            }
        }
    }

    let upstream_out = run_git(&root_path, &["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
    let upstream = upstream_out.ok().and_then(|o| {
        if o.status.success() {
            Some(String::from_utf8_lossy(&o.stdout).trim().to_string())
        } else {
            None
        }
    });

    let mut ahead = 0i64;
    let mut behind = 0i64;
    if upstream.is_some() {
        if let Ok(out) = run_git(&root_path, &["rev-list", "--left-right", "--count", "HEAD...@{u}"]) {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout);
                let nums: Vec<i64> = text
                    .split_whitespace()
                    .filter_map(|s| s.parse().ok())
                    .collect();
                if nums.len() >= 2 {
                    ahead = nums[0];
                    behind = nums[1];
                }
            }
        }
    }

    Ok(GitRemoteInfo {
        is_repo: true,
        branch: status.branch,
        remotes,
        upstream,
        ahead,
        behind,
    })
}

#[tauri::command]
pub fn git_init(root_path: String) -> Result<GitOpResult, String> {
    let out = run_git(&root_path, &["init"])?;
    Ok(GitOpResult {
        ok: out.status.success(),
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
    })
}

#[tauri::command]
pub fn git_set_remote(root_path: String, name: String, url: String) -> Result<GitOpResult, String> {
    // Try set-url first, fall back to add
    let out = run_git(&root_path, &["remote", "set-url", &name, &url])?;
    if out.status.success() {
        return Ok(GitOpResult {
            ok: true,
            stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
            stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
        });
    }
    let out2 = run_git(&root_path, &["remote", "add", &name, &url])?;
    Ok(GitOpResult {
        ok: out2.status.success(),
        stdout: String::from_utf8_lossy(&out2.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out2.stderr).into_owned(),
    })
}

#[tauri::command]
pub fn git_push(
    root_path: String,
    remote: Option<String>,
    branch: Option<String>,
    set_upstream: Option<bool>,
    force: Option<bool>,
) -> Result<GitOpResult, String> {
    let remote = remote.unwrap_or_else(|| "origin".to_string());
    let mut args = vec!["push".to_string()];
    if force.unwrap_or(false) {
        args.push("--force-with-lease".to_string());
    }
    if set_upstream.unwrap_or(false) {
        args.push("-u".to_string());
    }
    args.push(remote);
    if let Some(b) = branch {
        args.push(b);
    }
    let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    let out = run_git(&root_path, &arg_refs)?;
    Ok(GitOpResult {
        ok: out.status.success(),
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
    })
}

#[tauri::command]
pub fn git_pull(root_path: String, remote: Option<String>, branch: Option<String>) -> Result<GitOpResult, String> {
    let mut args = vec!["pull".to_string()];
    if let Some(r) = remote {
        args.push(r);
    }
    if let Some(b) = branch {
        args.push(b);
    }
    let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    let out = run_git(&root_path, &arg_refs)?;
    Ok(GitOpResult {
        ok: out.status.success(),
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
    })
}

#[tauri::command]
pub fn git_fetch(root_path: String, remote: Option<String>) -> Result<GitOpResult, String> {
    let mut args = vec!["fetch".to_string()];
    if let Some(r) = remote {
        args.push(r);
    } else {
        args.push("--all".to_string());
    }
    let arg_refs: Vec<&str> = args.iter().map(|s| s.as_str()).collect();
    let out = run_git(&root_path, &arg_refs)?;
    Ok(GitOpResult {
        ok: out.status.success(),
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
    })
}

#[tauri::command]
pub fn git_clone(
    url: String,
    target_dir: String,
    token: Option<String>,
) -> Result<GitOpResult, String> {
    // Prefer GIT_ASKPASS / header auth over embedding token in URL
    let mut env_pairs: Vec<(String, String)> = vec![("GIT_TERMINAL_PROMPT".into(), "0".into())];
    let clone_url = url.clone();

    if let Some(tok) = token {
        if !tok.is_empty() {
            // Use extraheader so token never sits in remote URL permanently
            let auth = base64::Engine::encode(
                &base64::engine::general_purpose::STANDARD,
                format!("x-access-token:{tok}").as_bytes(),
            );
            env_pairs.push((
                "GIT_CONFIG_COUNT".into(),
                "1".into(),
            ));
            env_pairs.push(("GIT_CONFIG_KEY_0".into(), "http.extraHeader".into()));
            env_pairs.push((
                "GIT_CONFIG_VALUE_0".into(),
                format!("Authorization: Basic {auth}"),
            ));
        }
    }

    let bin = crate::git_env::resolved_git_bin();
    let mut cmd = Command::new(&bin);
    cmd.args(["clone", &clone_url, &target_dir]);
    for (k, v) in &env_pairs {
        cmd.env(k, v);
    }
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd
        .output()
        .map_err(|e| format!("Failed to run git clone: {e}"))?;
    Ok(GitOpResult {
        ok: out.status.success(),
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
    })
}

#[tauri::command]
pub fn git_checkout_branch(root_path: String, branch: String, create: Option<bool>) -> Result<GitOpResult, String> {
    let out = if create.unwrap_or(false) {
        run_git(&root_path, &["checkout", "-b", &branch])?
    } else {
        run_git(&root_path, &["checkout", &branch])?
    };
    Ok(GitOpResult {
        ok: out.status.success(),
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
    })
}

#[tauri::command]
pub fn git_current_remote_url(root_path: String, remote: Option<String>) -> Result<Option<String>, String> {
    let name = remote.unwrap_or_else(|| "origin".to_string());
    let out = run_git(&root_path, &["remote", "get-url", &name])?;
    if out.status.success() {
        Ok(Some(String::from_utf8_lossy(&out.stdout).trim().to_string()))
    } else {
        Ok(None)
    }
}
