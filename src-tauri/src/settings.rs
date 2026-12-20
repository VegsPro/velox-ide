use std::fs;
use std::path::PathBuf;

fn settings_file_path() -> Result<PathBuf, String> {
    let home = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .ok_or_else(|| "Could not determine user home directory".to_string())?;
    Ok(PathBuf::from(home).join(".velox-ide").join("settings.json"))
}

#[tauri::command]
pub fn get_settings_path() -> Result<String, String> {
    let path = settings_file_path()?;
    Ok(path.to_string_lossy().replace('\\', "/"))
}

#[tauri::command]
pub fn load_settings_json() -> Result<Option<String>, String> {
    let path = settings_file_path()?;
    if !path.exists() {
        return Ok(None);
    }
    let content = fs::read_to_string(&path)
        .map_err(|e| format!("Failed to read settings file: {e}"))?;
    Ok(Some(content))
}

#[tauri::command]
pub fn save_settings_json(json: String) -> Result<(), String> {
    let path = settings_file_path()?;
    if let Some(parent) = path.parent() {
        if !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create settings directory: {e}"))?;
        }
    }
    fs::write(&path, json.as_bytes())
        .map_err(|e| format!("Failed to save settings file: {e}"))
}
