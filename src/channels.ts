// Catalogue des messages ordinaires, par sens et par audience.
// Il alimente les validateurs du serveur, ceux du navigateur et le document AsyncAPI.
import { Type } from './shared/schema.ts';
import { Advance, Act, NightInput, Personal, TabletTable } from './game/game.messages.ts';
import { Create, Display, Watch } from './room/room.messages.ts';
import { Join, Joined, NameTake, Say } from './player/player.messages.ts';
import { Narrate, Narration } from './narration/narration.messages.ts';
import { ErrorMessage, Ping, Pong } from './transport/transport.messages.ts';

export const fromTablet = { Ping, Create, Watch, Advance, NightInput, Narrate };
export const fromPlayer = { Ping, Join, Act, Say };
export const toTablet = { Pong, ErrorMessage, Display, TabletTable, Narration };
export const toPlayer = { Pong, ErrorMessage, Joined, Personal, NameTake };

export const TabletChannel = Type.Union([Pong, ErrorMessage, Display, TabletTable, Narration]);
export const PlayerChannel = Type.Union([Pong, ErrorMessage, Joined, Personal, NameTake]);
