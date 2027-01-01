import type { Game } from '../game/game.core.ts';
import type { PlayerRepository } from '../player/player.repository.ts';

/** Une table : sa tablette, ses places et sa partie. */
/** `phone` : connexion qui attend l'accord de la tablette. `number` : affiché des deux côtés, jamais réutilisé. */
export interface SeatClaim { readonly phone: number; readonly number: number }

export interface Room {
  readonly code: string;
  /** Secret remis à la seule tablette d'origine. Il n'apparaît ni dans le QR ni dans une adresse. */
  readonly tabletKey: string;
  readonly players: PlayerRepository;
  readonly game: Game;
  tablet: number | null;
  /** Places demandées depuis un autre navigateur. */
  readonly claims: Map<string, SeatClaim>;
  /** Dernier numéro donné à une demande. */
  lastClaim: number;
  /** Instant où la dernière connexion est partie, ou null si quelqu'un est là. */
  emptySince: number | null;
}
