import { useEffect, useMemo, useState } from "react";
import {
  FileCode2,
  FolderPlus,
  Search,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { pickWorkspaceFolder } from "../api/tauri";
import type { QuickFileItem } from "../types";
import {
  type JavaGenAction,
  type JavaNewKind,
  type ParsedJavaClassInfo,
} from "../utils/javaEngine";

interface NewJavaProjectModalProps {
  open: boolean;
  defaultParentDir: string;
  onClose: () => void;
  onCreate: (args: {
    parentDir: string;
    projectName: string;
    groupId: string;
    template: "javac" | "maven" | "gradle";
  }) => void;
}

export function NewJavaProjectModal({
  open,
  defaultParentDir,
  onClose,
  onCreate,
}: NewJavaProjectModalProps) {
  const [parentDir, setParentDir] = useState(defaultParentDir);
  const [projectName, setProjectName] = useState("demo-java-app");
  const [groupId, setGroupId] = useState("com.example");
  const [template, setTemplate] = useState<"javac" | "maven" | "gradle">("maven");

  useEffect(() => {
    if (open && defaultParentDir && !parentDir) {
      setParentDir(defaultParentDir);
    }
  }, [open, defaultParentDir, parentDir]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <FolderPlus size={16} color="var(--accent)" />
            <span>New Java Project (IntelliJ IDEA Wizard)</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-modal-body">
          <label className="idea-field">
            <span>Build System</span>
            <div className="idea-kind-row">
              {(
                [
                  ["maven", "Maven (pom.xml + JUnit 5)"],
                  ["gradle", "Gradle (build.gradle + App)"],
                  ["javac", "Pure Java (JDK src/)"],
                ] as const
              ).map(([id, lbl]) => (
                <button
                  key={id}
                  className={`idea-choice-pill ${template === id ? "selected" : ""}`}
                  onClick={() => setTemplate(id)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </label>

          <label className="idea-field">
            <span>Project Name</span>
            <input
              type="text"
              className="setting-text-input"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
            />
          </label>

          <label className="idea-field">
            <span>GroupId / Base Package</span>
            <input
              type="text"
              className="setting-text-input"
              value={groupId}
              onChange={(e) => setGroupId(e.target.value)}
              placeholder="com.example"
            />
          </label>

          <label className="idea-field">
            <span>Parent Location</span>
            <div className="idea-inline-input">
              <input
                type="text"
                className="setting-text-input"
                value={parentDir}
                onChange={(e) => setParentDir(e.target.value)}
                placeholder="C:/Projects"
              />
              <button
                className="secondary-btn"
                onClick={() => {
                  void pickWorkspaceFolder().then((p) => {
                    if (p) setParentDir(p);
                  });
                }}
              >
                Browse...
              </button>
            </div>
          </label>
        </div>

        <div className="idea-modal-footer">
          <button className="secondary-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary-btn"
            disabled={!parentDir.trim() || !projectName.trim()}
            onClick={() =>
              onCreate({
                parentDir: parentDir.trim(),
                projectName: projectName.trim(),
                groupId: groupId.trim() || "com.example",
                template,
              })
            }
          >
            Create &amp; Open
          </button>
        </div>
      </div>
    </div>
  );
}

interface NewJavaClassModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (nameOrFqn: string, kind: JavaNewKind) => void;
}

export function NewJavaClassModal({
  open,
  onClose,
  onCreate,
}: NewJavaClassModalProps) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<JavaNewKind>("class");

  if (!open) return null;

  const kinds: Array<[JavaNewKind, string]> = [
    ["class", "Class"],
    ["interface", "Interface"],
    ["record", "Record"],
    ["enum", "Enum"],
    ["annotation", "@Annotation"],
    ["test", "JUnit 5 Test"],
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <FileCode2 size={16} color="var(--accent)" />
            <span>New Java Class</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-modal-body">
          <label className="idea-field">
            <span>Name (or package.ClassName, e.g. com.example.UserService)</span>
            <input
              type="text"
              className="setting-text-input"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="UserService"
              onKeyDown={(e) => {
                if (e.key === "Enter" && name.trim()) {
                  onCreate(name.trim(), kind);
                  setName("");
                }
              }}
            />
          </label>

          <div className="idea-kind-row">
            {kinds.map(([k, label]) => (
              <button
                key={k}
                className={`idea-choice-pill ${kind === k ? "selected" : ""}`}
                onClick={() => setKind(k)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="idea-modal-footer">
          <button className="secondary-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary-btn"
            disabled={!name.trim()}
            onClick={() => {
              onCreate(name.trim(), kind);
              setName("");
            }}
          >
            Create Class
          </button>
        </div>
      </div>
    </div>
  );
}

interface GenerateJavaModalProps {
  open: boolean;
  classInfo: ParsedJavaClassInfo | null;
  onClose: () => void;
  onGenerate: (action: JavaGenAction, selectedFields: string[]) => void;
}

export function GenerateJavaModal({
  open,
  classInfo,
  onClose,
  onGenerate,
}: GenerateJavaModalProps) {
  const [selected, setSelected] = useState<string[]>([]);

  useEffect(() => {
    if (open && classInfo) {
      setSelected(classInfo.fields.filter((f) => !f.isStatic).map((f) => f.name));
    }
  }, [open, classInfo]);

  if (!open || !classInfo) return null;

  const toggleField = (name: string) => {
    setSelected((prev) =>
      prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]
    );
  };

  const actions: Array<{ id: JavaGenAction; title: string; desc: string }> = [
    { id: "constructor", title: "Constructor", desc: "Generate constructor with selected fields" },
    { id: "getters", title: "Getter", desc: "Generate get...() methods" },
    { id: "setters", title: "Setter", desc: "Generate set...() methods" },
    { id: "getters_setters", title: "Getter and Setter", desc: "Generate both getters and setters" },
    { id: "equals_hashcode", title: "equals() and hashCode()", desc: "Objects.equals / Objects.hash" },
    { id: "tostring", title: "toString()", desc: "Generate readable String representation" },
    { id: "main", title: "main(String[] args)", desc: "Insert public static void main" },
    { id: "test", title: "@Test Method", desc: "Insert JUnit 5 @Test method stub" },
  ];

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <Wand2 size={16} color="var(--accent)" />
            <span>Generate (Alt+Insert) — {classInfo.className}</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-modal-body">
          {classInfo.fields.length > 0 && (
            <div className="idea-field">
              <span>Select Fields</span>
              <div className="idea-fields-box">
                {classInfo.fields.map((f) => (
                  <label key={f.name} className="idea-check-row">
                    <input
                      type="checkbox"
                      checked={selected.includes(f.name)}
                      onChange={() => toggleField(f.name)}
                    />
                    <span>
                      <code>{f.type}</code> {f.name}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="idea-gen-grid">
            {actions.map((act) => (
              <button
                key={act.id}
                className="idea-gen-btn"
                onClick={() => onGenerate(act.id, selected)}
              >
                <strong>{act.title}</strong>
                <small>{act.desc}</small>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

interface SearchEverywhereModalProps {
  open: boolean;
  files: QuickFileItem[];
  actions: Array<{ id: string; label: string; shortcut?: string; run: () => void }>;
  onClose: () => void;
  onOpenFile: (path: string) => void;
}

export function SearchEverywhereModal({
  open,
  files,
  actions,
  onClose,
  onOpenFile,
}: SearchEverywhereModalProps) {
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | "classes" | "files" | "actions">("all");
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIdx(0);
    }
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list: Array<{
      key: string;
      badge: string;
      title: string;
      subtitle: string;
      execute: () => void;
    }> = [];

    if (tab === "all" || tab === "actions") {
      for (const act of actions) {
        if (!q || act.label.toLowerCase().includes(q)) {
          list.push({
            key: `act:${act.id}`,
            badge: "Action",
            title: act.label,
            subtitle: act.shortcut ?? "IDEA Action",
            execute: act.run,
          });
        }
      }
    }

    if (tab === "all" || tab === "classes") {
      for (const f of files) {
        if (!f.name.toLowerCase().endsWith(".java")) continue;
        const clsName = f.name.replace(/\.java$/i, "");
        if (
          !q ||
          clsName.toLowerCase().includes(q) ||
          f.relativePath.toLowerCase().includes(q)
        ) {
          list.push({
            key: `cls:${f.path}`,
            badge: "Class",
            title: clsName,
            subtitle: f.relativePath,
            execute: () => onOpenFile(f.path),
          });
        }
      }
    }

    if (tab === "all" || tab === "files") {
      for (const f of files) {
        if (
          !q ||
          f.name.toLowerCase().includes(q) ||
          f.relativePath.toLowerCase().includes(q)
        ) {
          list.push({
            key: `file:${f.path}`,
            badge: "File",
            title: f.name,
            subtitle: f.relativePath,
            execute: () => onOpenFile(f.path),
          });
        }
      }
    }

    return list.slice(0, 40);
  }, [query, tab, files, actions, onOpenFile]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-search-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-search-tabs">
          {(
            [
              ["all", "All"],
              ["classes", "Classes"],
              ["files", "Files"],
              ["actions", "Actions"],
            ] as const
          ).map(([id, lbl]) => (
            <button
              key={id}
              className={`idea-search-tab ${tab === id ? "active" : ""}`}
              onClick={() => {
                setTab(id);
                setSelectedIdx(0);
              }}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="quick-open-input-row">
          <Search size={15} color="var(--accent)" />
          <input
            type="text"
            autoFocus
            className="quick-open-input"
            placeholder="Search Everywhere (classes, files, run, generate, build)..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "ArrowDown" && results.length > 0) {
                e.preventDefault();
                setSelectedIdx((i) => (i + 1) % results.length);
              }
              if (e.key === "ArrowUp" && results.length > 0) {
                e.preventDefault();
                setSelectedIdx((i) => (i - 1 + results.length) % results.length);
              }
              if (e.key === "Enter" && results[selectedIdx]) {
                results[selectedIdx].execute();
                onClose();
              }
            }}
          />
        </div>

        <div className="quick-open-list">
          {results.length === 0 ? (
            <div className="quick-open-empty">No matching classes, files, or actions.</div>
          ) : (
            results.map((item, idx) => (
              <button
                key={item.key}
                className={`quick-open-item ${idx === selectedIdx ? "selected" : ""}`}
                onClick={() => {
                  item.execute();
                  onClose();
                }}
              >
                <Sparkles size={13} color="var(--accent)" />
                <span className="idea-se-badge">{item.badge}</span>
                <span className="quick-open-name">{item.title}</span>
                <span className="quick-open-path">{item.subtitle}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
