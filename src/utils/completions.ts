import type { Completion } from "@codemirror/autocomplete";

const JS_TS_COMPLETIONS: Completion[] = [
  { label: "const", type: "keyword" },
  { label: "let", type: "keyword" },
  { label: "function", type: "keyword" },
  { label: "async", type: "keyword" },
  { label: "await", type: "keyword" },
  { label: "return", type: "keyword" },
  { label: "export", type: "keyword" },
  { label: "import", type: "keyword" },
  { label: "interface", type: "keyword" },
  { label: "type", type: "keyword" },
  { label: "enum", type: "keyword" },
  { label: "class", type: "keyword" },
  { label: "extends", type: "keyword" },
  { label: "implements", type: "keyword" },
  { label: "if", type: "keyword" },
  { label: "else", type: "keyword" },
  { label: "switch", type: "keyword" },
  { label: "case", type: "keyword" },
  { label: "for", type: "keyword" },
  { label: "while", type: "keyword" },
  { label: "try", type: "keyword" },
  { label: "catch", type: "keyword" },
  { label: "finally", type: "keyword" },
  { label: "throw", type: "keyword" },
  { label: "Promise", type: "class" },
  { label: "Record", type: "type" },
  { label: "Partial", type: "type" },
  { label: "Array", type: "class" },
  { label: "Map", type: "class" },
  { label: "Set", type: "class" },
  { label: "console.log", type: "function", apply: "console.log()" },
  { label: "console.error", type: "function", apply: "console.error()" },
  { label: "JSON.stringify", type: "function", apply: "JSON.stringify()" },
  { label: "JSON.parse", type: "function", apply: "JSON.parse()" },
  { label: "useState", type: "function", detail: "React hook" },
  { label: "useEffect", type: "function", detail: "React hook" },
  { label: "useCallback", type: "function", detail: "React hook" },
  { label: "useMemo", type: "function", detail: "React hook" },
  { label: "useRef", type: "function", detail: "React hook" },
  { label: "fetch", type: "function" },
  { label: "setTimeout", type: "function" },
  { label: "document.querySelector", type: "function" },
];

const RUST_COMPLETIONS: Completion[] = [
  { label: "fn", type: "keyword" },
  { label: "pub", type: "keyword" },
  { label: "let", type: "keyword" },
  { label: "mut", type: "keyword" },
  { label: "const", type: "keyword" },
  { label: "struct", type: "keyword" },
  { label: "enum", type: "keyword" },
  { label: "impl", type: "keyword" },
  { label: "trait", type: "keyword" },
  { label: "match", type: "keyword" },
  { label: "if", type: "keyword" },
  { label: "else", type: "keyword" },
  { label: "for", type: "keyword" },
  { label: "while", type: "keyword" },
  { label: "loop", type: "keyword" },
  { label: "return", type: "keyword" },
  { label: "use", type: "keyword" },
  { label: "mod", type: "keyword" },
  { label: "async", type: "keyword" },
  { label: "await", type: "keyword" },
  { label: "Result", type: "type" },
  { label: "Option", type: "type" },
  { label: "String", type: "type" },
  { label: "Vec", type: "type" },
  { label: "HashMap", type: "type" },
  { label: "Arc", type: "type" },
  { label: "Mutex", type: "type" },
  { label: "Some", type: "function" },
  { label: "None", type: "constant" },
  { label: "Ok", type: "function" },
  { label: "Err", type: "function" },
  { label: "println!", type: "function", apply: 'println!("{:?}", )' },
  { label: "format!", type: "function", apply: 'format!("")' },
  { label: "unwrap_or_else", type: "method" },
  { label: "map_err", type: "method" },
];

const PYTHON_COMPLETIONS: Completion[] = [
  { label: "def", type: "keyword" },
  { label: "class", type: "keyword" },
  { label: "import", type: "keyword" },
  { label: "from", type: "keyword" },
  { label: "return", type: "keyword" },
  { label: "async", type: "keyword" },
  { label: "await", type: "keyword" },
  { label: "if", type: "keyword" },
  { label: "elif", type: "keyword" },
  { label: "else", type: "keyword" },
  { label: "for", type: "keyword" },
  { label: "while", type: "keyword" },
  { label: "try", type: "keyword" },
  { label: "except", type: "keyword" },
  { label: "finally", type: "keyword" },
  { label: "with", type: "keyword" },
  { label: "lambda", type: "keyword" },
  { label: "yield", type: "keyword" },
  { label: "True", type: "constant" },
  { label: "False", type: "constant" },
  { label: "None", type: "constant" },
  { label: "print", type: "function", apply: "print()" },
  { label: "len", type: "function", apply: "len()" },
  { label: "range", type: "function", apply: "range()" },
  { label: "enumerate", type: "function" },
  { label: "isinstance", type: "function" },
  { label: "dict", type: "type" },
  { label: "list", type: "type" },
  { label: "__init__", type: "method" },
];

const CPP_COMPLETIONS: Completion[] = [
  { label: "#include", type: "keyword" },
  { label: "int", type: "type" },
  { label: "void", type: "type" },
  { label: "bool", type: "type" },
  { label: "auto", type: "keyword" },
  { label: "const", type: "keyword" },
  { label: "constexpr", type: "keyword" },
  { label: "struct", type: "keyword" },
  { label: "class", type: "keyword" },
  { label: "namespace", type: "keyword" },
  { label: "template", type: "keyword" },
  { label: "return", type: "keyword" },
  { label: "std::string", type: "type" },
  { label: "std::vector", type: "type" },
  { label: "std::cout", type: "variable" },
  { label: "nullptr", type: "constant" },
];

const GO_COMPLETIONS: Completion[] = [
  { label: "package", type: "keyword" },
  { label: "import", type: "keyword" },
  { label: "func", type: "keyword" },
  { label: "type", type: "keyword" },
  { label: "struct", type: "keyword" },
  { label: "interface", type: "keyword" },
  { label: "return", type: "keyword" },
  { label: "if", type: "keyword" },
  { label: "else", type: "keyword" },
  { label: "for", type: "keyword" },
  { label: "range", type: "keyword" },
  { label: "defer", type: "keyword" },
  { label: "go", type: "keyword" },
  { label: "make", type: "function" },
  { label: "fmt.Println", type: "function", apply: "fmt.Println()" },
];

export function getBuiltinCompletionsForFile(filePath: string): Completion[] {
  const lower = filePath.toLowerCase();
  const ext = lower.includes(".") ? lower.split(".").pop() ?? "" : "";
  switch (ext) {
    case "ts":
    case "tsx":
    case "js":
    case "jsx":
    case "mjs":
    case "cjs":
      return JS_TS_COMPLETIONS;
    case "rs":
      return RUST_COMPLETIONS;
    case "py":
    case "pyw":
      return PYTHON_COMPLETIONS;
    case "c":
    case "h":
    case "cpp":
    case "hpp":
    case "cc":
      return CPP_COMPLETIONS;
    case "go":
      return GO_COMPLETIONS;
    default:
      return [];
  }
}
