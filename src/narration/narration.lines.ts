/** Voix enregistrées. Un dossier par voix dans `narration/`. Le tribunal des répliques les fait toutes entendre. */
export const VOICES = ['estelle', 'pierre'] as const;
export type Voice = (typeof VOICES)[number];
/** Seule voix du jeu. */
export const VOICE: Voice = 'estelle';

/** Texte exact de chaque prise. Une clé correspond à un fichier audio du même nom. */
export const LINES = {
  cards: "Les cartes sont distribuées. Consultez votre carte en secret et confirmez sur votre téléphone.",
  sleep: "Le village s'endort. Posez vos téléphones face cachée. Fermez les yeux.",
  voleur: "Voleur, réveille-toi. Sur la tablette, regarde les deux cartes écartées. Tu peux en prendre une à la place de la tienne.",
  voleurEnd: "Voleur, rendors-toi.",
  'chien-loup': "Chien-loup, réveille-toi. Sur la tablette, choisis ton camp. Le village, ou la meute ?",
  'chien-loupEnd': "Chien-loup, rendors-toi.",
  cupidon: "Cupidon, réveille-toi. Sur la tablette, désigne deux joueurs qui seront amoureux pour toujours.",
  cupidonEnd: "Cupidon, rendors-toi.",
  bond: "Tout le monde ouvre les yeux. Regardez votre carte en secret. Elle vous dira si Cupidon a pensé à vous.",
  asleep: "Reposez vos téléphones face cachée, et fermez les yeux.",
  voyante: "Voyante, réveille-toi. Sur la tablette, désigne un joueur dont tu veux connaître le rôle.",
  voyanteEnd: "Voyante, rendors-toi.",
  renard: "Renard, réveille-toi. Sur la tablette, désigne trois joueurs. Tu sauras si un loup se cache parmi eux.",
  renardEnd: "Renard, rendors-toi.",
  'enfant-sauvage': "Enfant sauvage, réveille-toi. Sur la tablette, désigne le joueur qui sera ton modèle.",
  'enfant-sauvageEnd': "Enfant sauvage, rendors-toi.",
  salvateur: "Salvateur, réveille-toi. Sur la tablette, désigne le joueur que tu veux protéger cette nuit.",
  salvateurEnd: "Salvateur, rendors-toi.",
  loups: "Loups-Garous, réveillez-vous. Mettez-vous d'accord en silence sur votre victime. Un seul loup confirme le choix sur la tablette.",
  loupsEnd: "Loups-Garous, rendormez-vous.",
  'loup-blanc': "Loup blanc, réveille-toi. Sur la tablette, tu peux désigner un loup à éliminer.",
  'loup-blancEnd': "Loup blanc, rendors-toi.",
  sorciere: "Sorcière, réveille-toi. Approche de la tablette. Veux-tu utiliser ta potion de vie ? Ta potion de mort ?",
  sorciereEnd: "Sorcière, rendors-toi.",
  // Nuit jouée au téléphone : mêmes appels, sans la tablette.
  voleurPhone: "Voleur, réveille-toi. Sur ton téléphone, regarde les deux cartes écartées. Tu peux en prendre une à la place de la tienne.",
  'chien-loupPhone': "Chien-loup, réveille-toi. Sur ton téléphone, choisis ton camp. Le village, ou la meute ?",
  cupidonPhone: "Cupidon, réveille-toi. Sur ton téléphone, désigne deux joueurs qui seront amoureux pour toujours.",
  voyantePhone: "Voyante, réveille-toi. Sur ton téléphone, désigne un joueur dont tu veux connaître le rôle.",
  renardPhone: "Renard, réveille-toi. Sur ton téléphone, désigne trois joueurs. Tu sauras si un loup se cache parmi eux.",
  'enfant-sauvagePhone': "Enfant sauvage, réveille-toi. Sur ton téléphone, désigne le joueur qui sera ton modèle.",
  salvateurPhone: "Salvateur, réveille-toi. Sur ton téléphone, désigne le joueur que tu veux protéger cette nuit.",
  loupsPhone: "Loups-Garous, réveillez-vous. Chacun vote sur son téléphone pour choisir votre victime.",
  'loup-blancPhone': "Loup blanc, réveille-toi. Sur ton téléphone, tu peux désigner un loup à éliminer.",
  sorcierePhone: "Sorcière, réveille-toi. Regarde ton téléphone. Veux-tu utiliser ta potion de vie ? Ta potion de mort ?",
  day: "Le village se réveille.",
  firstDay: "Un Ange se cache peut-être parmi vous. Avant la première nuit, le village débat, puis il vote.",
  election: "Le village choisit son maire. Votez sur votre téléphone, puis confirmez.",
  mayor: "Le village a un maire. Son nom apparaît sur la tablette.",
  noMayor: "Pas de maire aujourd'hui. Le village n'a pas su choisir.",
  decision: "Égalité. Le maire doit trancher. Son verdict se donne sur son téléphone.",
  debate: "Le débat commence. Défendez votre village avant le vote.",
  tie: "Égalité. Un second tour va départager les ex æquo.",
  hunter: "Le Chasseur a un dernier tir. Choisis ta cible sur ton téléphone.",
  outOne: "Le village perd un habitant. Son nom apparaît sur la tablette.",
  out: "Le village perd des habitants. Leurs noms apparaissent sur la tablette.",
  safe: "Aucune élimination.",
  puppet: "Cette nuit, une marionnette s'est brisée. Son marionnettiste reste en jeu, mais il ne parle plus.",
  'dream-loup-garou': "La Voyante a parlé dans son sommeil. Elle a vu un Loup-Garou.",
  'dream-villageois': "La Voyante a parlé dans son sommeil. Elle a vu un simple villageois.",
  'dream-cupidon': "La Voyante a parlé dans son sommeil. Elle a vu Cupidon.",
  'dream-salvateur': "La Voyante a parlé dans son sommeil. Elle a vu le Salvateur.",
  'dream-petite-fille': "La Voyante a parlé dans son sommeil. Elle a vu la Petite fille.",
  'dream-sorciere': "La Voyante a parlé dans son sommeil. Elle a vu la Sorcière.",
  'dream-chasseur': "La Voyante a parlé dans son sommeil. Elle a vu le Chasseur.",
  'dream-marionnettiste': "La Voyante a parlé dans son sommeil. Elle a vu le Marionnettiste.",
  'dream-renard': "La Voyante a parlé dans son sommeil. Elle a vu le Renard.",
  'dream-chevalier': "La Voyante a parlé dans son sommeil. Elle a vu le Chevalier.",
  'dream-idiot': "La Voyante a parlé dans son sommeil. Elle a vu l'Idiot du village.",
  'dream-chien-loup': "La Voyante a parlé dans son sommeil. Elle a vu le Chien-loup.",
  'dream-enfant-sauvage': "La Voyante a parlé dans son sommeil. Elle a vu l'Enfant sauvage.",
  'dream-voleur': "La Voyante a parlé dans son sommeil. Elle a vu le Voleur.",
  'dream-ange': "La Voyante a parlé dans son sommeil. Elle a vu l'Ange.",
  'dream-loup-blanc': "La Voyante a parlé dans son sommeil. Elle a vu le Loup blanc.",
  idiot: "Le village a condamné son Idiot. Il l'épargne, mais lui retire son droit de vote.",
  rust: "La nuit approche. L'épée rouillée du Chevalier fait son œuvre.",
  draw: "Il ne reste aucun survivant.",
  vote: "Le vote est ouvert. Choisissez un nom sur votre téléphone et confirmez votre vote.",
  village: "Le village a gagné.",
  loupsWin: "Les loups ont gagné.",
  loupBlancWins: "Le Loup blanc a gagné.",
  ange: "L'Ange a gagné.",
  amoureux: "Les amoureux ont gagné."
} as const;

export type LineId = keyof typeof LINES;
export const LINE_IDS = Object.keys(LINES) as LineId[];
export const isLine = (id: string): id is LineId => Object.hasOwn(LINES, id);
export const speak = (ids: readonly LineId[]): string => ids.map((id) => LINES[id]).join(' ');

/** Phrases avec un prénom, dites sur le moment. Il vient en dernier : c'est là qu'Estelle le prononce le mieux. */
export const NAMED = {
  mayor: (name: string) => `Le nouveau maire s'appelle ${name}.`,
  outOne: (name: string) => `Le village dit adieu à ${name}.`,
} as const;
export type NamedLine = keyof typeof NAMED;
/** Au-delà, l'annonce serait trop longue : la prise sans prénom suffit. */
export const NAMES_SPOKEN = 4;
