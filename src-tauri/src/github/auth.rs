use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

const SERVICE: &str = "velox-ide-github";
const ACCOUNT: &str = "default";

fn token_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    #[cfg(target_os = "android")]
    {
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("app_data_dir: {e}"))?;
        return Ok(dir.join("github_token.dat"));
    }
    #[cfg(not(target_os = "android"))]
    {
        if let Some(home) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
            let dir = PathBuf::from(home).join(".velox-ide");
            if !dir.exists() {
                fs::create_dir_all(&dir).map_err(|e| format!("create .velox-ide: {e}"))?;
            }
            return Ok(dir.join("github_token.dat"));
        }
        let dir = app
            .path()
            .app_data_dir()
            .map_err(|e| format!("app_data_dir: {e}"))?;
        Ok(dir.join("github_token.dat"))
    }
}

/// Simple obfuscation (not cryptography) so the token is not plain text on disk.
/// Real secret protection relies on OS file permissions + not shipping token to frontend.
fn obfuscate(token: &str) -> String {
    let bytes: Vec<u8> = token
        .bytes()
        .enumerate()
        .map(|(i, b)| b ^ (0xA5u8.wrapping_add(i as u8)))
        .collect();
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn deobfuscate(data: &str) -> Result<String, String> {
    if data.len() % 2 != 0 {
        return Err("corrupt token store".to_string());
    }
    let mut bytes = Vec::with_capacity(data.len() / 2);
    let chars: Vec<char> = data.chars().collect();
    for i in (0..chars.len()).step_by(2) {
        let hex: String = chars[i..i + 2].iter().collect();
        let b = u8::from_str_radix(&hex, 16).map_err(|_| "corrupt token store".to_string())?;
        bytes.push(b);
    }
    let plain: Vec<u8> = bytes
        .iter()
        .enumerate()
        .map(|(i, b)| b ^ (0xA5u8.wrapping_add(i as u8)))
        .collect();
    String::from_utf8(plain).map_err(|_| "corrupt token store".to_string())
}

pub fn save_token(app: &AppHandle, token: &str) -> Result<(), String> {
    // Prefer OS keyring when available (desktop)
    #[cfg(all(not(target_os = "android"), feature = "keyring-store"))]
    {
        if let Ok(entry) = keyring::Entry::new(SERVICE, ACCOUNT) {
            if entry.set_password(token).is_ok() {
                // Also clear file store if present
                if let Ok(path) = token_file_path(app) {
                    let _ = fs::remove_file(path);
                }
                return Ok(());
            }
        }
    }

    let path = token_file_path(app)?;
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent).map_err(|e| format!("create token dir: {e}"))?;
        }
    }
    let data = obfuscate(token);
    fs::write(&path, data.as_bytes()).map_err(|e| format!("write token: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

pub fn load_token(app: &AppHandle) -> Result<Option<String>, String> {
    #[cfg(all(not(target_os = "android"), feature = "keyring-store"))]
    {
        if let Ok(entry) = keyring::Entry::new(SERVICE, ACCOUNT) {
            if let Ok(pw) = entry.get_password() {
                if !pw.is_empty() {
                    return Ok(Some(pw));
                }
            }
        }
    }

    let path = token_file_path(app)?;
    if !path.exists() {
        return Ok(None);
    }
    let data = fs::read_to_string(&path).map_err(|e| format!("read token: {e}"))?;
    let token = deobfuscate(data.trim())?;
    if token.is_empty() {
        Ok(None)
    } else {
        Ok(Some(token))
    }
}

pub fn clear_token(app: &AppHandle) -> Result<(), String> {
    #[cfg(all(not(target_os = "android"), feature = "keyring-store"))]
    {
        if let Ok(entry) = keyring::Entry::new(SERVICE, ACCOUNT) {
            let _ = entry.delete_credential();
        }
    }
    let path = token_file_path(app)?;
    if path.exists() {
        fs::remove_file(&path).map_err(|e| format!("remove token: {e}"))?;
    }
    Ok(())
}
