import { playerRoute, tabletRoute } from '../transport/route.ts';
import { Advance, Act, NightInput } from './game.messages.ts';

export const actRoute = playerRoute('act', Act, (command, { game }, player) => game.act(player, command));
export const nightInputRoute = tabletRoute('night_input', NightInput, (input, { game }) => game.nightInput(input));

export const advanceRoute = tabletRoute('advance', Advance, ({ turn, stage }, { game }) => game.advance(turn, stage));
