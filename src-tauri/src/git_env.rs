use serde::Serialize;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::RwLock;

#[cfg(windows)]
use std::os::windows::process::CommandExt;

static GIT_PATH: RwLock<Option<String>> = RwLock::new(None);

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GitEnvStatus {
    pub available: bool,
    pub version: Option<String>,
    pub path: Option<String>,
    pub exec_path: Option<String>,
    pub status: String,
    pub platform: String,
    pub install_hint: String,
    pub can_auto_install: bool,
    pub install_command: Option<String>,
}

fn platform_name() -> String {
    #[cfg(target_os = "windows")]
    {
        return "windows".into();
    }
    #[cfg(target_os = "macos")]
    {
        return "macos".into();
    }
    #[cfg(target_os = "android")]
    {
        return "android".into();
    }
    #[cfg(target_os = "linux")]
    {
        return "linux".into();
    }
    #[allow(unreachable_code)]
    "unknown".into()
}

fn install_meta(platform: &str) -> (String, bool, Option<String>) {
    match platform {
        "windows" => (
            "Download Git for Windows from https://git-scm.com/download/win and run the installer. Then click Check Again.".into(),
            true,
            Some("https://git-scm.com/download/win".into()),
        ),
        "macos" => (
            "Install Xcode Command Line Tools (`xcode-select --install`) or download Git from https://git-scm.com/download/mac".into(),
            true,
            Some("xcode-select --install".into()),
        ),
        "linux" => {
            let cmd = if Path::new("/usr/bin/apt-get").exists() {
                "sudo apt-get update && sudo apt-get install -y git"
            } else if Path::new("/usr/bin/dnf").exists() {
                "sudo dnf install -y git"
            } else if Path::new("/usr/bin/pacman").exists() {
                "sudo pacman -S --noconfirm git"
            } else if Path::new("/usr/bin/zypper").exists() {
                "sudo zypper install -y git"
            } else {
                "Install git via your distribution package manager"
            };
            (
                format!("Git can be installed with: {cmd}"),
                true,
                Some(cmd.into()),
            )
        }
        "android" => (
            "On Termux run: pkg install git. Outside Termux, system git may be unavailable.".into(),
            false,
            Some("pkg install git".into()),
        ),
        _ => (
            "Install Git from https://git-scm.com/downloads".into(),
            false,
            None,
        ),
    }
}

fn candidate_paths() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    if let Ok(which) = which_git() {
        paths.push(PathBuf::from(which));
    }
    #[cfg(windows)]
    {
        let pf = std::env::var_os("ProgramFiles").map(PathBuf::from);
        let pf86 = std::env::var_os("ProgramFiles(x86)").map(PathBuf::from);
        let local = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
        for base in [pf, pf86, local].into_iter().flatten() {
            paths.push(base.join("Git/cmd/git.exe"));
            paths.push(base.join("Git/bin/git.exe"));
        }
        paths.push(PathBuf::from(r"C:\Program Files\Git\cmd\git.exe"));
        paths.push(PathBuf::from(r"C:\Program Files\Git\bin\git.exe"));
    }
    #[cfg(not(windows))]
    {
        for p in [
            "/usr/bin/git",
            "/usr/local/bin/git",
            "/opt/homebrew/bin/git",
            "/data/data/com.termux/files/usr/bin/git",
        ] {
            paths.push(PathBuf::from(p));
        }
    }
    paths
}

fn which_git() -> Result<String, String> {
    #[cfg(windows)]
    {
        let mut cmd = Command::new("where");
        cmd.arg("git");
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
        let out = cmd.output().map_err(|e| e.to_string())?;
        if out.status.success() {
            let text = String::from_utf8_lossy(&out.stdout);
            if let Some(line) = text.lines().next() {
                let p = line.trim();
                if !p.is_empty() {
                    return Ok(p.to_string());
                }
            }
        }
        return Err("not found".into());
    }
    #[cfg(not(windows))]
    {
        let out = Command::new("sh")
            .args(["-c", "command -v git"])
            .output()
            .map_err(|e| e.to_string())?;
        if out.status.success() {
            let p = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if !p.is_empty() {
                return Ok(p);
            }
        }
        Err("not found".into())
    }
}

fn probe_git(bin: &Path) -> Option<(String, Option<String>)> {
    if !bin.exists() {
        return None;
    }
    let mut cmd = Command::new(bin);
    cmd.arg("--version");
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let out = cmd.output().ok()?;
    if !out.status.success() {
        return None;
    }
    let version = String::from_utf8_lossy(&out.stdout).trim().to_string();
    let mut exec_cmd = Command::new(bin);
    exec_cmd.arg("--exec-path");
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        exec_cmd.creation_flags(CREATE_NO_WINDOW);
    }
    let exec_path = exec_cmd.output().ok().and_then(|o| {
        if o.status.success() {
            Some(String::from_utf8_lossy(&o.stdout).trim().to_string())
        } else {
            None
        }
    });
    Some((version, exec_path))
}

pub fn resolved_git_bin() -> String {
    if let Ok(guard) = GIT_PATH.read() {
        if let Some(p) = guard.as_ref() {
            return p.clone();
        }
    }
    "git".to_string()
}

pub fn set_git_bin(path: Option<String>) {
    if let Ok(mut g) = GIT_PATH.write() {
        *g = path;
    }
}

#[tauri::command]
pub fn git_env_check() -> Result<GitEnvStatus, String> {
    let platform = platform_name();
    let (hint, can_auto, install_cmd) = install_meta(&platform);

    for candidate in candidate_paths() {
        if let Some((version, exec_path)) = probe_git(&candidate) {
            let path = candidate.to_string_lossy().replace('\\', "/");
            set_git_bin(Some(path.clone()));
            return Ok(GitEnvStatus {
                available: true,
                version: Some(version),
                path: Some(path),
                exec_path,
                status: "installed".into(),
                platform,
                install_hint: hint,
                can_auto_install: can_auto,
                install_command: install_cmd,
            });
        }
    }

    // bare `git` on PATH as last resort
    let mut cmd = Command::new("git");
    cmd.arg("--version");
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    if let Ok(out) = cmd.output() {
        if out.status.success() {
            let version = String::from_utf8_lossy(&out.stdout).trim().to_string();
            set_git_bin(Some("git".into()));
            return Ok(GitEnvStatus {
                available: true,
                version: Some(version),
                path: Some("git".into()),
                exec_path: None,
                status: "installed".into(),
                platform,
                install_hint: hint,
                can_auto_install: can_auto,
                install_command: install_cmd,
            });
        }
    }

    set_git_bin(None);
    Ok(GitEnvStatus {
        available: false,
        version: None,
        path: None,
        exec_path: None,
        status: "missing".into(),
        platform,
        install_hint: hint,
        can_auto_install: can_auto,
        install_command: install_cmd,
    })
}

#[tauri::command]
pub fn git_env_open_install() -> Result<GitEnvStatus, String> {
    let status = git_env_check()?;
    if status.available {
        return Ok(status);
    }
    let platform = status.platform.clone();
    #[cfg(target_os = "windows")]
    {
        // Open official download page in default browser
        let _ = Command::new("cmd")
            .args(["/C", "start", "", "https://git-scm.com/download/win"])
            .spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = Command::new("open")
            .arg("https://git-scm.com/download/mac")
            .spawn();
        // Also try CLT install prompt
        let _ = Command::new("xcode-select").arg("--install").spawn();
    }
    #[cfg(target_os = "linux")]
    {
        if let Some(cmd) = &status.install_command {
            // Open terminal instruction via xdg-open docs is not ideal; return command for UI
            let _ = cmd;
        }
    }
    let _ = platform;
    git_env_check()
}

#[tauri::command]
pub async fn git_env_try_install() -> Result<GitEnvStatus, String> {
    let before = git_env_check()?;
    if before.available {
        return Ok(before);
    }

    #[cfg(target_os = "linux")]
    {
        if let Some(cmd) = before.install_command.clone() {
            // Non-interactive best-effort without sudo password will often fail — still try common paths
            if cmd.contains("apt-get") {
                let out = Command::new("sh")
                    .args(["-c", "apt-get update && apt-get install -y git"])
                    .output();
                let _ = out;
            } else if cmd.contains("dnf") {
                let _ = Command::new("sh")
                    .args(["-c", "dnf install -y git"])
                    .output();
            } else if cmd.contains("pacman") {
                let _ = Command::new("sh")
                    .args(["-c", "pacman -S --noconfirm git"])
                    .output();
            }
        }
    }
    #[cfg(target_os = "android")]
    {
        let _ = Command::new("sh")
            .args(["-c", "pkg install -y git"])
            .output();
    }
    #[cfg(any(target_os = "windows", target_os = "macos"))]
    {
        // Open installer/download — user must complete UI
        let _ = git_env_open_install();
    }

    // Re-check after attempt
    let after = git_env_check()?;
    if !after.available {
        return Ok(GitEnvStatus {
            install_hint: format!(
                "{} If automatic install is not possible, install manually and press Check Again.",
                after.install_hint
            ),
            ..after
        });
    }
    Ok(after)
}
