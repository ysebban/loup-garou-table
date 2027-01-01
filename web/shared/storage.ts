import { TEST } from './root.ts';

/** Une table publique et une table de test peuvent porter le même code, sur la même adresse. */
const PREFIX = TEST ? 'test.' : '';

/** Stockage du navigateur, avec repli en mémoire quand il est refusé (navigation privée). */
export function storage(kind: 'localStorage' | 'sessionStorage') {
  const memory = new Map<string, string>();
  return {
    get(key: string): string | null {
      try { return window[kind].getItem(PREFIX + key) ?? memory.get(key) ?? null; } catch { return memory.get(key) ?? null; }
    },
    set(key: string, value: string): void {
      memory.set(key, value);
      try { window[kind].setItem(PREFIX + key, value); } catch { /* repli mémoire */ }
    },
    remove(key: string): void {
      memory.delete(key);
      try { window[kind].removeItem(PREFIX + key); } catch { /* repli mémoire */ }
    },
  };
}
