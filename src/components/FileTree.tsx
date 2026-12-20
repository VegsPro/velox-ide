import { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  FilePlus,
  FolderPlus,
  Minus,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { fsApi } from "../api/tauri";
import type { FileEntry, GitFileStatus, VeloxSettings } from "../types";
import { FileIcon } from "../utils/icons";

interface FileTreeProps {
  workspacePath: string | null;
  activeFilePath: string | null;
  gitFiles: GitFileStatus[];
  refreshToken: number;
  settings: VeloxSettings;
  onOpenFile: (path: string) => void;
  onOpenFolder: () => void;
  onNotify: (msg: string) => void;
  onWorkspaceChanged: () => void;
}

interface TreeNodeProps {
  entry: FileEntry;
  depth: number;
  workspacePath: string;
  activeFilePath: string | null;
  gitMap: Map<string, GitFileStatus>;
  refreshToken: number;
  settings: VeloxSettings;
  onOpenFile: (path: string) => void;
  onNotify: (msg: string) => void;
  onChanged: () => void;
}

function TreeNode({
  entry,
  depth,
  workspacePath,
  activeFilePath,
  gitMap,
  refreshToken,
  settings,
  onOpenFile,
  onNotify,
  onChanged,
}: TreeNodeProps) {
  const [expanded, setExpanded] = useState(false);
  const [children, setChildren] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const loadChildren = useCallback(async () => {
    setLoading(true);
    try {
      const items = await fsApi.listDirectory(entry.path);
      setChildren(items);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setLoading(false);
    }
  }, [entry.path, onNotify]);

  useEffect(() => {
    if (entry.isDir && expanded) {
      void loadChildren();
    }
  }, [entry.isDir, expanded, refreshToken, loadChildren]);

  const toggle = async () => {
    if (!entry.isDir) {
      onOpenFile(entry.path);
      return;
    }
    const next = !expanded;
    setExpanded(next);
    if (next && children.length === 0) {
      await loadChildren();
    }
  };

  const relPath = entry.path.startsWith(workspacePath + "/")
    ? entry.path.slice(workspacePath.length + 1)
    : entry.name;
  const gitInfo = gitMap.get(relPath);
  const isActive = activeFilePath === entry.path;

  const handleCreateInside = async (isDir: boolean, e: React.MouseEvent) => {
    e.stopPropagation();
    const label = isDir ? "New folder name:" : "New file name:";
    const name = window.prompt(label);
    if (!name || !name.trim()) return;
    const target = `${entry.path}/${name.trim()}`;
    try {
      if (isDir) {
        await fsApi.createDirectory(target);
      } else {
        await fsApi.createFile(target);
        onOpenFile(target);
      }
      setExpanded(true);
      await loadChildren();
      onChanged();
    } catch (err) {
      onNotify(String(err));
    }
  };

  const handleRename = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextName = window.prompt("Rename to:", entry.name);
    if (!nextName || !nextName.trim() || nextName.trim() === entry.name) return;
    const parent = entry.path.slice(0, entry.path.lastIndexOf("/"));
    const target = `${parent}/${nextName.trim()}`;
    try {
      await fsApi.renameEntry(entry.path, target);
      onChanged();
    } catch (err) {
      onNotify(String(err));
    }
  };

  const handleDelete = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const confirmed = window.confirm(`Delete "${entry.name}"?`);
    if (!confirmed) return;
    try {
      await fsApi.deleteEntry(entry.path);
      onChanged();
    } catch (err) {
      onNotify(String(err));
    }
  };

  const statusTag = gitInfo
    ? gitInfo.untracked
      ? "U"
      : gitInfo.worktreeStatus !== " "
      ? gitInfo.worktreeStatus
      : gitInfo.indexStatus
    : "";

  const statusClass = gitInfo
    ? gitInfo.untracked
      ? "git-untracked"
      : gitInfo.worktreeStatus === "D" || gitInfo.indexStatus === "D"
      ? "git-deleted"
      : "git-modified"
    : "";

  const renderArrow = () => {
    if (!entry.isDir || settings.folderArrowStyle === "none") return null;
    if (settings.folderArrowStyle === "plusminus") {
      return expanded ? <Minus size={11} /> : <Plus size={11} />;
    }
    return expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />;
  };

  return (
    <div>
      <div
        className={`tree-row ${isActive ? "active" : ""}`}
        style={{ paddingLeft: `${8 + depth * 14}px` }}
        onClick={toggle}
      >
        {settings.folderArrowStyle !== "none" && (
          <span className="tree-chevron">{renderArrow()}</span>
        )}

        {settings.iconPack !== "minimal-text" && (
          <span className="tree-icon">
            <FileIcon
              name={entry.name}
              isDir={entry.isDir}
              expanded={expanded}
              pack={settings.iconPack}
              size={settings.iconSize}
            />
          </span>
        )}

        <span className={`tree-name ${statusClass}`}>{entry.name}</span>

        {statusTag && (
          <span className={`tree-git-badge ${statusClass}`}>{statusTag}</span>
        )}

        <div className="tree-row-actions">
          {entry.isDir && (
            <>
              <button
                className="icon-mini-btn"
                title="New File"
                onClick={(e) => handleCreateInside(false, e)}
              >
                <FilePlus size={12} />
              </button>
              <button
                className="icon-mini-btn"
                title="New Folder"
                onClick={(e) => handleCreateInside(true, e)}
              >
                <FolderPlus size={12} />
              </button>
            </>
          )}
          <button className="icon-mini-btn" title="Rename" onClick={handleRename}>
            <Pencil size={12} />
          </button>
          <button className="icon-mini-btn" title="Delete" onClick={handleDelete}>
            <Trash2 size={12} />
          </button>
        </div>
      </div>

      {entry.isDir && expanded && (
        <div>
          {loading && children.length === 0 ? (
            <div
              className="tree-loading"
              style={{ paddingLeft: `${26 + depth * 14}px` }}
            >
              Loading...
            </div>
          ) : (
            children.map((child) => (
              <TreeNode
                key={child.path}
                entry={child}
                depth={depth + 1}
                workspacePath={workspacePath}
                activeFilePath={activeFilePath}
                gitMap={gitMap}
                refreshToken={refreshToken}
                settings={settings}
                onOpenFile={onOpenFile}
                onNotify={onNotify}
                onChanged={onChanged}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function FileTree({
  workspacePath,
  activeFilePath,
  gitFiles,
  refreshToken,
  settings,
  onOpenFile,
  onOpenFolder,
  onNotify,
  onWorkspaceChanged,
}: FileTreeProps) {
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);

  const loadRoot = useCallback(async () => {
    if (!workspacePath) {
      setEntries([]);
      return;
    }
    setLoading(true);
    try {
      const items = await fsApi.listDirectory(workspacePath);
      setEntries(items);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setLoading(false);
    }
  }, [workspacePath, onNotify]);

  useEffect(() => {
    void loadRoot();
  }, [loadRoot, refreshToken]);

  const gitMap = new Map<string, GitFileStatus>();
  for (const f of gitFiles) {
    gitMap.set(f.path, f);
  }

  const folderTitle = workspacePath
    ? workspacePath.split("/").pop() || workspacePath
    : "No Folder Open";

  const createRootItem = async (isDir: boolean) => {
    if (!workspacePath) return;
    const name = window.prompt(isDir ? "New folder name:" : "New file name:");
    if (!name || !name.trim()) return;
    const target = `${workspacePath}/${name.trim()}`;
    try {
      if (isDir) {
        await fsApi.createDirectory(target);
      } else {
        await fsApi.createFile(target);
        onOpenFile(target);
      }
      onWorkspaceChanged();
    } catch (err) {
      onNotify(String(err));
    }
  };

  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title" title={workspacePath ?? ""}>
          EXPLORER · {folderTitle}
        </span>
        {workspacePath && (
          <div className="sidebar-actions">
            <button
              className="icon-btn"
              title="New File"
              onClick={() => createRootItem(false)}
            >
              <FilePlus size={14} />
            </button>
            <button
              className="icon-btn"
              title="New Folder"
              onClick={() => createRootItem(true)}
            >
              <FolderPlus size={14} />
            </button>
            <button
              className="icon-btn"
              title="Refresh Explorer"
              onClick={onWorkspaceChanged}
            >
              <RefreshCw size={14} />
            </button>
          </div>
        )}
      </div>

      {!workspacePath ? (
        <div className="empty-sidebar">
          <p>
            Open a project folder to browse files, edit code, run terminal, and track Git changes.
          </p>
          <button className="primary-btn" onClick={onOpenFolder}>
            Open Folder
          </button>
        </div>
      ) : (
        <div className="tree-scroll">
          {loading && entries.length === 0 ? (
            <div className="tree-loading">Loading workspace...</div>
          ) : (
            entries.map((entry) => (
              <TreeNode
                key={entry.path}
                entry={entry}
                depth={0}
                workspacePath={workspacePath}
                activeFilePath={activeFilePath}
                gitMap={gitMap}
                refreshToken={refreshToken}
                settings={settings}
                onOpenFile={onOpenFile}
                onNotify={onNotify}
                onChanged={onWorkspaceChanged}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}
