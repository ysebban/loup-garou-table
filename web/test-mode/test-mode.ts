import '../tablet/tablet.css';
import './test-mode.css';
import { Narration } from '../../src/narration/narration.messages.ts';
import { Claims, type Display, Display as DisplaySchema } from '../../src/room/room.messages.ts';
import { PROTOCOL } from '../../src/shared/protocol.ts';
import { Type } from '../../src/shared/schema.ts';
import { type CreateTest, type Drive, TestTable } from '../../src/test-mode/test-mode.messages.ts';
import { ErrorMessage, Pong } from '../../src/transport/transport.messages.ts';
import { contract } from '../shared/contract.ts';
import { ROOT } from '../shared/root.ts';
import { storage } from '../shared/storage.ts';
import { startTablet } from '../tablet/tablet.page.ts';
import { TestPanel } from './test-panel.view.ts';

const KEY = 'lg.cle';
const store = storage('sessionStorage');
// Après « # », la clé n'est pas envoyée au serveur HTTP et n'entre dans aucun journal.
function keepKey(): void {
  const given = new URLSearchParams(location.hash.slice(1)).get('cle');
  if (!given) return;
  store.set(KEY, given);
  // Elle ne doit pas non plus partir avec une capture ou un lien partagé.
  history.replaceState(null, '', location.pathname + location.search);
}
keepKey();
// Le lien collé dans un onglet déjà ouvert ne recharge pas la page.
addEventListener('hashchange', keepKey);

const panel = new TestPanel();
startTablet<Display, TestTable, CreateTest | Drive>({
  route: `${ROOT}mj`,
  home: ROOT,
  socket: ROOT,
  storageKey: 'lg.table',
  contract: contract(Type.Union([Pong, ErrorMessage, DisplaySchema, Claims, TestTable, Narration])),
  texts: { eyebrow: 'Mode test', create: 'Créer la table de test' },
  opening: (config) => ({ t: 'create_test', v: PROTOCOL, key: store.get(KEY) ?? '', config }),
  closed: () => null,
  fresh: () => false,
  table(message, send) {
    panel.draw(message, send);
    return message.table;
  },
  opened() {},
  left() { panel.clear(); },
});
