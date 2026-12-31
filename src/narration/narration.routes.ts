import { TabletChannel } from '../channels.ts';
import { outlet } from '../transport/connection.ts';
import { tabletRoute } from '../transport/route.ts';
import { narrationFor } from './narration.core.ts';
import { Narrate } from './narration.messages.ts';
import type { NameRepository } from './names.repository.ts';
import type { NarrationRepository } from './narration.repository.ts';

const toTablet = outlet('tablette', TabletChannel);

export const narrateRoute = (bank: NarrationRepository | null, names: NameRepository | null) =>
  tabletRoute('narrate', Narrate, ({ turn }, { game }, tablet) => {
    const narration = narrationFor(game, turn, bank, names);
    if (narration) tablet.send(toTablet, narration);
    return null;
  });
