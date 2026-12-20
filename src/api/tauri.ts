import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type {
  FileEntry,
  GitDiffResult,
  GitStatusSummary,
  LspServerInfo,
  QuickFileItem,
  SearchMatch,
} from "../types";

export async function pickWorkspaceFolder(): Promise<string | null> {
  const selected = await open({
    directory: true,
    multiple: false,
    title: "Open Project Folder",
  });
  if (typeof selected === "string") {
    return selected.replace(/\\/g, "/");
  }
  return null;
}

export const fsApi = {
  listDirectory: (dirPath: string) =>
    invoke<FileEntry[]>("list_directory", { dirPath }),
  readFile: (filePath: string) =>
    invoke<string>("read_file_content", { filePath }),
  writeFile: (filePath: string, content: string) =>
    invoke<void>("write_file_content", { filePath, content }),
  createFile: (filePath: string) =>
    invoke<void>("create_file", { filePath }),
  createDirectory: (dirPath: string) =>
    invoke<void>("create_directory", { dirPath }),
  renameEntry: (oldPath: string, newPath: string) =>
    invoke<void>("rename_entry", { oldPath, newPath }),
  deleteEntry: (targetPath: string) =>
    invoke<void>("delete_entry", { targetPath }),
  listWorkspaceFiles: (rootPath: string, limit?: number) =>
    invoke<QuickFileItem[]>("list_workspace_files", { rootPath, limit }),
  searchInWorkspace: (
    rootPath: string,
    query: string,
    caseSensitive: boolean,
    maxResults?: number
  ) =>
    invoke<SearchMatch[]>("search_in_workspace", {
      rootPath,
      query,
      caseSensitive,
      maxResults,
    }),
};

export const ptyApi = {
  spawn: (
    id: string,
    cwd: string | null,
    cols: number,
    rows: number,
    shellOverride?: string
  ) =>
    invoke<void>("pty_spawn", {
      id,
      cwd,
      cols,
      rows,
      shellOverride: shellOverride ?? null,
    }),
  write: (id: string, data: string) =>
    invoke<void>("pty_write", { id, data }),
  resize: (id: string, cols: number, rows: number) =>
    invoke<void>("pty_resize", { id, cols, rows }),
  kill: (id: string) => invoke<void>("pty_kill", { id }),
};

export const gitApi = {
  status: (rootPath: string) =>
    invoke<GitStatusSummary>("git_status", { rootPath }),
  diff: (rootPath: string, filePath: string, staged: boolean) =>
    invoke<GitDiffResult>("git_diff", { rootPath, filePath, staged }),
  stage: (rootPath: string, filePath: string) =>
    invoke<void>("git_stage", { rootPath, filePath }),
  unstage: (rootPath: string, filePath: string) =>
    invoke<void>("git_unstage", { rootPath, filePath }),
  stageAll: (rootPath: string) =>
    invoke<void>("git_stage_all", { rootPath }),
  discard: (rootPath: string, filePath: string, untracked: boolean) =>
    invoke<void>("git_discard", { rootPath, filePath, untracked }),
  commit: (rootPath: string, message: string) =>
    invoke<string>("git_commit", { rootPath, message }),
};

export const lspApi = {
  start: (
    serverKey: string,
    rootPath: string,
    rootUri: string,
    command: string,
    args: string[]
  ) =>
    invoke<unknown>("lsp_start", {
      serverKey,
      rootPath,
      rootUri,
      command,
      args,
    }),
  stop: (serverKey: string) => invoke<void>("lsp_stop", { serverKey }),
  status: () => invoke<LspServerInfo[]>("lsp_status"),
  notify: (serverKey: string, method: string, params: unknown) =>
    invoke<void>("lsp_notify", { serverKey, method, params }),
  request: <T = unknown>(
    serverKey: string,
    method: string,
    params: unknown,
    timeoutMs?: number
  ) =>
    invoke<T>("lsp_request", {
      serverKey,
      method,
      params,
      timeoutMs,
    }),
};

export const settingsApi = {
  getPath: () => invoke<string>("get_settings_path"),
  loadJson: () => invoke<string | null>("load_settings_json"),
  saveJson: (json: string) => invoke<void>("save_settings_json", { json }),
};
