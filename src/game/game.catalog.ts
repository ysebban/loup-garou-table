import type { Role } from './game.model.ts';

type Moment = readonly [moment: string, text: string];

export interface RoleText {
  readonly name: string;
  readonly camp: string;
  /** Rubrique du livret quand le camp peut changer en cours de partie. */
  readonly group?: 'Changent de camp' | 'Jouent pour eux';
  readonly goal: string;
  /** Trois phrases courtes, chacune précédée de son moment. Elles tiennent à l'écran pendant l'appui. */
  readonly lines: readonly [Moment, ...Moment[]];
  /** Précisions du livret, absentes de la carte. */
  readonly more: string;
}

/** Textes publics des cartes, partagés avec les écrans, dans l'ordre où la tablette les propose. */
export const ROLE_CATALOG: Record<Role, RoleText> = {
  'loup-garou': {
    name: 'Loup-garou', camp: 'La meute',
    goal: 'Dévore tous les autres habitants sans te faire démasquer.',
    lines: [
      ['La nuit', 'Réveille-toi avec la meute. Choisissez une victime en silence, puis un seul loup confirme sur la tablette.'],
      ['Le jour', 'Joue l’innocent. Accuse, doute et vote comme un villageois.'],
      ['À savoir', 'Si personne ne confirme à temps, il n’y a pas de victime.'],
    ],
    more: 'Un loup ne peut pas dévorer un autre loup. La meute gagne quand il ne reste plus qu’elle.',
  },
  villageois: {
    name: 'Villageois', camp: 'Le village',
    goal: 'Démasque et élimine tous les loups-garous.',
    lines: [
      ['La nuit', 'Tu dors. Garde les yeux fermés, même si tu entends du bruit.'],
      ['Le jour', 'Cherche qui accuse trop vite, qui se tait, qui change d’avis. Puis vote.'],
      ['À savoir', 'Tu peux tout dire, même prétendre avoir un autre rôle.'],
    ],
    more: 'Tu n’as pas de pouvoir, mais ta voix compte autant que celle des autres. Ne montre jamais ta carte.',
  },
  voyante: {
    name: 'Voyante', camp: 'Le village',
    goal: 'Découvre les loups et guide le village vers eux.',
    lines: [
      ['La nuit', 'Désigne une personne sur la tablette. Sa carte s’affiche six secondes, pour toi seule.'],
      ['Le jour', 'Oriente les soupçons sans te dévoiler : les loups te cherchent.'],
      ['À savoir', 'Tu peux regarder une carte chaque nuit.'],
    ],
    more: 'Personne ne peut confirmer ce que tu as vu. Avec l’option Somnambulisme, le rôle que tu as vu est annoncé à tous le matin. Le nom de la personne reste secret. La carte du Chien-loup ou de l’Enfant sauvage ne dit pas son camp.',
  },
  sorciere: {
    name: 'Sorcière', camp: 'Le village',
    goal: 'Utilise tes deux potions au meilleur moment.',
    lines: [
      ['La nuit', 'La tablette te montre la victime des loups. Tu peux la sauver, et empoisonner quelqu’un.'],
      ['Le jour', 'Cache ce que tu sais : une nuit sans mort te trahit vite.'],
      ['À savoir', 'Chaque potion sert une seule fois dans la partie.'],
    ],
    more: 'Tu peux te sauver toi-même, utiliser les deux potions la même nuit, ou ne rien faire. Si le Salvateur bloque la morsure, tu ne vois aucune victime. Sa protection ne fonctionne pas sur la Petite fille.',
  },
  chasseur: {
    name: 'Chasseur', camp: 'Le village',
    goal: 'Si tu tombes, emporte un loup avec toi.',
    lines: [
      ['La nuit', 'Tu dors.'],
      ['À ta mort', 'Ton téléphone te demande une cible. Elle meurt avec toi.'],
      ['À savoir', 'Garde ton téléphone près de toi : le village attend ton tir.'],
    ],
    more: 'Tu tires quelle que soit la cause de ta mort : les loups, le vote, le poison ou le chagrin d’amour.',
  },
  cupidon: {
    name: 'Cupidon', camp: 'Le village',
    goal: 'Lie deux personnes, puis aide le village à survivre.',
    lines: [
      ['1re nuit', 'Désigne deux amoureux sur la tablette. Tu peux te choisir.'],
      ['Ensuite', 'Tu joues comme un simple villageois.'],
      ['À savoir', 'Si l’un des amoureux meurt, l’autre meurt de chagrin.'],
    ],
    more: 'Sans réponse à temps, on te rappelle la nuit suivante. S’ils sont de camps opposés, ils changent de but : ils doivent finir seuls en vie, tous les deux.',
  },
  salvateur: {
    name: 'Salvateur', camp: 'Le village',
    goal: 'Devine qui les loups vont attaquer, et protège cette personne.',
    lines: [
      ['La nuit', 'Désigne une personne sur la tablette. La Petite fille reste vulnérable.'],
      ['Le jour', 'Repère qui les loups ont intérêt à faire taire.'],
      ['À savoir', 'Tu peux te protéger, mais jamais la même personne deux nuits de suite.'],
    ],
    more: 'Ta protection n’arrête ni le poison ni le vote. Elle n’a aucun effet sur la Petite fille.',
  },
  'petite-fille': {
    name: 'Petite fille', camp: 'Le village',
    goal: 'Espionne les loups sans te faire prendre.',
    lines: [
      ['La nuit', 'Pendant l’appel des loups, tu peux entrouvrir les yeux.'],
      ['Le jour', 'Fais deviner ce que tu as vu, sans dire comment tu le sais.'],
      ['À savoir', 'Si un loup te surprend, la meute peut te dévorer à la place de sa victime.'],
    ],
    more: 'Tu n’espionnes que les loups, jamais les autres rôles. Le Salvateur ne peut pas te protéger.',
  },
  marionnettiste: {
    name: 'Marionnettiste', camp: 'Le village',
    goal: 'Survis aux loups, puis fais-toi comprendre sans un mot.',
    lines: [
      ['La nuit', 'Tu dors. À la première attaque des loups, ta marionnette meurt à ta place.'],
      ['Ensuite', 'Tu restes en jeu, mais tu ne parles plus. Tu votes et tu fais des gestes.'],
      ['À savoir', 'Quand ta marionnette casse, tout le village apprend ton rôle.'],
    ],
    more: 'Une deuxième attaque des loups, le vote, le poison ou le chagrin t’éliminent normalement. Si le Salvateur ou la Sorcière te sauve, ta marionnette reste intacte.',
  },
  renard: {
    name: 'Renard', camp: 'Le village',
    goal: 'Flaire où se cachent les loups.',
    lines: [
      ['La nuit', 'Désigne trois personnes sur la tablette. Tu apprends s’il y a au moins un loup parmi elles.'],
      ['Le jour', 'Croise tes réponses pour resserrer les soupçons.'],
      ['À savoir', 'S’il n’y a aucun loup dans le groupe, tu perds ton flair pour toujours.'],
    ],
    more: 'Tu peux passer ton tour et garder ton flair, ou te mettre toi-même dans le groupe. La tablette ne dit ni combien de loups, ni lesquels.',
  },
  chevalier: {
    name: 'Chevalier à l’épée rouillée', camp: 'Le village',
    goal: 'Démasque les loups. S’ils te dévorent, ton épée te vengera.',
    lines: [
      ['La nuit', 'Tu dors.'],
      ['Si les loups te dévorent', 'Un loup de la meute, tiré au sort, tombe malade. Il meurt à la tombée de la nuit suivante.'],
      ['À savoir', 'Le vote et le poison ne déclenchent pas la rouille.'],
    ],
    more: 'Le tirage se fait parmi tous les loups en vie pendant l’attaque. Si le loup malade meurt avant le soir, la rouille s’éteint avec lui.',
  },
  idiot: {
    name: 'Idiot du village', camp: 'Le village',
    goal: 'Démasque les loups, et laisse les autres te croire inoffensif.',
    lines: [
      ['La nuit', 'Tu dors.'],
      ['Si le village t’élimine', 'Ton rôle est annoncé et tu restes en vie, mais tu ne votes plus.'],
      ['À savoir', 'Cette grâce ne sert qu’une fois. Les loups, eux, te tuent normalement.'],
    ],
    more: 'Après ta grâce, tu peux toujours parler et débattre. Un deuxième vote contre toi t’élimine. Tu ne peux plus être maire : si tu l’étais, tu perds la mairie.',
  },
  'chien-loup': {
    name: 'Chien-loup', camp: 'Le camp de ton choix', group: 'Changent de camp',
    goal: 'Choisis ton camp, puis fais-le gagner.',
    lines: [
      ['1re nuit', 'Choisis en secret sur la tablette : le village, ou la meute.'],
      ['Ensuite', 'Côté village, tu dors. Côté meute, tu chasses avec les loups chaque nuit.'],
      ['À savoir', 'Ton choix est définitif, et personne ne l’apprend.'],
    ],
    more: 'Si tu choisis la meute, les autres loups te découvrent en ouvrant les yeux avec toi. Sans réponse à temps, tu joues avec le village et on te rappelle la nuit suivante. La Voyante voit ta carte, pas ton camp. Le Renard sent un loup si tu chasses avec la meute.',
  },
  'enfant-sauvage': {
    name: 'Enfant sauvage', camp: 'Le village, pour l’instant', group: 'Changent de camp',
    goal: 'Aide le village tant que ton modèle est en vie.',
    lines: [
      ['1re nuit', 'Choisis une personne sur la tablette : c’est ton modèle.'],
      ['Si ton modèle meurt', 'Tu deviens loup-garou. Dès la nuit suivante, tu chasses avec la meute.'],
      ['À savoir', 'Personne n’est prévenu de ton changement de camp.'],
    ],
    more: 'Ton modèle ne sait pas que tu l’as choisi. Tu peux donc le défendre pendant les débats sans expliquer pourquoi. Sans réponse à temps, tu n’as pas encore de modèle et on te rappelle la nuit suivante.',
  },
  voleur: {
    name: 'Voleur', camp: 'Selon la carte que tu prends', group: 'Changent de camp',
    goal: 'Prends une meilleure carte, puis fais gagner ton nouveau camp.',
    lines: [
      ['1re nuit', 'Regarde les deux cartes écartées. Tu peux en prendre une et devenir ce personnage.'],
      ['Si tu ne prends rien', 'Tu joues comme un simple villageois.'],
      ['À savoir', 'S’il n’y a que des loups dans les cartes écartées, tu dois en prendre un.'],
    ],
    more: 'Avec le Voleur, deux villageois de plus entrent dans le paquet. Deux cartes restent donc cachées, et un rôle annoncé peut manquer dans la partie. La tablette l’appelle quand même. Si aucun loup n’a été distribué, tu dois aussi en prendre un. Quand tu dois prendre un loup, sans réponse, tu le prends d’office. Si tu as le choix et que tu ne réponds pas, on te rappelle la nuit suivante.',
  },
  ange: {
    name: 'Ange', camp: 'En solitaire', group: 'Jouent pour eux',
    goal: 'Meurs le premier jour ou la première nuit, et tu gagnes sans personne.',
    lines: [
      ['Le 1er jour', 'La partie commence par un débat et un vote. Fais-toi éliminer sans en avoir l’air.'],
      ['La 1re nuit', 'Si tu meurs avant le matin, tu gagnes aussi.'],
      ['Ensuite', 'Si tu es encore en vie, tu deviens simple villageois.'],
    ],
    more: 'Dès que l’Ange gagne, la partie s’arrête. Si la Sorcière ou le Salvateur te sauve, tu n’as pas gagné. Si tu meurs en étant en couple, vous gagnez tous les deux. Un Voleur qui prend ta carte la première nuit a encore jusqu’au matin pour mourir.',
  },
  'loup-blanc': {
    name: 'Loup blanc', camp: 'En solitaire, caché dans la meute', group: 'Jouent pour eux',
    goal: 'Sois la dernière personne en vie. La meute aussi doit mourir.',
    lines: [
      ['La nuit', 'Chasse avec la meute, comme un loup ordinaire.'],
      ['Une nuit sur deux', 'Réveille-toi une deuxième fois, sans la meute. Tu peux éliminer un loup.'],
      ['À savoir', 'La meute ne peut pas gagner tant que tu es en vie.'],
    ],
    more: 'Tu te réveilles sans la meute à partir de la deuxième nuit. Rien ne protège le loup que tu désignes, et la Sorcière ne le voit pas. Les autres loups savent qu’un Loup blanc est dans la partie, mais pas qui c’est. Si tu es en couple, ton but change : regarde « Les amoureux ».',
  },
};

/** Carte du Marionnettiste une fois sa marionnette brisée. Le livret garde la première. */
export const BROKEN_PUPPET: RoleText = {
  name: 'Marionnettiste', camp: 'Le village',
  goal: 'Ta marionnette t’a sauvé la vie. Tu ne parles plus.',
  lines: [
    ['Maintenant', 'Fais des gestes, réagis, et vote comme avant.'],
    ['La nuit', 'Plus rien ne te protège : la prochaine attaque des loups te tuera.'],
    ['À savoir', 'Tout le village connaît ton rôle. Sers-t’en pour orienter le vote.'],
  ],
  more: '',
};

const HUNT = ['La nuit', 'Réveille-toi à l’appel des loups. Choisissez une victime en silence, puis un seul confirme sur la tablette.'] as const;

/** Cartes de ceux qui chassent avec la meute sans être Loup-garou. */
export const TURNED: Partial<Record<Role, RoleText>> = {
  'chien-loup': {
    name: 'Chien-loup', camp: 'La meute',
    goal: 'Tu as rejoint la meute. Dévore tous les autres habitants.',
    lines: [HUNT, ['Le jour', 'Joue l’innocent. Accuse, doute et vote comme un villageois.'],
      ['À savoir', 'La Voyante voit ta carte, pas ton camp. Le Renard, lui, sent le loup.']],
    more: '',
  },
  'enfant-sauvage': {
    name: 'Enfant sauvage', camp: 'La meute',
    goal: 'Ton modèle est mort : tu es un loup-garou. Dévore tous les autres habitants.',
    lines: [HUNT, ['Le jour', 'Fais comme si de rien n’était. Personne n’est prévenu.'],
      ['À savoir', 'Les loups te découvrent à leur prochain réveil.']],
    more: '',
  },
};

/** Carte du Chien-loup resté avec le village, une fois son appel passé. */
export const TAMED: RoleText = {
  name: 'Chien-loup', camp: 'Le village',
  goal: 'Tu joues avec le village. Démasque et élimine tous les loups-garous.',
  lines: [
    ['La nuit', 'Tu dors.'],
    ['Le jour', 'Cherche les loups, débats et vote.'],
    ['À savoir', 'Ton camp est définitif. Ta carte ne le dit pas aux autres.'],
  ],
  more: '',
};

/** Carte d'un Voleur qui a gardé la sienne. */
export const HONEST: RoleText = {
  name: 'Voleur', camp: 'Le village',
  goal: 'Tu as gardé ta carte. Démasque et élimine tous les loups-garous.',
  lines: [
    ['La nuit', 'Tu dors.'],
    ['Le jour', 'Cherche les loups, débats et vote.'],
    ['À savoir', 'Personne ne sait que tu n’as rien pris.'],
  ],
  more: '',
};

/** Carte de l'Ange encore en vie après la première nuit. */
export const GROUNDED: RoleText = {
  name: 'Ange', camp: 'Le village',
  goal: 'Tu as survécu : tu es un simple villageois. Démasque et élimine tous les loups-garous.',
  lines: [
    ['La nuit', 'Tu dors.'],
    ['Le jour', 'Cherche les loups, débats et vote.'],
    ['À savoir', 'Mourir ne te fait plus gagner.'],
  ],
  more: '',
};

/** Avant le premier matin, l'Ange amoureux a une chance de plus. */
export const ANGEL_IN_LOVE = 'Si tu meurs cette nuit, vous gagnez tous les deux. ';

/**
 * But d'une personne amoureuse. Il dépend seulement de son propre camp : le téléphone ne révèle jamais
 * le camp de l'autre.
 */
export const goalInLove = (inPack: boolean, partner: string, loner = false): string => (loner ? 'Vous devez finir seuls en vie, tous les deux.' : inPack
  ? `Si ${partner} chasse avec la meute sans être le Loup blanc, gagnez avec elle.` : `Si ${partner} est aussi du village, gagnez avec lui.`)
  + (loner ? '' : ' Sinon, vous devez finir seuls en vie, tous les deux.');

/** Fiche publique du couple, à la fin du livret. */
export const LOVERS: Omit<RoleText, 'camp'> = {
  name: 'Les amoureux',
  goal: 'Si l’un des deux meurt, l’autre meurt aussitôt de chagrin.',
  lines: [
    ['Même camp', 'Deux villageois gagnent avec le village. Deux membres de la meute gagnent avec elle, sauf si l’un est le Loup blanc.'],
    ['Un loup et un villageois', 'Ils n’ont plus de camp. Ils gagnent ensemble s’ils sont les deux derniers en vie.'],
    ['Avec le Loup blanc', 'Quel que soit le rôle de l’autre, ils doivent aussi finir seuls en vie.'],
    ['Avec l’Ange', 'Si l’Ange meurt la première nuit, les deux amoureux gagnent ensemble.'],
  ],
  more: 'La première nuit, tout le village regarde sa carte : la tienne te donne le nom de ton amour, jamais son rôle. Tu ne peux ni voter contre cette personne, ni l’empoisonner.',
};
