// Provides the tester's lazily loaded parts to child routes (such as /stick-drift-test and
// /polling-rate-test) through Svelte context so those routes never import later.svelte.ts directly
// and split its dynamic import() edge out of the tester layout chunk.

import { getContext, setContext } from 'svelte';

type LaterParts = typeof import('./later-parts');

const KEY = Symbol('padbench:later');

export interface LaterAccess {
  readonly parts: () => LaterParts | undefined;
  readonly load: () => Promise<unknown>;
}

export function setLaterAccess(access: LaterAccess): void {
  setContext(KEY, access);
}

export function getLaterAccess(): LaterAccess {
  return getContext<LaterAccess>(KEY);
}
