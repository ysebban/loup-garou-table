import type { Role } from '../game/game.model.ts';

export interface Player {
  readonly id: string;
  /** Ouvre la place. Renouvelé quand elle change de main. */
  token: string;
  readonly name: string;
  /** Le prénom tel qu'Estelle le lit. Corrigé par son propriétaire s'il est mal prononcé. */
  spoken: string;
  alive: boolean;
  ready: boolean;
  /** Présence à la table. Distincte de la connexion : une place fictive est présente sans téléphone. */
  online: boolean;
  /** Identifiant de la connexion active, s'il y en a une. */
  connection: number | null;
  role: Role | null;
}
