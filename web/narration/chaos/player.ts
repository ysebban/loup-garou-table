import { audioContext } from '../ambience.ts';
import type { Take } from './bank.ts';
import type { Stage } from './director.ts';
import { BEAT } from './picker.ts';

/** Son décodé gardé au plus, en octets. Une minute environ. */
const KEPT = 12 * 1024 * 1024;
/** Une prise plus lente à charger, en millisecondes, ne sera pas jouée : elle tomberait à côté. */
const LATE = 1500;
const FADE = 0.08;

/** Second lecteur de la tablette, avec son propre volume. Il ne touche ni au narrateur ni à l'ambiance. */
export class ChaosPlayer implements Stage {
  readonly #base: URL;
  /** Les plus anciennes d'abord. */
  readonly #sounds = new Map<string, { sound: Promise<AudioBuffer | null>; bytes: number }>();
  #request = 0;
  #playing: { gain: GainNode; sources: AudioBufferSourceNode[] } | null = null;
  busy = false;
  quietSince = -Infinity;

  constructor(base: URL) { this.#base = base; }

  load(takes: readonly Take[]): void { for (const take of takes) void this.#sound(take); }

  play(takes: readonly Take[], started: () => void, silent: () => void): void {
    this.stop();
    const request = this.#request;
    this.busy = true;
    void this.#ready(takes).then((buffers) => {
      const context = audioContext();
      if (request !== this.#request) return silent();
      if (!buffers || context?.state !== 'running') {
        this.busy = false;
        return silent();
      }
      const gain = new GainNode(context, { gain: 1 });
      gain.connect(context.destination);
      let at = context.currentTime;
      const sources = buffers.map((buffer) => {
        const source = new AudioBufferSourceNode(context, { buffer });
        source.connect(gain);
        source.start(at);
        at += buffer.duration + BEAT;
        return source;
      });
      sources.at(-1)!.onended = () => {
        gain.disconnect();
        if (request === this.#request) this.stop();
      };
      this.#playing = { gain, sources };
      started();
    });
  }

  /** Un arrondi de 80 ms évite le claquement. Un décodage encore en cours restera muet. */
  stop(): void {
    this.#request++;
    this.busy = false;
    const playing = this.#playing;
    this.#playing = null;
    if (!playing) return;
    this.quietSince = Date.now();
    const { gain, sources } = playing;
    const now = gain.context.currentTime;
    gain.gain.setValueAtTime(1, now);
    gain.gain.linearRampToValueAtTime(0, now + FADE);
    for (const source of sources) source.stop(now + FADE);
  }

  /** Une phrase absente rend toute la scène muette. */
  async #ready(takes: readonly Take[]): Promise<AudioBuffer[] | null> {
    const late = new Promise<null>((resolve) => { setTimeout(() => resolve(null), LATE); });
    const buffers = await Promise.race([Promise.all(takes.map((take) => this.#sound(take))), late]);
    return buffers?.every((buffer) => buffer !== null) ? buffers : null;
  }

  #sound({ url }: Take): Promise<AudioBuffer | null> {
    const known = this.#sounds.get(url);
    if (known) {
      this.#sounds.delete(url);
      this.#sounds.set(url, known);
      return known.sound;
    }
    const entry = { sound: this.#fetch(url), bytes: 0 };
    this.#sounds.set(url, entry);
    void entry.sound.then((buffer) => {
      if (!buffer) return void this.#sounds.delete(url);
      entry.bytes = buffer.length * buffer.numberOfChannels * 4;
      let total = [...this.#sounds.values()].reduce((sum, { bytes }) => sum + bytes, 0);
      for (const [old, { bytes }] of this.#sounds) {
        if (total <= KEPT) break;
        if (!bytes) continue; // Décodage en cours.
        this.#sounds.delete(old);
        total -= bytes;
      }
    });
    return entry.sound;
  }

  async #fetch(url: string): Promise<AudioBuffer | null> {
    try {
      const response = await fetch(new URL(url, this.#base));
      const context = audioContext();
      if (!response.ok || !context) return null;
      return await context.decodeAudioData(await response.arrayBuffer());
    } catch { return null; }
  }
}
