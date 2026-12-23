import { useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
  Laptop,
  RefreshCw,
  Smartphone,
  Tablet,
  Terminal,
  Trash2,
} from "lucide-react";
import { fsApi } from "../api/tauri";
import type { UiLanguage } from "../types";

interface HtmlPreviewProps {
  filePath: string;
  workspacePath: string | null;
  htmlContent: string;
  language: UiLanguage;
  onOpenInBrowser: (url: string, snapshotHtml?: string) => void;
}

interface PreviewConsoleEntry {
  level: "log" | "warn" | "error";
  text: string;
  time: string;
}

function resolveRelPath(baseFile: string, href: string): string | null {
  if (/^(https?:|data:|blob:|\/\/|#)/i.test(href.trim())) return null;
  const cleanHref = href.split(/[?#]/)[0].trim();
  if (!cleanHref) return null;
  const normBase = baseFile.replace(/\\/g, "/");
  const idx = normBase.lastIndexOf("/");
  const baseDir = idx >= 0 ? normBase.slice(0, idx) : "";
  const combined = `${baseDir}/${cleanHref}`.replace(/\\/g, "/");
  const parts = combined.split("/");
  const stack: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") stack.pop();
    else stack.push(part);
  }
  return (normBase.startsWith("/") ? "/" : "") + stack.join("/");
}

export function HtmlPreview({
  filePath,
  workspacePath,
  htmlContent,
  language,
  onOpenInBrowser,
}: HtmlPreviewProps) {
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [reloadNonce, setReloadNonce] = useState(0);
  const [inlinedAssets, setInlinedAssets] = useState<Record<string, string>>({});
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [consoleLogs, setConsoleLogs] = useState<PreviewConsoleEntry[]>([]);

  useEffect(() => {
    const assetHrefs = new Set<string>();
    const linkRe = /<link[^>]+href=["']([^"']+)["'][^>]*>/gi;
    const scriptRe = /<script[^>]+src=["']([^"']+)["'][^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = linkRe.exec(htmlContent))) {
      if (m[1].toLowerCase().includes(".css")) assetHrefs.add(m[1]);
    }
    while ((m = scriptRe.exec(htmlContent))) {
      assetHrefs.add(m[1]);
    }

    if (assetHrefs.size === 0 || !workspacePath) {
      setInlinedAssets({});
      return;
    }

    let cancelled = false;
    void Promise.all(
      Array.from(assetHrefs).map(async (href) => {
        const resolved = resolveRelPath(filePath, href);
        if (!resolved) return null;
        try {
          const text = await fsApi.readFile(resolved);
          return [href, text] as const;
        } catch {
          return null;
        }
      })
    ).then((items) => {
      if (cancelled) return;
      const map: Record<string, string> = {};
      for (const it of items) {
        if (it) map[it[0]] = it[1];
      }
      setInlinedAssets(map);
    });

    return () => {
      cancelled = true;
    };
  }, [filePath, workspacePath, htmlContent, reloadNonce]);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      const data = ev.data as { source?: string; level?: string; text?: string } | null;
      if (!data || data.source !== "velox-html-preview") return;
      const lvl =
        data.level === "error" || data.level === "warn" ? data.level : "log";
      const time = new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      setConsoleLogs((prev) => [
        ...prev.slice(-80),
        { level: lvl, text: String(data.text ?? ""), time },
      ]);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const srcDoc = useMemo(() => {
    let processed = htmlContent;
    for (const [href, assetText] of Object.entries(inlinedAssets)) {
      const escapedHref = href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (href.toLowerCase().includes(".css")) {
        const linkRegex = new RegExp(
          `<link[^>]+href=["']${escapedHref}["'][^>]*>`,
          "gi"
        );
        processed = processed.replace(linkRegex, `<style>\n${assetText}\n</style>`);
      } else {
        const scriptRegex = new RegExp(
          `<script[^>]+src=["']${escapedHref}["'][^>]*>\\s*</script>`,
          "gi"
        );
        processed = processed.replace(
          scriptRegex,
          `<script>\n${assetText}\n</script>`
        );
      }
    }

    const hookScript = `<script>
(function(){
  var send = function(level, args){
    try {
      var text = Array.prototype.slice.call(args).map(function(a){
        if (typeof a === 'object') { try { return JSON.stringify(a); } catch(e){} }
        return String(a);
      }).join(' ');
      parent.postMessage({ source: 'velox-html-preview', level: level, text: text }, '*');
    } catch(e){}
  };
  ['log','warn','error'].forEach(function(fn){
    var orig = console[fn];
    console[fn] = function(){ send(fn, arguments); if (orig) return orig.apply(console, arguments); };
  });
  window.addEventListener('error', function(e){
    send('error', [e.message + (e.lineno ? ' (line ' + e.lineno + ')' : '')]);
  });
})();
</script>`;

    if (processed.includes("<head>")) {
      return processed.replace("<head>", `<head>${hookScript}`);
    }
    if (processed.includes("<html>")) {
      return processed.replace("<html>", `<html><head>${hookScript}</head>`);
    }
    return `<!doctype html><html><head><meta charset="utf-8">${hookScript}</head><body>${processed}</body></html>`;
  }, [htmlContent, inlinedAssets]);

  const widthPx =
    viewport === "mobile" ? "375px" : viewport === "tablet" ? "768px" : "100%";

  return (
    <div className="html-preview-shell">
      <div className="html-preview-toolbar">
        <div className="html-preview-group">
          <span className="html-preview-badge">HTML LIVE</span>
          <div className="html-viewport-switch">
            <button
              className={`html-vp-btn ${viewport === "desktop" ? "active" : ""}`}
              onClick={() => setViewport("desktop")}
              title="Desktop 100%"
            >
              <Laptop size={13} />
            </button>
            <button
              className={`html-vp-btn ${viewport === "tablet" ? "active" : ""}`}
              onClick={() => setViewport("tablet")}
              title="Tablet 768px"
            >
              <Tablet size={13} />
            </button>
            <button
              className={`html-vp-btn ${viewport === "mobile" ? "active" : ""}`}
              onClick={() => setViewport("mobile")}
              title="Mobile 375px"
            >
              <Smartphone size={13} />
            </button>
          </div>
        </div>

        <div className="html-preview-group">
          <button
            className="secondary-btn mini"
            onClick={() => {
              setConsoleLogs([]);
              setReloadNonce((n) => n + 1);
            }}
            title={language === "ru" ? "Обновить" : "Refresh"}
          >
            <RefreshCw size={12} />
            <span>{language === "ru" ? "Обновить" : "Reload"}</span>
          </button>
          <button
            className={`secondary-btn mini ${consoleOpen ? "active" : ""}`}
            onClick={() => setConsoleOpen((v) => !v)}
          >
            <Terminal size={12} />
            <span>
              {language === "ru" ? "Консоль" : "Console"} ({consoleLogs.length})
            </span>
          </button>
          <button
            className="secondary-btn mini"
            onClick={() => onOpenInBrowser(`preview://${filePath.split("/").pop()}`, srcDoc)}
            title={
              language === "ru"
                ? "Открыть во встроенном браузере"
                : "Open in Built-in Browser"
            }
          >
            <ExternalLink size={12} />
          </button>
        </div>
      </div>

      <div className="html-preview-stage">
        <iframe
          key={`${filePath}-${reloadNonce}`}
          title="HTML Live Preview"
          className="html-preview-iframe"
          style={{ width: widthPx }}
          sandbox="allow-scripts allow-forms allow-modals"
          srcDoc={srcDoc}
        />
      </div>

      {consoleOpen && (
        <div className="html-preview-console">
          <div className="html-console-head">
            <span>{language === "ru" ? "Консоль предпросмотра" : "Preview Console"}</span>
            <button
              className="icon-btn"
              onClick={() => setConsoleLogs([])}
              title={language === "ru" ? "Очистить" : "Clear"}
            >
              <Trash2 size={12} />
            </button>
          </div>
          <div className="html-console-list">
            {consoleLogs.length === 0 ? (
              <div className="html-console-empty">
                {language === "ru"
                  ? "Ошибок и сообщений console.log пока нет."
                  : "No console output yet."}
              </div>
            ) : (
              consoleLogs.map((entry, idx) => (
                <div key={idx} className={`html-console-row level-${entry.level}`}>
                  <span className="html-console-time">{entry.time}</span>
                  <span>{entry.text}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
