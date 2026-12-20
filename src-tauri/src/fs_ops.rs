use ignore::WalkBuilder;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickFileItem {
    pub name: String,
    pub relative_path: String,
    pub path: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub path: String,
    pub relative_path: String,
    pub line_number: usize,
    pub line_text: String,
}

fn normalize_path(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

#[tauri::command]
pub fn list_directory(dir_path: String) -> Result<Vec<FileEntry>, String> {
    let target = Path::new(&dir_path);
    if !target.exists() {
        return Err(format!("Directory does not exist: {dir_path}"));
    }

    let entries = fs::read_dir(target).map_err(|e| format!("Failed to read directory: {e}"))?;
    let mut items = Vec::new();

    for entry in entries.flatten() {
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name == ".DS_Store" {
            continue;
        }
        let metadata = entry.metadata();
        let (is_dir, size) = match metadata {
            Ok(m) => (m.is_dir(), if m.is_file() { m.len() } else { 0 }),
            Err(_) => (path.is_dir(), 0),
        };

        items.push(FileEntry {
            name,
            path: normalize_path(&path),
            is_dir,
            size,
        });
    }

    items.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(items)
}

#[tauri::command]
pub fn read_file_content(file_path: String) -> Result<String, String> {
    let path = Path::new(&file_path);
    let metadata = fs::metadata(path).map_err(|e| format!("Cannot access file: {e}"))?;
    if metadata.is_dir() {
        return Err("Cannot open a directory as a file".to_string());
    }
    if metadata.len() > 10 * 1024 * 1024 {
        return Err("File is larger than 10 MB and cannot be opened in the editor".to_string());
    }

    let bytes = fs::read(path).map_err(|e| format!("Failed to read file: {e}"))?;
    let check_len = bytes.len().min(8192);
    if bytes[..check_len].contains(&0) {
        return Err("Binary file cannot be displayed in the text editor".to_string());
    }

    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

#[tauri::command]
pub fn write_file_content(file_path: String, content: String) -> Result<(), String> {
    let path = Path::new(&file_path);
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create parent directories: {e}"))?;
        }
    }
    fs::write(path, content.as_bytes()).map_err(|e| format!("Failed to save file: {e}"))
}

#[tauri::command]
pub fn create_file(file_path: String) -> Result<(), String> {
    let path = Path::new(&file_path);
    if path.exists() {
        return Err("File already exists".to_string());
    }
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.exists() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create parent directories: {e}"))?;
        }
    }
    fs::File::create(path).map_err(|e| format!("Failed to create file: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn create_directory(dir_path: String) -> Result<(), String> {
    let path = Path::new(&dir_path);
    if path.exists() {
        return Err("Directory already exists".to_string());
    }
    fs::create_dir_all(path).map_err(|e| format!("Failed to create directory: {e}"))
}

#[tauri::command]
pub fn rename_entry(old_path: String, new_path: String) -> Result<(), String> {
    let from = Path::new(&old_path);
    let to = Path::new(&new_path);
    if !from.exists() {
        return Err("Source path does not exist".to_string());
    }
    if to.exists() {
        return Err("Destination already exists".to_string());
    }
    fs::rename(from, to).map_err(|e| format!("Failed to rename: {e}"))
}

#[tauri::command]
pub fn delete_entry(target_path: String) -> Result<(), String> {
    let path = Path::new(&target_path);
    if !path.exists() {
        return Err("Target path does not exist".to_string());
    }
    if path.is_dir() {
        fs::remove_dir_all(path).map_err(|e| format!("Failed to delete directory: {e}"))
    } else {
        fs::remove_file(path).map_err(|e| format!("Failed to delete file: {e}"))
    }
}

#[tauri::command]
pub fn list_workspace_files(
    root_path: String,
    limit: Option<usize>,
) -> Result<Vec<QuickFileItem>, String> {
    let root = PathBuf::from(&root_path);
    if !root.exists() {
        return Err("Workspace path does not exist".to_string());
    }

    let max_items = limit.unwrap_or(5000);
    let mut results = Vec::new();

    let walker = WalkBuilder::new(&root)
        .hidden(false)
        .git_ignore(true)
        .git_global(true)
        .git_exclude(true)
        .filter_entry(|entry| {
            let name = entry.file_name().to_string_lossy();
            name != ".git" && name != "node_modules" && name != "target"
        })
        .build();

    for entry in walker.flatten() {
        if results.len() >= max_items {
            break;
        }
        let path = entry.path();
        if path.is_file() {
            let rel = path.strip_prefix(&root).unwrap_or(path);
            let name = path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();
            results.push(QuickFileItem {
                name,
                relative_path: normalize_path(rel),
                path: normalize_path(path),
            });
        }
    }

    Ok(results)
}

#[tauri::command]
pub fn search_in_workspace(
    root_path: String,
    query: String,
    case_sensitive: bool,
    max_results: Option<usize>,
) -> Result<Vec<SearchMatch>, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }

    let root = PathBuf::from(&root_path);
    if !root.exists() {
        return Err("Workspace path does not exist".to_string());
    }

    let limit = max_results.unwrap_or(300);
    let needle = if case_sensitive {
        trimmed.to_string()
    } else {
        trimmed.to_lowercase()
    };

    let mut matches = Vec::new();

    let walker = WalkBuilder::new(&root)
        .hidden(false)
        .git_ignore(true)
        .git_global(true)
        .git_exclude(true)
        .filter_entry(|entry| {
            let name = entry.file_name().to_string_lossy();
            name != ".git" && name != "node_modules" && name != "target"
        })
        .build();

    for entry in walker.flatten() {
        if matches.len() >= limit {
            break;
        }
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if let Ok(meta) = fs::metadata(path) {
            if meta.len() > 1024 * 1024 {
                continue;
            }
        }
        let Ok(bytes) = fs::read(path) else {
            continue;
        };
        let check_len = bytes.len().min(2048);
        if bytes[..check_len].contains(&0) {
            continue;
        }

        let text = String::from_utf8_lossy(&bytes);
        let rel = normalize_path(path.strip_prefix(&root).unwrap_or(path));
        let full_path = normalize_path(path);

        for (idx, line) in text.lines().enumerate() {
            let found = if case_sensitive {
                line.contains(&needle)
            } else {
                line.to_lowercase().contains(&needle)
            };

            if found {
                let preview = if line.chars().count() > 220 {
                    let truncated: String = line.chars().take(220).collect();
                    format!("{truncated}...")
                } else {
                    line.to_string()
                };

                matches.push(SearchMatch {
                    path: full_path.clone(),
                    relative_path: rel.clone(),
                    line_number: idx + 1,
                    line_text: preview,
                });

                if matches.len() >= limit {
                    break;
                }
            }
        }
    }

    Ok(matches)
}
