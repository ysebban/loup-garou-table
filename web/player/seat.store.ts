import { storage } from '../shared/storage.ts';

export interface SavedSeat { token: string; name: string }

const store = storage('localStorage');
const key = (code: string) => `lg.live.${code}`;

/** Place gardée dans le navigateur : elle survit à un onglet fermé puis au QR rescanné. */
export const seatStore = {
  get(code: string): SavedSeat | null {
    try {
      const seat = JSON.parse(store.get(key(code)) ?? 'null');
      return typeof seat?.token === 'string' ? seat : null;
    } catch { return null; }
  },
  set: (code: string, seat: SavedSeat): void => store.set(key(code), JSON.stringify(seat)),
  clear: (code: string): void => store.remove(key(code)),
};
