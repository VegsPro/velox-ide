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
    let mut cmd = Command::new("git");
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
