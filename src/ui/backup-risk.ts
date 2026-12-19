import type { State } from '../workflow/machine';

/** Whether the session backup is kept in this browser (its state is stored). */
export function keptInBrowser(s: State): boolean {
  const l = s.library;
  if (!l || !l.current || l.error) return false;
  return l.states.some((st) => st.contentId === l.current);
}

/**
 * The session backup is the only copy: neither kept in this browser nor saved as a ZIP.
 * A write that fails, a reconnect or start over would lose it (guard-unkept-backup D1).
 */
export function backupAtRisk(s: State): boolean {
  return !!s.backup && !s.zipSaved && !keptInBrowser(s);
}
