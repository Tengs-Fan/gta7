/** A separate, read-only session from boot. It never loads or advances a player's save or chart. */
const route = typeof location !== 'undefined' && new URLSearchParams(location.search).get('benchmark');
export const pacificBenchmark = route === 'pacific';
export const highBenchmark = route === 'high' || pacificBenchmark;
