import { useCallback, useEffect, useRef, useState } from "react";
import { FileCode2, FolderOpen, GitCompare, Search, Terminal, X } from "lucide-react";
import { fsApi, gitApi, pickWorkspaceFolder } from "./api/tauri";
import { ActivityBar } from "./components/ActivityBar";
import { CodeEditor } from "./components/CodeEditor";
import { DiffViewer } from "./components/DiffViewer";
import { FileTree } from "./components/FileTree";
import { GitPanel } from "./components/GitPanel";
import { QuickOpenModal } from "./components/QuickOpenModal";
import { SearchPanel } from "./components/SearchPanel";
import { StatusBar } from "./components/StatusBar";
import { TerminalPanel } from "./components/TerminalPanel";
import type {
  EditorTab,
  GitStatusSummary,
  QuickFileItem,
  SidebarView,
  TerminalTab,
} from "./types";
import { detectLanguage } from "./utils/language";

let terminalCounter = 1;

function createTerminalTab(): TerminalTab {
  const num = terminalCounter++;
  return {
    id: `term-${Date.now()}-${num}`,
    title: `Terminal ${num}`,
    exited: false,
  };
}

export function App() {
  const [workspacePath, setWorkspacePath] = useState<string | null>(() => {
    return localStorage.getItem("velox.lastWorkspace");
  });
  const [sidebarView, setSidebarView] = useState<SidebarView>("explorer");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(270);

  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });

  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalHeight, setTerminalHeight] = useState(240);
  const [terminalTabs, setTerminalTabs] = useState<TerminalTab[]>(() => [
    createTerminalTab(),
  ]);
  const [activeTerminalId, setActiveTerminalId] = useState<string | null>(
    () => terminalTabs[0]?.id ?? null
  );

  const [quickOpenVisible, setQuickOpenVisible] = useState(false);
  const [workspaceFiles, setWorkspaceFiles] = useState<QuickFileItem[]>([]);
  const [gitStatus, setGitStatus] = useState<GitStatusSummary | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
    }, 4000);
  }, []);

  const refreshGit = useCallback(async () => {
    if (!workspacePath) {
      setGitStatus(null);
      return;
    }
    try {
      const status = await gitApi.status(workspacePath);
      setGitStatus(status);
    } catch {
      setGitStatus(null);
    }
  }, [workspacePath]);

  const refreshWorkspaceIndex = useCallback(async () => {
    if (!workspacePath) {
      setWorkspaceFiles([]);
      return;
    }
    try {
      const items = await fsApi.listWorkspaceFiles(workspacePath, 5000);
      setWorkspaceFiles(items);
    } catch {
      setWorkspaceFiles([]);
    }
  }, [workspacePath]);

  const handleWorkspaceChanged = useCallback(() => {
    setRefreshToken((t) => t + 1);
    void refreshGit();
    void refreshWorkspaceIndex();
  }, [refreshGit, refreshWorkspaceIndex]);

  useEffect(() => {
    if (workspacePath) {
      localStorage.setItem("velox.lastWorkspace", workspacePath);
    }
    void refreshGit();
    void refreshWorkspaceIndex();
  }, [workspacePath, refreshGit, refreshWorkspaceIndex]);

  const handleOpenFolder = useCallback(async () => {
    try {
      const chosen = await pickWorkspaceFolder();
      if (chosen) {
        setWorkspacePath(chosen);
        setTabs([]);
        setActiveTabId(null);
        setSidebarOpen(true);
        setSidebarView("explorer");
        setRefreshToken((t) => t + 1);
      }
    } catch (err) {
      notify(String(err));
    }
  }, [notify]);

  const openFileTab = useCallback(
    async (filePath: string, jumpLine?: number) => {
      const existing = tabs.find(
        (t) => t.kind === "file" && t.path === filePath
      );
      if (existing) {
        setActiveTabId(existing.id);
        if (jumpLine) {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === existing.id ? { ...t, jumpLine } : t
            )
          );
        }
        return;
      }

      try {
        const content = await fsApi.readFile(filePath);
        const title = filePath.split("/").pop() || filePath;
        const newTab: EditorTab = {
          id: `file:${filePath}`,
          kind: "file",
          title,
          path: filePath,
          content,
          savedContent: content,
          dirty: false,
          jumpLine,
        };
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newTab.id);
      } catch (err) {
        notify(String(err));
      }
    },
    [tabs, notify]
  );

  const openDiffTab = useCallback(
    async (relPath: string, staged: boolean) => {
      if (!workspacePath) return;
      try {
        const res = await gitApi.diff(workspacePath, relPath, staged);
        const id = `diff:${staged ? "staged" : "unstaged"}:${relPath}`;
        const fileName = relPath.split("/").pop() || relPath;
        const title = `${fileName} (${staged ? "Staged" : "Diff"})`;

        setTabs((prev) => {
          const exists = prev.find((t) => t.id === id);
          if (exists) {
            return prev.map((t) =>
              t.id === id ? { ...t, content: res.diff, savedContent: res.diff } : t
            );
          }
          return [
            ...prev,
            {
              id,
              kind: "diff",
              title,
              path: relPath,
              content: res.diff,
              savedContent: res.diff,
              dirty: false,
              diffStaged: staged,
            },
          ];
        });
        setActiveTabId(id);
      } catch (err) {
        notify(String(err));
      }
    },
    [workspacePath, notify]
  );

  const activeTab = tabs.find((t) => t.id === activeTabId) ?? null;

  const saveTab = useCallback(
    async (tabId: string) => {
      const target = tabs.find((t) => t.id === tabId);
      if (!target || target.kind !== "file") return;
      try {
        await fsApi.writeFile(target.path, target.content);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? { ...t, savedContent: t.content, dirty: false }
              : t
          )
        );
        notify(`Saved ${target.title}`);
        void refreshGit();
      } catch (err) {
        notify(String(err));
      }
    },
    [tabs, notify, refreshGit]
  );

  const closeTab = useCallback(
    (tabId: string) => {
      const target = tabs.find((t) => t.id === tabId);
      if (target?.dirty) {
        const ok = window.confirm(
          `"${target.title}" has unsaved changes. Close without saving?`
        );
        if (!ok) return;
      }
      setTabs((prev) => {
        const idx = prev.findIndex((t) => t.id === tabId);
        const next = prev.filter((t) => t.id !== tabId);
        if (activeTabId === tabId) {
          const fallback = next[Math.min(idx, next.length - 1)] ?? null;
          setActiveTabId(fallback ? fallback.id : null);
        }
        return next;
      });
    },
    [tabs, activeTabId]
  );

  const handleSelectSidebar = useCallback(
    (view: SidebarView) => {
      if (sidebarOpen && sidebarView === view) {
        setSidebarOpen(false);
      } else {
        setSidebarView(view);
        setSidebarOpen(true);
      }
    },
    [sidebarOpen, sidebarView]
  );

  const addTerminalTab = useCallback(() => {
    const next = createTerminalTab();
    setTerminalTabs((prev) => [...prev, next]);
    setActiveTerminalId(next.id);
    setTerminalOpen(true);
  }, []);

  const closeTerminalTab = useCallback(
    (id: string) => {
      setTerminalTabs((prev) => {
        const filtered = prev.filter((t) => t.id !== id);
        if (filtered.length === 0) {
          const replacement = createTerminalTab();
          setActiveTerminalId(replacement.id);
          setTerminalOpen(false);
          return [replacement];
        }
        if (activeTerminalId === id) {
          setActiveTerminalId(filtered[filtered.length - 1].id);
        }
        return filtered;
      });
    },
    [activeTerminalId]
  );

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const key = e.key.toLowerCase();
      if (key === "p" && !e.shiftKey) {
        e.preventDefault();
        if (workspacePath) {
          void refreshWorkspaceIndex();
          setQuickOpenVisible(true);
        } else {
          notify("Open a project folder first (Ctrl+O).");
        }
      } else if (key === "o" && !e.shiftKey) {
        e.preventDefault();
        void handleOpenFolder();
      } else if (key === "s" && !e.shiftKey) {
        e.preventDefault();
        if (activeTabId) {
          void saveTab(activeTabId);
        }
      } else if (key === "w" && !e.shiftKey) {
        e.preventDefault();
        if (activeTabId) {
          closeTab(activeTabId);
        }
      } else if (e.code === "Backquote") {
        e.preventDefault();
        setTerminalOpen((v) => !v);
      } else if (e.shiftKey && key === "e") {
        e.preventDefault();
        setSidebarView("explorer");
        setSidebarOpen(true);
      } else if (e.shiftKey && key === "f") {
        e.preventDefault();
        setSidebarView("search");
        setSidebarOpen(true);
      } else if (e.shiftKey && key === "g") {
        e.preventDefault();
        setSidebarView("git");
        setSidebarOpen(true);
        void refreshGit();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    workspacePath,
    activeTabId,
    saveTab,
    closeTab,
    handleOpenFolder,
    refreshWorkspaceIndex,
    refreshGit,
    notify,
  ]);

  // Sidebar resize drag
  const startSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(520, Math.max(180, startWidth + (ev.clientX - startX)));
      setSidebarWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  // Terminal resize drag
  const startTerminalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = terminalHeight;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(540, Math.max(120, startHeight + (startY - ev.clientY)));
      setTerminalHeight(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const activeLang =
    activeTab?.kind === "file"
      ? detectLanguage(activeTab.path).label
      : activeTab?.kind === "diff"
      ? "Git Diff"
      : "Plain Text";

  const gitChangesCount = gitStatus?.files.length ?? 0;

  return (
    <div className="ide-shell">
      <div className="ide-main">
        <ActivityBar
          activeView={sidebarView}
          sidebarOpen={sidebarOpen}
          terminalOpen={terminalOpen}
          gitChangesCount={gitChangesCount}
          onSelectView={handleSelectSidebar}
          onToggleTerminal={() => setTerminalOpen((v) => !v)}
          onOpenFolder={() => void handleOpenFolder()}
        />

        {sidebarOpen && (
          <>
            <aside className="sidebar" style={{ width: `${sidebarWidth}px` }}>
              {sidebarView === "explorer" && (
                <FileTree
                  workspacePath={workspacePath}
                  activeFilePath={
                    activeTab?.kind === "file" ? activeTab.path : null
                  }
                  gitFiles={gitStatus?.files ?? []}
                  refreshToken={refreshToken}
                  onOpenFile={(p) => void openFileTab(p)}
                  onOpenFolder={() => void handleOpenFolder()}
                  onNotify={notify}
                  onWorkspaceChanged={handleWorkspaceChanged}
                />
              )}
              {sidebarView === "search" && (
                <SearchPanel
                  workspacePath={workspacePath}
                  onOpenMatch={(p, line) => void openFileTab(p, line)}
                  onNotify={notify}
                />
              )}
              {sidebarView === "git" && (
                <GitPanel
                  workspacePath={workspacePath}
                  gitStatus={gitStatus}
                  onRefresh={() => void refreshGit()}
                  onOpenDiff={(p, staged) => void openDiffTab(p, staged)}
                  onNotify={notify}
                />
              )}
            </aside>
            <div
              className="resizer-vertical"
              onMouseDown={startSidebarResize}
              role="separator"
            />
          </>
        )}

        <main className="workspace-column">
          <div className="editor-area">
            {tabs.length > 0 && (
              <div className="editor-tabs">
                {tabs.map((tab) => {
                  const lang =
                    tab.kind === "file" ? detectLanguage(tab.path) : null;
                  return (
                    <div
                      key={tab.id}
                      className={`editor-tab ${
                        tab.id === activeTabId ? "active" : ""
                      }`}
                      onClick={() => setActiveTabId(tab.id)}
                      onMouseDown={(e) => {
                        if (e.button === 1) {
                          e.preventDefault();
                          closeTab(tab.id);
                        }
                      }}
                      title={tab.path}
                    >
                      {tab.kind === "diff" ? (
                        <GitCompare size={13} color="#e5c07b" />
                      ) : (
                        <FileCode2
                          size={13}
                          color={lang?.badgeColor ?? "#8b949e"}
                        />
                      )}
                      <span className="editor-tab-title">{tab.title}</span>
                      {tab.dirty && <span className="dirty-dot" />}
                      <button
                        className="tab-close-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          closeTab(tab.id);
                        }}
                        title="Close (Ctrl+W)"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="editor-stage">
              {!activeTab ? (
                <div className="welcome-screen">
                  <div className="welcome-logo">VELOX IDE</div>
                  <p className="welcome-subtitle">
                    Fast desktop code editor built with Rust, Tauri, and CodeMirror 6
                  </p>
                  <div className="welcome-actions">
                    <button
                      className="welcome-card"
                      onClick={() => void handleOpenFolder()}
                    >
                      <FolderOpen size={18} />
                      <div>
                        <strong>Open Folder</strong>
                        <span>Ctrl+O</span>
                      </div>
                    </button>
                    <button
                      className="welcome-card"
                      onClick={() => {
                        if (workspacePath) {
                          void refreshWorkspaceIndex();
                          setQuickOpenVisible(true);
                        } else {
                          notify("Open a folder first.");
                        }
                      }}
                    >
                      <Search size={18} />
                      <div>
                        <strong>Quick Open File</strong>
                        <span>Ctrl+P</span>
                      </div>
                    </button>
                    <button
                      className="welcome-card"
                      onClick={() => setTerminalOpen(true)}
                    >
                      <Terminal size={18} />
                      <div>
                        <strong>Integrated Terminal</strong>
                        <span>Ctrl+`</span>
                      </div>
                    </button>
                  </div>
                </div>
              ) : activeTab.kind === "diff" ? (
                <DiffViewer
                  filePath={activeTab.path}
                  staged={Boolean(activeTab.diffStaged)}
                  diff={activeTab.content}
                />
              ) : (
                <CodeEditor
                  tabId={activeTab.id}
                  filePath={activeTab.path}
                  content={activeTab.content}
                  jumpLine={activeTab.jumpLine}
                  onChange={(value) => {
                    setTabs((prev) =>
                      prev.map((t) =>
                        t.id === activeTab.id
                          ? {
                              ...t,
                              content: value,
                              dirty: value !== t.savedContent,
                            }
                          : t
                      )
                    );
                  }}
                  onSave={() => void saveTab(activeTab.id)}
                  onCursorChange={(line, col) => setCursorPos({ line, col })}
                />
              )}
            </div>
          </div>

          {terminalOpen && (
            <div
              className="resizer-horizontal"
              onMouseDown={startTerminalResize}
              role="separator"
            />
          )}

          <TerminalPanel
            visible={terminalOpen}
            height={terminalHeight}
            tabs={terminalTabs}
            activeTabId={activeTerminalId}
            workspacePath={workspacePath}
            onSelectTab={setActiveTerminalId}
            onAddTab={addTerminalTab}
            onCloseTab={closeTerminalTab}
            onMarkExited={(id) =>
              setTerminalTabs((prev) =>
                prev.map((t) => (t.id === id ? { ...t, exited: true } : t))
              )
            }
            onHidePanel={() => setTerminalOpen(false)}
          />
        </main>
      </div>

      <StatusBar
        workspacePath={workspacePath}
        branch={gitStatus?.branch ?? ""}
        isGitRepo={Boolean(gitStatus?.isRepo)}
        cursorLine={cursorPos.line}
        cursorCol={cursorPos.col}
        languageLabel={activeLang}
        statusMessage={statusMessage}
        onToggleTerminal={() => setTerminalOpen((v) => !v)}
        onOpenGit={() => {
          setSidebarView("git");
          setSidebarOpen(true);
          void refreshGit();
        }}
      />

      <QuickOpenModal
        open={quickOpenVisible}
        files={workspaceFiles}
        onClose={() => setQuickOpenVisible(false)}
        onSelect={(p) => void openFileTab(p)}
      />
    </div>
  );
}
export default App;
