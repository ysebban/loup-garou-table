import type { Narration } from '../../src/narration/narration.messages.ts';
import { audioContext } from './ambience.ts';

export interface NarrationEvents {
  /** Annonce terminée, ou impossible à lire : la nuit peut continuer. */
  finished(): void;
  unavailable(): void;
}

/** Une seule voix, celle des prises : jamais la synthèse de l'appareil. Une nouvelle annonce ou un arrêt coupe la précédente. */
export class Narrator {
  #request = 0;
  #playing: AudioBufferSourceNode | null = null;

  stop(): void {
    this.#request++;
    this.#playing?.stop();
    this.#playing = null;
  }

  async play({ clips }: Narration, events: NarrationEvents): Promise<void> {
    this.stop();
    const request = this.#request;
    const current = () => request === this.#request;
    const unavailable = () => { if (current()) { events.finished(); events.unavailable(); } };

    if (!clips.length) return unavailable();
    try {
      const context = audioContext();
      if (context?.state !== 'running') return unavailable();
      for (const clip of clips) {
        const bytes = Uint8Array.from(atob(clip.slice(clip.indexOf(',') + 1)), (c) => c.charCodeAt(0));
        const buffer = await context.decodeAudioData(bytes.buffer);
        if (!current()) return;
        const source = new AudioBufferSourceNode(context, { buffer });
        source.connect(context.destination);
        this.#playing = source;
        const ended = new Promise((resolve) => { source.onended = resolve; });
        source.start();
        await ended;
        if (!current()) return;
      }
      this.#playing = null;
      events.finished();
    } catch { unavailable(); }
  }
}
