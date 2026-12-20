import type { LspDiagnosticItem } from "../types";

export interface ParsedJavaField {
  name: string;
  type: string;
  isStatic: boolean;
  isFinal: boolean;
}

export interface ParsedJavaClassInfo {
  packageName: string;
  className: string;
  kind: "class" | "interface" | "enum" | "record";
  fields: ParsedJavaField[];
  hasMain: boolean;
}

export type JavaNewKind =
  | "class"
  | "interface"
  | "record"
  | "enum"
  | "annotation"
  | "test";

const COMMON_JAVA_IMPORTS: Record<string, string> = {
  List: "java.util.List",
  ArrayList: "java.util.ArrayList",
  LinkedList: "java.util.LinkedList",
  Map: "java.util.Map",
  HashMap: "java.util.HashMap",
  LinkedHashMap: "java.util.LinkedHashMap",
  TreeMap: "java.util.TreeMap",
  Set: "java.util.Set",
  HashSet: "java.util.HashSet",
  Optional: "java.util.Optional",
  Objects: "java.util.Objects",
  Arrays: "java.util.Arrays",
  Collections: "java.util.Collections",
  Scanner: "java.util.Scanner",
  UUID: "java.util.UUID",
  Stream: "java.util.stream.Stream",
  Collectors: "java.util.stream.Collectors",
  CompletableFuture: "java.util.concurrent.CompletableFuture",
  ExecutorService: "java.util.concurrent.ExecutorService",
  Executors: "java.util.concurrent.Executors",
  Path: "java.nio.file.Path",
  Paths: "java.nio.file.Paths",
  Files: "java.nio.file.Files",
  IOException: "java.io.IOException",
  File: "java.io.File",
  BufferedReader: "java.io.BufferedReader",
  BigDecimal: "java.math.BigDecimal",
  BigInteger: "java.math.BigInteger",
  LocalDate: "java.time.LocalDate",
  LocalDateTime: "java.time.LocalDateTime",
  Instant: "java.time.Instant",
  Duration: "java.time.Duration",
  Test: "org.junit.jupiter.api.Test",
  BeforeEach: "org.junit.jupiter.api.BeforeEach",
  Assertions: "org.junit.jupiter.api.Assertions",
};

export function inferJavaPackageFromPath(
  filePath: string,
  workspacePath: string | null
): string {
  const norm = filePath.replace(/\\/g, "/");
  const markers = ["/src/main/java/", "/src/test/java/", "/src/"];
  for (const m of markers) {
    const idx = norm.indexOf(m);
    if (idx >= 0) {
      const rest = norm.slice(idx + m.length);
      const lastSlash = rest.lastIndexOf("/");
      if (lastSlash > 0) {
        return rest.slice(0, lastSlash).replace(/\//g, ".");
      }
      return "";
    }
  }
  if (workspacePath) {
    const wsNorm = workspacePath.replace(/\\/g, "/");
    if (norm.startsWith(`${wsNorm}/`)) {
      const rel = norm.slice(wsNorm.length + 1);
      const lastSlash = rel.lastIndexOf("/");
      if (lastSlash > 0) {
        return rel.slice(0, lastSlash).replace(/\//g, ".");
      }
    }
  }
  return "";
}

export function buildJavaFileTemplate(
  simpleName: string,
  packageName: string,
  kind: JavaNewKind
): string {
  const cleanName = simpleName.replace(/\.java$/i, "").trim() || "NewClass";
  const pkgLine = packageName ? `package ${packageName};\n\n` : "";

  switch (kind) {
    case "interface":
      return `${pkgLine}public interface ${cleanName} {\n    \n}\n`;
    case "record":
      return `${pkgLine}public record ${cleanName}() {\n}\n`;
    case "enum":
      return `${pkgLine}public enum ${cleanName} {\n    ;\n}\n`;
    case "annotation":
      return `${pkgLine}import java.lang.annotation.Retention;\nimport java.lang.annotation.RetentionPolicy;\n\n@Retention(RetentionPolicy.RUNTIME)\npublic @interface ${cleanName} {\n}\n`;
    case "test":
      return `${pkgLine}import org.junit.jupiter.api.Test;\nimport static org.junit.jupiter.api.Assertions.*;\n\nclass ${cleanName} {\n    @Test\n    void shouldPass() {\n        assertTrue(true);\n    }\n}\n`;
    default:
      return `${pkgLine}public class ${cleanName} {\n    \n}\n`;
  }
}

export function parseJavaClassInfo(source: string): ParsedJavaClassInfo {
  let packageName = "";
  let className = "Main";
  let kind: ParsedJavaClassInfo["kind"] = "class";
  const fields: ParsedJavaField[] = [];
  const hasMain = /public\s+static\s+void\s+main\s*\(/.test(source);

  for (const rawLine of source.split("\n")) {
    const line = rawLine.trim();
    if (!packageName && line.startsWith("package ") && line.endsWith(";")) {
      packageName = line.slice(8, -1).trim();
      continue;
    }

    const typeMatch = line.match(
      /^(?:public\s+|protected\s+|private\s+|abstract\s+|final\s+|sealed\s+)*(class|interface|enum|record)\s+([A-Za-z_$][A-Za-z0-9_$]*)/
    );
    if (typeMatch) {
      kind = typeMatch[1] as ParsedJavaClassInfo["kind"];
      className = typeMatch[2];
      continue;
    }

    if (
      line.endsWith(";") &&
      !line.includes("(") &&
      !line.startsWith("package ") &&
      !line.startsWith("import ") &&
      !line.startsWith("return ") &&
      !line.startsWith("throw ") &&
      /^(?:private|protected|public|static|final|\s)+[A-Za-z_$][\w$<>[\]., ?]+\s+[A-Za-z_$][\w$]*\s*(?:=.*)?;$/m.test(
        line
      )
    ) {
      const noSemi = line.slice(0, -1).split("=")[0].trim();
      const parts = noSemi.split(/\s+/);
      const isStatic = parts.includes("static");
      const isFinal = parts.includes("final");
      const mods = new Set([
        "private",
        "protected",
        "public",
        "static",
        "final",
        "transient",
        "volatile",
      ]);
      const cleaned = parts.filter((p) => !mods.has(p));
      if (cleaned.length >= 2) {
        const name = cleaned[cleaned.length - 1];
        const type = cleaned.slice(0, -1).join(" ");
        fields.push({ name, type, isStatic, isFinal });
      }
    }
  }

  return { packageName, className, kind, fields, hasMain };
}

function capitalize(name: string): string {
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : name;
}

export type JavaGenAction =
  | "constructor"
  | "getters"
  | "setters"
  | "getters_setters"
  | "equals_hashcode"
  | "tostring"
  | "main"
  | "test";

export function generateJavaCodeSnippet(
  info: ParsedJavaClassInfo,
  action: JavaGenAction,
  selectedFieldNames: string[]
): { snippet: string; requiredImport?: string } {
  const chosen = info.fields.filter(
    (f) => !f.isStatic && selectedFieldNames.includes(f.name)
  );

  switch (action) {
    case "constructor": {
      const params = chosen.map((f) => `${f.type} ${f.name}`).join(", ");
      const body = chosen.map((f) => `        this.${f.name} = ${f.name};`).join("\n");
      return {
        snippet: `    public ${info.className}(${params}) {\n${body}\n    }`,
      };
    }
    case "getters": {
      const blocks = chosen.map((f) => {
        const prefix = f.type === "boolean" ? "is" : "get";
        return `    public ${f.type} ${prefix}${capitalize(f.name)}() {\n        return ${f.name};\n    }`;
      });
      return { snippet: blocks.join("\n\n") };
    }
    case "setters": {
      const blocks = chosen
        .filter((f) => !f.isFinal)
        .map(
          (f) =>
            `    public void set${capitalize(f.name)}(${f.type} ${f.name}) {\n        this.${f.name} = ${f.name};\n    }`
        );
      return { snippet: blocks.join("\n\n") };
    }
    case "getters_setters": {
      const g = generateJavaCodeSnippet(info, "getters", selectedFieldNames).snippet;
      const s = generateJavaCodeSnippet(info, "setters", selectedFieldNames).snippet;
      return { snippet: [g, s].filter(Boolean).join("\n\n") };
    }
    case "equals_hashcode": {
      const cmp = chosen
        .map((f) =>
          ["int", "long", "double", "float", "boolean", "char", "byte", "short"].includes(
            f.type
          )
            ? `${f.name} == that.${f.name}`
            : `Objects.equals(${f.name}, that.${f.name})`
        )
        .join(" && ");
      const hashArgs = chosen.map((f) => f.name).join(", ");
      return {
        requiredImport: "java.util.Objects",
        snippet: `    @Override\n    public boolean equals(Object o) {\n        if (this == o) return true;\n        if (o == null || getClass() != o.getClass()) return false;\n        ${info.className} that = (${info.className}) o;\n        return ${cmp || "true"};\n    }\n\n    @Override\n    public int hashCode() {\n        return Objects.hash(${hashArgs});\n    }`,
      };
    }
    case "tostring": {
      const body = chosen
        .map((f, idx) => {
          const quote = f.type === "String" ? "'" : "";
          const sep = idx === 0 ? "" : ", ";
          return `                "${sep}${f.name}=${quote}" + ${f.name}${quote ? ` + '${quote}'` : ""}`;
        })
        .join(" +\n");
      return {
        snippet: `    @Override\n    public String toString() {\n        return "${info.className}{" +\n${body || '                ""'}\n                + '}';\n    }`,
      };
    }
    case "main":
      return {
        snippet: `    public static void main(String[] args) {\n        System.out.println("Running ${info.className}...");\n    }`,
      };
    case "test":
      return {
        requiredImport: "org.junit.jupiter.api.Test",
        snippet: `    @Test\n    void shouldTest${info.className}() {\n        // TODO: add assertions\n    }`,
      };
  }
}

export function insertIntoJavaClassBody(
  source: string,
  snippet: string,
  requiredImport?: string
): string {
  let updated = source;
  if (requiredImport && !updated.includes(`import ${requiredImport};`)) {
    const pkgMatch = updated.match(/^package\s+[^;]+;\s*\n?/m);
    if (pkgMatch && pkgMatch.index !== undefined) {
      const pos = pkgMatch.index + pkgMatch[0].length;
      updated = `${updated.slice(0, pos)}\nimport ${requiredImport};\n${updated.slice(pos)}`;
    } else {
      updated = `import ${requiredImport};\n\n${updated}`;
    }
  }

  const lastBrace = updated.lastIndexOf("}");
  if (lastBrace < 0) {
    return `${updated}\n\n${snippet}\n`;
  }
  const before = updated.slice(0, lastBrace).replace(/\s*$/, "");
  return `${before}\n\n${snippet}\n}\n`;
}

export function organizeJavaImports(source: string): {
  code: string;
  added: string[];
} {
  const lines = source.split("\n");
  let packageLine = "";
  const existingImports = new Set<string>();
  const bodyLines: string[] = [];

  for (const line of lines) {
    const t = line.trim();
    if (!packageLine && t.startsWith("package ") && t.endsWith(";")) {
      packageLine = t;
    } else if (t.startsWith("import ") && t.endsWith(";")) {
      existingImports.add(t);
    } else {
      bodyLines.push(line);
    }
  }

  const body = bodyLines.join("\n").replace(/^\n+/, "");
  const added: string[] = [];

  for (const [symbol, fqn] of Object.entries(COMMON_JAVA_IMPORTS)) {
    const importStmt = `import ${fqn};`;
    if (existingImports.has(importStmt)) continue;
    const regex = new RegExp(`(?:\\b${symbol}\\b|@${symbol}\\b)`);
    if (regex.test(body)) {
      const alreadyDifferent = Array.from(existingImports).some((imp) =>
        imp.endsWith(`.${symbol};`)
      );
      if (!alreadyDifferent) {
        existingImports.add(importStmt);
        added.push(fqn);
      }
    }
  }

  const sortedImports = Array.from(existingImports).sort((a, b) => {
    const aStatic = a.startsWith("import static ");
    const bStatic = b.startsWith("import static ");
    if (aStatic !== bStatic) return aStatic ? 1 : -1;
    return a.localeCompare(b);
  });

  const sections: string[] = [];
  if (packageLine) sections.push(packageLine);
  if (sortedImports.length > 0) sections.push(sortedImports.join("\n"));
  sections.push(body);

  return {
    code: `${sections.join("\n\n").replace(/\n+$/, "")}\n`,
    added,
  };
}

export function formatJavaCode(source: string, indentSize = 4): string {
  const lines = source.split("\n");
  const out: string[] = [];
  let depth = 0;
  let inBlockComment = false;
  const pad = (d: number) => " ".repeat(Math.max(0, d) * indentSize);

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (out.length > 0 && out[out.length - 1] !== "") {
        out.push("");
      }
      continue;
    }

    if (inBlockComment) {
      out.push(`${pad(depth)} ${trimmed.replace(/^\*?\s?/, "* ")}`.replace(/\* \*\//, "*/"));
      if (trimmed.includes("*/")) {
        inBlockComment = false;
      }
      continue;
    }

    if (trimmed.startsWith("/*") && !trimmed.includes("*/")) {
      out.push(`${pad(depth)}${trimmed}`);
      inBlockComment = true;
      continue;
    }

    const startsWithClose = trimmed.startsWith("}") || trimmed.startsWith(")");
    const lineDepth = startsWithClose ? Math.max(0, depth - 1) : depth;
    out.push(`${pad(lineDepth)}${trimmed}`);

    const clean = trimmed
      .replace(/"(?:\\.|[^"])*"/g, "")
      .replace(/'(?:\\.|[^'])*'/g, "")
      .replace(/\/\/.*$/, "");
    const opens = (clean.match(/\{/g) || []).length;
    const closes = (clean.match(/\}/g) || []).length;
    depth = Math.max(0, depth + opens - closes);
  }

  return `${out.join("\n").replace(/\n+$/, "")}\n`;
}

export function renameSymbolInCode(
  source: string,
  oldName: string,
  newName: string
): { code: string; count: number } {
  const escaped = oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`\\b${escaped}\\b`, "g");
  let count = 0;
  const code = source.replace(regex, () => {
    count += 1;
    return newName;
  });
  return { code, count };
}

export function computeJavaStaticInspections(
  filePath: string,
  source: string
): LspDiagnosticItem[] {
  if (!filePath.toLowerCase().endsWith(".java")) return [];
  const diagnostics: LspDiagnosticItem[] = [];
  const lines = source.split("\n");

  const importedSymbols = new Set<string>();
  for (const line of lines) {
    const m = line.trim().match(/^import\s+(?:static\s+)?[\w.]+\.(\w+|\*);$/);
    if (m?.[1]) importedSymbols.add(m[1]);
  }
  const hasWildcardUtil = lines.some((l) => l.includes("import java.util.*;"));

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed || trimmed.startsWith("//") || trimmed.startsWith("*")) continue;

    // Detect `str == "literal"` bug (classic Java IDEA inspection)
    const eqStr = raw.match(/==\s*"[^"]*"|"[^"]*"\s*==/);
    if (eqStr && eqStr.index !== undefined) {
      diagnostics.push({
        path: filePath,
        line: i + 1,
        col: eqStr.index + 1,
        endLine: i + 1,
        endCol: eqStr.index + eqStr[0].length + 1,
        severity: "warning",
        message: "IDEA Inspection: String values are compared using '==', not '.equals()'",
        source: "velox-idea",
      });
    }

    // Detect common unimported JDK classes (skip declarations/imports)
    if (!trimmed.startsWith("import ") && !trimmed.startsWith("package ")) {
      for (const [sym, fqn] of Object.entries(COMMON_JAVA_IMPORTS)) {
        if (importedSymbols.has(sym)) continue;
        if (hasWildcardUtil && fqn.startsWith("java.util.") && fqn.split(".").length === 3) {
          continue;
        }
        const match = raw.match(new RegExp(`(?:\\b${sym}\\b|@${sym}\\b)`));
        if (match && match.index !== undefined) {
          diagnostics.push({
            path: filePath,
            line: i + 1,
            col: match.index + 1,
            endLine: i + 1,
            endCol: match.index + sym.length + 1,
            severity: "warning",
            message: `Missing import for '${fqn}' (use Ctrl+Alt+O to Auto-Import)`,
            source: "velox-idea",
          });
          importedSymbols.add(sym);
        }
      }
    }
  }

  return diagnostics;
}
