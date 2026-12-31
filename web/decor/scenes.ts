import aube from '../assets/decor/aube.webp';
import clairiere from '../assets/decor/clairiere.webp';
import distribution from '../assets/decor/distribution.webp';
import finAmoureux from '../assets/decor/fin-amoureux.webp';
import finAnge from '../assets/decor/fin-ange.webp';
import finLoupBlanc from '../assets/decor/fin-loup-blanc.webp';
import finLoups from '../assets/decor/fin-loups.webp';
import finPersonne from '../assets/decor/fin-personne.webp';
import finVillage from '../assets/decor/fin-village.webp';
import meute from '../assets/decor/meute.webp';
import place from '../assets/decor/place.webp';
import salon from '../assets/decor/salon.webp';
import salonEteint from '../assets/decor/salon-eteint.webp';
import tribunal from '../assets/decor/tribunal.webp';
import village from '../assets/decor/village.webp';
import villageEteint from '../assets/decor/village-eteint.webp';
import type { SceneName } from './moments.ts';

/** Gauche, haut, largeur et hauteur, en pour cent de l'image. */
export type Piece = readonly [x: number, y: number, width: number, height: number];
export interface Scene {
  readonly image: string;
  /** Même image, fenêtres et yeux éteints. Les morceaux allumés viennent de `image`. */
  readonly unlit?: string;
  /** Dans l’ordre où elles s’allument : les plus visibles d’abord. */
  readonly windows?: readonly Piece[];
  readonly eyes?: readonly Piece[];
  /** Le soir y tombe à mesure que le temps passe. */
  readonly dusk?: boolean;
}

const VILLAGE_WINDOWS: readonly Piece[] = [[70.64, 40.28, 1.62, 3.72], [33.79, 53.56, 1.68, 3.91], [37.18, 50.53, 2.01, 4.99], [29.69, 46.73, 1.62, 3.33], [43.63, 45.46, 1.23, 3.52], [46.23, 46.53, 1.75, 3.52], [31.52, 54.54, 1.55, 3.91], [50.53, 39.79, 1.42, 2.54], [39.59, 50.53, 2.01, 4.89], [27.81, 53.17, 1.49, 2.84], [48.7, 47.7, 1.68, 3.72], [26.11, 41.94, 1.42, 2.35], [62.38, 29.64, 3.18, 8.11], [55.8, 43.21, 2.85, 4.6], [72.6, 39.11, 1.55, 3.81], [53.65, 36.86, 1.55, 2.64], [75.72, 36.28, 1.88, 4.89], [59.45, 33.15, 1.81, 4.69], [19.08, 46.63, 1.55, 3.23], [77.28, 36.96, 1.81, 4.79], [25.85, 44.77, 2.33, 4.3], [85.23, 36.96, 2.33, 3.81]];
const VILLAGE_EYES: readonly Piece[] = [[89.78, 57.23, 3.71, 2.15], [17.45, 57.52, 3.52, 2.05], [78.78, 60.16, 3.45, 1.95], [65.3, 67.19, 3.58, 1.95], [9.83, 67.87, 3.84, 2.25]];
const STREET_WINDOWS: readonly Piece[] = [[53.0, 34.91, 2.14, 3.52], [78.2, 30.71, 2.07, 3.52], [64.33, 52.19, 2.07, 3.72], [63.35, 34.23, 2.01, 3.42], [67.19, 34.03, 2.01, 3.42], [44.86, 52.49, 2.07, 3.72], [64.2, 47.41, 2.07, 3.52], [80.47, 49.36, 2.07, 3.52], [42.13, 52.58, 2.14, 3.72], [77.67, 49.36, 2.07, 3.52], [42.13, 35.59, 2.2, 3.62], [67.19, 52.19, 2.14, 3.72], [67.13, 47.41, 2.14, 3.62], [42.13, 47.8, 2.01, 3.72], [65.11, 29.44, 1.94, 3.42], [74.88, 30.91, 2.07, 3.42], [51.57, 50.05, 1.94, 3.52], [74.88, 35.4, 2.07, 3.33], [55.47, 30.32, 2.07, 3.62], [44.8, 47.8, 2.07, 3.62], [52.94, 30.32, 2.01, 3.62], [41.02, 30.42, 2.01, 3.72], [53.98, 49.85, 1.94, 3.52], [78.33, 35.4, 2.07, 3.33], [43.56, 30.71, 1.94, 3.52], [55.93, 34.91, 2.07, 3.42], [92.19, 48.19, 2.07, 3.52], [90.76, 33.25, 2.07, 3.62], [80.67, 15.67, 2.33, 3.33], [89.2, 68.21, 2.46, 4.3], [93.17, 74.36, 2.46, 4.2], [89.33, 48.29, 2.07, 3.62], [44.8, 68.01, 2.4, 4.3], [44.86, 74.46, 2.46, 4.3], [69.8, 68.89, 2.53, 4.2], [77.41, 69.67, 2.4, 4.11], [65.76, 74.75, 2.53, 4.3], [80.87, 69.58, 2.33, 4.11], [89.13, 74.36, 2.53, 4.2], [89.39, 52.98, 2.2, 3.81], [86.33, 23.19, 1.55, 4.6], [65.76, 68.89, 2.46, 4.2], [40.89, 68.01, 2.53, 4.4], [87.05, 33.64, 2.01, 3.52], [54.37, 69.97, 2.27, 4.2], [40.89, 74.56, 2.53, 4.3], [92.78, 52.78, 2.2, 3.72], [89.07, 20.55, 2.4, 7.62], [92.97, 68.21, 2.4, 4.2], [69.86, 74.75, 2.46, 4.3], [57.75, 69.97, 2.27, 4.11]];

/** Fenêtres du village vu de loin. */
export const VILLAGE_LIGHTS = VILLAGE_WINDOWS.length;

export const SCENES = {
  village: { image: village, unlit: villageEteint, windows: VILLAGE_WINDOWS, eyes: VILLAGE_EYES },
  salon: { image: salon, unlit: salonEteint, windows: STREET_WINDOWS },
  distribution: { image: distribution },
  clairiere: { image: clairiere },
  meute: { image: meute },
  aube: { image: aube, dusk: true },
  place: { image: place, dusk: true },
  tribunal: { image: tribunal },
  'fin-village': { image: finVillage },
  'fin-loups': { image: finLoups },
  'fin-amoureux': { image: finAmoureux },
  'fin-ange': { image: finAnge },
  'fin-loup-blanc': { image: finLoupBlanc },
  'fin-personne': { image: finPersonne },
} satisfies Record<SceneName, Scene>;
