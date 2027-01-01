import { TEST } from '../shared/root.ts';
import { storage } from '../shared/storage.ts';

export interface SavedSeat { token: string; name: string }

const store = storage('localStorage');
const key = (code: string) => `lg.live.${code}`;
/** Mode test : l'écran d'un robot tient sa place de la fin de son adresse, jamais envoyée au serveur HTTP, car tous partagent le stockage du navigateur. */
const robot = TEST ? new URLSearchParams(location.hash.slice(1)).get('robot') : null;

/** Place gardée dans le navigateur : elle survit à un onglet fermé puis au QR rescanné. */
export const seatStore = {
  get(code: string): SavedSeat | null {
    if (robot) return { token: robot, name: '' };
    try {
      const seat = JSON.parse(store.get(key(code)) ?? 'null');
      return typeof seat?.token === 'string' ? seat : null;
    } catch { return null; }
  },
  set(code: string, seat: SavedSeat): void { if (!robot) store.set(key(code), JSON.stringify(seat)); },
  clear(code: string): void { if (!robot) store.remove(key(code)); },
};
