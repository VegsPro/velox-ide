import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { QuickFileItem, VeloxSettings } from "../types";
import { getStrings } from "../utils/i18n";
import { FileIcon } from "../utils/icons";

interface QuickOpenModalProps {
  open: boolean;
  files: QuickFileItem[];
  settings: VeloxSettings;
  onClose: () => void;
  onSelect: (path: string) => void;
}

function fuzzyScore(text: string, query: string): number {
  const t = text.toLowerCase();
  const q = query.toLowerCase().trim();
  if (!q) return 1;
  if (t === q) return 1000;
  if (t.includes(q)) return 500 - t.indexOf(q);

  let qi = 0;
  let score = 0;
  let streak = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      qi++;
      streak++;
      score += 10 + streak * 4;
    } else {
      streak = 0;
    }
  }
  return qi === q.length ? score : -1;
}

export function QuickOpenModal({
  open,
  files,
  settings,
  onClose,
  onSelect,
}: QuickOpenModalProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const s = getStrings(settings.language);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const filtered = useMemo(() => {
    if (!query.trim()) {
      return files.slice(0, 60);
    }
    return files
      .map((item) => ({
        item,
        score: Math.max(
          fuzzyScore(item.name, query) + 50,
          fuzzyScore(item.relativePath, query)
        ),
      }))
      .filter((entry) => entry.score >= 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 60)
      .map((entry) => entry.item);
  }, [files, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((i) =>
        filtered.length === 0 ? 0 : (i + 1) % filtered.length
      );
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((i) =>
        filtered.length === 0
          ? 0
          : (i - 1 + filtered.length) % filtered.length
      );
      return;
    }
    if (e.key === "Enter" && filtered[selectedIndex]) {
      e.preventDefault();
      onSelect(filtered[selectedIndex].path);
      onClose();
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="quick-open-modal"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="quick-open-input-row">
          <Search size={15} />
          <input
            ref={inputRef}
            type="text"
            className="quick-open-input"
            placeholder={s.quickOpenPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd className="kbd-hint">ESC</kbd>
        </div>

        <div className="quick-open-list">
          {filtered.length === 0 ? (
            <div className="quick-open-empty">{s.quickOpenEmpty}</div>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.path}
                className={`quick-open-item ${
                  idx === selectedIndex ? "selected" : ""
                }`}
                onClick={() => {
                  onSelect(item.path);
                  onClose();
                }}
              >
                <FileIcon
                  name={item.name}
                  isDir={false}
                  pack={
                    settings.iconPack === "minimal-text"
                      ? "velox-color"
                      : settings.iconPack
                  }
                  size="small"
                />
                <span className="quick-open-name">{item.name}</span>
                <span className="quick-open-rel">{item.relativePath}</span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
