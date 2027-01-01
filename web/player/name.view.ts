import type { NameTake } from '../../src/player/player.messages.ts';
import { $ } from '../shared/dom.ts';

/** Écouter son prénom dit par Estelle, et le réécrire comme il s'entend. Caché tant que la voix n'a rien dit. */
export class NameView {
  #take: { spoken: string; sound: HTMLAudioElement } | null = null;
  #waiting = false;
  readonly #say: (spoken: string) => boolean;

  constructor(say: (spoken: string) => boolean) {
    this.#say = say;
    $('#b-hear').onclick = () => this.#play();
    $<HTMLFormElement>('#f-name').onsubmit = (event) => {
      event.preventDefault();
      const spoken = $<HTMLInputElement>('#i-spoken').value.trim();
      if (this.#waiting || !spoken) return;
      if (spoken === this.#take?.spoken) return this.#play();
      this.#waiting = this.#say(spoken);
      this.#draw(this.#waiting ? 'Estelle apprend…' : 'Connexion perdue. Réessaie.');
    };
  }

  get ready(): boolean { return this.#take !== null; }

  receive({ spoken, clip }: NameTake): void {
    const asked = this.#waiting;
    this.#waiting = false;
    if (!clip) return this.#draw('Estelle n’y arrive pas. Réessaie, ou écris-le autrement.');
    this.#take?.sound.pause();
    this.#take = { spoken, sound: new Audio(clip) };
    const field = $<HTMLInputElement>('#i-spoken');
    if (!asked && document.activeElement !== field) field.value = spoken;
    this.#draw(asked ? 'C’est noté. Écoute le résultat.' : '');
  }

  /** Demande refusée ou restée sans réponse. */
  settle(): void {
    if (!this.#waiting) return;
    this.#waiting = false;
    this.#draw('Pas cette fois. Réessaie.');
  }

  /** Le téléphone n'a plus de place : il oublie le prénom appris. */
  reset(): void {
    this.#take?.sound.pause();
    this.#take = null;
    this.#waiting = false;
    $<HTMLInputElement>('#i-spoken').value = '';
    this.#draw('');
  }

  /** Dans le geste : iOS ne lit un son qu'à cet instant. */
  #play(): void {
    const sound = this.#take?.sound;
    if (!sound) return;
    sound.currentTime = 0;
    sound.play().catch(() => {
      // La nouvelle prise interrompt parfois play() avant que sa promesse soit résolue.
      if (this.#take?.sound === sound && !this.#waiting) this.#draw('Son indisponible sur ce téléphone.');
    });
  }

  #draw(status: string): void {
    $('#f-name').hidden = !this.#take;
    $<HTMLButtonElement>('#b-hear').disabled = $<HTMLButtonElement>('#b-spoken').disabled = this.#waiting;
    $('#name-status').textContent = status;
  }
}
