import { useEffect, useRef } from "react";
import { listen } from "@tauri-apps/api/event";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import "@xterm/xterm/css/xterm.css";
import { Plus, Terminal as TerminalIcon, X } from "lucide-react";
import { ptyApi } from "../api/tauri";
import type { TerminalTab } from "../types";

interface TerminalPanelProps {
  visible: boolean;
  height: number;
  tabs: TerminalTab[];
  activeTabId: string | null;
  workspacePath: string | null;
  onSelectTab: (id: string) => void;
  onAddTab: () => void;
  onCloseTab: (id: string) => void;
  onMarkExited: (id: string) => void;
  onHidePanel: () => void;
}

interface PtyOutputEvent {
  id: string;
  data: string;
}

interface PtyExitEvent {
  id: string;
}

interface SingleTerminalInstanceProps {
  id: string;
  active: boolean;
  visible: boolean;
  workspacePath: string | null;
  onExited: (id: string) => void;
}

function SingleTerminalInstance({
  id,
  active,
  visible,
  workspacePath,
  onExited,
}: SingleTerminalInstanceProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const termRef = useRef<Terminal | null>(null);
  const spawnedRef = useRef(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const term = new Terminal({
      cursorBlink: true,
      fontSize: 13,
      lineHeight: 1.35,
      fontFamily:
        "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
      theme: {
        background: "#0b0e13",
        foreground: "#d8dee9",
        cursor: "#61afef",
        selectionBackground: "#2c3444",
        black: "#1d222c",
        red: "#e06c75",
        green: "#98c379",
        yellow: "#e5c07b",
        blue: "#61afef",
        magenta: "#c678dd",
        cyan: "#56b6c2",
        white: "#abb2bf",
      },
    });

    const fit = new FitAddon();
    const links = new WebLinksAddon();
    term.loadAddon(fit);
    term.loadAddon(links);
    term.open(el);
    fit.fit();

    termRef.current = term;
    fitRef.current = fit;

    const inputDisposable = term.onData((data) => {
      void ptyApi.write(id, data);
    });

    let unlistenOut: (() => void) | undefined;
    let unlistenExit: (() => void) | undefined;

    const setup = async () => {
      unlistenOut = await listen<PtyOutputEvent>("pty-output", (event) => {
        if (event.payload.id === id) {
          term.write(event.payload.data);
        }
      });
      unlistenExit = await listen<PtyExitEvent>("pty-exit", (event) => {
        if (event.payload.id === id) {
          term.writeln("\r\n\x1b[90m[Process exited]\x1b[0m");
          onExited(id);
        }
      });

      if (!spawnedRef.current) {
        spawnedRef.current = true;
        try {
          await ptyApi.spawn(id, workspacePath, term.cols, term.rows);
        } catch (err) {
          term.writeln(`\x1b[31mFailed to start terminal: ${String(err)}\x1b[0m`);
        }
      }
    };

    void setup();

    const observer = new ResizeObserver(() => {
      if (!fitRef.current || !termRef.current) return;
      try {
        fitRef.current.fit();
        void ptyApi.resize(id, termRef.current.cols, termRef.current.rows);
      } catch {
        // Ignore transient resize errors while hidden
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      inputDisposable.dispose();
      unlistenOut?.();
      unlistenExit?.();
      term.dispose();
      void ptyApi.kill(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (visible && active && fitRef.current && termRef.current) {
      requestAnimationFrame(() => {
        fitRef.current?.fit();
        if (termRef.current) {
          void ptyApi.resize(id, termRef.current.cols, termRef.current.rows);
          termRef.current.focus();
        }
      });
    }
  }, [visible, active, id]);

  return (
    <div
      ref={containerRef}
      className="xterm-host"
      style={{ display: active ? "block" : "none" }}
    />
  );
}

export function TerminalPanel({
  visible,
  height,
  tabs,
  activeTabId,
  workspacePath,
  onSelectTab,
  onAddTab,
  onCloseTab,
  onMarkExited,
  onHidePanel,
}: TerminalPanelProps) {
  return (
    <section
      className="terminal-panel"
      style={{ height: visible ? `${height}px` : "0px", display: visible ? "flex" : "none" }}
    >
      <div className="terminal-header">
        <div className="terminal-tabs">
          {tabs.map((t) => (
            <div
              key={t.id}
              className={`terminal-tab ${t.id === activeTabId ? "active" : ""}`}
              onClick={() => onSelectTab(t.id)}
            >
              <TerminalIcon size={12} />
              <span>
                {t.title}
                {t.exited ? " (exited)" : ""}
              </span>
              <button
                className="tab-close-btn"
                title="Kill Terminal"
                onClick={(e) => {
                  e.stopPropagation();
                  onCloseTab(t.id);
                }}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>

        <div className="terminal-actions">
          <button className="icon-btn" title="New Terminal" onClick={onAddTab}>
            <Plus size={14} />
          </button>
          <button
            className="icon-btn"
            title="Hide Terminal Panel (Ctrl+`)"
            onClick={onHidePanel}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      <div className="terminal-body">
        {tabs.map((t) => (
          <SingleTerminalInstance
            key={t.id}
            id={t.id}
            active={t.id === activeTabId}
            visible={visible}
            workspacePath={workspacePath}
            onExited={onMarkExited}
          />
        ))}
      </div>
    </section>
  );
}
