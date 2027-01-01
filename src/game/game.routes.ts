import { nightRoute, playerRoute, tabletRoute } from '../transport/route.ts';
import { Compose } from '../room/room.messages.ts';
import { recompose } from './game.setup.ts';
import { Advance, Act, NightInput } from './game.messages.ts';

export const actRoute = playerRoute('act', Act, (command, { game }, player) => game.act(player, command));
export const nightInputRoute = nightRoute('night_input', NightInput, (input, { game }, player) => game.nightInput(input, player));

export const composeRoute = tabletRoute('compose', Compose, (census, { game }) => {
  game.compose(recompose(game.config, census));
  return 'all';
});

export const advanceRoute = tabletRoute('advance', Advance, ({ turn, stage }, { game }) => game.advance(turn, stage));
