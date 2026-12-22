import { useEffect, useState } from "react";
import { FileCode2, FolderPlus, Wand2, X } from "lucide-react";
import { pickWorkspaceFolder } from "../api/tauri";
import type { ParsedPythonInfo, PythonGenAction, PythonNewKind } from "../utils/pythonEngine";

interface NewPythonProjectModalProps {
  open: boolean;
  defaultParentDir: string;
  onClose: () => void;
  onCreate: (args: {
    parentDir: string;
    projectName: string;
    template: "pure" | "pytest" | "fastapi" | "flask";
    createVenv: boolean;
  }) => void;
}

export function NewPythonProjectModal({
  open,
  defaultParentDir,
  onClose,
  onCreate,
}: NewPythonProjectModalProps) {
  const [parentDir, setParentDir] = useState(defaultParentDir);
  const [projectName, setProjectName] = useState("velox_python_app");
  const [template, setTemplate] = useState<"pure" | "pytest" | "fastapi" | "flask">("pure");
  const [createVenv, setCreateVenv] = useState(true);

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
            <FolderPlus size={16} color="#22c55e" />
            <span>New Python Project (PyCharm Wizard)</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-modal-body">
          <label className="idea-field">
            <span>Project Template</span>
            <div className="idea-kind-row">
              {(
                [
                  ["pure", "Pure Python (main.py + tests)"],
                  ["pytest", "Package (pyproject.toml + src/ + pytest)"],
                  ["fastapi", "FastAPI (uvicorn REST API)"],
                  ["flask", "Flask Web App (templates + pytest)"],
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
            <span>Location (Parent Directory)</span>
            <div className="idea-dir-row">
              <input
                type="text"
                className="setting-text-input"
                placeholder="Choose parent directory..."
                value={parentDir}
                onChange={(e) => setParentDir(e.target.value)}
              />
              <button
                className="secondary-btn"
                onClick={() => {
                  void pickWorkspaceFolder().then((picked) => {
                    if (picked) setParentDir(picked);
                  });
                }}
              >
                Browse...
              </button>
            </div>
          </label>

          <label className="inline-check" style={{ marginTop: 4 }}>
            <input
              type="checkbox"
              checked={createVenv}
              onChange={(e) => setCreateVenv(e.target.checked)}
            />
            <span>Create isolated Virtual Environment (.venv)</span>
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
                template,
                createVenv,
              })
            }
          >
            Create Python Project
          </button>
        </div>
      </div>
    </div>
  );
}

interface NewPythonFileModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (args: { kind: PythonNewKind; name: string }) => void;
}

export function NewPythonFileModal({
  open,
  onClose,
  onCreate,
}: NewPythonFileModalProps) {
  const [kind, setKind] = useState<PythonNewKind>("script");
  const [name, setName] = useState("");

  useEffect(() => {
    if (open) setName("");
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <FileCode2 size={16} color="#22c55e" />
            <span>New Python File / Module</span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-modal-body">
          <label className="idea-field">
            <span>Kind</span>
            <div className="idea-kind-row">
              {(
                [
                  ["script", "Python Script"],
                  ["class", "Python Class"],
                  ["dataclass", "@dataclass"],
                  ["pytest", "Pytest Test"],
                  ["fastapi_router", "FastAPI Router"],
                  ["init", "__init__.py"],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  className={`idea-choice-pill ${kind === k ? "selected" : ""}`}
                  onClick={() => setKind(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </label>

          {kind !== "init" && (
            <label className="idea-field">
              <span>File / Symbol Name</span>
              <input
                type="text"
                autoFocus
                className="setting-text-input"
                placeholder="e.g. user_service or test_auth"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && name.trim()) {
                    onCreate({ kind, name: name.trim() });
                  }
                }}
              />
            </label>
          )}
        </div>

        <div className="idea-modal-footer">
          <button className="secondary-btn" onClick={onClose}>
            Cancel
          </button>
          <button
            className="primary-btn"
            disabled={kind !== "init" && !name.trim()}
            onClick={() =>
              onCreate({
                kind,
                name: kind === "init" ? "__init__" : name.trim(),
              })
            }
          >
            Create File
          </button>
        </div>
      </div>
    </div>
  );
}

interface PythonGenerateModalProps {
  open: boolean;
  parsed: ParsedPythonInfo | null;
  onClose: () => void;
  onGenerate: (action: PythonGenAction) => void;
}

const PY_GEN_ACTIONS: Array<{
  id: PythonGenAction;
  title: string;
  desc: string;
}> = [
  { id: "dataclass", title: "@dataclass(slots=True)", desc: "Generate typed dataclass boilerplate" },
  { id: "init", title: "__init__(self, ...)", desc: "Generate typed constructor from class fields" },
  { id: "repr", title: "__repr__ & __eq__", desc: "Generate debug string & equality dunder methods" },
  { id: "property", title: "@property + setter", desc: "Generate getter and setter property methods" },
  { id: "pytest", title: "Pytest Unit Test", desc: "Generate Arrange-Act-Assert test_ function" },
  { id: "main", title: "if __name__ == '__main__':", desc: "Insert standard Python entrypoint block" },
  { id: "docstring", title: "Google Docstring", desc: "Insert Args / Returns docstring block" },
  { id: "try_except", title: "try / except Exception", desc: "Structured exception handling wrapper" },
];

export function PythonGenerateModal({
  open,
  parsed,
  onClose,
  onGenerate,
}: PythonGenerateModalProps) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="idea-modal" onClick={(e) => e.stopPropagation()}>
        <div className="idea-modal-header">
          <div className="idea-modal-title">
            <Wand2 size={16} color="#22c55e" />
            <span>
              PyCharm Generate (Alt+Insert)
              {parsed?.className ? ` — ${parsed.className}` : ""}
            </span>
          </div>
          <button className="icon-btn" onClick={onClose}>
            <X size={15} />
          </button>
        </div>

        <div className="idea-gen-list">
          {PY_GEN_ACTIONS.map((item) => (
            <button
              key={item.id}
              className="idea-gen-item"
              onClick={() => onGenerate(item.id)}
            >
              <strong>{item.title}</strong>
              <span>{item.desc}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
