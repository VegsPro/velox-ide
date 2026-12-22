import { useState } from "react";
import {
  CheckCircle2,
  FlaskConical,
  Package,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Terminal as TermIcon,
  Trash2,
  XCircle,
} from "lucide-react";
import type { PythonProjectInfo, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

interface PythonEnvPanelProps {
  workspacePath: string | null;
  pythonInfo: PythonProjectInfo | null;
  running: boolean;
  language: UiLanguage;
  onRefresh: () => void;
  onCreateVenv: () => void;
  onInstallPackage: (pkg: string) => void;
  onUninstallPackage: (pkg: string) => void;
  onInstallRequirements: (reqFile: string) => void;
  onRunPipFreeze: () => void;
  onRunLint: () => void;
  onRunTarget: (kind: "file" | "test", filePath: string) => void;
  onOpenFile: (path: string, line?: number) => void;
  onOpenNewProject: () => void;
  onOpenConsole: () => void;
}

const POPULAR_PACKAGES = ["pytest", "ruff", "fastapi", "uvicorn", "requests", "numpy"];

export function PythonEnvPanel({
  workspacePath,
  pythonInfo,
  running,
  language,
  onRefresh,
  onCreateVenv,
  onInstallPackage,
  onUninstallPackage,
  onInstallRequirements,
  onRunPipFreeze,
  onRunLint,
  onRunTarget,
  onOpenFile,
  onOpenNewProject,
  onOpenConsole,
}: PythonEnvPanelProps) {
  const s = getStrings(language);
  const [pkgInput, setPkgInput] = useState("");

  if (!workspacePath) {
    return (
      <div className="sidebar-pane">
        <div className="sidebar-header">
          <span className="sidebar-title">PYTHON PACKAGES · VENV</span>
        </div>
        <div className="empty-sidebar">
          <p>Open a Python project folder or create a new PyCharm workspace.</p>
          <button className="primary-btn" onClick={onOpenNewProject}>
            {s.pycharmNewProject}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title">
          PYTHON · {pythonInfo?.projectName ?? "Workspace"}
        </span>
        <div className="sidebar-actions">
          <button
            className="icon-btn"
            onClick={onOpenConsole}
            title={s.pycharmConsole}
          >
            <TermIcon size={14} />
          </button>
          <button
            className="icon-btn"
            onClick={onRefresh}
            title="Reload Python Interpreter & Packages"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      <div className="idea-tool-scroll">
        {/* Python Interpreter & Venv */}
        <div className="idea-panel-section">
          <div className="idea-section-title">Python Interpreter</div>
          <div className="idea-env-grid">
            <div className="idea-env-row">
              {pythonInfo?.pythonVersion ? (
                <CheckCircle2 size={13} color="var(--green)" />
              ) : (
                <XCircle size={13} color="var(--red)" />
              )}
              <span>Python</span>
              <span className="idea-env-val">
                {pythonInfo?.pythonVersion ?? "Not found"}
              </span>
            </div>

            <div className="idea-env-row">
              {pythonInfo?.venvActive ? (
                <CheckCircle2 size={13} color="var(--green)" />
              ) : (
                <XCircle size={13} color="var(--yellow)" />
              )}
              <span>Virtualenv</span>
              <span className="idea-env-val">
                {pythonInfo?.venvActive ? ".venv active" : "Global Python"}
              </span>
            </div>

            <div className="idea-env-row">
              {pythonInfo?.pipVersion ? (
                <CheckCircle2 size={13} color="var(--green)" />
              ) : (
                <XCircle size={13} color="var(--text-muted)" />
              )}
              <span>pip</span>
              <span className="idea-env-val">
                {pythonInfo?.pipVersion ?? "—"}
              </span>
            </div>

            <div className="idea-env-row">
              {pythonInfo?.pytestAvailable ? (
                <CheckCircle2 size={13} color="var(--green)" />
              ) : (
                <XCircle size={13} color="var(--text-muted)" />
              )}
              <span>pytest / ruff / pyright</span>
              <span className="idea-env-val">
                {[
                  pythonInfo?.pytestAvailable ? "pytest" : null,
                  pythonInfo?.ruffAvailable ? "ruff" : null,
                  pythonInfo?.pyrightAvailable ? "pyright" : null,
                ]
                  .filter(Boolean)
                  .join(", ") || "stdlib only"}
              </span>
            </div>
          </div>

          <div className="idea-goals-grid" style={{ marginTop: 8 }}>
            {!pythonInfo?.venvActive && (
              <button
                className="idea-goal-btn"
                disabled={running}
                onClick={onCreateVenv}
              >
                <Plus size={12} />
                <span>Create .venv</span>
              </button>
            )}
            <button
              className="idea-goal-btn"
              disabled={running}
              onClick={onRunLint}
            >
              <ShieldCheck size={12} />
              <span>Lint / Check</span>
            </button>
            <button
              className="idea-goal-btn"
              disabled={running}
              onClick={onRunPipFreeze}
            >
              <Package size={12} />
              <span>pip freeze</span>
            </button>
          </div>
        </div>

        {/* Pip Package Installer */}
        <div className="idea-panel-section">
          <div className="idea-section-title">Install Packages (pip)</div>
          <div className="idea-custom-task">
            <input
              type="text"
              className="setting-text-input"
              placeholder="e.g. requests pytest fastapi"
              value={pkgInput}
              onChange={(e) => setPkgInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && pkgInput.trim()) {
                  onInstallPackage(pkgInput.trim());
                  setPkgInput("");
                }
              }}
            />
            <button
              className="secondary-btn"
              disabled={running || !pkgInput.trim()}
              onClick={() => {
                onInstallPackage(pkgInput.trim());
                setPkgInput("");
              }}
            >
              Install
            </button>
          </div>

          <div className="idea-goals-grid" style={{ marginTop: 8 }}>
            {POPULAR_PACKAGES.map((pkg) => (
              <button
                key={pkg}
                className="idea-goal-btn"
                disabled={running}
                onClick={() => onInstallPackage(pkg)}
                title={`pip install ${pkg}`}
              >
                <Plus size={11} />
                <span>{pkg}</span>
              </button>
            ))}
          </div>

          {pythonInfo?.requirementsFiles && pythonInfo.requirementsFiles.length > 0 && (
            <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
              {pythonInfo.requirementsFiles.map((req) => (
                <button
                  key={req}
                  className="secondary-btn full-width"
                  disabled={running}
                  onClick={() => onInstallRequirements(req)}
                >
                  pip install -r {req}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Entry Points & Tests */}
        <div className="idea-panel-section">
          <div className="idea-section-title">
            Scripts &amp; Tests ({(pythonInfo?.entryPoints.length ?? 0) + (pythonInfo?.testFiles.length ?? 0)})
          </div>
          {!pythonInfo ||
          (pythonInfo.entryPoints.length === 0 && pythonInfo.testFiles.length === 0) ? (
            <div className="idea-muted-hint">
              No <code>if __name__ == &quot;__main__&quot;</code> or <code>test_*.py</code> targets found yet.
            </div>
          ) : (
            <div className="idea-entry-list">
              {pythonInfo.entryPoints.map((ep) => (
                <div key={ep.filePath} className="idea-entry-row">
                  <button
                    className="idea-entry-link"
                    onClick={() => onOpenFile(ep.filePath, ep.line)}
                    title={ep.filePath}
                  >
                    <strong>{ep.name}</strong>
                    <span>{ep.modulePath}</span>
                  </button>
                  <button
                    className="icon-btn"
                    disabled={running}
                    onClick={() => onRunTarget("file", ep.filePath)}
                    title={`Run ${ep.name}`}
                  >
                    <Play size={13} color="var(--green)" />
                  </button>
                </div>
              ))}
              {pythonInfo.testFiles.map((tf) => (
                <div key={`test-${tf.filePath}`} className="idea-entry-row">
                  <button
                    className="idea-entry-link"
                    onClick={() => onOpenFile(tf.filePath, tf.line)}
                    title={tf.filePath}
                  >
                    <strong>{tf.name}</strong>
                    <span>pytest</span>
                  </button>
                  <button
                    className="icon-btn"
                    disabled={running}
                    onClick={() => onRunTarget("test", tf.filePath)}
                    title={`Run pytest ${tf.name}`}
                  >
                    <FlaskConical size={13} color="#22c55e" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Packages List */}
        <div className="idea-panel-section">
          <div className="idea-section-title">
            Packages ({pythonInfo?.packages.length ?? 0})
          </div>
          {!pythonInfo?.packages.length ? (
            <div className="idea-muted-hint">
              No dependencies detected. Install packages with pip or add requirements.txt.
            </div>
          ) : (
            <div className="idea-dep-list">
              {pythonInfo.packages.map((p, i) => (
                <div key={`${p.name}-${i}`} className="idea-dep-row">
                  <div>
                    <strong>{p.name}</strong>
                    <span>{p.version || "latest"}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <span className="idea-dep-scope">{p.source}</span>
                    {p.source === "installed" && p.name.toLowerCase() !== "pip" && (
                      <button
                        className="icon-btn"
                        disabled={running}
                        onClick={() => onUninstallPackage(p.name)}
                        title={`Uninstall ${p.name}`}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
