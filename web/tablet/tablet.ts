import './tablet.css';
import { TabletChannel } from '../../src/channels.ts';
import type { TabletTable } from '../../src/game/game.messages.ts';
import type { Display } from '../../src/room/room.messages.ts';
import { PROTOCOL } from '../../src/shared/protocol.ts';
import { contract } from '../shared/contract.ts';
import { ROOT, TEST } from '../shared/root.ts';
import { startTablet } from './tablet.page.ts';

if (TEST) void import('../test-mode/test-mode.ts');
else startTablet<Display, TabletTable, never>({
  route: `${ROOT}mj`,
  home: ROOT,
  socket: ROOT,
  storageKey: 'lg.table',
  contract: contract(TabletChannel),
  texts: { eyebrow: 'Table collective', create: 'Créer la table' },
  opening: (config) => ({ t: 'create', v: PROTOCOL, config }),
  closed: () => null,
  fresh: () => false,
  table: (message) => message,
  opened() {},
  left() {},
});
