import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Coffee,
  Download,
  GitBranch,
  Layers,
  Settings,
  Terminal,
} from "lucide-react";
import type { IdeMode, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

interface StatusBarProps {
  ideMode: IdeMode;
  language: UiLanguage;
  workspacePath: string | null;
  branch: string;
  isGitRepo: boolean;
  cursorLine: number;
  cursorCol: number;
  tabSize: number;
  languageLabel: string;
  errorCount: number;
  warningCount: number;
  statusMessage: string | null;
  currentVersion: string;
  updateAvailableVersion: string | null;
  onToggleMode: () => void;
  onToggleLanguage: () => void;
  onInstallOrCheckUpdate: () => void;
  onToggleTerminal: () => void;
  onOpenProblems: () => void;
  onOpenGit: () => void;
  onOpenSettings: () => void;
  onOpenGuides: () => void;
}

export function StatusBar({
  ideMode,
  language,
  workspacePath,
  branch,
  isGitRepo,
  cursorLine,
  cursorCol,
  tabSize,
  languageLabel,
  errorCount,
  warningCount,
  statusMessage,
  currentVersion,
  updateAvailableVersion,
  onToggleMode,
  onToggleLanguage,
  onInstallOrCheckUpdate,
  onToggleTerminal,
  onOpenProblems,
  onOpenGit,
  onOpenSettings,
  onOpenGuides,
}: StatusBarProps) {
  const s = getStrings(language);
  const folderName = workspacePath
    ? workspacePath.split("/").pop() || workspacePath
    : s.noWorkspace;

  return (
    <footer className="status-bar">
      <div className="status-left">
        <span className="status-brand">VELOX</span>
        <button
          className={`status-mode-pill ${ideMode === "idea" ? "idea" : ""}`}
          onClick={onToggleMode}
          title="Переключить режим: Standard IDE / IntelliJ IDEA Java"
        >
          {ideMode === "idea" ? (
            <>
              <Coffee size={11} />
              <span>{s.modeIdea}</span>
            </>
          ) : (
            <>
              <Layers size={11} />
              <span>{s.modeStandard}</span>
            </>
          )}
        </button>
        <span className="status-item muted" title={workspacePath ?? ""}>
          {folderName}
        </span>
        {isGitRepo && (
          <button className="status-item clickable" onClick={onOpenGit}>
            <GitBranch size={12} />
            <span>{branch || "HEAD"}</span>
          </button>
        )}
        <button
          className="status-item clickable"
          onClick={onOpenProblems}
          title="Open Problems Panel"
        >
          <AlertCircle size={12} color={errorCount > 0 ? "var(--red)" : undefined} />
          <span>{errorCount}</span>
          <AlertTriangle
            size={12}
            color={warningCount > 0 ? "var(--yellow)" : undefined}
          />
          <span>{warningCount}</span>
        </button>
        {statusMessage && <span className="status-toast">{statusMessage}</span>}
      </div>

      <div className="status-right">
        <span className="status-item">
          Ln {cursorLine}, Col {cursorCol}
        </span>
        <span className="status-item">Spaces: {tabSize}</span>
        <span className="status-item">{languageLabel}</span>
        <span className="status-item">UTF-8</span>
        <button
          className="status-item clickable"
          onClick={onToggleTerminal}
          title={s.terminalTooltip}
        >
          <Terminal size={12} />
          <span>{s.terminalBtn}</span>
        </button>
        <button
          className="status-item clickable"
          onClick={onOpenGuides}
          title={s.guidesTooltip}
        >
          <BookOpen size={12} />
          <span>{s.guidesBtn}</span>
        </button>
        <button
          className="status-item clickable"
          onClick={onToggleLanguage}
          title={s.languageSwitchTooltip}
        >
          <span>{s.langCode}</span>
        </button>
        <button
          className={`status-item clickable ${updateAvailableVersion ? "status-update-pill" : ""}`}
          onClick={onInstallOrCheckUpdate}
          title={
            updateAvailableVersion
              ? `${s.updateBtn} v${updateAvailableVersion}`
              : `Velox IDE v${currentVersion}`
          }
        >
          <Download size={12} />
          <span>
            {updateAvailableVersion
              ? `${s.updateBtn} v${updateAvailableVersion}`
              : `v${currentVersion}`}
          </span>
        </button>
        <button
          className="status-item clickable"
          onClick={onOpenSettings}
          title={s.settingsTooltip}
        >
          <Settings size={12} />
        </button>
      </div>
    </footer>
  );
}
