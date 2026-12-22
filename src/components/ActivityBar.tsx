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
import type { SidebarView, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

interface ActivityBarProps {
  activeView: SidebarView;
  sidebarOpen: boolean;
  terminalOpen: boolean;
  gitChangesCount: number;
  mcpConnectedCount: number;
  settingsActive: boolean;
  guidesActive: boolean;
  ideaMode: boolean;
  pycharmMode: boolean;
  language: UiLanguage;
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
  pycharmMode,
  language,
  onSelectView,
  onToggleTerminal,
  onOpenFolder,
  onOpenSettings,
  onOpenGuides,
}: ActivityBarProps) {
  const s = getStrings(language);
  return (
    <aside className="activity-bar" aria-label="Activity Bar">
      <div className="activity-group">
        <button
          className={`activity-btn ${sidebarOpen && activeView === "explorer" ? "active" : ""}`}
          onClick={() => onSelectView("explorer")}
          title={s.explorerTooltip}
        >
          <Files size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${sidebarOpen && activeView === "search" ? "active" : ""}`}
          onClick={() => onSelectView("search")}
          title={s.searchTooltip}
        >
          <Search size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${sidebarOpen && activeView === "git" ? "active" : ""}`}
          onClick={() => onSelectView("git")}
          title={s.gitTooltip}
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
          title={ideaMode ? "Структура (Alt+7)" : s.outlineTooltip}
        >
          <Braces size={20} strokeWidth={1.75} />
        </button>

        {ideaMode && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "maven" ? "active" : ""}`}
            onClick={() => onSelectView("maven")}
            title={s.mavenTooltip}
          >
            <Package size={20} strokeWidth={1.75} />
          </button>
        )}

        {pycharmMode && (
          <button
            className={`activity-btn ${sidebarOpen && activeView === "python" ? "active" : ""}`}
            onClick={() => onSelectView("python")}
            title={s.pythonTooltip}
          >
            <Package size={20} strokeWidth={1.75} />
          </button>
        )}

        <button
          className={`activity-btn ${sidebarOpen && activeView === "ai" ? "active" : ""}`}
          onClick={() => onSelectView("ai")}
          title={s.aiTooltip}
        >
          <Sparkles size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${sidebarOpen && activeView === "mcp" ? "active" : ""}`}
          onClick={() => onSelectView("mcp")}
          title={s.mcpTooltip}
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
          title={s.terminalTooltip}
        >
          <Terminal size={20} strokeWidth={1.75} />
        </button>

        <button
          className="activity-btn"
          onClick={onOpenFolder}
          title={s.openFolderTooltip}
        >
          <FolderOpen size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${guidesActive ? "active" : ""}`}
          onClick={onOpenGuides}
          title={s.guidesTooltip}
        >
          <BookOpen size={20} strokeWidth={1.75} />
        </button>

        <button
          className={`activity-btn ${settingsActive ? "active" : ""}`}
          onClick={onOpenSettings}
          title={s.settingsTooltip}
        >
          <Settings size={20} strokeWidth={1.75} />
        </button>
      </div>
    </aside>
  );
}
