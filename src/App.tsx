import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  BookOpen,
  FolderOpen,
  GitCompare,
  Search,
  Settings,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import { fsApi, gitApi, lspApi, mcpApi, pickWorkspaceFolder } from "./api/tauri";
import { ActivityBar } from "./components/ActivityBar";
import { AiPanel } from "./components/AiPanel";
import { CodeEditor } from "./components/CodeEditor";
import { DiffViewer } from "./components/DiffViewer";
import { FileTree } from "./components/FileTree";
import { GitPanel } from "./components/GitPanel";
import { GuidesView } from "./components/GuidesView";
import { McpPanel } from "./components/McpPanel";
import { OutlinePanel } from "./components/OutlinePanel";
import { QuickOpenModal } from "./components/QuickOpenModal";
import { SearchPanel } from "./components/SearchPanel";
import { SettingsView } from "./components/SettingsView";
import { StatusBar } from "./components/StatusBar";
import { TerminalPanel } from "./components/TerminalPanel";
import {
  applyCustomCssToDocument,
  applyThemeToDocument,
  WALLPAPER_PRESETS,
} from "./themes";
import type {
  BottomPanelMode,
  DocumentSymbolItem,
  EditorTab,
  GitStatusSummary,
  LspDiagnosticItem,
  McpServerSnapshot,
  QuickFileItem,
  SidebarView,
  TerminalTab,
  VeloxSettings,
} from "./types";
import { FileIcon } from "./utils/icons";
import { detectLanguage } from "./utils/language";
import {
  getLspSpecForFile,
  makeServerKey,
  parseLspDiagnosticsParams,
  syncDocumentSave,
} from "./utils/lspClient";
import {
  DEFAULT_SETTINGS,
  loadPersistedSettings,
  persistSettings,
} from "./utils/settingsStore";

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
  const [settings, setSettings] = useState<VeloxSettings>(DEFAULT_SETTINGS);
  const [workspacePath, setWorkspacePath] = useState<string | null>(() => {
    return localStorage.getItem("velox.lastWorkspace");
  });
  const [sidebarView, setSidebarView] = useState<SidebarView>("explorer");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(290);

  const [tabs, setTabs] = useState<EditorTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [activeSymbols, setActiveSymbols] = useState<DocumentSymbolItem[]>([]);

  const [bottomPanelOpen, setBottomPanelOpen] = useState(false);
  const [bottomPanelMode, setBottomPanelMode] =
    useState<BottomPanelMode>("terminal");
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
  const [diagnosticsByFile, setDiagnosticsByFile] = useState<
    Record<string, LspDiagnosticItem[]>
  >({});
  const [connectedMcpServers, setConnectedMcpServers] = useState<
    McpServerSnapshot[]
  >([]);
  const [pendingAiAttachments, setPendingAiAttachments] = useState<
    Array<{ label: string; content: string }>
  >([]);

  const [refreshToken, setRefreshToken] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [wallpaperCssValue, setWallpaperCssValue] = useState<string>("none");

  const toastTimerRef = useRef<number | null>(null);
  const autoSaveTimerRef = useRef<number | null>(null);

  const refreshMcpServers = useCallback(async () => {
    try {
      const list = await mcpApi.listServers();
      setConnectedMcpServers(list);
    } catch {
      setConnectedMcpServers([]);
    }
  }, []);

  useEffect(() => {
    void loadPersistedSettings().then((loaded) => {
      setSettings(loaded);
      applyThemeToDocument(loaded);
      applyCustomCssToDocument(loaded);
    });
    void refreshMcpServers();
  }, [refreshMcpServers]);

  useEffect(() => {
    applyThemeToDocument(settings);
    applyCustomCssToDocument(settings);
  }, [settings]);

  useEffect(() => {
    let cancelled = false;
    const raw = settings.backgroundImage.trim();
    if (!raw) {
      setWallpaperCssValue("none");
      return;
    }
    const preset = WALLPAPER_PRESETS.find((p) => p.id === raw);
    if (preset) {
      setWallpaperCssValue(preset.cssBackground);
      return;
    }
    if (
      raw.startsWith("http://") ||
      raw.startsWith("https://") ||
      raw.startsWith("data:")
    ) {
      setWallpaperCssValue(`url("${raw}")`);
      return;
    }
    void fsApi
      .readImageDataUrl(raw)
      .then((dataUrl) => {
        if (!cancelled) {
          setWallpaperCssValue(`url("${dataUrl}")`);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWallpaperCssValue("none");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [settings.backgroundImage]);

  const updateSettings = useCallback((next: VeloxSettings) => {
    setSettings(next);
    applyThemeToDocument(next);
    applyCustomCssToDocument(next);
    void persistSettings(next);
  }, []);

  const notify = useCallback((msg: string) => {
    setStatusMessage(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
    }, 4000);
  }, []);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    void listen<{
      serverKey: string;
      method: string;
      params: unknown;
    }>("lsp-notification", (event) => {
      if (event.payload.method === "textDocument/publishDiagnostics") {
        const parsed = parseLspDiagnosticsParams(event.payload.params);
        if (parsed) {
          setDiagnosticsByFile((prev) => ({
            ...prev,
            [parsed.path]: parsed.items,
          }));
        }
      }
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      unlisten?.();
    };
  }, []);

  const allProblems = useMemo(
    () => Object.values(diagnosticsByFile).flat(),
    [diagnosticsByFile]
  );
  const errorCount = useMemo(
    () => allProblems.filter((p) => p.severity === "error").length,
    [allProblems]
  );
  const warningCount = useMemo(
    () => allProblems.filter((p) => p.severity === "warning").length,
    [allProblems]
  );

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

  const handleAiModifiedFile = useCallback(
    async (modifiedPath: string) => {
      const normalized = modifiedPath.replace(/\\/g, "/");
      handleWorkspaceChanged();
      const openTab = tabs.find(
        (t) => t.kind === "file" && t.path === normalized
      );
      if (openTab) {
        try {
          const fresh = await fsApi.readFile(normalized);
          setTabs((prev) =>
            prev.map((t) =>
              t.id === openTab.id
                ? { ...t, content: fresh, savedContent: fresh, dirty: false }
                : t
            )
          );
        } catch {
          // Ignore
        }
      }
    },
    [tabs, handleWorkspaceChanged]
  );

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
        setTabs((prev) => prev.filter((t) => t.kind === "settings"));
        setActiveTabId(null);
        setDiagnosticsByFile({});
        setSidebarOpen(true);
        setSidebarView("explorer");
        setRefreshToken((t) => t + 1);
      }
    } catch (err) {
      notify(String(err));
    }
  }, [notify]);

  const openSettingsTab = useCallback(() => {
    const id = "settings:main";
    setTabs((prev) => {
      if (prev.some((t) => t.id === id)) return prev;
      return [
        ...prev,
        {
          id,
          kind: "settings",
          title: "Settings",
          path: "velox://settings",
          content: "",
          savedContent: "",
          dirty: false,
        },
      ];
    });
    setActiveTabId(id);
  }, []);

  const openGuidesTab = useCallback(() => {
    const id = "guides:main";
    setTabs((prev) => {
      if (prev.some((t) => t.id === id)) return prev;
      return [
        ...prev,
        {
          id,
          kind: "guides",
          title: "IDE Guides",
          path: "velox://guides",
          content: "",
          savedContent: "",
          dirty: false,
        },
      ];
    });
    setActiveTabId(id);
  }, []);

  const openFileTab = useCallback(
    async (filePath: string, jumpLine?: number, jumpCol?: number) => {
      const normalized = filePath.replace(/\\/g, "/");
      const existing = tabs.find(
        (t) => t.kind === "file" && t.path === normalized
      );
      if (existing) {
        setActiveTabId(existing.id);
        if (jumpLine) {
          setTabs((prev) =>
            prev.map((t) =>
              t.id === existing.id ? { ...t, jumpLine, jumpCol } : t
            )
          );
        }
        return;
      }

      try {
        const content = await fsApi.readFile(normalized);
        const title = normalized.split("/").pop() || normalized;
        const newTab: EditorTab = {
          id: `file:${normalized}`,
          kind: "file",
          title,
          path: normalized,
          content,
          savedContent: content,
          dirty: false,
          jumpLine,
          jumpCol,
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

        if (workspacePath && settings.lspEnabled) {
          const spec = getLspSpecForFile(target.path);
          if (spec) {
            const key = makeServerKey(spec.serverGroup, workspacePath);
            const active = await lspApi.status().catch(() => []);
            if (active.some((s) => s.serverKey === key)) {
              void syncDocumentSave(key, target.path, target.content);
            }
          }
        }
      } catch (err) {
        notify(String(err));
      }
    },
    [tabs, notify, refreshGit, workspacePath, settings.lspEnabled]
  );

  useEffect(() => {
    if (settings.autoSave !== "afterDelay") return;
    if (!activeTab || activeTab.kind !== "file" || !activeTab.dirty) return;

    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      void saveTab(activeTab.id);
    }, settings.autoSaveDelayMs);

    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [
    settings.autoSave,
    settings.autoSaveDelayMs,
    activeTab?.id,
    activeTab?.content,
    activeTab?.dirty,
    saveTab,
  ]);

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
    setBottomPanelMode("terminal");
    setBottomPanelOpen(true);
  }, []);

  const closeTerminalTab = useCallback(
    (id: string) => {
      setTerminalTabs((prev) => {
        const filtered = prev.filter((t) => t.id !== id);
        if (filtered.length === 0) {
          const replacement = createTerminalTab();
          setActiveTerminalId(replacement.id);
          setBottomPanelOpen(false);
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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "F1") {
        e.preventDefault();
        openGuidesTab();
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const key = e.key.toLowerCase();
      if (key === "," && !e.shiftKey) {
        e.preventDefault();
        openSettingsTab();
      } else if (key === "p" && !e.shiftKey) {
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
        setBottomPanelMode("terminal");
        setBottomPanelOpen((v) => !v);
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
      } else if (e.shiftKey && key === "o") {
        e.preventDefault();
        setSidebarView("outline");
        setSidebarOpen(true);
      } else if (e.shiftKey && key === "a") {
        e.preventDefault();
        setSidebarView("ai");
        setSidebarOpen(true);
      } else if (e.shiftKey && key === "m") {
        e.preventDefault();
        setSidebarView("mcp");
        setSidebarOpen(true);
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
    openSettingsTab,
    openGuidesTab,
    refreshWorkspaceIndex,
    refreshGit,
    notify,
  ]);

  const startSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    const dir = settings.sidebarPosition === "right" ? -1 : 1;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(
        560,
        Math.max(200, startWidth + dir * (ev.clientX - startX))
      );
      setSidebarWidth(next);
    };
    const onUp = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
  };

  const startTerminalResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = terminalHeight;
    const onMove = (ev: MouseEvent) => {
      const next = Math.min(
        540,
        Math.max(120, startHeight + (startY - ev.clientY))
      );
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
      : activeTab?.kind === "settings"
      ? "Settings"
      : activeTab?.kind === "guides"
      ? "Guides"
      : "Plain Text";

  const gitChangesCount = gitStatus?.files.length ?? 0;

  const breadcrumbs =
    activeTab?.kind === "file" && workspacePath
      ? activeTab.path.startsWith(workspacePath + "/")
        ? activeTab.path.slice(workspacePath.length + 1).split("/")
        : activeTab.path.split("/")
      : null;

  const activityBarEl = settings.showActivityBar ? (
    <ActivityBar
      activeView={sidebarView}
      sidebarOpen={sidebarOpen}
      terminalOpen={bottomPanelOpen}
      gitChangesCount={gitChangesCount}
      mcpConnectedCount={connectedMcpServers.length}
      settingsActive={activeTab?.kind === "settings"}
      guidesActive={activeTab?.kind === "guides"}
      onSelectView={handleSelectSidebar}
      onToggleTerminal={() => {
        setBottomPanelMode("terminal");
        setBottomPanelOpen((v) => !v);
      }}
      onOpenFolder={() => void handleOpenFolder()}
      onOpenSettings={openSettingsTab}
      onOpenGuides={openGuidesTab}
    />
  ) : null;

  const sidebarEl = sidebarOpen ? (
    <>
      {settings.sidebarPosition === "right" && (
        <div
          className="resizer-vertical"
          onMouseDown={startSidebarResize}
          role="separator"
        />
      )}
      <aside className="sidebar" style={{ width: `${sidebarWidth}px` }}>
        {sidebarView === "explorer" && (
          <FileTree
            workspacePath={workspacePath}
            activeFilePath={activeTab?.kind === "file" ? activeTab.path : null}
            gitFiles={gitStatus?.files ?? []}
            refreshToken={refreshToken}
            settings={settings}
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
        {sidebarView === "outline" && (
          <OutlinePanel
            activeFileName={activeTab?.kind === "file" ? activeTab.title : null}
            symbols={activeTab?.kind === "file" ? activeSymbols : []}
            onJumpToLine={(line) => {
              if (!activeTab || activeTab.kind !== "file") return;
              setTabs((prev) =>
                prev.map((t) =>
                  t.id === activeTab.id ? { ...t, jumpLine: line } : t
                )
              );
            }}
          />
        )}
        {sidebarView === "ai" && (
          <AiPanel
            workspacePath={workspacePath}
            activeTab={activeTab}
            problems={allProblems}
            settings={settings}
            connectedMcpServers={connectedMcpServers}
            pendingAttachments={pendingAiAttachments}
            onConsumeAttachments={() => setPendingAiAttachments([])}
            onOpenSettings={openSettingsTab}
            onFileModified={(p) => void handleAiModifiedFile(p)}
            onNotify={notify}
          />
        )}
        {sidebarView === "mcp" && (
          <McpPanel
            settings={settings}
            connectedServers={connectedMcpServers}
            onUpdateSettings={updateSettings}
            onRefreshServers={refreshMcpServers}
            onAttachResourceToAi={(label, content) => {
              setPendingAiAttachments((prev) => [...prev, { label, content }]);
              setSidebarView("ai");
              setSidebarOpen(true);
            }}
            onNotify={notify}
          />
        )}
      </aside>
      {settings.sidebarPosition === "left" && (
        <div
          className="resizer-vertical"
          onMouseDown={startSidebarResize}
          role="separator"
        />
      )}
    </>
  ) : null;

  const hasWallpaper = wallpaperCssValue !== "none";

  return (
    <div className={`ide-shell ${hasWallpaper ? "has-wallpaper" : ""}`}>
      {hasWallpaper && (
        <div
          className="ide-wallpaper-layer"
          style={{
            backgroundImage: wallpaperCssValue,
            backgroundSize:
              settings.backgroundImage === "preset:cybergrid"
                ? "48px 48px, 48px 48px, 100% 100%, 100% 100%"
                : settings.backgroundSize,
            backgroundPosition: "center",
            backgroundRepeat:
              settings.backgroundImage === "preset:cybergrid"
                ? "repeat, repeat, no-repeat, no-repeat"
                : "no-repeat",
            filter: `blur(${settings.backgroundBlur}px) brightness(${settings.backgroundBrightness})`,
          }}
        />
      )}
      <div className="ide-main">
        {settings.sidebarPosition === "left" && activityBarEl}
        {settings.sidebarPosition === "left" && sidebarEl}

        <main className="workspace-column">
          <div className="editor-area">
            {tabs.length > 0 && (
              <div className="editor-tabs">
                {tabs.map((tab) => (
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
                    ) : tab.kind === "settings" ? (
                      <Settings size={13} color="var(--accent)" />
                    ) : tab.kind === "guides" ? (
                      <BookOpen size={13} color="var(--accent)" />
                    ) : (
                      <FileIcon
                        name={tab.title}
                        isDir={false}
                        pack={settings.iconPack}
                        size="small"
                      />
                    )}
                    <span className="editor-tab-title">{tab.title}</span>
                    {tab.dirty && <span className="dirty-dot" />}
                    {settings.showTabCloseButtons && (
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
                    )}
                  </div>
                ))}
              </div>
            )}

            {settings.showBreadcrumbs && breadcrumbs && (
              <div className="breadcrumbs-bar">
                {breadcrumbs.map((segment, idx) => (
                  <span key={`${segment}-${idx}`} className="breadcrumb-seg">
                    {idx > 0 && <span className="breadcrumb-sep">/</span>}
                    <span>{segment}</span>
                  </span>
                ))}
              </div>
            )}

            <div className="editor-stage">
              {!activeTab ? (
                <div className="welcome-screen">
                  <div className="welcome-logo">VELOX IDE</div>
                  <p className="welcome-subtitle">
                    Fast, customizable AI-native IDE with LSP, Ghost Text, Agents, and MCP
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
                        setSidebarView("ai");
                        setSidebarOpen(true);
                      }}
                    >
                      <Sparkles size={18} />
                      <div>
                        <strong>AI Agent &amp; MCP</strong>
                        <span>Ctrl+Shift+A</span>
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
                      onClick={() => {
                        setBottomPanelMode("terminal");
                        setBottomPanelOpen(true);
                      }}
                    >
                      <Terminal size={18} />
                      <div>
                        <strong>Integrated Terminal</strong>
                        <span>Ctrl+`</span>
                      </div>
                    </button>
                    <button className="welcome-card" onClick={openSettingsTab}>
                      <Settings size={18} />
                      <div>
                        <strong>Customize IDE</strong>
                        <span>Ctrl+,</span>
                      </div>
                    </button>
                    <button className="welcome-card" onClick={openGuidesTab}>
                      <BookOpen size={18} />
                      <div>
                        <strong>IDE Guides</strong>
                        <span>F1</span>
                      </div>
                    </button>
                  </div>
                </div>
              ) : activeTab.kind === "settings" ? (
                <SettingsView
                  settings={settings}
                  onUpdateSettings={updateSettings}
                  onNotify={notify}
                />
              ) : activeTab.kind === "guides" ? (
                <GuidesView
                  onOpenSettings={openSettingsTab}
                  onOpenAi={() => {
                    setSidebarView("ai");
                    setSidebarOpen(true);
                  }}
                  onOpenMcp={() => {
                    setSidebarView("mcp");
                    setSidebarOpen(true);
                  }}
                  onOpenTerminal={() => {
                    setBottomPanelMode("terminal");
                    setBottomPanelOpen(true);
                  }}
                  onOpenGit={() => {
                    setSidebarView("git");
                    setSidebarOpen(true);
                    void refreshGit();
                  }}
                  onOpenFolder={() => void handleOpenFolder()}
                />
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
                  workspacePath={workspacePath}
                  content={activeTab.content}
                  jumpLine={activeTab.jumpLine}
                  jumpCol={activeTab.jumpCol}
                  settings={settings}
                  diagnostics={diagnosticsByFile[activeTab.path] ?? []}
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
                  onSymbolsChange={setActiveSymbols}
                  onGoToLocation={(p, l, c) => void openFileTab(p, l, c)}
                />
              )}
            </div>
          </div>

          {bottomPanelOpen && (
            <div
              className="resizer-horizontal"
              onMouseDown={startTerminalResize}
              role="separator"
            />
          )}

          <TerminalPanel
            visible={bottomPanelOpen}
            mode={bottomPanelMode}
            height={terminalHeight}
            tabs={terminalTabs}
            activeTabId={activeTerminalId}
            workspacePath={workspacePath}
            settings={settings}
            problems={allProblems}
            onChangeMode={setBottomPanelMode}
            onSelectTab={setActiveTerminalId}
            onAddTab={addTerminalTab}
            onCloseTab={closeTerminalTab}
            onMarkExited={(id) =>
              setTerminalTabs((prev) =>
                prev.map((t) => (t.id === id ? { ...t, exited: true } : t))
              )
            }
            onHidePanel={() => setBottomPanelOpen(false)}
            onOpenProblem={(p, l, c) => void openFileTab(p, l, c)}
          />
        </main>

        {settings.sidebarPosition === "right" && sidebarEl}
        {settings.sidebarPosition === "right" && activityBarEl}
      </div>

      {settings.showStatusBar && (
        <StatusBar
          workspacePath={workspacePath}
          branch={gitStatus?.branch ?? ""}
          isGitRepo={Boolean(gitStatus?.isRepo)}
          cursorLine={cursorPos.line}
          cursorCol={cursorPos.col}
          tabSize={settings.editorTabSize}
          languageLabel={activeLang}
          errorCount={errorCount}
          warningCount={warningCount}
          statusMessage={statusMessage}
          onToggleTerminal={() => {
            setBottomPanelMode("terminal");
            setBottomPanelOpen((v) => !v);
          }}
          onOpenProblems={() => {
            setBottomPanelMode("problems");
            setBottomPanelOpen(true);
          }}
          onOpenGit={() => {
            setSidebarView("git");
            setSidebarOpen(true);
            void refreshGit();
          }}
          onOpenSettings={openSettingsTab}
          onOpenGuides={openGuidesTab}
        />
      )}

      <QuickOpenModal
        open={quickOpenVisible}
        files={workspaceFiles}
        settings={settings}
        onClose={() => setQuickOpenVisible(false)}
        onSelect={(p) => void openFileTab(p)}
      />
    </div>
  );
}
export default App;
