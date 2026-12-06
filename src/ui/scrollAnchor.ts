/**
 * Keep your place when switching a note between reading and editing.
 *
 * Both screens continuously record the SOURCE line (1-based, whole file incl.
 * frontmatter) at the top of their viewport. When a screen mounts and the last
 * recording is for the same note but from the OTHER mode, it scrolls to that
 * line. Because only the most recent recording is kept, this fires exactly for
 * a reading ⇄ editing toggle (whichever control triggered it: header button,
 * desktop pane header, command palette, hotkey); opening a different note in
 * between overwrites it, so ordinary navigation still opens at the top.
 */

export type AnchorMode = 'reading' | 'editing';

interface Anchor {
  path: string;
  mode: AnchorMode;
  line: number;
}

let last: Anchor | null = null;

export function recordTopLine(path: string, mode: AnchorMode, line: number): void {
  last = { path, mode, line: Math.max(1, Math.floor(line)) };
}

/**
 * The line to restore when `path` mounts in `mode`, or null (fresh open, same
 * mode, or the previous screen was at the very top).
 */
export function anchorFor(path: string, mode: AnchorMode): number | null {
  if (!last || last.path !== path || last.mode === mode || last.line <= 1) return null;
  return last.line;
}

/** Test hook. */
export function clearScrollAnchor(): void {
  last = null;
}

/**
 * Reading view: given stamped blocks (source line, offset of the block's top
 * from the scroller's top edge, in px), the source line at the top of the
 * viewport — the last block that starts at or above the edge (a block that
 * began above and still fills the top counts). Null when no block qualifies.
 */
export function topBlockLine(
  blocks: ReadonlyArray<{ line: number; top: number }>,
  slackPx = 4,
): number | null {
  let best: number | null = null;
  for (const b of blocks) {
    if (b.top <= slackPx) best = best === null ? b.line : Math.max(best, b.line);
  }
  return best;
}

/**
 * Reading view restore: the stamped block to align with the top edge for a
 * target source line — the latest block starting at or before it.
 */
export function blockForLine<T extends { line: number }>(
  blocks: readonly T[],
  target: number,
): T | null {
  let best: T | null = null;
  for (const b of blocks) {
    if (b.line <= target && (!best || b.line >= best.line)) best = b;
  }
  return best;
}
