import { Braces, Code2 } from "lucide-react";
import type { DocumentSymbolItem, UiLanguage } from "../types";
import { getStrings } from "../utils/i18n";

interface OutlinePanelProps {
  activeFileName: string | null;
  symbols: DocumentSymbolItem[];
  language: UiLanguage;
  onJumpToLine: (line: number) => void;
}

export function OutlinePanel({
  activeFileName,
  symbols,
  language,
  onJumpToLine,
}: OutlinePanelProps) {
  const s = getStrings(language);
  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title">
          {s.outlineTitle} {activeFileName ? `· ${activeFileName}` : ""}
        </span>
      </div>

      {!activeFileName ? (
        <div className="empty-sidebar">
          <p>{s.outlineOpenFile}</p>
        </div>
      ) : symbols.length === 0 ? (
        <div className="empty-sidebar">
          <p>{s.outlineNoSymbols}</p>
        </div>
      ) : (
        <div className="outline-scroll">
          {symbols.map((sym, idx) => (
            <button
              key={`${sym.line}:${sym.name}:${idx}`}
              className="outline-row"
              onClick={() => onJumpToLine(sym.line)}
            >
              <span className={`outline-kind kind-${sym.kind}`}>
                {sym.kind === "heading" ? (
                  <Code2 size={12} />
                ) : (
                  <Braces size={12} />
                )}
                <span>{sym.kind}</span>
              </span>
              <span className="outline-name">{sym.name}</span>
              <span className="outline-line">:{sym.line}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
