import { useState } from "react";
import {
  FileText,
  Plug,
  Plus,
  RefreshCw,
  Trash2,
  Unplug,
  Wrench,
} from "lucide-react";
import { mcpApi } from "../api/tauri";
import type {
  McpServerConfig,
  McpServerSnapshot,
  VeloxSettings,
} from "../types";
import { getStrings } from "../utils/i18n";

interface McpPanelProps {
  settings: VeloxSettings;
  connectedServers: McpServerSnapshot[];
  onUpdateSettings: (next: VeloxSettings) => void;
  onRefreshServers: () => Promise<void>;
  onAttachResourceToAi: (label: string, content: string) => void;
  onNotify: (msg: string) => void;
}

export function McpPanel({
  settings,
  connectedServers,
  onUpdateSettings,
  onRefreshServers,
  onAttachResourceToAi,
  onNotify,
}: McpPanelProps) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [transport, setTransport] = useState<"stdio" | "http">("stdio");
  const [command, setCommand] = useState("npx");
  const [argsText, setArgsText] = useState(
    "-y @modelcontextprotocol/server-filesystem ."
  );
  const [url, setUrl] = useState("http://localhost:3000/mcp");
  const [busyId, setBusyId] = useState<string | null>(null);

  const connectedMap = new Map<string, McpServerSnapshot>();
  for (const s of connectedServers) {
    connectedMap.set(s.id, s);
  }

  const handleAddServer = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim() || "MCP Server";
    const id =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || `mcp-${Date.now()}`;

    const uniqueId = settings.mcpServers.some((s) => s.id === id)
      ? `${id}-${Date.now().toString().slice(-4)}`
      : id;

    const nextServer: McpServerConfig = {
      id: uniqueId,
      name: cleanName,
      transport,
      command: command.trim(),
      args: argsText
        .split(" ")
        .map((s) => s.trim())
        .filter(Boolean),
      env: {},
      url: url.trim(),
      enabled: true,
    };

    onUpdateSettings({
      ...settings,
      mcpServers: [...settings.mcpServers, nextServer],
    });
    setAdding(false);
    setName("");
  };

  const handleConnect = async (srv: McpServerConfig) => {
    setBusyId(srv.id);
    try {
      await mcpApi.connect({
        serverId: srv.id,
        transport: srv.transport,
        command: srv.command,
        args: srv.args,
        env: srv.env,
        url: srv.url,
      });
      await onRefreshServers();
      onNotify(`Connected MCP server: ${srv.name}`);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDisconnect = async (id: string) => {
    setBusyId(id);
    try {
      await mcpApi.disconnect(id);
      await onRefreshServers();
      onNotify(`Disconnected MCP server: ${id}`);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    await mcpApi.disconnect(id).catch(() => {});
    onUpdateSettings({
      ...settings,
      mcpServers: settings.mcpServers.filter((s) => s.id !== id),
    });
    await onRefreshServers();
  };

  const handleReadResource = async (serverId: string, uri: string) => {
    try {
      const res = await mcpApi.readResource(serverId, uri);
      onAttachResourceToAi(uri, JSON.stringify(res, null, 2));
      onNotify(`Attached MCP resource to AI Chat: ${uri}`);
    } catch (err) {
      onNotify(String(err));
    }
  };

  const s = getStrings(settings.language);
  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title">{s.mcpTitle}</span>
        <div className="sidebar-actions">
          <button
            className="icon-btn"
            title={s.mcpAddServer}
            onClick={() => setAdding((v) => !v)}
          >
            <Plus size={14} />
          </button>
          <button
            className="icon-btn"
            title={s.refresh}
            onClick={() => void onRefreshServers()}
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {adding && (
        <form className="mcp-add-form" onSubmit={handleAddServer}>
          <input
            type="text"
            className="setting-text-input full-width"
            placeholder="Server name (e.g. Filesystem)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <select
            className="select-input full-width"
            value={transport}
            onChange={(e) => setTransport(e.target.value as "stdio" | "http")}
          >
            <option value="stdio">Stdio Process (local)</option>
            <option value="http">HTTP / Streamable MCP (remote)</option>
          </select>

          {transport === "stdio" ? (
            <>
              <input
                type="text"
                className="setting-text-input full-width"
                placeholder="Command (e.g. npx, uvx, node)"
                value={command}
                onChange={(e) => setCommand(e.target.value)}
              />
              <input
                type="text"
                className="setting-text-input full-width"
                placeholder="Arguments (space-separated)"
                value={argsText}
                onChange={(e) => setArgsText(e.target.value)}
              />
            </>
          ) : (
            <input
              type="text"
              className="setting-text-input full-width"
              placeholder="https://example.com/mcp"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
            />
          )}

          <div className="mcp-form-actions">
            <button type="submit" className="primary-btn">
              {s.mcpAddSubmit}
            </button>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => setAdding(false)}
            >
              {s.mcpCancel}
            </button>
          </div>
        </form>
      )}

      <div className="mcp-scroll">
        {settings.mcpServers.length === 0 ? (
          <div className="empty-sidebar">
            <p>{s.mcpEmptyDesc}</p>
            <button className="primary-btn" onClick={() => setAdding(true)}>
              {s.mcpAddServer}
            </button>
          </div>
        ) : (
          settings.mcpServers.map((srv) => {
            const live = connectedMap.get(srv.id);
            const isConnected = Boolean(live);
            const isBusy = busyId === srv.id;

            return (
              <div key={srv.id} className="mcp-card">
                <div className="mcp-card-header">
                  <div className="mcp-card-title">
                    <span
                      className={`mcp-dot ${isConnected ? "online" : "offline"}`}
                    />
                    <strong>{srv.name}</strong>
                    <span className="count-pill">{srv.transport}</span>
                  </div>
                  <div className="mcp-card-actions">
                    {isConnected ? (
                      <button
                        className="icon-mini-btn"
                        title={s.mcpDisconnect}
                        disabled={isBusy}
                        onClick={() => void handleDisconnect(srv.id)}
                      >
                        <Unplug size={13} />
                      </button>
                    ) : (
                      <button
                        className="icon-mini-btn"
                        title={s.mcpConnect}
                        disabled={isBusy}
                        onClick={() => void handleConnect(srv)}
                      >
                        <Plug size={13} />
                      </button>
                    )}
                    <button
                      className="icon-mini-btn"
                      title={s.mcpDelete}
                      onClick={() => void handleDelete(srv.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="mcp-card-cmd">
                  {srv.transport === "http"
                    ? srv.url
                    : `${srv.command} ${srv.args.join(" ")}`}
                </div>

                {live && (
                  <div className="mcp-capabilities">
                    <div className="mcp-cap-label">
                      <Wrench size={11} />
                      <span>{s.mcpTools} ({live.tools.length})</span>
                    </div>
                    <div className="mcp-tool-chips">
                      {live.tools.map((t) => (
                        <span
                          key={t.name}
                          className="mcp-tool-chip"
                          title={t.description ?? t.name}
                        >
                          {t.name}
                        </span>
                      ))}
                    </div>

                    {live.resources.length > 0 && (
                      <>
                        <div className="mcp-cap-label">
                          <FileText size={11} />
                          <span>{s.mcpResources} ({live.resources.length})</span>
                        </div>
                        {live.resources.map((r) => (
                          <button
                            key={r.uri}
                            className="mcp-resource-btn"
                            title="Attach resource to AI Chat"
                            onClick={() => void handleReadResource(srv.id, r.uri)}
                          >
                            {r.name || r.uri}
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
