import { check } from '../shared/errors.ts';
import { randomId } from '../shared/random.ts';
import type { Player } from './player.model.ts';
import type { PlayerRepository } from './player.repository.ts';

export const cleanName = (name: string, length = 20) => name.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, length);

export function takeSeat(players: PlayerRepository, name: string, seats: number): Player {
  check(players.size < seats, 'FULL', 'Table complète.');
  const clean = cleanName(name);
  check(clean, 'BAD_NAME', 'Choisis un prénom.');
  check(!players.byName(clean), 'NAME_TAKEN', 'Prénom déjà pris.');
  const player: Player = {
    id: randomId(8), token: randomId(24), name: clean, spoken: clean,
    alive: true, ready: false, online: false, connection: null, role: null,
  };
  players.add(player);
  return player;
}

export function reclaimSeat(players: PlayerRepository, token: string): Player {
  const player = players.byToken(token);
  check(player, 'BAD_TOKEN', 'Ce téléphone n’a plus de place à la table. Entre ton pseudo pour revenir.');
  return player;
}

/** Lie un téléphone à une place et rend la connexion qu'il remplace. */
export function connect(player: Player, connection: number): number | null {
  const replaced = player.connection;
  player.connection = connection;
  player.online = true;
  return replaced;
}

/** `closed` : la page a été fermée. Un téléphone verrouillé ou hors réseau perd sa connexion, pas sa présence. */
export function disconnect(player: Player, closed: boolean): void {
  player.connection = null;
  player.online = !closed;
}
