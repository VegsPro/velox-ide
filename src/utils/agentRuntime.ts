/**
 * Module-level AI agent task registry.
 * Survives AiPanel hide/show and chat switches. Does not cancel work on UI unmount.
 */

export type AgentTaskStatus =
  | "queued"
  | "running"
  | "thinking"
  | "tool"
  | "waiting"
  | "completed"
  | "failed"
  | "cancelled";

export interface AgentTask {
  id: string;
  chatId: string;
  title: string;
  status: AgentTaskStatus;
  createdAt: number;
  startedAt?: number;
  finishedAt?: number;
  currentTool?: string;
  error?: string;
}

type Listener = () => void;

const tasks = new Map<string, AgentTask>();
const cancelled = new Set<string>();
const listeners = new Set<Listener>();
const TASKS_KEY = "velox.agentTasks.v1";

function emit() {
  listeners.forEach((l) => {
    try {
      l();
    } catch {
      /* ignore */
    }
  });
  persist();
}

function persist() {
  try {
    const list = Array.from(tasks.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 30);
    localStorage.setItem(TASKS_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export function loadPersistedTasks(): void {
  try {
    const raw = localStorage.getItem(TASKS_KEY);
    if (!raw) return;
    const list = JSON.parse(raw) as AgentTask[];
    for (const t of list) {
      // Mark interrupted in-progress tasks after reload
      if (
        t.status === "running" ||
        t.status === "thinking" ||
        t.status === "tool" ||
        t.status === "queued" ||
        t.status === "waiting"
      ) {
        t.status = "failed";
        t.error = "Interrupted by app restart";
        t.finishedAt = Date.now();
      }
      tasks.set(t.id, t);
    }
  } catch {
    /* ignore */
  }
}

loadPersistedTasks();

export function subscribeAgentTasks(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function listAgentTasks(): AgentTask[] {
  return Array.from(tasks.values()).sort((a, b) => b.createdAt - a.createdAt);
}

export function activeAgentTaskCount(): number {
  return listAgentTasks().filter((t) =>
    ["queued", "running", "thinking", "tool", "waiting"].includes(t.status)
  ).length;
}

export function createAgentTask(chatId: string, title: string): string {
  const id = `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  tasks.set(id, {
    id,
    chatId,
    title: title.slice(0, 80) || "Agent task",
    status: "running",
    createdAt: Date.now(),
    startedAt: Date.now(),
  });
  cancelled.delete(id);
  emit();
  return id;
}

export function updateAgentTask(
  id: string,
  patch: Partial<AgentTask>
): void {
  const t = tasks.get(id);
  if (!t) return;
  Object.assign(t, patch);
  emit();
}

export function isTaskCancelled(id: string): boolean {
  return cancelled.has(id);
}

export function cancelAgentTask(id: string): void {
  cancelled.add(id);
  updateAgentTask(id, {
    status: "cancelled",
    finishedAt: Date.now(),
  });
}

export function completeAgentTask(id: string, error?: string): void {
  updateAgentTask(id, {
    status: error ? "failed" : "completed",
    error,
    finishedAt: Date.now(),
    currentTool: undefined,
  });
}
