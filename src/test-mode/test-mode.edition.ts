import { createHash, timingSafeEqual } from 'node:crypto';
import { type EditionFactory, tableEdition } from '../edition.ts';
import type { Game } from '../game/game.core.ts';
import type { Stage } from '../game/game.model.ts';
import { tabletTable } from '../game/game.views.ts';
import { openRoom } from '../room/room.core.ts';
import { seatTablet, supersede } from '../room/room.routes.ts';
import { check } from '../shared/errors.ts';
import { outlet } from '../transport/connection.ts';
import { openingRoute, tabletRoute } from '../transport/route.ts';
import { Robots } from './robots.core.ts';
import { CreateTest, Drive, TestTable } from './test-mode.messages.ts';

const PREFIX = '/admin';
const toTester = outlet('test', TestTable);
/** Un appel de nuit change de stade sans changer de tour. */
const stageOf = ({ state }: Game): Stage | null => (state.phase === 'NIGHT' ? state.current!.stage : null);
/** Adresse du mode test, que PUBLIC_URL finisse déjà par /admin ou non. */
export const testUrl = (base: string): string => base.replace(/(\/admin)?\/*$/, PREFIX);

/**
 * Le même jeu sous /admin/, avec des robots. Une vraie personne y rejoint la table comme d'habitude.
 * `keyHash` : empreinte SHA-256 de la clé demandée pour ouvrir une table, ou null en local.
 */
export const testEdition = (keyHash: string | null): EditionFactory => (context) => {
  const game = tableEdition({ ...context, baseUrl: (tablet) => testUrl(context.baseUrl(tablet)) });
  const robots = new Robots(context.random);
  const opens = (key: string) => keyHash === null
    || timingSafeEqual(createHash('sha256').update(key).digest(), Buffer.from(keyHash, 'hex'));
  return {
    ...game,
    pages(url) {
      if (url.pathname === PREFIX) return { redirect: `${PREFIX}/${url.search}` };
      if (!url.pathname.startsWith(`${PREFIX}/`)) return null;
      const inner = new URL(url);
      inner.pathname = url.pathname.slice(PREFIX.length);
      const page = game.pages(inner);
      return page && typeof page === 'object' ? { redirect: PREFIX + page.redirect } : page;
    },
    showTable: (tablet, room) => tablet.send(toTester, {
      t: 'test_table', stage: stageOf(room.game), table: tabletTable(room.game, room.code),
      robots: robots.of(room).map((robot) => ({ id: robot.id, role: robot.role, token: robots.isHeld(robot) ? robot.token : null })),
    }),
    tick: (room) => robots.play(room),
    routes: (deps) => [
      ...game.routes(deps).filter(({ type }) => type !== 'create'),
      openingRoute('create_test', CreateTest, ({ key, config }, tablet) => {
        check(opens(key), 'FORBIDDEN', 'Ouvre le mode test avec son lien secret.');
        const room = openRoom(deps, config);
        return seatTablet(deps, tablet, room, room.tabletKey);
      }),
      tabletRoute('drive', Drive, (command, room) => {
        const { game: { state }, game } = room;
        if ('id' in command) {
          supersede(deps.connections, robots.hold(room, command.id, command.kind === 'take'), 'robot rendu');
          return 'tablet';
        }
        // Un ordre en retard couperait la réponse suivante.
        check(command.turn === state.turn && command.stage === stageOf(game), 'STALE', 'Étape terminée.');
        if (command.kind === 'fill') {
          robots.fill(room);
          return 'all';
        }
        check(state.until !== null && !game.paused, 'FORBIDDEN', 'Cette étape n’a pas de délai.');
        state.until = game.now();
        return game.tick();
      }),
    ],
  };
};
