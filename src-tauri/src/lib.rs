mod fs_ops;
mod git;
mod lsp;
mod settings;
mod terminal;

use lsp::LspState;
use terminal::PtyState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(PtyState::new())
        .manage(LspState::new())
        .invoke_handler(tauri::generate_handler![
            fs_ops::list_directory,
            fs_ops::read_file_content,
            fs_ops::write_file_content,
            fs_ops::create_file,
            fs_ops::create_directory,
            fs_ops::rename_entry,
            fs_ops::delete_entry,
            fs_ops::list_workspace_files,
            fs_ops::search_in_workspace,
            terminal::pty_spawn,
            terminal::pty_write,
            terminal::pty_resize,
            terminal::pty_kill,
            git::git_status,
            git::git_diff,
            git::git_stage,
            git::git_unstage,
            git::git_stage_all,
            git::git_discard,
            git::git_commit,
            lsp::lsp_start,
            lsp::lsp_stop,
            lsp::lsp_status,
            lsp::lsp_notify,
            lsp::lsp_request,
            settings::get_settings_path,
            settings::load_settings_json,
            settings::save_settings_json,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Velox IDE");
}
