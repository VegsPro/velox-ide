import type { LspDiagnosticItem } from "../types";

export type PythonGenAction =
  | "dataclass"
  | "init"
  | "repr"
  | "property"
  | "pytest"
  | "main"
  | "try_except"
  | "docstring";

export type PythonNewKind =
  | "script"
  | "class"
  | "dataclass"
  | "pytest"
  | "fastapi_router"
  | "init";

export interface ParsedPythonField {
  name: string;
  typeHint: string;
}

export interface ParsedPythonInfo {
  className: string | null;
  fields: ParsedPythonField[];
  firstFuncName: string | null;
  firstFuncParams: string[];
  hasMainBlock: boolean;
}

const PYTHON_STDLIB_MODULES = new Set([
  "abc", "argparse", "asyncio", "base64", "collections", "concurrent",
  "contextlib", "copy", "csv", "ctypes", "dataclasses", "datetime",
  "decimal", "enum", "functools", "glob", "hashlib", "heapq", "http",
  "importlib", "inspect", "io", "itertools", "json", "logging", "math",
  "multiprocessing", "operator", "os", "pathlib", "pickle", "platform",
  "pprint", "random", "re", "shutil", "signal", "socket", "sqlite3",
  "statistics", "string", "subprocess", "sys", "tempfile", "threading",
  "time", "timeit", "traceback", "typing", "unittest", "urllib", "uuid",
  "warnings", "weakref", "xml", "zipfile",
]);

export function parsePythonFile(source: string): ParsedPythonInfo {
  let className: string | null = null;
  let classIndent = 0;
  const fields: ParsedPythonField[] = [];
  let firstFuncName: string | null = null;
  let firstFuncParams: string[] = [];
  let hasMainBlock = false;

  const lines = source.split(/\r?\n/);
  for (const raw of lines) {
    const t = raw.trim();
    if (!t || t.startsWith("#")) continue;

    if (t.startsWith("if __name__") && t.includes("__main__")) {
      hasMainBlock = true;
    }

    const clsMatch = /^(\s*)class\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(raw);
    if (clsMatch && !className) {
      classIndent = clsMatch[1].length;
      className = clsMatch[2];
      continue;
    }

    if (className) {
      const curIndent = raw.length - raw.trimStart().length;
      if (curIndent > classIndent) {
        const ann = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([^=]+?)(?:\s*=.*)?$/.exec(t);
        if (ann && !t.startsWith("self.") && !t.startsWith("def ")) {
          fields.push({ name: ann[1], typeHint: ann[2].trim() });
        }
        const selfAssign = /^self\.([A-Za-z_][A-Za-z0-9_]*)\s*(?::\s*([^=]+))?\s*=/.exec(t);
        if (selfAssign && !fields.some((f) => f.name === selfAssign[1])) {
          fields.push({
            name: selfAssign[1],
            typeHint: selfAssign[2]?.trim() || "Any",
          });
        }
      } else if (!t.startsWith("@")) {
        // Left class scope if top-level non-decorator statement
      }
    }

    const fnMatch = /^(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/.exec(t);
    if (fnMatch && !firstFuncName) {
      firstFuncName = fnMatch[1];
      firstFuncParams = fnMatch[2]
        .split(",")
        .map((p) => p.trim().split(":")[0].split("=")[0].trim())
        .filter((p) => p && p !== "self" && p !== "cls");
    }
  }

  return {
    className,
    fields,
    firstFuncName,
    firstFuncParams,
    hasMainBlock,
  };
}

export function generatePythonCode(
  action: PythonGenAction,
  parsed: ParsedPythonInfo
): string {
  const cls = parsed.className || "ServiceConfig";
  const fields =
    parsed.fields.length > 0
      ? parsed.fields
      : [
          { name: "name", typeHint: "str" },
          { name: "enabled", typeHint: "bool" },
        ];

  switch (action) {
    case "dataclass":
      return `\nfrom dataclasses import dataclass\n\n\n@dataclass(slots=True)\nclass ${cls}:\n    name: str\n    value: int = 0\n`;

    case "init": {
      const params = fields.map((f) => `${f.name}: ${f.typeHint}`).join(", ");
      const assigns = fields.map((f) => `        self.${f.name} = ${f.name}`).join("\n");
      return `    def __init__(self, ${params}) -> None:\n${assigns}\n`;
    }

    case "repr": {
      const parts = fields.map((f) => `${f.name}={self.${f.name}!r}`).join(", ");
      const eqChecks = fields.map((f) => `self.${f.name} == other.${f.name}`).join(" and ");
      return `    def __repr__(self) -> str:\n        return f"${cls}(${parts})"\n\n    def __eq__(self, other: object) -> bool:\n        if not isinstance(other, ${cls}):\n            return NotImplemented\n        return ${eqChecks}\n`;
    }

    case "property": {
      const field = fields[0];
      return `    @property\n    def ${field.name}(self) -> ${field.typeHint}:\n        return self._${field.name}\n\n    @${field.name}.setter\n    def ${field.name}(self, value: ${field.typeHint}) -> None:\n        self._${field.name} = value\n`;
    }

    case "pytest": {
      const fn = parsed.firstFuncName && parsed.firstFuncName !== "main"
        ? parsed.firstFuncName
        : "behavior";
      return `\ndef test_${fn}() -> None:\n    # Arrange\n    expected = True\n\n    # Act\n    actual = True\n\n    # Assert\n    assert actual == expected\n`;
    }

    case "main":
      return `\n\ndef main() -> None:\n    print("Running ${cls}...")\n\n\nif __name__ == "__main__":\n    main()\n`;

    case "try_except":
      return `try:\n    pass\nexcept Exception as exc:\n    raise RuntimeError(f"Operation failed: {exc}") from exc\n`;

    case "docstring": {
      const params = parsed.firstFuncParams.length > 0 ? parsed.firstFuncParams : ["item"];
      const argsDoc = params.map((p) => `        ${p}: Description of ${p}.`).join("\n");
      return `    """Short summary of function.\n\n    Args:\n${argsDoc}\n\n    Returns:\n        Result description.\n    """\n`;
    }
  }
}

export function organizePythonImports(source: string): {
  updated: string;
  removedCount: number;
} {
  const lines = source.split(/\r?\n/);
  const stdlib: string[] = [];
  const thirdParty: string[] = [];
  const local: string[] = [];
  const seen = new Set<string>();
  const bodyLines: string[] = [];
  let inTopBlock = true;
  let totalImports = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    const isImp =
      inTopBlock &&
      (trimmed.startsWith("import ") || trimmed.startsWith("from "));

    if (isImp) {
      totalImports++;
      const normalized = trimmed.replace(/\s+/g, " ");
      if (!seen.has(normalized)) {
        seen.add(normalized);
        const modMatch = /^(?:from\s+(\.?[A-Za-z0-9_]+)|import\s+([A-Za-z0-9_]+))/.exec(
          normalized
        );
        const rootMod = (modMatch?.[1] || modMatch?.[2] || "").split(".")[0];
        if (rootMod.startsWith(".")) {
          local.push(normalized);
        } else if (PYTHON_STDLIB_MODULES.has(rootMod)) {
          stdlib.push(normalized);
        } else {
          thirdParty.push(normalized);
        }
      }
      continue;
    }

    if (inTopBlock && trimmed === "" && totalImports > 0) {
      continue;
    }
    if (trimmed !== "" && !trimmed.startsWith("#") && !trimmed.startsWith('"""')) {
      inTopBlock = false;
    }
    bodyLines.push(line);
  }

  if (totalImports === 0) {
    return { updated: source, removedCount: 0 };
  }

  const sortGroup = (arr: string[]) =>
    arr.sort((a, b) => {
      const aFrom = a.startsWith("from ");
      const bFrom = b.startsWith("from ");
      if (aFrom !== bFrom) return aFrom ? 1 : -1;
      return a.localeCompare(b);
    });

  const groups: string[] = [];
  if (stdlib.length > 0) groups.push(sortGroup(stdlib).join("\n"));
  if (thirdParty.length > 0) groups.push(sortGroup(thirdParty).join("\n"));
  if (local.length > 0) groups.push(sortGroup(local).join("\n"));

  while (bodyLines.length > 0 && bodyLines[0].trim() === "") {
    bodyLines.shift();
  }

  const header = groups.join("\n\n");
  const updated =
    bodyLines.length > 0 ? `${header}\n\n\n${bodyLines.join("\n")}` : `${header}\n`;
  return {
    updated,
    removedCount: Math.max(0, totalImports - seen.size),
  };
}

export function formatPythonSource(source: string): string {
  const rawLines = source.split(/\r?\n/);
  const cleaned: string[] = [];
  let blankStreak = 0;

  for (const raw of rawLines) {
    // Expand leading tabs to 4 spaces (PEP 8)
    const leadingTabs = /^(\t+)/.exec(raw);
    const expanded = leadingTabs
      ? "    ".repeat(leadingTabs[1].length) + raw.slice(leadingTabs[1].length)
      : raw;
    const line = expanded.replace(/[ \t]+$/g, "");
    const t = line.trim();

    if (t === "") {
      blankStreak++;
      if (blankStreak <= 2) {
        cleaned.push("");
      }
      continue;
    }

    if ((t.startsWith("def ") || t.startsWith("async def ") || t.startsWith("class ")) && !raw.startsWith(" ")) {
      while (cleaned.length > 0 && blankStreak < 2) {
        cleaned.push("");
        blankStreak++;
      }
    }

    blankStreak = 0;
    cleaned.push(line);
  }

  return cleaned.join("\n").replace(/\n{3,}$/, "\n") + (cleaned.length ? "\n" : "");
}

export function buildPythonFileTemplate(kind: PythonNewKind, rawName: string): {
  fileName: string;
  content: string;
} {
  const clean = rawName.trim().replace(/\.py$/i, "") || "module_name";
  const snake = clean
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9_]+/g, "_")
    .toLowerCase();
  const pascal = clean
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join("") || "NewService";

  switch (kind) {
    case "init":
      return {
        fileName: "__init__.py",
        content: `"""Package initialization for ${snake}."""\n\n__all__: list[str] = []\n`,
      };
    case "dataclass":
      return {
        fileName: `${snake}.py`,
        content: `from dataclasses import dataclass, field\n\n\n@dataclass(slots=True)\nclass ${pascal}:\n    id: str\n    tags: list[str] = field(default_factory=list)\n`,
      };
    case "class":
      return {
        fileName: `${snake}.py`,
        content: `class ${pascal}:\n    def __init__(self, name: str) -> None:\n        self.name = name\n\n    def __repr__(self) -> str:\n        return f"${pascal}(name={self.name!r})"\n`,
      };
    case "pytest": {
      const testFile = snake.startsWith("test_") ? `${snake}.py` : `test_${snake}.py`;
      return {
        fileName: testFile,
        content: `import pytest\n\n\n@pytest.mark.parametrize(\n    ("value", "expected"),\n    [\n        (1, 2),\n        (2, 3),\n    ],\n)\ndef test_${snake.replace(/^test_/, "")}(value: int, expected: int) -> None:\n    assert value + 1 == expected\n`,
      };
    }
    case "fastapi_router":
      return {
        fileName: `${snake}.py`,
        content: `from fastapi import APIRouter\n\nrouter = APIRouter(prefix="/${snake}", tags=["${snake}"])\n\n\n@router.get("/")\nasync def list_items() -> dict[str, list[str]]:\n    return {"items": []}\n`,
      };
    default:
      return {
        fileName: `${snake}.py`,
        content: `def main() -> None:\n    print("Hello from ${snake}.py")\n\n\nif __name__ == "__main__":\n    main()\n`,
      };
  }
}

export function computePythonStaticInspections(
  filePath: string,
  source: string
): LspDiagnosticItem[] {
  const diags: LspDiagnosticItem[] = [];
  const lines = source.split(/\r?\n/);

  lines.forEach((line, idx) => {
    const ln = idx + 1;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return;

    if (trimmed === "except:" || trimmed.startsWith("except :")) {
      const col = Math.max(1, line.indexOf("except") + 1);
      diags.push({
        path: filePath,
        line: ln,
        col,
        endLine: ln,
        endCol: col + 7,
        severity: "warning",
        message: "E722: Do not use bare 'except:' (specify Exception)",
        source: "PyCharm PEP 8",
      });
    }

    const mutableDef = /^def\s+\w+\([^)]*=\s*(\[\]|\{\})/.exec(trimmed);
    if (mutableDef) {
      const col = Math.max(1, line.indexOf(mutableDef[1]) + 1);
      diags.push({
        path: filePath,
        line: ln,
        col,
        endLine: ln,
        endCol: col + 2,
        severity: "warning",
        message:
          "B006: Mutable default argument ([] / {}); use None and assign inside function",
        source: "PyCharm Inspection",
      });
    }

    const eqNone = /(==|!=)\s*(None|True|False)\b/.exec(trimmed);
    if (eqNone) {
      const col = Math.max(1, line.indexOf(eqNone[0]) + 1);
      diags.push({
        path: filePath,
        line: ln,
        col,
        endLine: ln,
        endCol: col + eqNone[0].length,
        severity: "info",
        message: `E711/E712: Comparison to ${eqNone[2]} should use 'is' / 'is not'`,
        source: "PyCharm PEP 8",
      });
    }
  });

  return diags;
}
