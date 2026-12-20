import { useState } from "react";
import { CaseSensitive, Search } from "lucide-react";
import { fsApi } from "../api/tauri";
import type { SearchMatch } from "../types";

interface SearchPanelProps {
  workspacePath: string | null;
  onOpenMatch: (path: string, lineNumber: number) => void;
  onNotify: (msg: string) => void;
}

export function SearchPanel({
  workspacePath,
  onOpenMatch,
  onNotify,
}: SearchPanelProps) {
  const [query, setQuery] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [results, setResults] = useState<SearchMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchedOnce, setSearchedOnce] = useState(false);

  const runSearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!workspacePath || !query.trim()) {
      setResults([]);
      return;
    }
    setSearching(true);
    setSearchedOnce(true);
    try {
      const hits = await fsApi.searchInWorkspace(
        workspacePath,
        query,
        caseSensitive,
        300
      );
      setResults(hits);
    } catch (err) {
      onNotify(String(err));
    } finally {
      setSearching(false);
    }
  };

  // Group results by relativePath
  const grouped = new Map<string, SearchMatch[]>();
  for (const item of results) {
    const list = grouped.get(item.relativePath) ?? [];
    list.push(item);
    grouped.set(item.relativePath, list);
  }

  return (
    <div className="sidebar-pane">
      <div className="sidebar-header">
        <span className="sidebar-title">SEARCH</span>
      </div>

      {!workspacePath ? (
        <div className="empty-sidebar">
          <p>Open a folder first to search across project files.</p>
        </div>
      ) : (
        <div className="search-pane-body">
          <form className="search-form" onSubmit={runSearch}>
            <div className="search-input-wrap">
              <Search size={14} className="search-input-icon" />
              <input
                type="text"
                className="text-input"
                placeholder="Search in project..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <button
                type="button"
                className={`toggle-chip ${caseSensitive ? "active" : ""}`}
                onClick={() => setCaseSensitive((v) => !v)}
                title="Match Case"
              >
                <CaseSensitive size={14} />
              </button>
            </div>
            <button type="submit" className="secondary-btn" disabled={searching}>
              {searching ? "Searching..." : "Find"}
            </button>
          </form>

          {searchedOnce && (
            <div className="search-summary">
              {results.length} {results.length === 1 ? "result" : "results"} in{" "}
              {grouped.size} {grouped.size === 1 ? "file" : "files"}
            </div>
          )}

          <div className="search-results-scroll">
            {Array.from(grouped.entries()).map(([relPath, fileMatches]) => (
              <div key={relPath} className="search-group">
                <div className="search-group-header" title={relPath}>
                  <span className="search-file-name">{relPath}</span>
                  <span className="count-pill">{fileMatches.length}</span>
                </div>
                {fileMatches.map((m, idx) => (
                  <button
                    key={`${m.path}:${m.lineNumber}:${idx}`}
                    className="search-match-row"
                    onClick={() => onOpenMatch(m.path, m.lineNumber)}
                  >
                    <span className="match-line-num">{m.lineNumber}</span>
                    <span className="match-line-text">{m.lineText.trim()}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
