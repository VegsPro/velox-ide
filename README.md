# Velox IDE

Fast, AI-ready desktop IDE built with **Tauri v2**, **Rust**, **React**, **CodeMirror 6**, and **xterm.js**.

## Implemented Features (v0.1.0 — Steps 1 & 2)

- **Code Editor (CodeMirror 6):** Multi-tab editing, syntax highlighting (TS/JS, Rust, Python, JSON, HTML, CSS, Markdown, YAML, C/C++), search/replace, code folding, and built-in autocompletion.
- **File Explorer & Fast Search:** Lazy directory tree with file/folder CRUD, `Ctrl+P` Quick Open, and `Ctrl+Shift+F` project-wide search (respecting `.gitignore`).
- **Integrated Terminal:** Real cross-platform PTY (`portable-pty` + `xterm.js`) with multiple terminal tabs (`Ctrl+``).
- **Git Integration:** Branch status, stage/unstage/discard/commit, and built-in unified Diff viewer.

See [CHANGELOG.md](./CHANGELOG.md) for version history.
