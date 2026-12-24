// A GameRenderer builds the whole city, which stays until it is let go and collected: for files that make many of them, one
// at a time, or they pile up to gigabytes.

import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { afterEach } from 'vitest';
import type { GameRenderer } from '../../src/render/renderer';

setFlagsFromString('--expose-gc');
const collect = runInNewContext('gc') as () => void;

/** Wraps what makes a renderer: the one before it is gone when it is called again, and the last after each test. */
export function oneAtATime<A extends unknown[]>(make: (...args: A) => GameRenderer): (...args: A) => GameRenderer {
  let made: GameRenderer | null = null;
  const letGo = () => {
    made?.dispose();
    made = null;
    collect();
  };
  afterEach(letGo);
  return (...args) => {
    letGo();
    return (made = make(...args));
  };
}

/** For tests that hold several at once: all of a test's renderers are gone after it. */
export function goneAfterEach<A extends unknown[]>(make: (...args: A) => GameRenderer): (...args: A) => GameRenderer {
  const made: GameRenderer[] = [];
  afterEach(() => {
    for (const r of made.splice(0)) r.dispose();
    collect();
  });
  return (...args) => {
    const r = make(...args);
    made.push(r);
    return r;
  };
}
