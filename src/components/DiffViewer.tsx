interface DiffViewerProps {
  filePath: string;
  staged: boolean;
  diff: string;
}

export function DiffViewer({ filePath, staged, diff }: DiffViewerProps) {
  const lines = diff ? diff.split("\n") : [];

  return (
    <div className="diff-viewer">
      <div className="diff-toolbar">
        <span className="diff-path">{filePath}</span>
        <span className={`diff-badge ${staged ? "staged" : "unstaged"}`}>
          {staged ? "Staged (Index)" : "Working Tree"}
        </span>
      </div>

      {lines.length === 0 ? (
        <div className="diff-empty">No textual differences to display.</div>
      ) : (
        <div className="diff-lines">
          {lines.map((line, index) => {
            let kind = "ctx";
            if (line.startsWith("+++") || line.startsWith("---")) {
              kind = "meta";
            } else if (line.startsWith("@@")) {
              kind = "hunk";
            } else if (line.startsWith("+")) {
              kind = "add";
            } else if (line.startsWith("-")) {
              kind = "del";
            } else if (
              line.startsWith("diff ") ||
              line.startsWith("index ")
            ) {
              kind = "meta";
            }

            return (
              <div key={index} className={`diff-line diff-${kind}`}>
                <span className="diff-ln">{index + 1}</span>
                <span className="diff-code">{line || " "}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
