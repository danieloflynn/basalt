import type { Screen, Tab } from './nav';

/**
 * Workspace session — what was open when the app last ran, so a relaunch lands
 * back on the same notes (Obsidian restores its workspace the same way).
 *
 * Pure snapshot/restore logic; persistence lives in `src/services/session.ts`.
 * Only each tab's CURRENT document is kept (not its back/forward stack):
 * history entries can point at notes that later vanish, and a relaunch is a
 * fresh start for navigation. Screens that aren't a document (settings, graph,
 * history, an empty tab) are dropped.
 */

export type SessionMode = 'note' | 'edit' | 'artifact';

export interface SessionTab {
  path: string;
  mode: SessionMode;
  pinned?: boolean;
}

export interface Session {
  v: 1;
  tabs: SessionTab[];
  /** Index into `tabs` of the tab that was in front. */
  active: number;
  /** Most-recent-first note paths (the quick switcher's recents). */
  recents: string[];
}

const RESTORABLE: ReadonlySet<Screen['name']> = new Set(['note', 'edit', 'artifact']);

/**
 * The document a tab is showing — or, when it's on a non-document screen
 * (settings, graph, history), the last document it showed before that, so
 * peeking at Settings and then backgrounding the app doesn't lose your note.
 * Null when the tab never showed a document.
 */
function tabDocument(tab: Tab): SessionTab | null {
  for (let i = Math.min(tab.index, tab.history.length - 1); i >= 0; i--) {
    const screen = tab.history[i];
    if (!screen || !RESTORABLE.has(screen.name) || !('path' in screen) || !screen.path) continue;
    return {
      path: screen.path,
      mode: screen.name as SessionMode,
      ...(tab.pinned ? { pinned: true } : {}),
    };
  }
  return null;
}

export function snapshotSession(
  nav: { tabs: Tab[]; active: number },
  recents: readonly string[],
): Session {
  const tabs: SessionTab[] = [];
  let active = 0;
  nav.tabs.forEach((tab, i) => {
    const doc = tabDocument(tab);
    // The front tab maps to its own slot, or (if it shows no document) to the
    // nearest kept tab before it.
    if (i === nav.active) active = doc ? tabs.length : Math.max(0, tabs.length - 1);
    if (doc) tabs.push(doc);
  });
  return { v: 1, tabs, active, recents: [...recents] };
}

/**
 * Rebuild nav tabs from a saved session, dropping documents that no longer
 * exist (deleted or renamed elsewhere and pulled in by sync). Returns null for
 * a missing/corrupt save; `tabs` may come back empty (every document gone), in
 * which case the caller leaves the empty workspace alone but still keeps recents.
 * Each restored tab gets the same shape `newTab(screen)` builds — an empty
 * screen behind the document — so Back from it behaves like a fresh tab.
 */
export function restoreSession(
  session: unknown,
  exists: (path: string) => boolean,
): { tabs: Tab[]; active: number; recents: string[] } | null {
  if (!isSession(session)) return null;
  const tabs: Tab[] = [];
  let active = 0;
  session.tabs.forEach((t, i) => {
    if (i === session.active) active = Math.max(0, tabs.length - (exists(t.path) ? 0 : 1));
    if (!exists(t.path)) return;
    const screen: Screen = { name: t.mode, path: t.path };
    tabs.push({ history: [{ name: 'empty' }, screen], index: 1, ...(t.pinned ? { pinned: true } : {}) });
  });
  const recents = session.recents.filter(exists);
  return { tabs, active: Math.max(0, Math.min(active, tabs.length - 1)), recents };
}

function isSession(x: unknown): x is Session {
  if (!x || typeof x !== 'object') return false;
  const s = x as Partial<Session>;
  return (
    s.v === 1 &&
    Array.isArray(s.tabs) &&
    s.tabs.every(
      (t) =>
        !!t &&
        typeof t.path === 'string' &&
        (t.mode === 'note' || t.mode === 'edit' || t.mode === 'artifact'),
    ) &&
    typeof s.active === 'number' &&
    Array.isArray(s.recents) &&
    s.recents.every((r) => typeof r === 'string')
  );
}
