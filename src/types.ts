export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
}

export interface QuickFileItem {
  name: string;
  relativePath: string;
  path: string;
}

export interface SearchMatch {
  path: string;
  relativePath: string;
  lineNumber: number;
  lineText: string;
}

export interface GitFileStatus {
  path: string;
  indexStatus: string;
  worktreeStatus: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
}

export interface GitStatusSummary {
  isRepo: boolean;
  branch: string;
  files: GitFileStatus[];
}

export interface GitDiffResult {
  filePath: string;
  staged: boolean;
  diff: string;
}

export type TabKind = "file" | "diff";

export interface EditorTab {
  id: string;
  kind: TabKind;
  title: string;
  path: string;
  content: string;
  savedContent: string;
  dirty: boolean;
  jumpLine?: number;
  diffStaged?: boolean;
}

export type SidebarView = "explorer" | "search" | "git";

export interface TerminalTab {
  id: string;
  title: string;
  exited: boolean;
}
