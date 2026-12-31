import type { Winner } from '../game.model.ts';
import { type RuleModule, always } from './rule.ts';

const STORIES: Partial<Record<Winner, string>> = {
  village: 'Il ne reste qu’un loup face au maire. Le vote finirait à égalité, et le maire le condamnerait.',
  loups: 'Le village ne peut plus reprendre l’avantage : ni par un vote, ni par un pouvoir.',
  'loup-blanc': 'Le Loup blanc est face à sa dernière victime. Ni un vote ni un pouvoir ne peut l’arrêter.',
};

/**
 * La partie s'arrête dès que son issue est certaine, au lieu de faire jouer un dernier tour pour rien.
 * Au moindre doute (pouvoir encore disponible, couple de camps opposés, maire décisif), elle continue.
 */
export const denouement: RuleModule = {
  id: 'denouement',
  active: always,
  create(game) {
    let outcome: Winner | null = null;
    return {
      victory: {
        rank: 45,
        winner(alive) {
          const { night, mayor, afterDeaths } = game.state;
          const pack = alive.filter((p) => game.isWolf(p));
          const prey = alive.length - pack.length;
          outcome = null;
          if (!night || !pack.length || pack.length < prey || game.rules.some((rule) => rule.unsettles?.(alive))) return null;
          const chief = game.playerOf(mayor);
          // À égalité devant un vote, le maire tranche. Avant la nuit, la meute frappe d'abord et prend la majorité.
          if (afterDeaths === 'DEBATE' && pack.length === prey && chief && !game.isWolf(chief)) outcome = prey === 1 ? 'village' : null;
          else if (!pack.some((p) => game.isLoner(p))) outcome = 'loups';
          else if (pack.length === 1) outcome = 'loup-blanc';
          return outcome;
        },
        story: () => (outcome && STORIES[outcome]) ?? '',
      },
    };
  },
};
