import { Files, FolderOpen, GitBranch, Search, Terminal } from "lucide-react";
import type { SidebarView } from "../types";

interface ActivityBarProps {
  activeView: SidebarView;
  sidebarOpen: boolean;
  terminalOpen: boolean;
  gitChangesCount: number;
  onSelectView: (view: SidebarView) => void;
  onToggleTerminal: () => void;
  onOpenFolder: () => void;
}

export function ActivityBar({
  activeView,
  sidebarOpen,
  terminalOpen,
  gitChangesCount,
  onSelectView,
  onToggleTerminal,
  onOpenFolder,
}: ActivityBarProps) {
  return (
    <aside className="activity-bar" aria-label="Activity Bar">
      <div className="activity-group">
        <button
          className={`activity-btn ${sidebarOpen && activeView === "explorer" ? "active" : ""}`}
          onClick={() => onSelectView("explorer")}
          title="Explorer (Ctrl+Shift+E)"
        >
          <Files size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${sidebarOpen && activeView === "search" ? "active" : ""}`}
          onClick={() => onSelectView("search")}
          title="Search in Files (Ctrl+Shift+F)"
        >
          <Search size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${sidebarOpen && activeView === "git" ? "active" : ""}`}
          onClick={() => onSelectView("git")}
          title="Source Control (Ctrl+Shift+G)"
        >
          <GitBranch size={20} strokeWidth={1.75} />
          {gitChangesCount > 0 && (
            <span className="activity-badge">
              {gitChangesCount > 99 ? "99+" : gitChangesCount}
            </span>
          )}
        </button>
      </div>

      <div className="activity-group">
        <button
          className={`activity-btn ${terminalOpen ? "active" : ""}`}
          onClick={onToggleTerminal}
          title="Toggle Terminal (Ctrl+`)"
        >
          <Terminal size={20} strokeWidth={1.75} />
        </button>

        <button
          className="activity-btn"
          onClick={onOpenFolder}
          title="Open Folder (Ctrl+O)"
        >
          <FolderOpen size={20} strokeWidth={1.75} />
        </button>
      </div>
    </aside>
  );
}
