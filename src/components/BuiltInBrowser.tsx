import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Globe,
  Laptop,
  RefreshCw,
  Shield,
  Smartphone,
  Tablet,
} from "lucide-react";
import { browserApi } from "../api/tauri";
import type { UiLanguage } from "../types";

interface BuiltInBrowserProps {
  initialUrl?: string;
  initialHtmlSnapshot?: string;
  language: UiLanguage;
}

const BOOKMARKS = [
  { label: "localhost:3000", url: "http://localhost:3000" },
  { label: "localhost:5173", url: "http://localhost:5173" },
  { label: "localhost:8000", url: "http://localhost:8000" },
  { label: "localhost:5000", url: "http://127.0.0.1:5000" },
  { label: "example.com", url: "https://example.com" },
  { label: "MDN Docs", url: "https://developer.mozilla.org" },
];

function normalizeInputUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "http://localhost:5173";
  if (/^[a-zA-Z]+:\/\//.test(trimmed)) return trimmed;
  if (trimmed.startsWith("localhost") || /^\d+\.\d+\.\d+\.\d+/.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return `https://${trimmed}`;
}

export function BuiltInBrowser({
  initialUrl,
  initialHtmlSnapshot,
  language,
}: BuiltInBrowserProps) {
  const [history, setHistory] = useState<string[]>([
    initialUrl || "http://localhost:5173",
  ]);
  const [histIdx, setHistIdx] = useState(0);
  const currentUrl = history[histIdx] ?? "http://localhost:5173";
  const [urlDraft, setUrlDraft] = useState(currentUrl);
  const [renderMode, setRenderMode] = useState<"frame" | "proxy">(
    initialHtmlSnapshot ? "proxy" : "frame"
  );
  const [viewport, setViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchedHtml, setFetchedHtml] = useState<string>(initialHtmlSnapshot ?? "");
  const [fetchedStatus, setFetchedStatus] = useState<number | null>(null);

  useEffect(() => {
    setUrlDraft(currentUrl);
  }, [currentUrl]);

  const loadProxySnapshot = async (targetUrl: string) => {
    if (targetUrl.startsWith("preview://")) {
      if (initialHtmlSnapshot) setFetchedHtml(initialHtmlSnapshot);
      return;
    }
    setLoading(true);
    setFetchError(null);
    try {
      const res = await browserApi.fetchPreview(targetUrl);
      setFetchedStatus(res.status);
      const baseTag = `<base href="${res.url.replace(/"/g, "&quot;")}">`;
      const html = res.html.includes("<head>")
        ? res.html.replace("<head>", `<head>${baseTag}`)
        : `${baseTag}${res.html}`;
      setFetchedHtml(html);
    } catch (err) {
      setFetchError(String(err));
    } finally {
      setLoading(false);
    }
  };

  const navigateTo = (rawUrl: string, overrideMode?: "frame" | "proxy") => {
    const target = rawUrl.startsWith("preview://")
      ? rawUrl
      : normalizeInputUrl(rawUrl);
    const nextHist = [...history.slice(0, histIdx + 1), target];
    setHistory(nextHist);
    setHistIdx(nextHist.length - 1);
    setUrlDraft(target);
    setFetchError(null);
    const effectiveMode = overrideMode ?? renderMode;
    if (effectiveMode === "proxy") {
      void loadProxySnapshot(target);
    } else {
      setReloadKey((k) => k + 1);
    }
  };

  const handleReload = () => {
    if (renderMode === "proxy") {
      void loadProxySnapshot(currentUrl);
    } else {
      setReloadKey((k) => k + 1);
    }
  };

  const openExternal = () => {
    if (currentUrl.startsWith("preview://")) return;
    const bridge = (
      window as unknown as {
        VeloxAndroidUpdater?: { openUrl?: (u: string) => void };
      }
    ).VeloxAndroidUpdater;
    if (bridge?.openUrl) bridge.openUrl(currentUrl);
    else window.open(currentUrl, "_blank", "noopener,noreferrer");
  };

  const widthPx =
    viewport === "mobile" ? "375px" : viewport === "tablet" ? "768px" : "100%";

  return (
    <div className="browser-shell">
      <div className="browser-topbar">
        <div className="browser-nav-btns">
          <button
            className="icon-btn"
            disabled={histIdx <= 0}
            onClick={() => {
              const prev = histIdx - 1;
              setHistIdx(prev);
              if (renderMode === "proxy") void loadProxySnapshot(history[prev]);
            }}
            title="Back"
          >
            <ArrowLeft size={14} />
          </button>
          <button
            className="icon-btn"
            disabled={histIdx >= history.length - 1}
            onClick={() => {
              const next = histIdx + 1;
              setHistIdx(next);
              if (renderMode === "proxy") void loadProxySnapshot(history[next]);
            }}
            title="Forward"
          >
            <ArrowRight size={14} />
          </button>
          <button
            className="icon-btn"
            onClick={handleReload}
            title={language === "ru" ? "Обновить" : "Reload"}
          >
            <RefreshCw size={14} className={loading ? "spin-icon" : ""} />
          </button>
        </div>

        <form
          className="browser-url-form"
          onSubmit={(e) => {
            e.preventDefault();
            navigateTo(urlDraft);
          }}
        >
          <Globe size={13} color="var(--text-muted)" />
          <input
            type="text"
            className="browser-url-input"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="http://localhost:5173 or https://..."
          />
          <button type="submit" className="secondary-btn mini">
            {language === "ru" ? "Перейти" : "Go"}
          </button>
        </form>

        <div className="browser-right-controls">
          <div className="browser-mode-toggle" title="Switch Live Frame / IDE Proxy Fetch">
            <button
              className={`browser-mode-btn ${renderMode === "frame" ? "active" : ""}`}
              onClick={() => {
                setRenderMode("frame");
                setReloadKey((k) => k + 1);
              }}
            >
              Live Frame
            </button>
            <button
              className={`browser-mode-btn ${renderMode === "proxy" ? "active" : ""}`}
              onClick={() => {
                setRenderMode("proxy");
                void loadProxySnapshot(currentUrl);
              }}
              title={
                language === "ru"
                  ? "Загрузка через Rust + Прокси IDE (обходит X-Frame-Options)"
                  : "Fetch via Rust + IDE Proxy (bypasses X-Frame-Options)"
              }
            >
              <Shield size={11} />
              <span>IDE Fetch</span>
            </button>
          </div>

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

          <button
            className="icon-btn"
            onClick={openExternal}
            title={
              language === "ru"
                ? "Открыть во внешнем браузере"
                : "Open in External Browser"
            }
          >
            <ExternalLink size={14} />
          </button>
        </div>
      </div>

      <div className="browser-bookmarks">
        {BOOKMARKS.map((bm) => (
          <button
            key={bm.url}
            className="browser-bookmark-chip"
            onClick={() => navigateTo(bm.url)}
          >
            {bm.label}
          </button>
        ))}
        {renderMode === "proxy" && fetchedStatus !== null && (
          <span className="browser-status-chip">HTTP {fetchedStatus} (IDE Fetch)</span>
        )}
      </div>

      <div className="browser-stage">
        {fetchError ? (
          <div className="browser-error-box">
            <strong>
              {language === "ru"
                ? "Не удалось загрузить страницу"
                : "Failed to load page"}
            </strong>
            <p>{fetchError}</p>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="primary-btn" onClick={handleReload}>
                {language === "ru" ? "Повторить" : "Retry"}
              </button>
              <button className="secondary-btn" onClick={openExternal}>
                {language === "ru" ? "Открыть снаружи" : "Open External"}
              </button>
            </div>
          </div>
        ) : renderMode === "proxy" ? (
          <iframe
            key={`proxy-${currentUrl}-${reloadKey}`}
            title="Built-in Browser (Proxy Fetch)"
            className="browser-iframe"
            style={{ width: widthPx }}
            sandbox="allow-scripts allow-forms allow-same-origin"
            srcDoc={
              fetchedHtml ||
              `<html><body style="font-family:sans-serif;padding:24px;color:#999;">${
                loading ? "Loading..." : "Enter a URL above."
              }</body></html>`
            }
          />
        ) : (
          <iframe
            key={`frame-${currentUrl}-${reloadKey}`}
            title="Built-in Browser"
            className="browser-iframe"
            style={{ width: widthPx }}
            src={currentUrl.startsWith("preview://") ? undefined : currentUrl}
            srcDoc={currentUrl.startsWith("preview://") ? fetchedHtml : undefined}
          />
        )}
      </div>
    </div>
  );
}
