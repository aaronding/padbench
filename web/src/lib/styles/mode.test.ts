import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MODE_KEY, SKIN_KEY, savedMode, savedSkin, setMode, setSkin } from './mode';

function memory(entries: Record<string, string> = {}) {
  const map = new Map(Object.entries(entries));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key)
  };
}

const root = () => ({ dataset: {} as DOMStringMap }) as HTMLElement;

describe('the mode', () => {
  it('is Auto with nothing saved, or anything unknown', () => {
    expect(savedMode(memory())).toBe('auto');
    expect(savedMode(memory({ [MODE_KEY]: 'sepia' }))).toBe('auto');
  });

  it('is Auto when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new DOMException('blocked', 'SecurityError');
      }
    };
    expect(savedMode(blocked)).toBe('auto');
  });

  it('is saved and put on the root when chosen', () => {
    const storage = memory();
    const html = root();
    setMode('dark', html, storage);
    expect(html.dataset.mode).toBe('dark');
    expect(savedMode(storage)).toBe('dark');
  });

  it('follows the system again on Auto, with nothing left saved', () => {
    const storage = memory({ [MODE_KEY]: 'light' });
    const html = root();
    html.dataset.mode = 'light';
    setMode('auto', html, storage);
    expect(html.dataset.mode).toBeUndefined();
    expect(storage.map.has(MODE_KEY)).toBe(false);
  });

  it('is read before the first paint from the same key', () => {
    const script = readFileSync(new URL('../../../static/mode.js', import.meta.url), 'utf8');
    expect(script).toContain(`'${MODE_KEY}'`);
  });
});

describe('the skin', () => {
  it('is Default with nothing saved, or anything unknown', () => {
    expect(savedSkin(memory())).toBe('default');
    expect(savedSkin(memory({ [SKIN_KEY]: 'neon' }))).toBe('default');
  });

  it('is saved and put on the root when chosen, and gone again on Default', () => {
    const storage = memory();
    const html = root();
    setSkin('contrast', html, storage);
    expect(html.dataset.skin).toBe('contrast');
    expect(savedSkin(storage)).toBe('contrast');
    setSkin('default', html, storage);
    expect(html.dataset.skin).toBeUndefined();
    expect(storage.map.has(SKIN_KEY)).toBe(false);
  });

  it('is read before the first paint from the same key', () => {
    const script = readFileSync(new URL('../../../static/mode.js', import.meta.url), 'utf8');
    expect(script).toContain(`'${SKIN_KEY}'`);
  });
});
