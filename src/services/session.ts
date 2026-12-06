import { Preferences } from '@capacitor/preferences';
import { vaultDir } from '@/engine';
// nav is a dependency-free store, so reading/writing it from a service adds no
// cycle; this is the one service that persists UI (workspace) state.
import { useNav } from '@/state/nav';
import { restoreSession, snapshotSession } from '@/state/session';
import { useVault } from './vault';

/**
 * Persists the workspace session (open tabs + recents) per vault and restores
 * it when that vault loads, so relaunching the app reopens your last note.
 *
 * Binding: the service saves only while it is BOUND to the vault the engine is
 * pointed at. Every vault switch calls setVaultDir(new) and then nav.reset()
 * before re-initializing — without the binding check, that reset would write
 * an empty session over the new vault's saved one before it was restored (or
 * over the old vault's, if keyed by the previous vault). Re-binding happens in
 * `onVaultReady`, after the new vault's files are loaded and its session is
 * restored. A re-initialize of the SAME vault (after a sync pull) is a no-op.
 */

const KEY_PREFIX = 'basalt.session.';
const SAVE_DEBOUNCE_MS = 400;

let bound: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let installed = false;

const storageKey = (dir: string) => KEY_PREFIX + dir;

function exists(path: string): boolean {
  const { notes, files } = useVault.getState();
  return notes.has(path) || files.some((f) => f.path === path);
}

/** Write the current session now (if bound to the active vault). */
export async function flushSession(): Promise<void> {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const dir = bound;
  if (dir === null || dir !== vaultDir()) return;
  const session = snapshotSession(useNav.getState(), useVault.getState().recents);
  await Preferences.set({ key: storageKey(dir), value: JSON.stringify(session) }).catch(
    () => undefined,
  );
}

function scheduleSave(): void {
  if (bound === null || bound !== vaultDir()) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void flushSession(), SAVE_DEBOUNCE_MS);
}

/**
 * Called after every VaultService.initialize(). When the engine points at a
 * vault this service isn't bound to (app launch, vault switch), restore that
 * vault's saved session and bind to it.
 */
export async function onVaultReady(): Promise<void> {
  const dir = vaultDir();
  if (bound === dir) return;
  bound = null; // nothing saves while we restore
  try {
    const { value } = await Preferences.get({ key: storageKey(dir) });
    const restored = value ? restoreSession(JSON.parse(value), exists) : null;
    if (restored && dir === vaultDir()) {
      useVault.setState({ recents: restored.recents });
      // Only fill an untouched workspace: never clobber navigation that already
      // happened (e.g. a note opened from the share sheet during startup).
      const nav = useNav.getState();
      const untouched =
        nav.tabs.length === 1 && nav.tabs[0].history.every((s) => s.name === 'empty');
      if (restored.tabs.length > 0 && untouched) {
        useNav.setState({ tabs: restored.tabs, active: restored.active });
      }
    } else if (dir === vaultDir()) {
      useVault.setState({ recents: [] }); // never carry another vault's recents over
    }
  } catch {
    // A corrupt save just means starting fresh.
  }
  if (dir === vaultDir()) bound = dir;
}

/** Start saving on every tab/recents change. Idempotent. */
export function installSessionPersistence(): () => void {
  if (installed) return () => undefined;
  installed = true;
  const unNav = useNav.subscribe((s, prev) => {
    if (s.tabs !== prev.tabs || s.active !== prev.active) scheduleSave();
  });
  const unVault = useVault.subscribe((s, prev) => {
    if (s.recents !== prev.recents) scheduleSave();
  });
  return () => {
    installed = false;
    unNav();
    unVault();
  };
}

/** Test hook: forget the binding (fresh app state). */
export function resetSessionForTests(): void {
  bound = null;
  if (timer) clearTimeout(timer);
  timer = null;
}
