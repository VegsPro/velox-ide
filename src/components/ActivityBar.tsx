import {
  BookOpen,
  Braces,
  Files,
  FolderOpen,
  GitBranch,
  Package,
  Plug,
  Search,
  Settings,
  Sparkles,
  Terminal,
} from "lucide-react";
import type { SidebarView } from "../types";

interface ActivityBarProps {
  activeView: SidebarView;
  sidebarOpen: boolean;
  terminalOpen: boolean;
  gitChangesCount: number;
  mcpConnectedCount: number;
  settingsActive: boolean;
  guidesActive: boolean;
  ideaMode: boolean;
  onSelectView: (view: SidebarView) => void;
  onToggleTerminal: () => void;
  onOpenFolder: () => void;
  onOpenSettings: () => void;
  onOpenGuides: () => void;
}

export function ActivityBar({
  activeView,
  sidebarOpen,
  terminalOpen,
  gitChangesCount,
  mcpConnectedCount,
  settingsActive,
  guidesActive,
  ideaMode,
  onSelectView,
  onToggleTerminal,
  onOpenFolder,
  onOpenSettings,
  onOpenGuides,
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

        <button
          className={`activity-btn ${sidebarOpen && activeView === "outline" ? "active" : ""}`}
          onClick={() => onSelectView("outline")}
          title={ideaMode ? "Structure (Alt+7)" : "Outline / Symbols (Ctrl+Shift+O)"}
        >
          <Braces size={20} strokeWidth={1.75} />
        </button>

        {ideaMode && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "maven" ? "active" : ""}`}
            onClick={() => onSelectView("maven")}
            title="Maven / Gradle / JDK Tool Window"
          >
            <Package size={20} strokeWidth={1.75} />
          </button>
        )}

        <button
          className={`activity-btn ${sidebarOpen && activeView === "ai" ? "active" : ""}`}
          onClick={() => onSelectView("ai")}
          title="AI Agent (Ctrl+Shift+A)"
        >
          <Sparkles size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${sidebarOpen && activeView === "mcp" ? "active" : ""}`}
          onClick={() => onSelectView("mcp")}
          title="MCP Servers (Ctrl+Shift+M)"
        >
          <Plug size={20} strokeWidth={1.75} />
          {mcpConnectedCount > 0 && (
            <span className="activity-badge">{mcpConnectedCount}</span>
          )}
        </button>
      </div>

      <div className="activity-group">
        <button
          className={`activity-btn ${terminalOpen ? "active" : ""}`}
          onClick={onToggleTerminal}
          title="Toggle Bottom Panel (Ctrl+`)"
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

        <button
          className={`activity-btn ${guidesActive ? "active" : ""}`}
          onClick={onOpenGuides}
          title="IDE Guides & Documentation (F1)"
        >
          <BookOpen size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${settingsActive ? "active" : ""}`}
          onClick={onOpenSettings}
          title="Settings & Customization (Ctrl+,)"
        >
          <Settings size={20} strokeWidth={1.75} />
        </button>
      </div>
    </aside>
  );
}
