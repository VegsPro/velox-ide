import { GitBranch, Terminal } from "lucide-react";

interface StatusBarProps {
  workspacePath: string | null;
  branch: string;
  isGitRepo: boolean;
  cursorLine: number;
  cursorCol: number;
  languageLabel: string;
  statusMessage: string | null;
  onToggleTerminal: () => void;
  onOpenGit: () => void;
}

export function StatusBar({
  workspacePath,
  branch,
  isGitRepo,
  cursorLine,
  cursorCol,
  languageLabel,
  statusMessage,
  onToggleTerminal,
  onOpenGit,
}: StatusBarProps) {
  const folderName = workspacePath
    ? workspacePath.split("/").pop() || workspacePath
    : "No Workspace";

  return (
    <footer className="status-bar">
      <div className="status-left">
        <span className="status-brand">VELOX</span>
        <span className="status-item muted" title={workspacePath ?? ""}>
          {folderName}
        </span>
        {isGitRepo && (
          <button className="status-item clickable" onClick={onOpenGit}>
            <GitBranch size={12} />
            <span>{branch || "HEAD"}</span>
          </button>
        )}
        {statusMessage && <span className="status-toast">{statusMessage}</span>}
      </div>

      <div className="status-right">
        <span className="status-item">
          Ln {cursorLine}, Col {cursorCol}
        </span>
        <span className="status-item">{languageLabel}</span>
        <span className="status-item">UTF-8</span>
        <button
          className="status-item clickable"
          onClick={onToggleTerminal}
          title="Toggle Terminal (Ctrl+`)"
        >
          <Terminal size={12} />
          <span>Terminal</span>
        </button>
      </div>
    </footer>
  );
}
