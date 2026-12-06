import { describe, expect, it } from 'vitest';
import type { Screen, Tab } from './nav';
import { restoreSession, snapshotSession } from './session';

const tab = (history: Screen[], index = history.length - 1, pinned = false): Tab => ({
  history,
  index,
  ...(pinned ? { pinned: true } : {}),
});
const E: Screen = { name: 'empty' };

describe('snapshotSession', () => {
  it("keeps each tab's current document and which tab was in front", () => {
    const s = snapshotSession(
      {
        tabs: [
          tab([E, { name: 'note', path: 'A.md' }]),
          tab([E, { name: 'edit', path: 'B.md' }], 1, true),
          tab([E, { name: 'artifact', path: 'C.html' }]),
        ],
        active: 1,
      },
      ['B.md', 'A.md'],
    );
    expect(s).toEqual({
      v: 1,
      tabs: [
        { path: 'A.md', mode: 'note' },
        { path: 'B.md', mode: 'edit', pinned: true },
        { path: 'C.html', mode: 'artifact' },
      ],
      active: 1,
      recents: ['B.md', 'A.md'],
    });
  });

  it('falls back to the last document when a tab is on settings/graph (peeking must not lose the note)', () => {
    const s = snapshotSession(
      { tabs: [tab([E, { name: 'note', path: 'A.md' }, { name: 'settings' }])], active: 0 },
      [],
    );
    expect(s.tabs).toEqual([{ path: 'A.md', mode: 'note' }]);
  });

  it('uses the current entry, not a later forward-history one', () => {
    const s = snapshotSession(
      { tabs: [tab([E, { name: 'note', path: 'A.md' }, { name: 'note', path: 'B.md' }], 1)], active: 0 },
      [],
    );
    expect(s.tabs).toEqual([{ path: 'A.md', mode: 'note' }]);
  });

  it('drops tabs that never showed a document and remaps the front tab', () => {
    const s = snapshotSession(
      {
        tabs: [tab([E, { name: 'note', path: 'A.md' }]), tab([E]), tab([E, { name: 'note', path: 'C.md' }])],
        active: 1, // the empty tab was in front → nearest kept tab before it
      },
      [],
    );
    expect(s.tabs.map((t) => t.path)).toEqual(['A.md', 'C.md']);
    expect(s.active).toBe(0);
  });
});

describe('restoreSession', () => {
  const all = () => true;

  it('rebuilds tabs shaped like newTab(screen) and keeps the front tab', () => {
    const r = restoreSession(
      {
        v: 1,
        tabs: [
          { path: 'A.md', mode: 'note' },
          { path: 'B.md', mode: 'edit', pinned: true },
        ],
        active: 1,
        recents: ['B.md'],
      },
      all,
    );
    expect(r).toEqual({
      tabs: [
        { history: [E, { name: 'note', path: 'A.md' }], index: 1 },
        { history: [E, { name: 'edit', path: 'B.md' }], index: 1, pinned: true },
      ],
      active: 1,
      recents: ['B.md'],
    });
  });

  it('drops notes that no longer exist and keeps the front tab pointing sensibly', () => {
    const exists = (p: string) => p !== 'B.md';
    const r = restoreSession(
      {
        v: 1,
        tabs: [
          { path: 'A.md', mode: 'note' },
          { path: 'B.md', mode: 'note' },
          { path: 'C.md', mode: 'note' },
        ],
        active: 1, // B is gone → A (the tab before it)
        recents: ['B.md', 'C.md'],
      },
      exists,
    );
    expect(r?.tabs.map((t) => (t.history[1] as { path: string }).path)).toEqual(['A.md', 'C.md']);
    expect(r?.active).toBe(0);
    expect(r?.recents).toEqual(['C.md']);
  });

  it('returns empty tabs (but recents) when every note is gone', () => {
    const r = restoreSession(
      { v: 1, tabs: [{ path: 'A.md', mode: 'note' }], active: 0, recents: ['Z.md'] },
      (p) => p === 'Z.md',
    );
    expect(r).toEqual({ tabs: [], active: 0, recents: ['Z.md'] });
  });

  it('round-trips a snapshot', () => {
    const nav = {
      tabs: [tab([E, { name: 'note', path: 'A.md' }]), tab([E, { name: 'edit', path: 'B.md' }])],
      active: 1,
    };
    expect(restoreSession(JSON.parse(JSON.stringify(snapshotSession(nav, []))), all)).toEqual({
      tabs: nav.tabs,
      active: 1,
      recents: [],
    });
  });

  it.each([
    null,
    'nope',
    { v: 2, tabs: [], active: 0, recents: [] },
    { v: 1, tabs: [{ path: 'A.md', mode: 'graph' }], active: 0, recents: [] },
    { v: 1, tabs: [{ path: 3, mode: 'note' }], active: 0, recents: [] },
    { v: 1, tabs: [], active: 0 },
  ])('rejects a corrupt or foreign save: %j', (bad) => {
    expect(restoreSession(bad, all)).toBeNull();
  });
});
