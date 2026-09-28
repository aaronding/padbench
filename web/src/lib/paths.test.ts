import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Windows' file system ignores case, so an import of './screen.svelte' there finds Screen.svelte
// when screen.svelte.ts was meant. No two source files may be told apart only by case, or by a .ts
// after a name another file has.
describe('the source files', () => {
  it('each resolve to themselves on a file system that ignores case', () => {
    const root = fileURLToPath(new URL('..', import.meta.url));
    const files = readdirSync(root, { recursive: true, encoding: 'utf8' }).filter(
      (file) => /\.(svelte|ts|js)$/.test(file) && !file.includes('paraglide')
    );
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const file of files) {
      const key = file
        .replace(/\\/g, '/')
        .replace(/\.(ts|js)$/, '')
        .toLowerCase();
      const other = seen.get(key);
      if (other) clashes.push(`${other} and ${file}`);
      else seen.set(key, file);
    }
    expect(clashes).toEqual([]);
  });
});
