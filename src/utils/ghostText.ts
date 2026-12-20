import {
  StateEffect,
  StateField,
  type Extension,
  Prec,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
  keymap,
} from "@codemirror/view";

export const setGhostTextEffect = StateEffect.define<{
  pos: number;
  text: string;
} | null>();

class GhostTextWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }

  toDOM(): HTMLElement {
    const span = document.createElement("span");
    span.className = "cm-ghost-text";
    span.textContent = this.text;
    return span;
  }

  ignoreEvent(): boolean {
    return true;
  }
}

export interface GhostTextState {
  pos: number;
  text: string;
  decorations: DecorationSet;
}

export const ghostTextField = StateField.define<GhostTextState | null>({
  create() {
    return null;
  },
  update(value, tr) {
    for (const effect of tr.effects) {
      if (effect.is(setGhostTextEffect)) {
        if (!effect.value || !effect.value.text) return null;
        const { pos, text } = effect.value;
        const clamped = Math.min(pos, tr.state.doc.length);
        const deco = Decoration.widget({
          widget: new GhostTextWidget(text),
          side: 1,
        }).range(clamped);
        return {
          pos: clamped,
          text,
          decorations: Decoration.set([deco]),
        };
      }
    }
    if (tr.docChanged || tr.selection) {
      return null;
    }
    return value;
  },
  provide: (field) =>
    EditorView.decorations.from(field, (val) =>
      val ? val.decorations : Decoration.none
    ),
});

export function createGhostTextExtension(): Extension[] {
  const ghostKeymap = Prec.highest(
    keymap.of([
      {
        key: "Tab",
        run(view) {
          const ghost = view.state.field(ghostTextField, false);
          if (!ghost || !ghost.text) return false;
          view.dispatch({
            changes: { from: ghost.pos, to: ghost.pos, insert: ghost.text },
            selection: { anchor: ghost.pos + ghost.text.length },
            effects: setGhostTextEffect.of(null),
          });
          return true;
        },
      },
      {
        key: "Escape",
        run(view) {
          const ghost = view.state.field(ghostTextField, false);
          if (!ghost) return false;
          view.dispatch({ effects: setGhostTextEffect.of(null) });
          return true;
        },
      },
    ])
  );

  return [ghostTextField, ghostKeymap];
}
