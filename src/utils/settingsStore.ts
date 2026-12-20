import { settingsApi } from "../api/tauri";
import type { VeloxSettings } from "../types";

const LOCAL_STORAGE_KEY = "velox.settings.v1";

export const DEFAULT_SETTINGS: VeloxSettings = {
  theme: "velox-midnight",
  accentColor: "#3b82f6",
  uiDensity: "comfortable",
  uiBorderRadius: 6,
  uiFontSize: 13,

  sidebarPosition: "left",
  showActivityBar: true,
  showStatusBar: true,
  showBreadcrumbs: true,
  showTabCloseButtons: true,

  iconPack: "velox-color",
  iconSize: "medium",
  folderArrowStyle: "chevron",

  editorFontFamily:
    "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
  editorFontSize: 13.5,
  editorLineHeight: 1.6,
  editorTabSize: 2,
  editorWordWrap: false,
  editorFontLigatures: true,
  editorLineNumbers: true,
  editorHighlightActiveLine: true,
  editorAutocomplete: true,
  autoSave: "off",
  autoSaveDelayMs: 1200,

  terminalShell: "auto",
  terminalFontFamily:
    "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
  terminalFontSize: 13,
  terminalLineHeight: 1.35,
  terminalCursorStyle: "block",
  terminalCursorBlink: true,
  terminalScrollback: 3000,
  terminalTheme: "sync",

  lspEnabled: true,
  lspShowDiagnostics: true,
  lspServers: {
    typescript: {
      command: "typescript-language-server",
      args: ["--stdio"],
      enabled: true,
    },
    rust: {
      command: "rust-analyzer",
      args: [],
      enabled: true,
    },
    python: {
      command: "pyright-langserver",
      args: ["--stdio"],
      enabled: true,
    },
    go: {
      command: "gopls",
      args: [],
      enabled: true,
    },
    cpp: {
      command: "clangd",
      args: [],
      enabled: true,
    },
  },
};

export function mergeSettings(
  partial: Partial<VeloxSettings> | null | undefined
): VeloxSettings {
  if (!partial) return { ...DEFAULT_SETTINGS };
  return {
    ...DEFAULT_SETTINGS,
    ...partial,
    lspServers: {
      ...DEFAULT_SETTINGS.lspServers,
      ...(partial.lspServers ?? {}),
    },
  };
}

export async function loadPersistedSettings(): Promise<VeloxSettings> {
  try {
    const fileJson = await settingsApi.loadJson();
    if (fileJson) {
      const parsed = JSON.parse(fileJson) as Partial<VeloxSettings>;
      const merged = mergeSettings(parsed);
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(merged));
      return merged;
    }
  } catch {
    // Fallback to localStorage if file read fails
  }

  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      return mergeSettings(JSON.parse(raw) as Partial<VeloxSettings>);
    }
  } catch {
    // Ignore parse error
  }

  return { ...DEFAULT_SETTINGS };
}

export async function persistSettings(settings: VeloxSettings): Promise<void> {
  const json = JSON.stringify(settings, null, 2);
  localStorage.setItem(LOCAL_STORAGE_KEY, json);
  try {
    await settingsApi.saveJson(json);
  } catch {
    // Ignore file write errors when running in browser preview
  }
}
