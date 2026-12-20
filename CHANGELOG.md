# Changelog

All notable changes to **Velox IDE** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] - 2026-12-20

### Added
- **LSP & Smart Code Intelligence (Step 3):**
  - Built-in Rust JSON-RPC 2.0 stdio LSP client (`lsp_start`, `lsp_stop`, `lsp_status`, `lsp_notify`, `lsp_request`) supporting TypeScript/JavaScript, Rust (`rust-analyzer`), Python (`pyright-langserver`), Go (`gopls`), and C/C++ (`clangd`) with configurable commands.
  - LSP Autocomplete (`textDocument/completion`) merged with CodeMirror local word completion.
  - Live LSP Diagnostics (`textDocument/publishDiagnostics`) rendered inline via `@codemirror/lint` plus a clickable **Problems** tab in the bottom panel and Status Bar counters.
  - LSP Hover tooltips (`textDocument/hover`) and Go to Definition (`F12`).
  - **Outline / Symbols Panel** (`Ctrl+Shift+O`) powered by CodeMirror Lezer incremental syntax trees (`syntaxTree`) for instant symbol navigation.
- **Full Settings & Customization System (`Ctrl+,`):**
  - Persistent settings stored in `~/.velox-ide/settings.json` (plus raw `settings.json` editor tab with live Apply & Save and Reset Defaults).
  - **Themes & Accent Colors:** 6 built-in themes (*Velox Midnight*, *Obsidian Noir*, *Nord Frost*, *Monokai Pro*, *Catppuccin Mocha*, *Velox Daylight*) + custom hex Accent Color picker + UI Density (`compact`, `comfortable`, `spacious`) + Corner Radius slider.
  - **Typography & Editor Options:** Customizable Editor Font Family, Font Size, Line Height, Tab Size (`2`/`4`/`8`), Word Wrap, Font Ligatures, Line Numbers, Active Line Highlight, Autocomplete toggle, and Auto Save (`afterDelay`).
  - **Icon Packs & Explorer:** 4 icon themes (*Velox Color*, *Vibrant Badges*, *Minimal Monochrome*, *No Icons*), Icon Size (`small`/`medium`/`large`), and Folder Arrow styles (`chevron`, `plusminus`, `none`).
  - **Interface Layout:** Switchable Sidebar Position (`left` / `right`), UI Font Size, and toggles for Activity Bar, Status Bar, Breadcrumbs bar, and Tab Close buttons.
  - **Terminal Customization:** Configurable Shell Profile (`auto`, `powershell.exe`, `pwsh.exe`, `cmd.exe`, `wsl.exe`, `/bin/bash`, `/bin/zsh`, or custom executable), Terminal Theme (*Sync*, *Midnight*, *Matrix Green*, *Solarized Dark*), Font Family, Font Size, Cursor Style (`block`/`bar`/`underline`), Cursor Blink, and Scrollback lines.

## [0.1.0] - 2026-12-20

### Added
- **Desktop IDE Shell (Step 1):**
  - Cross-platform Tauri v2 + Rust backend and React + TypeScript frontend.
  - Multi-tab code editor powered by CodeMirror 6 with One Dark theme, line numbers, code folding, bracket matching, search/replace (`Ctrl+F`), and built-in word/syntax autocompletion.
  - Language syntax highlighting for TypeScript, JavaScript, JSX/TSX, Rust, Python, JSON, HTML, CSS, Markdown, YAML, TOML, and C/C++.
  - Lazy-loaded File Explorer with create file/folder, rename, delete, refresh, and Git status badges.
  - Quick Open file modal (`Ctrl+P`) and global project-wide text search (`Ctrl+Shift+F`) powered by Rust `ignore` walker.
  - Resizable sidebar and status bar showing workspace, branch, cursor position, and active language.
- **Integrated Terminal & Git Integration (Step 2):**
  - Real PTY multi-tab terminal powered by `portable-pty` (Rust) and `xterm.js` (`Ctrl+`` to toggle).
  - Source Control panel (`Ctrl+Shift+G`) showing current branch, staged changes, working tree changes, and untracked files.
  - Stage, unstage, stage all, discard, and commit workflows (`Ctrl+Enter` to commit).
  - Built-in Git Diff viewer tab with `+`/`-`/hunk syntax highlighting for both staged and working tree changes.
- **CI/CD:**
  - GitHub Actions workflow building desktop installers and bundles for Windows and Ubuntu Linux.
