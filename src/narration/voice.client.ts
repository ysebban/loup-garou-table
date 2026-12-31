import type { Log } from '../transport/connection.ts';
import type { Speak } from './names.repository.ts';

const TIMEOUT_MS = 20_000;
const MAX_BYTES = 300_000;

/** Voix d'Estelle, servie par la page des répliques sur un port réservé au jeu. Le journal ne cite jamais la phrase. */
export const voiceClient = (url: string, log: Log): Speak => async (text) => {
  try {
    const response = await fetch(new URL('/estelle', url), { method: 'POST', body: text, signal: AbortSignal.timeout(TIMEOUT_MS) });
    const sound = Buffer.from(await response.arrayBuffer());
    if (response.status !== 200 || !sound.length || sound.length > MAX_BYTES) throw new Error(`réponse ${response.status}, ${sound.length} octets`);
    return `data:audio/mp4;base64,${sound.toString('base64')}`;
  } catch (error) {
    log('Voix indisponible :', error instanceof Error ? (error.cause instanceof Error ? error.cause.message : error.message) : 'erreur');
    return null;
  }
};
