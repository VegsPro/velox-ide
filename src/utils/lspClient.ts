import type { EditorState } from "@codemirror/state";
import { syntaxTree } from "@codemirror/language";
import type { Completion } from "@codemirror/autocomplete";
import { lspApi } from "../api/tauri";
import type {
  DocumentSymbolItem,
  LspDiagnosticItem,
  LspServerConfig,
} from "../types";

export function pathToFileUri(rawPath: string): string {
  const norm = rawPath.replace(/\\/g, "/");
  if (/^[a-zA-Z]:\//.test(norm)) {
    return `file:///${norm}`;
  }
  if (norm.startsWith("/")) {
    return `file://${norm}`;
  }
  return `file:///${norm}`;
}

export function fileUriToPath(uri: string): string {
  if (!uri.startsWith("file://")) return uri;
  let rest = decodeURIComponent(uri.slice("file://".length));
  if (/^\/[a-zA-Z]:\//.test(rest)) {
    rest = rest.slice(1);
  }
  return rest.replace(/\\/g, "/");
}

export interface FileLspSpec {
  serverGroup: string;
  languageId: string;
}

export function getLspSpecForFile(filePath: string): FileLspSpec | null {
  const lower = filePath.toLowerCase();
  const ext = lower.includes(".") ? lower.split(".").pop() ?? "" : "";
  switch (ext) {
    case "ts":
      return { serverGroup: "typescript", languageId: "typescript" };
    case "tsx":
      return { serverGroup: "typescript", languageId: "typescriptreact" };
    case "js":
    case "mjs":
    case "cjs":
      return { serverGroup: "typescript", languageId: "javascript" };
    case "jsx":
      return { serverGroup: "typescript", languageId: "javascriptreact" };
    case "rs":
      return { serverGroup: "rust", languageId: "rust" };
    case "py":
    case "pyw":
      return { serverGroup: "python", languageId: "python" };
    case "go":
      return { serverGroup: "go", languageId: "go" };
    case "c":
    case "h":
      return { serverGroup: "cpp", languageId: "c" };
    case "cpp":
    case "hpp":
    case "cc":
      return { serverGroup: "cpp", languageId: "cpp" };
    case "java":
      return { serverGroup: "java", languageId: "java" };
    default:
      return null;
  }
}

const runningServers = new Set<string>();
const failedServers = new Map<string, string>();
const startingServers = new Map<string, Promise<boolean>>();
const docVersions = new Map<string, number>();

export function resetLspCache(): void {
  failedServers.clear();
}

export function getServerError(serverKey: string): string | undefined {
  return failedServers.get(serverKey);
}

export function makeServerKey(serverGroup: string, rootPath: string): string {
  return `${serverGroup}::${rootPath}`;
}

export async function ensureLspServer(
  serverGroup: string,
  rootPath: string | null,
  serversConfig: Record<string, LspServerConfig>
): Promise<string | null> {
  if (!rootPath) return null;
  const cfg = serversConfig[serverGroup];
  if (!cfg || !cfg.enabled || !cfg.command.trim()) return null;

  const serverKey = makeServerKey(serverGroup, rootPath);
  if (runningServers.has(serverKey)) return serverKey;
  if (failedServers.has(serverKey)) return null;

  const inFlight = startingServers.get(serverKey);
  if (inFlight) {
    const ok = await inFlight;
    return ok ? serverKey : null;
  }

  const startPromise = (async () => {
    try {
      await lspApi.start(
        serverKey,
        rootPath,
        pathToFileUri(rootPath),
        cfg.command.trim(),
        cfg.args
      );
      runningServers.add(serverKey);
      return true;
    } catch (err) {
      failedServers.set(serverKey, String(err));
      return false;
    } finally {
      startingServers.delete(serverKey);
    }
  })();

  startingServers.set(serverKey, startPromise);
  const ok = await startPromise;
  return ok ? serverKey : null;
}

export async function syncDocumentOpen(
  serverKey: string,
  filePath: string,
  languageId: string,
  text: string
): Promise<void> {
  const uri = pathToFileUri(filePath);
  const key = `${serverKey}|${uri}`;
  if (docVersions.has(key)) return;
  docVersions.set(key, 1);
  try {
    await lspApi.notify(serverKey, "textDocument/didOpen", {
      textDocument: {
        uri,
        languageId,
        version: 1,
        text,
      },
    });
  } catch {
    runningServers.delete(serverKey);
  }
}

export async function syncDocumentChange(
  serverKey: string,
  filePath: string,
  text: string
): Promise<void> {
  const uri = pathToFileUri(filePath);
  const key = `${serverKey}|${uri}`;
  const nextVer = (docVersions.get(key) ?? 1) + 1;
  docVersions.set(key, nextVer);
  try {
    await lspApi.notify(serverKey, "textDocument/didChange", {
      textDocument: { uri, version: nextVer },
      contentChanges: [{ text }],
    });
  } catch {
    runningServers.delete(serverKey);
  }
}

export async function syncDocumentSave(
  serverKey: string,
  filePath: string,
  text: string
): Promise<void> {
  const uri = pathToFileUri(filePath);
  try {
    await lspApi.notify(serverKey, "textDocument/didSave", {
      textDocument: { uri },
      text,
    });
  } catch {
    // Ignore
  }
}

function mapLspCompletionKind(kind?: number): string | undefined {
  switch (kind) {
    case 2:
    case 3:
      return "function";
    case 4:
      return "method";
    case 5:
    case 10:
      return "property";
    case 6:
      return "variable";
    case 7:
    case 8:
      return "class";
    case 9:
      return "namespace";
    case 14:
      return "keyword";
    case 15:
      return "text";
    case 22:
      return "type";
    default:
      return undefined;
  }
}

interface RawLspCompletionItem {
  label: string;
  kind?: number;
  detail?: string;
  documentation?: string | { value?: string };
  insertText?: string;
  sortText?: string;
}

export async function queryLspCompletions(
  serverKey: string,
  filePath: string,
  lineZero: number,
  characterZero: number
): Promise<Completion[]> {
  try {
    const res = await lspApi.request<{ items?: RawLspCompletionItem[] } | RawLspCompletionItem[] | null>(
      serverKey,
      "textDocument/completion",
      {
        textDocument: { uri: pathToFileUri(filePath) },
        position: { line: lineZero, character: characterZero },
      },
      2500
    );
    if (!res) return [];
    const items = Array.isArray(res) ? res : res.items ?? [];
    return items.slice(0, 80).map((item) => {
      const doc =
        typeof item.documentation === "string"
          ? item.documentation
          : item.documentation?.value;
      return {
        label: item.label,
        type: mapLspCompletionKind(item.kind),
        detail: item.detail,
        info: doc,
        apply: item.insertText || item.label,
      };
    });
  } catch {
    return [];
  }
}

export async function queryLspHover(
  serverKey: string,
  filePath: string,
  lineZero: number,
  characterZero: number
): Promise<string | null> {
  try {
    const res = await lspApi.request<{
      contents?:
        | string
        | { value?: string }
        | Array<string | { value?: string }>;
    } | null>(
      serverKey,
      "textDocument/hover",
      {
        textDocument: { uri: pathToFileUri(filePath) },
        position: { line: lineZero, character: characterZero },
      },
      2000
    );
    if (!res || !res.contents) return null;
    const contents = res.contents;
    if (typeof contents === "string") return contents;
    if (Array.isArray(contents)) {
      return contents
        .map((c) => (typeof c === "string" ? c : c.value ?? ""))
        .filter(Boolean)
        .join("\n\n");
    }
    return contents.value ?? null;
  } catch {
    return null;
  }
}

interface RawLocation {
  uri?: string;
  targetUri?: string;
  range?: { start: { line: number; character: number } };
  targetSelectionRange?: { start: { line: number; character: number } };
}

export async function queryLspDefinition(
  serverKey: string,
  filePath: string,
  lineZero: number,
  characterZero: number
): Promise<{ path: string; line: number; col: number } | null> {
  try {
    const res = await lspApi.request<RawLocation | RawLocation[] | null>(
      serverKey,
      "textDocument/definition",
      {
        textDocument: { uri: pathToFileUri(filePath) },
        position: { line: lineZero, character: characterZero },
      },
      3000
    );
    if (!res) return null;
    const first = Array.isArray(res) ? res[0] : res;
    if (!first) return null;
    const uri = first.targetUri ?? first.uri;
    const range = first.targetSelectionRange ?? first.range;
    if (!uri || !range) return null;
    return {
      path: fileUriToPath(uri),
      line: range.start.line + 1,
      col: range.start.character + 1,
    };
  } catch {
    return null;
  }
}

export function parseLspDiagnosticsParams(params: unknown): {
  path: string;
  items: LspDiagnosticItem[];
} | null {
  if (!params || typeof params !== "object") return null;
  const p = params as {
    uri?: string;
    diagnostics?: Array<{
      range?: {
        start?: { line?: number; character?: number };
        end?: { line?: number; character?: number };
      };
      severity?: number;
      message?: string;
      source?: string;
    }>;
  };
  if (!p.uri || !Array.isArray(p.diagnostics)) return null;
  const filePath = fileUriToPath(p.uri);
  const items: LspDiagnosticItem[] = p.diagnostics.map((d) => {
    const sev =
      d.severity === 1
        ? "error"
        : d.severity === 2
        ? "warning"
        : d.severity === 4
        ? "hint"
        : "info";
    return {
      path: filePath,
      line: (d.range?.start?.line ?? 0) + 1,
      col: (d.range?.start?.character ?? 0) + 1,
      endLine: (d.range?.end?.line ?? 0) + 1,
      endCol: (d.range?.end?.character ?? 0) + 1,
      severity: sev,
      message: d.message ?? "Diagnostic",
      source: d.source,
    };
  });
  return { path: filePath, items };
}

export function extractSymbolsFromEditorState(
  state: EditorState
): DocumentSymbolItem[] {
  const tree = syntaxTree(state);
  const symbols: DocumentSymbolItem[] = [];
  const doc = state.doc;
  const seen = new Set<string>();

  tree.iterate({
    enter(node) {
      const typeName = node.name;
      const isInteresting =
        typeName === "FunctionDeclaration" ||
        typeName === "FunctionDefinition" ||
        typeName === "FunctionItem" ||
        typeName === "MethodDeclaration" ||
        typeName === "ConstructorDeclaration" ||
        typeName === "ClassDeclaration" ||
        typeName === "InterfaceDeclaration" ||
        typeName === "EnumDeclaration" ||
        typeName === "RecordDeclaration" ||
        typeName === "AnnotationTypeDeclaration" ||
        typeName === "FieldDeclaration" ||
        typeName === "TypeAliasDeclaration" ||
        typeName === "StructItem" ||
        typeName === "EnumItem" ||
        typeName === "ImplItem" ||
        typeName === "TraitItem" ||
        typeName === "ATXHeading1" ||
        typeName === "ATXHeading2" ||
        typeName === "ATXHeading3";

      if (!isInteresting) return;

      const lineObj = doc.lineAt(node.from);
      const snippet = lineObj.text.trim();
      let kind = "symbol";
      if (typeName.includes("Constructor")) {
        kind = "constructor";
      } else if (typeName.includes("Function") || typeName.includes("Method")) {
        kind = "fn";
      } else if (typeName.includes("Record")) {
        kind = "record";
      } else if (typeName.includes("Class")) {
        kind = "class";
      } else if (typeName.includes("Struct")) {
        kind = "struct";
      } else if (typeName.includes("Interface") || typeName.includes("Trait") || typeName.includes("Annotation")) {
        kind = "interface";
      } else if (typeName.includes("Enum")) {
        kind = "enum";
      } else if (typeName.includes("Field")) {
        kind = "field";
      } else if (typeName.includes("Type")) {
        kind = "type";
      } else if (typeName.includes("Impl")) {
        kind = "impl";
      } else if (typeName.includes("Heading")) {
        kind = "heading";
      }

      let name = snippet;
      const nameMatch = snippet.match(
        /(?:export\s+)?(?:async\s+)?(?:pub(?:\([^)]*\))?\s+)?(?:fn|function|def|class|struct|enum|interface|record|@interface|type|impl|trait)\s+([A-Za-z0-9_<>:]+)/
      );
      if (nameMatch?.[1]) {
        name = nameMatch[1];
      } else if (typeName === "MethodDeclaration" || typeName === "ConstructorDeclaration") {
        const javaMethodMatch = snippet.match(/([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/);
        if (javaMethodMatch?.[1]) {
          name = `${javaMethodMatch[1]}()`;
        }
      } else if (typeName === "FieldDeclaration") {
        const javaFieldMatch = snippet.match(/([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:=|;)/);
        if (javaFieldMatch?.[1]) {
          name = javaFieldMatch[1];
        }
      } else if (kind === "heading") {
        name = snippet.replace(/^#+\s*/, "");
      } else if (name.length > 48) {
        name = `${name.slice(0, 48)}...`;
      }

      const key = `${lineObj.number}:${name}`;
      if (!seen.has(key)) {
        seen.add(key);
        symbols.push({
          name,
          kind,
          line: lineObj.number,
        });
      }
    },
  });

  return symbols;
}
