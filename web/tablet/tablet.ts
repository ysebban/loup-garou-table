import './tablet.css';
import { TabletChannel } from '../../src/channels.ts';
import type { TabletTable } from '../../src/game/game.messages.ts';
import type { Display } from '../../src/room/room.messages.ts';
import { PROTOCOL } from '../../src/shared/protocol.ts';
import { lobby } from '../room/lobby.view.ts';
import { contract } from '../shared/contract.ts';
import { startTablet } from './tablet.page.ts';


startTablet<Display, TabletTable, never>({
  route: '/mj',
  home: '/',
  socket: '',
  storageKey: 'lg.table',
  contract: contract(TabletChannel),
  texts: { eyebrow: 'Table collective', create: 'Créer la table' },
  opening: (config) => ({ t: 'create', v: PROTOCOL, config }),
  closed: () => null,
  fresh: () => false,
  table: (message) => message,
  lobby,
  opened() {},
  left() {},
});
