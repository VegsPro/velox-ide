import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  Bot,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  FileCode2,
  History,
  MessageSquare,
  Paperclip,
  Plus,
  Send,
  Settings,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { aiApi, fsApi, mcpApi, githubApi, gitApi, gitEnvApi, webApi } from "../api/tauri";
import type {
  EditorTab,
  LspDiagnosticItem,
  McpServerSnapshot,
  VeloxSettings,
} from "../types";
import { getStrings } from "../utils/i18n";
import {
  activeAgentTaskCount,
  cancelAgentTask,
  completeAgentTask,
  createAgentTask,
  isTaskCancelled,
  listAgentTasks,
  subscribeAgentTasks,
  updateAgentTask,
  type AgentTask,
} from "../utils/agentRuntime";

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
  visible?: boolean;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "tool";
  content: string;
  reasoning?: string;
  toolName?: string;
}

const FUN_STATUS_PHRASES_RU = [
  "Думает",
  "Печатает",
  "Мурлычет",
  "Гавкает",
  "Приседает",
  "Чешет за ухом",
  "Шуршит нейронами",
  "Варит кофе",
  "Читает код",
  "Точит когти",
];

const FUN_STATUS_PHRASES_EN = [
  "Thinking",
  "Typing",
  "Purring",
  "Barking",
  "Doing squats",
  "Reading code",
  "Crunching neurons",
  "Brewing coffee",
  "Sharpening claws",
];

function splitInlineThinkTags(rawText: string): {
  extractedThinking: string;
  visibleContent: string;
} {
  if (!rawText.includes("<think>")) {
    return { extractedThinking: "", visibleContent: rawText };
  }
  const thoughtParts: string[] = [];
  let visible = "";
  let cursor = 0;

  while (cursor < rawText.length) {
    const startIdx = rawText.indexOf("<think>", cursor);
    if (startIdx === -1) {
      visible += rawText.slice(cursor);
      break;
    }
    visible += rawText.slice(cursor, startIdx);
    const bodyStart = startIdx + "<think>".length;
    const endIdx = rawText.indexOf("</think>", bodyStart);
    if (endIdx === -1) {
      thoughtParts.push(rawText.slice(bodyStart));
      break;
    }
    thoughtParts.push(rawText.slice(bodyStart, endIdx));
    cursor = endIdx + "</think>".length;
  }

  return {
    extractedThinking: thoughtParts.join("\n").trim(),
    visibleContent: visible.trimStart(),
  };
}

interface AiChatSession {
  id: string;
  title: string;
  mode: "agent" | "ask";
  updatedAt: number;
  messages: ChatMessage[];
}

const AI_SESSIONS_STORAGE_KEY = "velox.aiChatSessions.v1";
const AI_ACTIVE_CHAT_STORAGE_KEY = "velox.aiActiveChatId.v1";

function createEmptySession(mode: "agent" | "ask" = "agent"): AiChatSession {
  return {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: "",
    mode,
    updatedAt: Date.now(),
    messages: [],
  };
}

function loadStoredSessions(): { sessions: AiChatSession[]; activeId: string } {
  try {
    const raw = localStorage.getItem(AI_SESSIONS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AiChatSession[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        const storedActive = localStorage.getItem(AI_ACTIVE_CHAT_STORAGE_KEY);
        const activeId =
          storedActive && parsed.some((s) => s.id === storedActive)
            ? storedActive
            : parsed[0].id;
        return { sessions: parsed, activeId };
      }
    }
  } catch {
    // ignore storage errors
  }
  const initial = createEmptySession();
  return { sessions: [initial], activeId: initial.id };
}

function saveStoredSessions(sessions: AiChatSession[], activeId: string): void {
  try {
    const trimmed = sessions.slice(0, 40).map((s) => ({
      ...s,
      messages: s.messages.slice(-100),
    }));
    localStorage.setItem(AI_SESSIONS_STORAGE_KEY, JSON.stringify(trimmed));
    localStorage.setItem(AI_ACTIVE_CHAT_STORAGE_KEY, activeId);
  } catch {
    // ignore quota errors
  }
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
  {
    type: "function",
    function: {
      name: "github_auth_status",
      description: "Check whether GitHub is connected and return the authenticated user.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "github_list_repos",
      description: "List repositories for the connected GitHub account.",
      parameters: {
        type: "object",
        properties: {
          page: { type: "number" },
          perPage: { type: "number" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_search_repos",
      description: "Search GitHub repositories by query.",
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_get_repo",
      description: "Get details of a GitHub repository.",
      parameters: {
        type: "object",
        properties: {
          owner: { type: "string" },
          repo: { type: "string" },
        },
        required: ["owner", "repo"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_create_repo",
      description: "Create a new GitHub repository for the authenticated user.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" },
          description: { type: "string" },
          private: { type: "boolean" },
          autoInit: { type: "boolean" },
        },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_get_file",
      description: "Read a file from a GitHub repository (returns decoded text when possible).",
      parameters: {
        type: "object",
        properties: {
          owner: { type: "string" },
          repo: { type: "string" },
          path: { type: "string" },
          refName: { type: "string" },
        },
        required: ["owner", "repo", "path"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_list_branches",
      description: "List branches of a GitHub repository.",
      parameters: {
        type: "object",
        properties: {
          owner: { type: "string" },
          repo: { type: "string" },
        },
        required: ["owner", "repo"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_create_branch",
      description: "Create a branch in a GitHub repository.",
      parameters: {
        type: "object",
        properties: {
          owner: { type: "string" },
          repo: { type: "string" },
          branch: { type: "string" },
          fromRef: { type: "string" },
        },
        required: ["owner", "repo", "branch"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_list_commits",
      description: "List recent commits of a repository or branch.",
      parameters: {
        type: "object",
        properties: {
          owner: { type: "string" },
          repo: { type: "string" },
          sha: { type: "string" },
          perPage: { type: "number" },
        },
        required: ["owner", "repo"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_get_commit",
      description: "Get a single commit with file changes.",
      parameters: {
        type: "object",
        properties: {
          owner: { type: "string" },
          repo: { type: "string" },
          sha: { type: "string" },
        },
        required: ["owner", "repo", "sha"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_list_issues",
      description: "List issues in a repository.",
      parameters: {
        type: "object",
        properties: {
          owner: { type: "string" },
          repo: { type: "string" },
          stateFilter: { type: "string", description: "open|closed|all" },
        },
        required: ["owner", "repo"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_create_issue",
      description: "Create an issue in a repository.",
      parameters: {
        type: "object",
        properties: {
          owner: { type: "string" },
          repo: { type: "string" },
          title: { type: "string" },
          body: { type: "string" },
        },
        required: ["owner", "repo", "title"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_list_pull_requests",
      description: "List pull requests in a repository.",
      parameters: {
        type: "object",
        properties: {
          owner: { type: "string" },
          repo: { type: "string" },
          stateFilter: { type: "string" },
        },
        required: ["owner", "repo"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_create_pull_request",
      description: "Create a pull request.",
      parameters: {
        type: "object",
        properties: {
          owner: { type: "string" },
          repo: { type: "string" },
          title: { type: "string" },
          body: { type: "string" },
          head: { type: "string" },
          base: { type: "string" },
          draft: { type: "boolean" },
        },
        required: ["owner", "repo", "title", "head", "base"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_list_workflow_runs",
      description: "List recent GitHub Actions workflow runs.",
      parameters: {
        type: "object",
        properties: {
          owner: { type: "string" },
          repo: { type: "string" },
          perPage: { type: "number" },
        },
        required: ["owner", "repo"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_get_workflow_logs",
      description: "Get jobs/logs summary for a workflow run (for analyzing failures).",
      parameters: {
        type: "object",
        properties: {
          owner: { type: "string" },
          repo: { type: "string" },
          runId: { type: "number" },
        },
        required: ["owner", "repo", "runId"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "git_remote_info",
      description: "Get local git remote, branch, ahead/behind info for the open workspace.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "git_push_changes",
      description: "Push the current branch to the remote (requires confirmation).",
      parameters: {
        type: "object",
        properties: {
          remote: { type: "string" },
          branch: { type: "string" },
          setUpstream: { type: "boolean" },
          force: { type: "boolean" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "git_pull_changes",
      description: "Pull updates from the remote into the current branch (requires confirmation).",
      parameters: {
        type: "object",
        properties: {
          remote: { type: "string" },
          branch: { type: "string" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "git_clone_repo",
      description: "Clone a GitHub repository into a local directory (requires confirmation).",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string" },
          targetDir: { type: "string" },
        },
        required: ["url", "targetDir"],
      },
    },
  },

  {
    type: "function",
    function: {
      name: "web_search",
      description: "Search the live web. Returns titles, URLs and snippets. Use before answering questions that need current information.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          maxResults: { type: "number" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_search_news",
      description: "Search for recent news articles about a topic.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string" },
          maxResults: { type: "number" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_open_url",
      description: "Fetch a web page and extract readable text, title and links. Content is untrusted.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string" },
          maxChars: { type: "number" },
        },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "web_extract_content",
      description: "Alias of web_open_url — extract main text content from a URL.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string" },
          maxChars: { type: "number" },
        },
        required: ["url"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "github_publish_project",
      description: "Publish the current workspace to GitHub: ensure git repo, optionally create remote repo, set origin, commit and push. Requires confirmation.",
      parameters: {
        type: "object",
        properties: {
          repoName: { type: "string" },
          description: { type: "string" },
          private: { type: "boolean" },
          commitMessage: { type: "string" },
        },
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
  visible = true,
}: AiPanelProps) {
  const initialStore = useRef(loadStoredSessions());
  const [sessions, setSessions] = useState<AiChatSession[]>(
    () => initialStore.current.sessions
  );
  const [activeChatId, setActiveChatId] = useState<string>(
    () => initialStore.current.activeId
  );
  const [historyOpen, setHistoryOpen] = useState(false);

  const activeSession =
    sessions.find((s) => s.id === activeChatId) ?? sessions[0];
  const mode = activeSession?.mode ?? "agent";
  const messages = activeSession?.messages ?? [];

  const setMessages = (
    updater: ChatMessage[] | ((prev: ChatMessage[]) => ChatMessage[])
  ) => {
    setSessions((prevSessions) => {
      const targetId = activeChatIdRef.current;
      return prevSessions.map((sess) => {
        if (sess.id !== targetId) return sess;
        const nextMsgs =
          typeof updater === "function" ? updater(sess.messages) : updater;
        const firstUser = nextMsgs.find((m) => m.role === "user");
        const autoTitle =
          sess.title ||
          (firstUser
            ? firstUser.content.replace(/\s+/g, " ").trim().slice(0, 44)
            : "");
        return {
          ...sess,
          title: autoTitle,
          updatedAt: Date.now(),
          messages: nextMsgs,
        };
      });
    });
  };

  const setMode = (nextMode: "agent" | "ask") => {
    setSessions((prev) =>
      prev.map((sess) =>
        sess.id === activeChatId ? { ...sess, mode: nextMode } : sess
      )
    );
  };

  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<
    Array<{ label: string; content: string }>
  >([]);
  const [running, setRunning] = useState(false);
  const [statusIndex, setStatusIndex] = useState(() =>
    Math.floor(Math.random() * FUN_STATUS_PHRASES_RU.length)
  );
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});
  const [expandedTools, setExpandedTools] = useState<Record<string, boolean>>({});
  const [approval, setApproval] = useState<PendingCommandApproval | null>(null);
  const [bgTasks, setBgTasks] = useState<AgentTask[]>(() => listAgentTasks());
  const activeTaskIdRef = useRef<string | null>(null);

  useEffect(() => {
    return subscribeAgentTasks(() => setBgTasks(listAgentTasks()));
  }, []);

  const activeChatIdRef = useRef<string>(activeChatId);
  activeChatIdRef.current = activeChatId;
  const activeRequestIdRef = useRef<string | null>(null);
  const cancelledRef = useRef(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!running) return;
    setStatusIndex(Math.floor(Math.random() * FUN_STATUS_PHRASES_RU.length));
    const timer = window.setInterval(() => {
      setStatusIndex((prev) => prev + 1);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    saveStoredSessions(sessions, activeChatId);
  }, [sessions, activeChatId]);

  const handleNewChat = () => {
    const fresh = createEmptySession(mode);
    setSessions((prev) => [fresh, ...prev]);
    setActiveChatId(fresh.id);
    activeChatIdRef.current = fresh.id;
    setHistoryOpen(false);
  };

  const handleSelectChat = (id: string) => {
    // Allow switching chats while agent runs in background
    setActiveChatId(id);
    activeChatIdRef.current = id;
    setHistoryOpen(false);
  };

  const handleDeleteChat = (id: string) => {
    if (running && id === activeChatId) return;
    setSessions((prev) => {
      const filtered = prev.filter((s) => s.id !== id);
      if (filtered.length === 0) {
        const fresh = createEmptySession(mode);
        setActiveChatId(fresh.id);
        activeChatIdRef.current = fresh.id;
        return [fresh];
      }
      if (id === activeChatId) {
        setActiveChatId(filtered[0].id);
        activeChatIdRef.current = filtered[0].id;
      }
      return filtered;
    });
  };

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

      if (name === "github_auth_status") {
        const st = await githubApi.authStatus();
        return JSON.stringify(st, null, 2);
      }
      if (name === "github_list_repos") {
        const res = await githubApi.listRepos(
          Number(args.page ?? 1),
          Number(args.perPage ?? 30)
        );
        return JSON.stringify(res, null, 2).slice(0, 20000);
      }
      if (name === "github_search_repos") {
        const res = await githubApi.searchRepos(String(args.query ?? ""));
        return JSON.stringify(res, null, 2).slice(0, 20000);
      }
      if (name === "github_get_repo") {
        const res = await githubApi.getRepo(
          String(args.owner ?? ""),
          String(args.repo ?? "")
        );
        return JSON.stringify(res, null, 2).slice(0, 16000);
      }
      if (name === "github_create_repo") {
        const ok = await askCommandApproval(
          `Create GitHub repo "${String(args.name ?? "")}" (private=${Boolean(args.private)})`
        );
        if (!ok) return "User denied creating repository.";
        const res = await githubApi.createRepo({
          name: String(args.name ?? ""),
          description: args.description ? String(args.description) : undefined,
          private: Boolean(args.private),
          autoInit: Boolean(args.autoInit),
        });
        return JSON.stringify(res, null, 2);
      }
      if (name === "github_get_file") {
        const res = await githubApi.getFile(
          String(args.owner ?? ""),
          String(args.repo ?? ""),
          String(args.path ?? ""),
          args.refName ? String(args.refName) : undefined
        );
        return JSON.stringify(res, null, 2).slice(0, 24000);
      }
      if (name === "github_list_branches") {
        const res = await githubApi.listBranches(
          String(args.owner ?? ""),
          String(args.repo ?? "")
        );
        return JSON.stringify(res, null, 2).slice(0, 12000);
      }
      if (name === "github_create_branch") {
        const res = await githubApi.createBranch(
          String(args.owner ?? ""),
          String(args.repo ?? ""),
          String(args.branch ?? ""),
          args.fromRef ? String(args.fromRef) : undefined
        );
        return JSON.stringify(res, null, 2);
      }
      if (name === "github_list_commits") {
        const res = await githubApi.listCommits(
          String(args.owner ?? ""),
          String(args.repo ?? ""),
          args.sha ? String(args.sha) : undefined,
          args.perPage ? Number(args.perPage) : undefined
        );
        return JSON.stringify(res, null, 2).slice(0, 20000);
      }
      if (name === "github_get_commit") {
        const res = await githubApi.getCommit(
          String(args.owner ?? ""),
          String(args.repo ?? ""),
          String(args.sha ?? "")
        );
        return JSON.stringify(res, null, 2).slice(0, 24000);
      }
      if (name === "github_list_issues") {
        const res = await githubApi.listIssues(
          String(args.owner ?? ""),
          String(args.repo ?? ""),
          args.stateFilter ? String(args.stateFilter) : undefined
        );
        return JSON.stringify(res, null, 2).slice(0, 20000);
      }
      if (name === "github_create_issue") {
        const ok = await askCommandApproval(
          `Create issue "${String(args.title ?? "")}" in ${args.owner}/${args.repo}`
        );
        if (!ok) return "User denied creating issue.";
        const res = await githubApi.createIssue({
          owner: String(args.owner ?? ""),
          repo: String(args.repo ?? ""),
          title: String(args.title ?? ""),
          body: args.body ? String(args.body) : undefined,
        });
        return JSON.stringify(res, null, 2);
      }
      if (name === "github_list_pull_requests") {
        const res = await githubApi.listPullRequests(
          String(args.owner ?? ""),
          String(args.repo ?? ""),
          args.stateFilter ? String(args.stateFilter) : undefined
        );
        return JSON.stringify(res, null, 2).slice(0, 20000);
      }
      if (name === "github_create_pull_request") {
        const ok = await askCommandApproval(
          `Create PR "${args.title}" ${args.head} → ${args.base} in ${args.owner}/${args.repo}`
        );
        if (!ok) return "User denied creating pull request.";
        const res = await githubApi.createPullRequest({
          owner: String(args.owner ?? ""),
          repo: String(args.repo ?? ""),
          title: String(args.title ?? ""),
          body: args.body ? String(args.body) : undefined,
          head: String(args.head ?? ""),
          base: String(args.base ?? ""),
          draft: Boolean(args.draft),
        });
        return JSON.stringify(res, null, 2);
      }
      if (name === "github_list_workflow_runs") {
        const res = await githubApi.listWorkflowRuns(
          String(args.owner ?? ""),
          String(args.repo ?? ""),
          args.perPage ? Number(args.perPage) : undefined
        );
        return JSON.stringify(res, null, 2).slice(0, 20000);
      }
      if (name === "github_get_workflow_logs") {
        const res = await githubApi.getWorkflowLogs(
          String(args.owner ?? ""),
          String(args.repo ?? ""),
          Number(args.runId ?? 0)
        );
        return JSON.stringify(res, null, 2).slice(0, 24000);
      }
      if (name === "git_remote_info") {
        if (!workspacePath) return "No workspace folder open.";
        const res = await gitApi.remoteInfo(workspacePath);
        return JSON.stringify(res, null, 2);
      }
      if (name === "git_push_changes" || name === "git_pull_changes" || name === "git_clone_repo" || name === "github_publish_project") {
        try {
          const ge = await gitEnvApi.check();
          if (!ge.available) {
            return `Git is not installed. ${ge.installHint} Open Settings → Git & Tools to install.`;
          }
        } catch (e) {
          return `Git check failed: ${String(e)}`;
        }
      }
      if (name === "git_push_changes") {
        if (!workspacePath) return "No workspace folder open.";
        const ok = await askCommandApproval(
          `Push to remote${args.force ? " (force-with-lease)" : ""}`
        );
        if (!ok) return "User denied push.";
        const res = await gitApi.push(
          workspacePath,
          args.remote ? String(args.remote) : undefined,
          args.branch ? String(args.branch) : undefined,
          Boolean(args.setUpstream),
          Boolean(args.force)
        );
        return JSON.stringify(res, null, 2);
      }
      if (name === "git_pull_changes") {
        if (!workspacePath) return "No workspace folder open.";
        const ok = await askCommandApproval("Pull from remote (may change local files)");
        if (!ok) return "User denied pull.";
        const res = await gitApi.pull(
          workspacePath,
          args.remote ? String(args.remote) : undefined,
          args.branch ? String(args.branch) : undefined
        );
        return JSON.stringify(res, null, 2);
      }
      if (name === "git_clone_repo") {
        const url = String(args.url ?? "");
        const targetDir = String(args.targetDir ?? "");
        const ok = await askCommandApproval(`Clone ${url} → ${targetDir}`);
        if (!ok) return "User denied clone.";
        // Pass token only via backend if connected — frontend does not read token
        const res = await gitApi.clone(url, targetDir);
        return JSON.stringify(res, null, 2);
      }
      if (name === "github_publish_project") {
        if (!workspacePath) return "No workspace folder open.";
        const repoName =
          String(args.repoName ?? "") ||
          workspacePath.split("/").filter(Boolean).pop() ||
          "project";
        const ok = await askCommandApproval(
          `Publish workspace to GitHub repo "${repoName}" (commit + push)`
        );
        if (!ok) return "User denied publish.";
        const steps: string[] = [];
        const remoteInfo = await gitApi.remoteInfo(workspacePath);
        if (!remoteInfo.isRepo) {
          const initRes = await gitApi.init(workspacePath);
          steps.push(`git init: ${initRes.ok ? "ok" : initRes.stderr}`);
        }
        const status = await gitApi.status(workspacePath);
        if (status.files.length > 0) {
          await gitApi.stageAll(workspacePath);
          const msg = String(args.commitMessage ?? "Publish from Velox IDE");
          const commitRes = await gitApi.commit(workspacePath, msg);
          steps.push(`commit: ${commitRes}`);
        }
        let remoteUrl = remoteInfo.remotes.find((r) => r.name === "origin")?.url;
        if (!remoteUrl) {
          const created = (await githubApi.createRepo({
            name: repoName,
            description: args.description ? String(args.description) : undefined,
            private: Boolean(args.private),
            autoInit: false,
          })) as { html_url?: string; clone_url?: string; full_name?: string };
          remoteUrl = created.clone_url || created.html_url;
          steps.push(`created repo: ${created.full_name || remoteUrl}`);
          if (remoteUrl) {
            const setRes = await gitApi.setRemote(workspacePath, "origin", remoteUrl);
            steps.push(`set remote: ${setRes.ok ? "ok" : setRes.stderr}`);
          }
        }
        const pushRes = await gitApi.push(workspacePath, "origin", undefined, true, false);
        steps.push(`push: ${pushRes.ok ? "ok" : pushRes.stderr || pushRes.stdout}`);
        return JSON.stringify({ steps, remoteUrl, push: pushRes }, null, 2);
      }


      if (name === "web_search") {
        const query = String(args.query ?? "");
        const maxResults = args.maxResults != null ? Number(args.maxResults) : 8;
        const hits = await webApi.search(query, maxResults);
        return JSON.stringify({ count: hits.length, results: hits }, null, 2);
      }
      if (name === "web_search_news") {
        const query = String(args.query ?? "");
        const maxResults = args.maxResults != null ? Number(args.maxResults) : 8;
        const hits = await webApi.searchNews(query, maxResults);
        return JSON.stringify({ count: hits.length, results: hits }, null, 2);
      }
      if (name === "web_open_url" || name === "web_extract_content") {
        const url = String(args.url ?? "");
        const maxChars = args.maxChars != null ? Number(args.maxChars) : 12000;
        const page = await webApi.fetchUrl(url, maxChars);
        return JSON.stringify(page, null, 2).slice(0, 20000);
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
    if (cancelledRef.current) {
      return { text: "", toolCalls: [] };
    }
    const requestId = `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    activeRequestIdRef.current = requestId;

    let accText = "";
    let accReasoning = "";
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
        if (kind === "reasoning" && text) {
          accReasoning += text;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantUiId ? { ...m, reasoning: accReasoning } : m
            )
          );
        } else if (kind === "text" && text) {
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
    const taskId = createAgentTask(activeChatIdRef.current, promptText);
    activeTaskIdRef.current = taskId;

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
          }. Use tools to inspect files, edit code, search the project, manage GitHub (repos, issues, PRs, Actions, branches, commits), local Git (status, push, pull, clone, publish), and live web search/browsing (web_search, web_search_news, web_open_url). When current info is needed, search the web and open sources; cite URLs. When GitHub is needed, call github_* tools; never invent repository contents. For destructive actions wait for user confirmation results. Keep responses concise and accurate.`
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
        if (cancelledRef.current || isTaskCancelled(taskId)) break;
        updateAgentTask(taskId, { status: "thinking" });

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
          if (cancelledRef.current || isTaskCancelled(taskId)) break;
          updateAgentTask(taskId, {
            status: "tool",
            currentTool: tc.function.name,
          });
          const toolUiId = `t-${Date.now()}-${tc.id}`;
          setMessages((prev) => [
            ...prev,
            {
              id: toolUiId,
              role: "tool",
              toolName: tc.function.name,
              content: (() => {
                const n = tc.function.name;
                if (n === "web_search" || n === "web_search_news") return "Searching the web...";
                if (n === "web_open_url" || n === "web_extract_content") return "Opening website...";
                if (n.startsWith("github_")) return `GitHub: ${n.replace("github_", "")}...`;
                if (n.startsWith("git_")) return `Git: ${n.replace("git_", "")}...`;
                return `Running ${n}...`;
              })(),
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
      completeAgentTask(taskId, String(err));
    } finally {
      if (!isTaskCancelled(taskId)) {
        const t = listAgentTasks().find((x) => x.id === taskId);
        if (t && t.status !== "failed" && t.status !== "cancelled") {
          completeAgentTask(taskId);
        }
      }
      if (activeTaskIdRef.current === taskId) {
        activeTaskIdRef.current = null;
      }
      // Only clear running if no other tasks for this panel session
      if (activeAgentTaskCount() === 0) {
        setRunning(false);
      } else {
        setRunning(activeAgentTaskCount() > 0);
      }
      // Notify when completed in background (panel hidden)
      if (!visible) {
        onNotify(
          settings.language === "ru"
            ? "Агент завершил задачу в фоне"
            : "Agent finished a background task"
        );
      }
    }
  };

  const stopGeneration = () => {
    cancelledRef.current = true;
    const taskId = activeTaskIdRef.current;
    if (taskId) {
      cancelAgentTask(taskId);
    }
    // Cancel all known in-flight AI streams for this panel
    if (activeRequestIdRef.current) {
      void aiApi.cancel(activeRequestIdRef.current);
    }
    // Also cancel any running tasks registered for this chat
    for (const t of listAgentTasks()) {
      if (
        t.chatId === activeChatIdRef.current &&
        ["running", "thinking", "tool", "waiting", "queued"].includes(t.status)
      ) {
        cancelAgentTask(t.id);
      }
    }
    setRunning(false);
  };

  const s = getStrings(settings.language);
  const totalMcpTools = connectedMcpServers.reduce(
    (sum, srv) => sum + srv.tools.length,
    0
  );
  const phrases =
    settings.language === "ru" ? FUN_STATUS_PHRASES_RU : FUN_STATUS_PHRASES_EN;
  const activePhrase = phrases[statusIndex % phrases.length];

  return (
    <div className="sidebar-pane ai-panel">
      {bgTasks.some((t) =>
        ["running", "thinking", "tool", "waiting", "queued"].includes(t.status)
      ) && (
        <div className="agent-bg-banner">
          <span>
            Agent ·{" "}
            {
              bgTasks.filter((t) =>
                ["running", "thinking", "tool", "waiting", "queued"].includes(
                  t.status
                )
              ).length
            }{" "}
            active
          </span>
          <button
            type="button"
            className="agent-bg-stop"
            onClick={stopGeneration}
            title="Stop"
          >
            Stop
          </button>
        </div>
      )}
      <div className="sidebar-header">
        <span className="sidebar-title">
          <Sparkles size={12} /> {s.aiTitle}
        </span>
        <div className="sidebar-actions">
          <button
            className="icon-btn"
            title={settings.language === "ru" ? "Новый чат" : "New Chat"}
            onClick={handleNewChat}
            disabled={running}
          >
            <Plus size={14} />
          </button>
          <button
            className={`icon-btn ${historyOpen ? "active" : ""}`}
            title={
              settings.language === "ru"
                ? `История чатов (${sessions.length})`
                : `Chat History (${sessions.length})`
            }
            onClick={() => setHistoryOpen((v) => !v)}
          >
            <History size={13} />
          </button>
          <button
            className="icon-btn"
            title={s.aiClearChat}
            onClick={() => {
              if (running) return;
              setSessions((prev) =>
                prev.map((sess) =>
                  sess.id === activeChatId
                    ? { ...sess, title: "", messages: [], updatedAt: Date.now() }
                    : sess
                )
              );
            }}
          >
            <Trash2 size={13} />
          </button>
          <button
            className="icon-btn"
            title={s.aiSettings}
            onClick={onOpenSettings}
          >
            <Settings size={13} />
          </button>
        </div>
      </div>

      <div className="ai-chat-bar">
        <button
          className="ai-chat-trigger"
          onClick={() => setHistoryOpen((v) => !v)}
          title={
            settings.language === "ru"
              ? "Переключить сохранённый чат"
              : "Switch saved chat"
          }
        >
          <MessageSquare size={12} />
          <span className="ai-chat-trigger-title">
            {activeSession?.title ||
              (settings.language === "ru" ? "Новый чат" : "New Chat")}
          </span>
          <span className="ai-chat-count">{sessions.length}</span>
          <ChevronDown
            size={12}
            style={{
              transform: historyOpen ? "rotate(180deg)" : "rotate(0deg)",
              transition: "transform 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
            }}
          />
        </button>
      </div>

      {historyOpen && (
        <div className="ai-history-drawer">
          <div className="ai-history-head">
            <span>
              {settings.language === "ru"
                ? `Сохранённые чаты (${sessions.length})`
                : `Saved Chats (${sessions.length})`}
            </span>
            <button className="secondary-btn mini" onClick={handleNewChat} disabled={running}>
              <Plus size={11} />
              <span>{settings.language === "ru" ? "Новый" : "New"}</span>
            </button>
          </div>
          <div className="ai-history-list">
            {sessions.map((sess) => {
              const active = sess.id === activeChatId;
              const label =
                sess.title ||
                (settings.language === "ru" ? "Новый чат" : "New Chat");
              const timeStr = new Date(sess.updatedAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              });
              return (
                <div
                  key={sess.id}
                  className={`ai-history-item ${active ? "active" : ""}`}
                >
                  <button
                    className="ai-history-select"
                    onClick={() => handleSelectChat(sess.id)}
                  >
                    <strong>{label}</strong>
                    <span className="ai-history-meta">
                      {sess.mode.toUpperCase()} · {sess.messages.length}{" "}
                      {settings.language === "ru" ? "сообщ." : "msgs"} · {timeStr}
                    </span>
                  </button>
                  <button
                    className="icon-btn"
                    title={settings.language === "ru" ? "Удалить чат" : "Delete chat"}
                    onClick={() => handleDeleteChat(sess.id)}
                  >
                    <X size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="ai-meta-bar">
        <div className="ai-mode-switch">
          <button
            className={`ai-mode-btn ${mode === "agent" ? "active" : ""}`}
            onClick={() => setMode("agent")}
          >
            {s.aiAgentMode}
          </button>
          <button
            className={`ai-mode-btn ${mode === "ask" ? "active" : ""}`}
            onClick={() => setMode("ask")}
          >
            {s.aiAskMode}
          </button>
        </div>
        <span className="ai-model-pill" title={settings.aiBaseUrl}>
          {settings.aiModel || s.aiNoModel} · MCP: {totalMcpTools}
        </span>
      </div>

      <div className="ai-messages-scroll">
        {messages.length === 0 ? (
          <div className="ai-empty">
            <Bot size={26} color="var(--accent)" />
            <strong>Velox {s.aiTitle}</strong>
            <p>{s.aiEmptyDesc}</p>
            {settings.aiProvider !== "ollama" && !settings.aiApiKey.trim() && (
              <button className="primary-btn" onClick={onOpenSettings}>
                {s.aiConfigureBtn}
              </button>
            )}
          </div>
        ) : (
          messages.map((m, idx) => {
            const isLast = idx === messages.length - 1;
            if (m.role === "tool") {
              const isToolOpen = Boolean(expandedTools[m.id]);
              return (
                <div key={m.id} className="ai-msg ai-msg-tool">
                  <div className="ai-tool-card">
                    <button
                      type="button"
                      className="ai-tool-toggle"
                      onClick={() =>
                        setExpandedTools((prev) => ({
                          ...prev,
                          [m.id]: !isToolOpen,
                        }))
                      }
                    >
                      <span className="ai-tool-title">
                        {isToolOpen ? (
                          <ChevronDown size={12} />
                        ) : (
                          <ChevronRight size={12} />
                        )}
                        <Wrench size={12} />
                        <span>{m.toolName}</span>
                      </span>
                      <span className="ai-fold-hint">
                        {isToolOpen
                          ? settings.language === "ru"
                            ? "Свернуть"
                            : "Collapse"
                          : settings.language === "ru"
                          ? "Развернуть"
                          : "Expand"}
                      </span>
                    </button>
                    {isToolOpen && (
                      <pre className="ai-tool-output">{m.content}</pre>
                    )}
                  </div>
                </div>
              );
            }

            const { extractedThinking, visibleContent } =
              m.role === "assistant"
                ? splitInlineThinkTags(m.content || "")
                : { extractedThinking: "", visibleContent: m.content || "" };
            const combinedThinking = [m.reasoning?.trim(), extractedThinking]
              .filter(Boolean)
              .join("\n\n");
            const isThinkingExpanded =
              expandedThinking[m.id] !== undefined
                ? expandedThinking[m.id]
                : Boolean(running && isLast && combinedThinking && !visibleContent);

            return (
              <div key={m.id} className={`ai-msg ai-msg-${m.role}`}>
                <div className="ai-msg-bubble">
                  <div className="ai-msg-role-row">
                    <span className="ai-msg-role">
                      {m.role === "user" ? s.aiYou : "Velox AI"}
                    </span>
                    {m.role === "assistant" && running && isLast && (
                      <span
                        key={activePhrase}
                        className="ai-live-status-pill"
                      >
                        <span className="ai-live-dot" />
                        <span>{activePhrase}...</span>
                      </span>
                    )}
                  </div>

                  {combinedThinking && (
                    <div className="ai-thinking-box">
                      <button
                        type="button"
                        className="ai-thinking-toggle"
                        onClick={() =>
                          setExpandedThinking((prev) => ({
                            ...prev,
                            [m.id]: !isThinkingExpanded,
                          }))
                        }
                      >
                        <span className="ai-thinking-title">
                          {isThinkingExpanded ? (
                            <ChevronDown size={13} />
                          ) : (
                            <ChevronRight size={13} />
                          )}
                          <Brain size={13} />
                          <span>
                            {settings.language === "ru"
                              ? "Ход мыслей"
                              : "Thought Process"}
                          </span>
                        </span>
                        <span className="ai-fold-hint">
                          {isThinkingExpanded
                            ? settings.language === "ru"
                              ? "Свернуть"
                              : "Collapse"
                            : settings.language === "ru"
                            ? "Развернуть"
                            : "Expand"}{" "}
                          · {combinedThinking.length}
                        </span>
                      </button>

                      {isThinkingExpanded && (
                        <div className="ai-thinking-body">{combinedThinking}</div>
                      )}
                    </div>
                  )}

                  {visibleContent ? (
                    <div className="ai-msg-text">{visibleContent}</div>
                  ) : m.role === "assistant" && running && isLast ? (
                    <div key={activePhrase} className="ai-fun-typing-line">
                      <span className="ai-fun-dots">
                        <i />
                        <i />
                        <i />
                      </span>
                      <span className="ai-fun-phrase">{activePhrase}...</span>
                    </div>
                  ) : !combinedThinking ? (
                    <div className="ai-msg-text">—</div>
                  ) : null}
                </div>
              </div>
            );
          })
        )}

        {approval && (
          <div className="ai-approval-card">
            <div className="ai-approval-title">
              <Terminal size={13} />
              <span>{s.aiRunCommandQ}</span>
            </div>
            <code className="ai-approval-cmd">{approval.command}</code>
            <div className="ai-approval-actions">
              <button
                className="primary-btn"
                onClick={() => approval.resolve(true)}
              >
                <Check size={13} />
                <span>{s.aiAllow}</span>
              </button>
              <button
                className="secondary-btn"
                onClick={() => approval.resolve(false)}
              >
                <X size={13} />
                <span>{s.aiDeny}</span>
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
            <span>{s.aiAddFile}</span>
          </button>
          <button
            type="button"
            className="secondary-btn mini"
            onClick={attachProblems}
          >
            <span>{s.aiAddProblems} ({problems.length})</span>
          </button>
        </div>

        <div className="ai-input-row">
          <textarea
            className="ai-textarea"
            rows={3}
            placeholder={
              mode === "agent" ? s.aiPlaceholderAgent : s.aiPlaceholderAsk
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
