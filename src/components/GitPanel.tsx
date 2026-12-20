import { useState } from "react";
import {
  Check,
  GitBranch,
  Minus,
  Plus,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { gitApi } from "../api/tauri";
import type { GitFileStatus, GitStatusSummary, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

interface GitPanelProps {
  workspacePath: string | null;
  gitStatus: GitStatusSummary | null;
  language: UiLanguage;
  onRefresh: () => void;
  onOpenDiff: (filePath: string, staged: boolean) => void;
  onNotify: (msg: string) => void;
}

export function GitPanel({
  workspacePath,
  gitStatus,
  language,
  onRefresh,
  onOpenDiff,
  onNotify,
}: GitPanelProps) {
  const s = getStrings(language);
  const [commitMessage, setCommitMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const stagedFiles = (gitStatus?.files ?? []).filter((f) => f.staged);
  const unstagedFiles = (gitStatus?.files ?? []).filter((f) => f.unstaged);

  const runAction = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      onRefresh();
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!workspacePath) return;
    if (!commitMessage.trim()) {
      onNotify("Enter a commit message first.");
      return;
    }
    setBusy(true);
    try {
      await gitApi.commit(workspacePath, commitMessage);
      setCommitMessage("");
      onNotify("Changes committed.");
      onRefresh();
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusy(false);
    }
  };

  const renderFileBadge = (file: GitFileStatus, staged: boolean) => {
    if (staged) return file.indexStatus;
    return file.untracked ? "U" : file.worktreeStatus;
  };

  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title">{s.gitTitle}</span>
        {workspacePath && (
          <div className="sidebar-actions">
            <button
              className="icon-btn"
              title={s.stageAll}
              disabled={busy || unstagedFiles.length === 0}
              onClick={() =>
                workspacePath && runAction(() => gitApi.stageAll(workspacePath))
              }
            >
              <Plus size={14} />
            </button>
            <button
              className="icon-btn"
              title={s.refresh}
              disabled={busy}
              onClick={onRefresh}
            >
              <RefreshCw size={14} />
            </button>
          </div>
        )}
      </div>

      {!workspacePath ? (
        <div className="empty-sidebar">
          <p>{s.gitEmpty}</p>
        </div>
      ) : !gitStatus?.isRepo ? (
        <div className="empty-sidebar">
          <p>{s.gitNotRepo}</p>
        </div>
      ) : (
        <div className="git-pane-body">
          <div className="git-branch-bar">
            <GitBranch size={14} />
            <span>{gitStatus.branch || "HEAD"}</span>
          </div>

          <div className="git-commit-box">
            <textarea
              className="git-commit-input"
              rows={3}
              placeholder={s.commitPlaceholder}
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void handleCommit();
                }
              }}
            />
            <button
              className="primary-btn full-width"
              disabled={busy || stagedFiles.length === 0}
              onClick={handleCommit}
            >
              <Check size={14} />
              <span>{s.commitBtn} ({stagedFiles.length})</span>
            </button>
          </div>

          <div className="git-lists-scroll">
            <div className="git-section">
              <div className="git-section-header">
                <span>{s.stagedChanges}</span>
                <span className="count-pill">{stagedFiles.length}</span>
              </div>
              {stagedFiles.map((file) => (
                <div
                  key={`staged-${file.path}`}
                  className="git-file-row"
                  onClick={() => onOpenDiff(file.path, true)}
                >
                  <span className="git-file-name" title={file.path}>
                    {file.path}
                  </span>
                  <div className="git-row-actions">
                    <button
                      className="icon-mini-btn"
                      title="Unstage"
                      onClick={(e) => {
                        e.stopPropagation();
                        void runAction(() =>
                          gitApi.unstage(workspacePath, file.path)
                        );
                      }}
                    >
                      <Minus size={12} />
                    </button>
                  </div>
                  <span className="git-status-letter staged">
                    {renderFileBadge(file, true)}
                  </span>
                </div>
              ))}
            </div>

            <div className="git-section">
              <div className="git-section-header">
                <span>{s.unstagedChanges}</span>
                <span className="count-pill">{unstagedFiles.length}</span>
              </div>
              {unstagedFiles.map((file) => (
                <div
                  key={`unstaged-${file.path}`}
                  className="git-file-row"
                  onClick={() => onOpenDiff(file.path, false)}
                >
                  <span className="git-file-name" title={file.path}>
                    {file.path}
                  </span>
                  <div className="git-row-actions">
                    <button
                      className="icon-mini-btn"
                      title="Discard Changes"
                      onClick={(e) => {
                        e.stopPropagation();
                        const ok = window.confirm(
                          `Discard changes in "${file.path}"?`
                        );
                        if (!ok) return;
                        void runAction(() =>
                          gitApi.discard(workspacePath, file.path, file.untracked)
                        );
                      }}
                    >
                      <RotateCcw size={12} />
                    </button>
                    <button
                      className="icon-mini-btn"
                      title="Stage File"
                      onClick={(e) => {
                        e.stopPropagation();
                        void runAction(() =>
                          gitApi.stage(workspacePath, file.path)
                        );
                      }}
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  <span
                    className={`git-status-letter ${
                      file.untracked ? "untracked" : "modified"
                    }`}
                  >
                    {renderFileBadge(file, false)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
