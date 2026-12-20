import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  Bot,
  Check,
  FileCode2,
  Paperclip,
  Send,
  Settings,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { aiApi, fsApi, mcpApi } from "../api/tauri";
import type {
  EditorTab,
  LspDiagnosticItem,
  McpServerSnapshot,
  VeloxSettings,
} from "../types";

interface AiPanelProps {
  workspacePath: string | null;
  activeTab: EditorTab | null;
  problems: LspDiagnosticItem[];
  settings: VeloxSettings;
  connectedMcpServers: McpServerSnapshot[];
  pendingAttachments: Array<{ label: string; content: string }>;
  onConsumeAttachments: () => void;
  onOpenSettings: () => void;
  onFileModified: (path: string) => void;
  onNotify: (msg: string) => void;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  toolName?: string;
}

interface PendingCommandApproval {
  command: string;
  resolve: (approved: boolean) => void;
}

const BUILTIN_TOOLS = [
  {
    type: "function",
    function: {
      name: "read_file",
      description: "Read the text contents of a file in the workspace.",
      parameters: {
        type: "object",
        properties: {
          path: {
            type: "string",
            description: "Absolute or workspace-relative file path.",
          },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "write_file",
      description: "Create or overwrite a file in the workspace.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          content: { type: "string" },
        },
        required: ["path", "content"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "edit_file",
      description: "Replace an exact text target inside an existing file.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          target: { type: "string" },
          replacement: { type: "string" },
        },
        required: ["path", "target", "replacement"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_directory",
      description: "List files and folders inside a directory.",
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
        },
        required: ["path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_files",
      description: "Search for a text query across workspace files.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "run_command",
      description:
        "Execute a shell command in the workspace directory (requires user confirmation).",
      parameters: {
        type: "object",
        properties: {
          command: { type: "string" },
        },
        required: ["command"],
      },
    },
  },
];

function resolveWorkspacePath(workspacePath: string | null, rawPath: string): string {
  const clean = rawPath.replace(/\\/g, "/").trim();
  if (!workspacePath) return clean;
  if (/^[a-zA-Z]:\//.test(clean) || clean.startsWith("/")) return clean;
  return `${workspacePath.replace(/\/$/, "")}/${clean.replace(/^\.\//, "")}`;
}

export function AiPanel({
  workspacePath,
  activeTab,
  problems,
  settings,
  connectedMcpServers,
  pendingAttachments,
  onConsumeAttachments,
  onOpenSettings,
  onFileModified,
  onNotify,
}: AiPanelProps) {
  const [mode, setMode] = useState<"agent" | "ask">("agent");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [attachments, setAttachments] = useState<
    Array<{ label: string; content: string }>
  >([]);
  const [running, setRunning] = useState(false);
  const [approval, setApproval] = useState<PendingCommandApproval | null>(null);

  const activeRequestIdRef = useRef<string | null>(null);
  const cancelledRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (pendingAttachments.length > 0) {
      setAttachments((prev) => [...prev, ...pendingAttachments]);
      onConsumeAttachments();
    }
  }, [pendingAttachments, onConsumeAttachments]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, running, approval]);

  const attachActiveFile = () => {
    if (!activeTab || activeTab.kind !== "file") {
      onNotify("No active source file tab to attach.");
      return;
    }
    setAttachments((prev) => [
      ...prev,
      {
        label: activeTab.title,
        content: `File: ${activeTab.path}\n\`\`\`\n${activeTab.content.slice(0, 12000)}\n\`\`\``,
      },
    ]);
  };

  const attachProblems = () => {
    if (problems.length === 0) {
      onNotify("No active LSP problems to attach.");
      return;
    }
    const summary = problems
      .slice(0, 30)
      .map((p) => `[${p.severity}] ${p.path}:${p.line}:${p.col} — ${p.message}`)
      .join("\n");
    setAttachments((prev) => [
      ...prev,
      { label: `Problems (${problems.length})`, content: summary },
    ]);
  };

  const askCommandApproval = (command: string): Promise<boolean> => {
    return new Promise((resolve) => {
      setApproval({
        command,
        resolve: (ok) => {
          setApproval(null);
          resolve(ok);
        },
      });
    });
  };

  const executeTool = async (
    name: string,
    rawArgs: string
  ): Promise<string> => {
    let args: Record<string, unknown> = {};
    try {
      args = JSON.parse(rawArgs || "{}") as Record<string, unknown>;
    } catch {
      return `Invalid JSON tool arguments: ${rawArgs}`;
    }

    try {
      if (name === "read_file") {
        const target = resolveWorkspacePath(workspacePath, String(args.path ?? ""));
        const txt = await fsApi.readFile(target);
        return txt.slice(0, 24000);
      }
      if (name === "write_file") {
        const target = resolveWorkspacePath(workspacePath, String(args.path ?? ""));
        await fsApi.writeFile(target, String(args.content ?? ""));
        onFileModified(target);
        return `Wrote file: ${target}`;
      }
      if (name === "edit_file") {
        const target = resolveWorkspacePath(workspacePath, String(args.path ?? ""));
        const current = await fsApi.readFile(target);
        const search = String(args.target ?? "");
        const repl = String(args.replacement ?? "");
        if (!current.includes(search)) {
          return `Target text not found in ${target}`;
        }
        await fsApi.writeFile(target, current.replace(search, repl));
        onFileModified(target);
        return `Edited file: ${target}`;
      }
      if (name === "list_directory") {
        const target = resolveWorkspacePath(
          workspacePath,
          String(args.path ?? workspacePath ?? ".")
        );
        const entries = await fsApi.listDirectory(target);
        return entries
          .map((e) => `${e.isDir ? "[DIR]" : "[FILE]"} ${e.name}`)
          .join("\n");
      }
      if (name === "search_files") {
        if (!workspacePath) return "No workspace folder open.";
        const matches = await fsApi.searchInWorkspace(
          workspacePath,
          String(args.query ?? ""),
          false,
          50
        );
        return matches
          .map((m) => `${m.relativePath}:${m.lineNumber}: ${m.lineText}`)
          .join("\n");
      }
      if (name === "run_command") {
        const command = String(args.command ?? "");
        const ok = await askCommandApproval(command);
        if (!ok) {
          return "User denied running this command.";
        }
        const res = await aiApi.runCommand(workspacePath, command);
        return `Exit code: ${res.exitCode}\nSTDOUT:\n${res.stdout.slice(0, 8000)}\nSTDERR:\n${res.stderr.slice(0, 4000)}`;
      }

      // Route MCP tools: mcp__<serverId>__<toolName>
      if (name.startsWith("mcp__")) {
        const rest = name.slice("mcp__".length);
        const sep = rest.indexOf("__");
        if (sep > 0) {
          const serverId = rest.slice(0, sep);
          const toolName = rest.slice(sep + 2);
          const res = await mcpApi.callTool(serverId, toolName, args);
          return JSON.stringify(res, null, 2).slice(0, 16000);
        }
      }

      return `Unknown tool: ${name}`;
    } catch (err) {
      return `Tool error: ${String(err)}`;
    }
  };

  const runSingleModelTurn = async (
    apiMessages: unknown[],
    tools: unknown[],
    assistantUiId: string
  ): Promise<{
    text: string;
    toolCalls: Array<{
      id: string;
      type: string;
      function: { name: string; arguments: string };
    }>;
  }> => {
    const requestId = `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    activeRequestIdRef.current = requestId;

    let accText = "";
    let finalToolCalls: Array<{
      id: string;
      type: string;
      function: { name: string; arguments: string };
    }> = [];

    return await new Promise((resolve, reject) => {
      let unlisten: (() => void) | undefined;

      const cleanup = () => {
        unlisten?.();
        activeRequestIdRef.current = null;
      };

      void listen<{
        requestId: string;
        kind: string;
        text?: string;
        toolCalls?: Array<{
          id: string;
          type: string;
          function: { name: string; arguments: string };
        }>;
        error?: string;
      }>("ai-stream", (event) => {
        if (event.payload.requestId !== requestId) return;
        const { kind, text, toolCalls, error } = event.payload;
        if (kind === "text" && text) {
          accText += text;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantUiId ? { ...m, content: accText } : m
            )
          );
        } else if (kind === "done") {
          finalToolCalls = toolCalls ?? [];
          cleanup();
          resolve({ text: accText, toolCalls: finalToolCalls });
        } else if (kind === "error") {
          cleanup();
          reject(new Error(error ?? "AI request failed"));
        }
      }).then((fn) => {
        unlisten = fn;
        void aiApi
          .chatStream({
            requestId,
            provider: settings.aiProvider,
            baseUrl: settings.aiBaseUrl,
            apiKey: settings.aiApiKey,
            model: settings.aiModel,
            messages: apiMessages,
            tools,
          })
          .catch((err) => {
            cleanup();
            reject(err);
          });
      });
    });
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const promptText = input.trim();
    if (!promptText || running) return;

    if (settings.aiProvider !== "ollama" && !settings.aiApiKey.trim()) {
      onNotify("Set your AI API key in Settings (Ctrl+,) -> AI & MCP first.");
      onOpenSettings();
      return;
    }

    const fullUserText =
      attachments.length > 0
        ? `${promptText}\n\n---\nAttached Context:\n${attachments
            .map((a) => `### ${a.label}\n${a.content}`)
            .join("\n\n")}`
        : promptText;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      content: promptText,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setAttachments([]);
    setRunning(true);
    cancelledRef.current = false;

    const mcpTools = connectedMcpServers.flatMap((srv) =>
      srv.tools.map((t) => ({
        type: "function",
        function: {
          name: `mcp__${srv.id}__${t.name}`,
          description: `[MCP:${srv.id}] ${t.description ?? t.name}`,
          parameters: t.inputSchema ?? { type: "object", properties: {} },
        },
      }))
    );

    const activeTools =
      mode === "agent" ? [...BUILTIN_TOOLS, ...mcpTools] : [];

    const systemPrompt =
      mode === "agent"
        ? `You are Velox AI Agent embedded inside Velox IDE. Workspace root: ${
            workspacePath ?? "(none)"
          }. Active file: ${
            activeTab?.kind === "file" ? activeTab.path : "(none)"
          }. Use tools to inspect files, edit code, search the project, or invoke connected MCP tools. Keep responses concise and accurate.`
        : `You are Velox AI Assistant inside Velox IDE. Workspace root: ${
            workspacePath ?? "(none)"
          }. Answer clearly and concisely.`;

    const apiHistory: unknown[] = [
      { role: "system", content: systemPrompt },
      ...messages
        .filter((m) => m.role === "user" || m.role === "assistant")
        .slice(-10)
        .map((m) => ({ role: m.role, content: m.content })),
      { role: "user", content: fullUserText },
    ];

    try {
      for (let turn = 0; turn < 10; turn++) {
        if (cancelledRef.current) break;

        const assistantUiId = `a-${Date.now()}-${turn}`;
        setMessages((prev) => [
          ...prev,
          { id: assistantUiId, role: "assistant", content: "" },
        ]);

        const result = await runSingleModelTurn(
          apiHistory,
          activeTools,
          assistantUiId
        );

        if (result.toolCalls.length === 0 || mode !== "agent") {
          break;
        }

        apiHistory.push({
          role: "assistant",
          content: result.text || null,
          tool_calls: result.toolCalls,
        });

        for (const tc of result.toolCalls) {
          if (cancelledRef.current) break;
          const toolUiId = `t-${Date.now()}-${tc.id}`;
          setMessages((prev) => [
            ...prev,
            {
              id: toolUiId,
              role: "tool",
              toolName: tc.function.name,
              content: `Running ${tc.function.name}...`,
            },
          ]);

          const toolOutput = await executeTool(
            tc.function.name,
            tc.function.arguments
          );

          setMessages((prev) =>
            prev.map((m) =>
              m.id === toolUiId
                ? {
                    ...m,
                    content: toolOutput.slice(0, 600),
                  }
                : m
            )
          );

          apiHistory.push({
            role: "tool",
            tool_call_id: tc.id,
            content: toolOutput,
          });
        }
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content: `Error: ${String(err)}`,
        },
      ]);
    } finally {
      setRunning(false);
    }
  };

  const stopGeneration = () => {
    cancelledRef.current = true;
    if (activeRequestIdRef.current) {
      void aiApi.cancel(activeRequestIdRef.current);
    }
    setRunning(false);
  };

  const totalMcpTools = connectedMcpServers.reduce(
    (sum, s) => sum + s.tools.length,
    0
  );

  return (
    <div className="sidebar-pane ai-panel">
      <div className="sidebar-header">
        <span className="sidebar-title">
          <Sparkles size={12} /> AI AGENT
        </span>
        <div className="sidebar-actions">
          <button
            className="icon-btn"
            title="Clear Chat"
            onClick={() => setMessages([])}
          >
            <Trash2 size={13} />
          </button>
          <button
            className="icon-btn"
            title="AI & MCP Settings"
            onClick={onOpenSettings}
          >
            <Settings size={13} />
          </button>
        </div>
      </div>

      <div className="ai-meta-bar">
        <div className="ai-mode-switch">
          <button
            className={`ai-mode-btn ${mode === "agent" ? "active" : ""}`}
            onClick={() => setMode("agent")}
          >
            Agent
          </button>
          <button
            className={`ai-mode-btn ${mode === "ask" ? "active" : ""}`}
            onClick={() => setMode("ask")}
          >
            Ask
          </button>
        </div>
        <span className="ai-model-pill" title={settings.aiBaseUrl}>
          {settings.aiModel || "No model"} · MCP: {totalMcpTools}
        </span>
      </div>

      <div className="ai-messages-scroll">
        {messages.length === 0 ? (
          <div className="ai-empty">
            <Bot size={26} color="var(--accent)" />
            <strong>Velox AI Agent</strong>
            <p>
              Ask questions, generate or edit code across your project, run commands, and call connected MCP tools.
            </p>
            {settings.aiProvider !== "ollama" && !settings.aiApiKey.trim() && (
              <button className="primary-btn" onClick={onOpenSettings}>
                Configure AI Provider &amp; Key
              </button>
            )}
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`ai-msg ai-msg-${m.role}`}>
              {m.role === "tool" ? (
                <div className="ai-tool-card">
                  <div className="ai-tool-title">
                    <Wrench size={12} />
                    <span>{m.toolName}</span>
                  </div>
                  <pre className="ai-tool-output">{m.content}</pre>
                </div>
              ) : (
                <div className="ai-msg-bubble">
                  <div className="ai-msg-role">
                    {m.role === "user" ? "You" : "Velox AI"}
                  </div>
                  <div className="ai-msg-text">{m.content || "..."}</div>
                </div>
              )}
            </div>
          ))
        )}

        {approval && (
          <div className="ai-approval-card">
            <div className="ai-approval-title">
              <Terminal size={13} />
              <span>Run shell command?</span>
            </div>
            <code className="ai-approval-cmd">{approval.command}</code>
            <div className="ai-approval-actions">
              <button
                className="primary-btn"
                onClick={() => approval.resolve(true)}
              >
                <Check size={13} />
                <span>Allow</span>
              </button>
              <button
                className="secondary-btn"
                onClick={() => approval.resolve(false)}
              >
                <X size={13} />
                <span>Deny</span>
              </button>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      <form className="ai-composer" onSubmit={handleSend}>
        {attachments.length > 0 && (
          <div className="ai-attachments">
            {attachments.map((att, idx) => (
              <span key={`${att.label}-${idx}`} className="ai-attachment-chip">
                <Paperclip size={11} />
                <span>{att.label}</span>
                <button
                  type="button"
                  onClick={() =>
                    setAttachments((prev) => prev.filter((_, i) => i !== idx))
                  }
                >
                  <X size={11} />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="ai-composer-tools">
          <button
            type="button"
            className="secondary-btn mini"
            onClick={attachActiveFile}
          >
            <FileCode2 size={12} />
            <span>+ File</span>
          </button>
          <button
            type="button"
            className="secondary-btn mini"
            onClick={attachProblems}
          >
            <span>+ Problems ({problems.length})</span>
          </button>
        </div>

        <div className="ai-input-row">
          <textarea
            className="ai-textarea"
            rows={3}
            placeholder={
              mode === "agent"
                ? "Ask Velox Agent to build, edit, or debug..."
                : "Ask a question..."
            }
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void handleSend();
              }
            }}
          />
          {running ? (
            <button
              type="button"
              className="ai-send-btn stop"
              onClick={stopGeneration}
              title="Stop"
            >
              <Square size={14} />
            </button>
          ) : (
            <button
              type="submit"
              className="ai-send-btn"
              disabled={!input.trim()}
              title="Send (Enter)"
            >
              <Send size={14} />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
