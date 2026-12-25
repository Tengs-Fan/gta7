/** A separate, read-only session from boot. It never loads or advances a player's save or chart. */
export const highBenchmark = typeof location !== 'undefined' && new URLSearchParams(location.search).get('benchmark') === 'high';
