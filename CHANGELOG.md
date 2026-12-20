# Changelog

All notable changes to **Velox IDE** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
