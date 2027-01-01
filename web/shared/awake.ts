/** Garde l'écran allumé tant que la page est devant. Un appareil qui ne sait pas le faire se verrouille comme d'habitude. */
export function stayAwake(): void {
  let lock: WakeLockSentinel | null = null;
  const ask = async () => {
    if (document.hidden || !('wakeLock' in navigator) || (lock && !lock.released)) return;
    // Refusé quand la batterie est faible, par exemple : rien à dire, rien à réessayer avant le prochain geste.
    try { lock = await navigator.wakeLock.request('screen'); } catch { lock = null; }
  };
  document.addEventListener('visibilitychange', () => void ask());
  document.addEventListener('click', () => void ask());
  void ask();
}
