/**
 * The server's own sentence when it gave one (« Doucement ! Réessaie dans une minute. »,
 * « Ton compte est suspendu… »), otherwise `fallback` for network and internal errors.
 */
export function friendlyError(err: unknown, fallback: string): string {
  const m = err instanceof Error ? err.message : '';
  return !m || /^Erreur \d+$|Failed to fetch|NetworkError|Load failed|Internal Server Error|not found/i.test(m) ? fallback : m;
}
