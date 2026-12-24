mod ai;
mod collab;
mod fs_ops;
mod git;
mod git_env;
mod web;
mod github;
mod java;
mod lsp;
mod mcp;
mod proxy;
mod python;
mod settings;
mod terminal;
mod updater;

use ai::AiState;
use collab::CollabState;
use github::GithubState;
use java::JavaRunState;
use lsp::LspState;
use mcp::McpState;
use proxy::ProxyState;
use python::PythonRunState;
use terminal::PtyState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(PtyState::new())
        .manage(LspState::new())
        .manage(AiState::new())
        .manage(McpState::new())
        .manage(ProxyState::new())
        .manage(CollabState::new())
        .manage(JavaRunState::new())
        .manage(PythonRunState::new())
        .manage(GithubState::new())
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
            fs_ops::read_image_data_url,
            fs_ops::is_mobile_platform,
            fs_ops::get_mobile_projects_root,
            fs_ops::list_mobile_projects,
            fs_ops::create_mobile_project,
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
            git::git_remote_info,
            git::git_init,
            git::git_set_remote,
            git::git_push,
            git::git_pull,
            git::git_fetch,
            git::git_clone,
            git::git_checkout_branch,
            git::git_current_remote_url,
            git_env::git_env_check,
            git_env::git_env_open_install,
            git_env::git_env_try_install,
            web::web_search,
            web::web_search_news,
            web::web_fetch_url,
            lsp::lsp_start,
            lsp::lsp_stop,
            lsp::lsp_status,
            lsp::lsp_notify,
            lsp::lsp_request,
            settings::get_settings_path,
            settings::load_settings_json,
            settings::save_settings_json,
            ai::ai_chat_stream,
            ai::ai_chat_cancel,
            ai::ai_complete_fim,
            ai::ai_run_command,
            mcp::mcp_connect,
            mcp::mcp_disconnect,
            mcp::mcp_list_servers,
            mcp::mcp_call_tool,
            mcp::mcp_read_resource,
            java::java_inspect_project,
            java::java_create_project,
            java::java_run_action,
            java::java_stop_run,
            python::python_inspect_project,
            python::python_create_project,
            python::python_run_action,
            python::python_stop_run,
            proxy::proxy_apply_config,
            proxy::proxy_test_connection,
            collab::collab_status,
            collab::collab_stop,
            collab::collab_host_start,
            collab::collab_host_update_acl,
            collab::collab_join,
            collab::collab_request_file,
            collab::collab_send_doc_update,
            collab::collab_send_presence,
            collab::collab_send_chat,
            collab::browser_fetch_preview,
            updater::updater_current_version,
            updater::updater_check_github,
            updater::updater_download_and_install,
            github::github_load_session,
            github::github_connect_pat,
            github::github_disconnect,
            github::github_auth_status,
            github::github_list_repos,
            github::github_search_repos,
            github::github_get_repo,
            github::github_create_repo,
            github::github_delete_repo,
            github::github_get_file,
            github::github_get_directory,
            github::github_upsert_file,
            github::github_delete_file,
            github::github_list_branches,
            github::github_create_branch,
            github::github_delete_branch,
            github::github_list_commits,
            github::github_get_commit,
            github::github_list_issues,
            github::github_create_issue,
            github::github_update_issue,
            github::github_comment_issue,
            github::github_list_pull_requests,
            github::github_get_pull_request,
            github::github_create_pull_request,
            github::github_merge_pull_request,
            github::github_list_workflow_runs,
            github::github_get_workflow_run,
            github::github_get_workflow_logs,
            github::github_rerun_workflow,
            github::github_cancel_workflow,
            github::github_agent_context,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Velox IDE");
}
