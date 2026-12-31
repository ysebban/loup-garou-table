import type { Mood, SceneName } from './moments.ts';
import { type Piece, SCENES, type Scene } from './scenes.ts';
import './decor.css';

/** Objets et plaques dessinés, y compris ceux que seules les feuilles de style citent. */
const OBJECTS = import.meta.glob<string>('../assets/ui/*.webp', { eager: true, query: '?url', import: 'default' });

/**
 * Décor dessiné, derrière l'interface. Il ne reçoit que des faits publics : jamais une cible, un rôle vu ou un choix.
 * Il reste en place quand l'écran est redessiné, pour que le temps y passe sans à-coup.
 */
export class Decor {
  readonly #root: HTMLElement;
  #name: SceneName | null = null;
  #layer: HTMLElement | null = null;
  #windows: HTMLElement[] = [];
  #eyes: HTMLElement[] = [];
  #dusk: HTMLElement | null = null;

  constructor(root: HTMLElement) { this.#root = root; }

  show(name: SceneName, { lit = 0, eyes = 0, dusk = 0 }: Mood = {}): void {
    if (name !== this.#name) this.#enter(name);
    this.#windows.forEach((window, i) => window.classList.toggle('is-lit', i < lit));
    this.#eyes.forEach((pair, i) => pair.classList.toggle('is-lit', i < eyes));
    this.#dusk?.style.setProperty('opacity', String(dusk));
  }

  #enter(name: SceneName): void {
    const scene: Scene = SCENES[name];
    const layer = document.createElement('div');
    layer.className = `decor__layer decor__layer--${name}`;
    const frame = document.createElement('div');
    frame.className = 'decor__frame';
    layer.append(frame);
    frame.append(picture(scene.unlit ?? scene.image));
    const pieces = (list: readonly Piece[] | undefined, kind: string) => (list ?? []).map((piece) => {
      const element = cutout(scene.image, piece, kind);
      frame.append(element);
      return element;
    });
    this.#windows = pieces(scene.windows, 'decor__window');
    this.#eyes = pieces(scene.eyes, 'decor__eyes');
    this.#dusk = null;
    if (scene.dusk) {
      this.#dusk = document.createElement('i');
      this.#dusk.className = 'decor__dusk';
      frame.append(this.#dusk);
    }

    const old = this.#layer;
    this.#root.append(layer);
    this.#layer = layer;
    this.#name = name;
    // L'ancien décor reste dessous le temps du fondu : jamais d'éclair entre deux scènes.
    if (old) setTimeout(() => old.remove(), 1600);
    document.body.dataset.scene = name;
  }
}

function picture(src: string): HTMLImageElement {
  const image = new Image();
  image.src = src;
  image.alt = '';
  image.draggable = false;
  return image;
}

/** Morceau de l'image éclairée, posé exactement au-dessus de l'image éteinte. Mesures en pour cent de l'image. */
function cutout(src: string, [x, y, width, height]: Piece, kind: string): HTMLElement {
  const element = document.createElement('i');
  element.className = kind;
  Object.assign(element.style, {
    left: `${x}%`, top: `${y}%`, width: `${width}%`, height: `${height}%`,
    backgroundImage: `url("${src}")`,
    backgroundSize: `${10_000 / width}% ${10_000 / height}%`,
    backgroundPosition: `${(100 * x) / (100 - width)}% ${(100 * y) / (100 - height)}%`,
  });
  return element;
}

/** Charge tous les décors d'avance, dans le même ordre pour toutes les parties : aucune requête ne suit un événement. */
export function preloadDecor(): void {
  for (const src of Object.values(OBJECTS)) new Image().src = src;
  for (const { image, unlit } of Object.values<Scene>(SCENES)) for (const src of [image, unlit]) if (src) new Image().src = src;
}
