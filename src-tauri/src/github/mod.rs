mod api;
mod auth;

pub use api::*;
pub use auth::*;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::sync::Mutex;
use tauri::{AppHandle, State};

use crate::proxy::{ProxyScope, ProxyState};

pub struct GithubState {
    pub token: Mutex<Option<String>>,
    pub user: Mutex<Option<GithubUser>>,
}

impl GithubState {
    pub fn new() -> Self {
        Self {
            token: Mutex::new(None),
            user: Mutex::new(None),
        }
    }

    pub fn get_token(&self) -> Option<String> {
        self.token.lock().ok().and_then(|g| g.clone())
    }

    pub fn set_session(&self, token: Option<String>, user: Option<GithubUser>) {
        if let Ok(mut t) = self.token.lock() {
            *t = token;
        }
        if let Ok(mut u) = self.user.lock() {
            *u = user;
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubUser {
    pub login: String,
    pub id: i64,
    pub name: Option<String>,
    pub avatar_url: String,
    pub html_url: String,
    pub public_repos: Option<i64>,
    pub total_private_repos: Option<i64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GithubAuthStatus {
    pub connected: bool,
    pub login: Option<String>,
    pub name: Option<String>,
    pub avatar_url: Option<String>,
    pub html_url: Option<String>,
    pub auth_type: Option<String>,
    pub scopes: Vec<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectPatRequest {
    pub token: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateRepoRequest {
    pub name: String,
    pub description: Option<String>,
    pub private: Option<bool>,
    pub auto_init: Option<bool>,
    pub gitignore_template: Option<String>,
    pub license_template: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RepoRef {
    pub owner: String,
    pub repo: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateIssueRequest {
    pub owner: String,
    pub repo: String,
    pub title: String,
    pub body: Option<String>,
    pub labels: Option<Vec<String>>,
    pub assignees: Option<Vec<String>>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatePrRequest {
    pub owner: String,
    pub repo: String,
    pub title: String,
    pub body: Option<String>,
    pub head: String,
    pub base: String,
    pub draft: Option<bool>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileContentRequest {
    pub owner: String,
    pub repo: String,
    pub path: String,
    pub ref_name: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpsertFileRequest {
    pub owner: String,
    pub repo: String,
    pub path: String,
    pub content: String,
    pub message: String,
    pub branch: Option<String>,
    pub sha: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BranchRequest {
    pub owner: String,
    pub repo: String,
    pub branch: String,
    pub from_ref: Option<String>,
}

fn require_token(state: &GithubState) -> Result<String, String> {
    state
        .get_token()
        .ok_or_else(|| "GitHub is not connected. Open Settings → GitHub and connect your account.".to_string())
}

#[tauri::command]
pub async fn github_load_session(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
) -> Result<GithubAuthStatus, String> {
    if let Some(token) = auth::load_token(&app)? {
        match api::fetch_user(&proxy_state, &token).await {
            Ok(user) => {
                let scopes = api::fetch_scopes(&proxy_state, &token).await.unwrap_or_default();
                state.set_session(Some(token), Some(user.clone()));
                Ok(GithubAuthStatus {
                    connected: true,
                    login: Some(user.login),
                    name: user.name,
                    avatar_url: Some(user.avatar_url),
                    html_url: Some(user.html_url),
                    auth_type: Some("pat".to_string()),
                    scopes,
                })
            }
            Err(e) => {
                let _ = auth::clear_token(&app);
                state.set_session(None, None);
                Err(format!("Saved GitHub token is invalid: {e}"))
            }
        }
    } else {
        state.set_session(None, None);
        Ok(GithubAuthStatus {
            connected: false,
            login: None,
            name: None,
            avatar_url: None,
            html_url: None,
            auth_type: None,
            scopes: vec![],
        })
    }
}

#[tauri::command]
pub async fn github_connect_pat(
    app: AppHandle,
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    req: ConnectPatRequest,
) -> Result<GithubAuthStatus, String> {
    let token = req.token.trim().to_string();
    if token.is_empty() {
        return Err("Token is empty".to_string());
    }
    if !(token.starts_with("ghp_")
        || token.starts_with("github_pat_")
        || token.starts_with("gho_")
        || token.starts_with("ghu_"))
    {
        return Err("Token does not look like a valid GitHub PAT".to_string());
    }

    let user = api::fetch_user(&proxy_state, &token).await?;
    let scopes = api::fetch_scopes(&proxy_state, &token).await.unwrap_or_default();
    auth::save_token(&app, &token)?;
    state.set_session(Some(token), Some(user.clone()));

    Ok(GithubAuthStatus {
        connected: true,
        login: Some(user.login),
        name: user.name,
        avatar_url: Some(user.avatar_url),
        html_url: Some(user.html_url),
        auth_type: Some("pat".to_string()),
        scopes,
    })
}

#[tauri::command]
pub fn github_disconnect(app: AppHandle, state: State<'_, GithubState>) -> Result<(), String> {
    auth::clear_token(&app)?;
    state.set_session(None, None);
    Ok(())
}

#[tauri::command]
pub fn github_auth_status(state: State<'_, GithubState>) -> Result<GithubAuthStatus, String> {
    let user = state.user.lock().map_err(|_| "lock")?.clone();
    let connected = state.get_token().is_some() && user.is_some();
    Ok(GithubAuthStatus {
        connected,
        login: user.as_ref().map(|u| u.login.clone()),
        name: user.as_ref().and_then(|u| u.name.clone()),
        avatar_url: user.as_ref().map(|u| u.avatar_url.clone()),
        html_url: user.as_ref().map(|u| u.html_url.clone()),
        auth_type: if connected {
            Some("pat".to_string())
        } else {
            None
        },
        scopes: vec![],
    })
}

#[tauri::command]
pub async fn github_list_repos(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    page: Option<u32>,
    per_page: Option<u32>,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::list_repos(
        &proxy_state,
        &token,
        page.unwrap_or(1),
        per_page.unwrap_or(30),
    )
    .await
}

#[tauri::command]
pub async fn github_search_repos(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    query: String,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::search_repos(&proxy_state, &token, &query).await
}

#[tauri::command]
pub async fn github_get_repo(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::get_repo(&proxy_state, &token, &owner, &repo).await
}

#[tauri::command]
pub async fn github_create_repo(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    req: CreateRepoRequest,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::create_repo(&proxy_state, &token, &req).await
}

#[tauri::command]
pub async fn github_delete_repo(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    confirm: bool,
) -> Result<Value, String> {
    if !confirm {
        return Err("Deletion requires confirm=true".to_string());
    }
    let token = require_token(&state)?;
    api::delete_repo(&proxy_state, &token, &owner, &repo).await
}

#[tauri::command]
pub async fn github_get_file(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    req: FileContentRequest,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::get_file(
        &proxy_state,
        &token,
        &req.owner,
        &req.repo,
        &req.path,
        req.ref_name.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn github_get_directory(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    path: Option<String>,
    ref_name: Option<String>,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::get_contents(
        &proxy_state,
        &token,
        &owner,
        &repo,
        path.as_deref().unwrap_or(""),
        ref_name.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn github_upsert_file(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    req: UpsertFileRequest,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::upsert_file(&proxy_state, &token, &req).await
}

#[tauri::command]
pub async fn github_delete_file(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    path: String,
    message: String,
    sha: String,
    branch: Option<String>,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::delete_file(
        &proxy_state,
        &token,
        &owner,
        &repo,
        &path,
        &message,
        &sha,
        branch.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn github_list_branches(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::list_branches(&proxy_state, &token, &owner, &repo).await
}

#[tauri::command]
pub async fn github_create_branch(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    req: BranchRequest,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::create_branch(
        &proxy_state,
        &token,
        &req.owner,
        &req.repo,
        &req.branch,
        req.from_ref.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn github_delete_branch(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    branch: String,
    confirm: bool,
) -> Result<Value, String> {
    if !confirm {
        return Err("Deletion requires confirm=true".to_string());
    }
    let token = require_token(&state)?;
    api::delete_branch(&proxy_state, &token, &owner, &repo, &branch).await
}

#[tauri::command]
pub async fn github_list_commits(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    sha: Option<String>,
    per_page: Option<u32>,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::list_commits(
        &proxy_state,
        &token,
        &owner,
        &repo,
        sha.as_deref(),
        per_page.unwrap_or(20),
    )
    .await
}

#[tauri::command]
pub async fn github_get_commit(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    sha: String,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::get_commit(&proxy_state, &token, &owner, &repo, &sha).await
}

#[tauri::command]
pub async fn github_list_issues(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    state_filter: Option<String>,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::list_issues(
        &proxy_state,
        &token,
        &owner,
        &repo,
        state_filter.as_deref().unwrap_or("open"),
    )
    .await
}

#[tauri::command]
pub async fn github_create_issue(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    req: CreateIssueRequest,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::create_issue(&proxy_state, &token, &req).await
}

#[tauri::command]
pub async fn github_update_issue(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    issue_number: u64,
    title: Option<String>,
    body: Option<String>,
    state_value: Option<String>,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::update_issue(
        &proxy_state,
        &token,
        &owner,
        &repo,
        issue_number,
        title.as_deref(),
        body.as_deref(),
        state_value.as_deref(),
    )
    .await
}

#[tauri::command]
pub async fn github_comment_issue(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    issue_number: u64,
    body: String,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::comment_issue(&proxy_state, &token, &owner, &repo, issue_number, &body).await
}

#[tauri::command]
pub async fn github_list_pull_requests(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    state_filter: Option<String>,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::list_pull_requests(
        &proxy_state,
        &token,
        &owner,
        &repo,
        state_filter.as_deref().unwrap_or("open"),
    )
    .await
}

#[tauri::command]
pub async fn github_get_pull_request(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    number: u64,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::get_pull_request(&proxy_state, &token, &owner, &repo, number).await
}

#[tauri::command]
pub async fn github_create_pull_request(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    req: CreatePrRequest,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::create_pull_request(&proxy_state, &token, &req).await
}

#[tauri::command]
pub async fn github_merge_pull_request(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    number: u64,
    confirm: bool,
    merge_method: Option<String>,
) -> Result<Value, String> {
    if !confirm {
        return Err("Merge requires confirm=true".to_string());
    }
    let token = require_token(&state)?;
    api::merge_pull_request(
        &proxy_state,
        &token,
        &owner,
        &repo,
        number,
        merge_method.as_deref().unwrap_or("merge"),
    )
    .await
}

#[tauri::command]
pub async fn github_list_workflow_runs(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    per_page: Option<u32>,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::list_workflow_runs(
        &proxy_state,
        &token,
        &owner,
        &repo,
        per_page.unwrap_or(15),
    )
    .await
}

#[tauri::command]
pub async fn github_get_workflow_run(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    run_id: u64,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::get_workflow_run(&proxy_state, &token, &owner, &repo, run_id).await
}

#[tauri::command]
pub async fn github_get_workflow_logs(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    run_id: u64,
) -> Result<Value, String> {
    let token = require_token(&state)?;
    api::get_workflow_jobs(&proxy_state, &token, &owner, &repo, run_id).await
}

#[tauri::command]
pub async fn github_rerun_workflow(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    run_id: u64,
    confirm: bool,
) -> Result<Value, String> {
    if !confirm {
        return Err("Rerun requires confirm=true".to_string());
    }
    let token = require_token(&state)?;
    api::rerun_workflow(&proxy_state, &token, &owner, &repo, run_id).await
}

#[tauri::command]
pub async fn github_cancel_workflow(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: String,
    repo: String,
    run_id: u64,
    confirm: bool,
) -> Result<Value, String> {
    if !confirm {
        return Err("Cancel requires confirm=true".to_string());
    }
    let token = require_token(&state)?;
    api::cancel_workflow(&proxy_state, &token, &owner, &repo, run_id).await
}

/// High-level helper used by AI agent: returns compact context for current auth + optional repo.
#[tauri::command]
pub async fn github_agent_context(
    state: State<'_, GithubState>,
    proxy_state: State<'_, ProxyState>,
    owner: Option<String>,
    repo: Option<String>,
) -> Result<Value, String> {
    let user = state.user.lock().map_err(|_| "lock")?.clone();
    let connected = state.get_token().is_some() && user.is_some();
    let mut out = json!({
        "connected": connected,
        "login": user.as_ref().map(|u| u.login.clone()),
        "htmlUrl": user.as_ref().map(|u| u.html_url.clone()),
    });
    if let (Some(o), Some(r)) = (owner, repo) {
        if connected {
            if let Ok(token) = require_token(&state) {
                if let Ok(info) = api::get_repo(&proxy_state, &token, &o, &r).await {
                    out["repository"] = info;
                }
            }
        }
    }
    Ok(out)
}
