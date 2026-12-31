import { type Gesture, Gestures, type Spot } from './gestures.ts';
import { type SceneZones, zoneAt } from './zones.ts';

/** Décors de jour. Ceux de la nuit n'ont pas de zones : personne ne les écoute. */
const SCENES = Object.fromEntries(Object.entries(import.meta.glob<SceneZones>('../../decor/zones/*.json', { eager: true, import: 'default' }))
  .map(([path, zones]) => [path.replace(/^.*\/|\.json$/g, ''), zones]));

/** Ces éléments font leur travail, et rien d'autre. */
const WORKING = 'button, a, input, select, label, dialog, summary, textarea';
/** Éléments de l'écran qui ont leurs propres répliques, du plus précis au plus large. */
const ELEMENTS: readonly (readonly [selector: string, category: string])[] = [
  ['.brand', 'logo'], ['.places li:not(:has(b))', 'place-libre'], ['.places li, .villagers li', 'nom-joueur'], ['.invite', 'qr'],
  ['#remaining', 'chrono'], ['.chronicle', 'chronique'], ['h1, h2, .story', 'sceau-titre'],
];
/** Surfaces sans texte : le décor se voit à travers elles. */
const BARE = 'html, body, main, header, section, article, aside, .mast-inner, .arrivals, .row, .actions';

function spotOf(target: Element, x: number, y: number): Spot {
  const scene = SCENES[document.body.dataset.scene ?? ''];
  const scenery = [...new Set(scene?.zones.map(({ zone }) => zone))];
  const card = target.closest('.revealed figure');
  if (card) return { zone: null, element: null, card: [...card.parentElement!.children].indexOf(card), scenery };
  for (const [selector, category] of ELEMENTS) if (target.closest(selector)) return { zone: null, element: category, scenery };
  const frame = document.querySelector('#decor .decor__layer:last-child .decor__frame')?.getBoundingClientRect();
  return { zone: scene && frame && target.matches(BARE) ? zoneAt(scene, frame, x, y) : null, element: null, scenery };
}

/** Écoute la page de jour. `listen(false)` retire les écouteurs : la nuit, aucun contact n'existe pour le Chaos. */
export class Touch {
  readonly #gestures: Gestures;
  readonly #handlers: readonly (readonly [string, (event: PointerEvent) => void])[];
  readonly #turned: () => void;
  readonly #orientation = matchMedia('(orientation: portrait)');
  #on = false;

  constructor(emit: (gesture: Gesture) => void) {
    const gestures = new Gestures(emit);
    this.#gestures = gestures;
    this.#turned = () => emit({ kind: 'turn' });
    this.#handlers = [
      ['pointerdown', ({ target, pointerId, clientX, clientY }) => {
        if (!(target instanceof Element) || target.closest(WORKING)) return;
        gestures.down(pointerId, clientX, clientY, spotOf(target, clientX, clientY));
      }],
      ['pointermove', ({ pointerId, clientX, clientY }) => gestures.move(pointerId, clientX, clientY)],
      ['pointerup', ({ pointerId }) => gestures.up(pointerId)],
      ['pointercancel', () => gestures.reset()],
    ];
  }

  listen(on: boolean): void {
    if (on === this.#on) return;
    this.#on = on;
    this.#gestures.reset();
    const change = on ? 'addEventListener' : 'removeEventListener';
    for (const [name, handler] of this.#handlers) document[change](name, handler as EventListener, { passive: true });
    this.#orientation[change]('change', this.#turned);
  }
}
