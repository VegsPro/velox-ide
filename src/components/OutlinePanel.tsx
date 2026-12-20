import { Braces, Code2 } from "lucide-react";
import type { DocumentSymbolItem } from "../types";

interface OutlinePanelProps {
  activeFileName: string | null;
  symbols: DocumentSymbolItem[];
  onJumpToLine: (line: number) => void;
}

export function OutlinePanel({
  activeFileName,
  symbols,
  onJumpToLine,
}: OutlinePanelProps) {
  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title">
          OUTLINE {activeFileName ? `· ${activeFileName}` : ""}
        </span>
      </div>

      {!activeFileName ? (
        <div className="empty-sidebar">
          <p>Open a source file to inspect functions, classes, structs, and headings.</p>
        </div>
      ) : symbols.length === 0 ? (
        <div className="empty-sidebar">
          <p>No AST symbols found in this file.</p>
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
