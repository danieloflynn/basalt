import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension, Range } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

/**
 * The editor body is set in the note text font (Settings → Text font), but some
 * markdown only reads right at fixed width: fenced/indented code (column
 * alignment, ASCII art) and GFM pipe tables (the raw `|` columns line up only
 * in a monospace face). Those lines get `cm-mono-line`, which pins them to the
 * mono stack. Runs in BOTH live preview and source mode. Inline `code` is
 * handled by the highlight style (tags.monospace), frontmatter by its own tags.
 */
export const MONO_BLOCK_NODES = new Set(['FencedCode', 'CodeBlock', 'Table']);

/** 1-based line numbers covered by mono block nodes, within [from, to]. */
export function monoBlockLines(state: EditorState, from = 0, to = state.doc.length): Set<number> {
  const lines = new Set<number>();
  syntaxTree(state).iterate({
    from,
    to,
    enter(node) {
      if (!MONO_BLOCK_NODES.has(node.name)) return;
      const first = state.doc.lineAt(node.from).number;
      const last = state.doc.lineAt(Math.max(node.from, node.to - 1)).number;
      for (let l = first; l <= last; l++) lines.add(l);
      return false; // no need to descend
    },
  });
  return lines;
}

const monoLine = Decoration.line({ class: 'cm-mono-line' });

function build(view: EditorView): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  const seen = new Set<number>();
  for (const { from, to } of view.visibleRanges) {
    for (const n of monoBlockLines(view.state, from, to)) {
      if (seen.has(n)) continue;
      seen.add(n);
      ranges.push(monoLine.range(view.state.doc.line(n).from));
    }
  }
  return Decoration.set(ranges, true);
}

export function monoBlocks(): Extension {
  return [
    ViewPlugin.fromClass(
      class {
        decorations: DecorationSet;
        constructor(view: EditorView) {
          this.decorations = build(view);
        }
        update(u: ViewUpdate) {
          // Tree changes arrive asynchronously as the parser catches up, so a
          // syntax-tree change counts as well as edits and viewport moves.
          if (
            u.docChanged ||
            u.viewportChanged ||
            syntaxTree(u.startState) !== syntaxTree(u.state)
          ) {
            this.decorations = build(u.view);
          }
        }
      },
      { decorations: (v) => v.decorations },
    ),
    EditorView.baseTheme({
      '.cm-mono-line': { fontFamily: 'var(--font-mono)' },
    }),
  ];
}
