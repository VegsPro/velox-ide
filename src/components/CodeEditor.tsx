import { useEffect, useRef } from "react";
import { Compartment, EditorState } from "@codemirror/state";
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
} from "@codemirror/language";
import { highlightSelectionMatches, searchKeymap } from "@codemirror/search";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from "@codemirror/autocomplete";
import { oneDark } from "@codemirror/theme-one-dark";
import { detectLanguage } from "../utils/language";

interface CodeEditorProps {
  tabId: string;
  filePath: string;
  content: string;
  jumpLine?: number;
  onChange: (value: string) => void;
  onSave: () => void;
  onCursorChange: (line: number, col: number) => void;
}

const veloxEditorTheme = EditorView.theme({
  "&": {
    height: "100%",
    fontSize: "13.5px",
    backgroundColor: "#0e1116",
  },
  ".cm-scroller": {
    fontFamily:
      "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
    lineHeight: "1.6",
  },
  ".cm-gutters": {
    backgroundColor: "#0e1116",
    borderRight: "1px solid #1e2430",
    color: "#525d73",
  },
  ".cm-activeLineGutter": {
    backgroundColor: "#161b24",
    color: "#abb2bf",
  },
  ".cm-activeLine": {
    backgroundColor: "#151a23",
  },
});

export function CodeEditor({
  tabId,
  filePath,
  content,
  jumpLine,
  onChange,
  onSave,
  onCursorChange,
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const langCompartmentRef = useRef(new Compartment());

  const onChangeRef = useRef(onChange);
  const onSaveRef = useRef(onSave);
  const onCursorRef = useRef(onCursorChange);
  onChangeRef.current = onChange;
  onSaveRef.current = onSave;
  onCursorRef.current = onCursorChange;

  // Create editor once per tab mount
  useEffect(() => {
    const parent = hostRef.current;
    if (!parent) return;

    const langExt = detectLanguage(filePath).extension();
    const langCompartment = langCompartmentRef.current;

    const state = EditorState.create({
      doc: content,
      extensions: [
        lineNumbers(),
        highlightActiveLineGutter(),
        history(),
        foldGutter(),
        drawSelection(),
        indentOnInput(),
        bracketMatching(),
        closeBrackets(),
        autocompletion(),
        highlightActiveLine(),
        highlightSelectionMatches(),
        oneDark,
        veloxEditorTheme,
        langCompartment.of(langExt ? [langExt] : []),
        keymap.of([
          {
            key: "Mod-s",
            run: () => {
              onSaveRef.current();
              return true;
            },
          },
          indentWithTab,
          ...closeBracketsKeymap,
          ...defaultKeymap,
          ...searchKeymap,
          ...historyKeymap,
          ...foldKeymap,
          ...completionKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            onChangeRef.current(update.state.doc.toString());
          }
          if (update.selectionSet || update.docChanged) {
            const head = update.state.selection.main.head;
            const lineInfo = update.state.doc.lineAt(head);
            onCursorRef.current(lineInfo.number, head - lineInfo.from + 1);
          }
        }),
      ],
    });

    const view = new EditorView({ state, parent });
    viewRef.current = view;

    const head = view.state.selection.main.head;
    const lineInfo = view.state.doc.lineAt(head);
    onCursorRef.current(lineInfo.number, head - lineInfo.from + 1);

    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Re-create only when switching tabs (tabId changes)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabId]);

  // Sync external content updates (e.g. reload or rename)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== content) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: content },
      });
    }
  }, [content]);

  // Reconfigure language if file extension changes
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const langExt = detectLanguage(filePath).extension();
    view.dispatch({
      effects: langCompartmentRef.current.reconfigure(langExt ? [langExt] : []),
    });
  }, [filePath]);

  // Jump to line when requested from Search panel
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !jumpLine || jumpLine < 1) return;
    const clamped = Math.min(jumpLine, view.state.doc.lines);
    const line = view.state.doc.line(clamped);
    view.dispatch({
      selection: { anchor: line.from },
      effects: EditorView.scrollIntoView(line.from, { y: "center" }),
    });
    view.focus();
  }, [jumpLine, tabId]);

  return <div ref={hostRef} className="codemirror-host" />;
}
