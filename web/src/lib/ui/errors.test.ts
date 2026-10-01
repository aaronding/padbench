import { afterEach, describe, expect, it, vi } from 'vitest';
import { CaughtErrors, describeError } from './errors.svelte';

// What the global error handler keeps of each error nothing caught, and the details its notice
// copies (docs/plan.md, Feedback).

/** An error with the stack a browser gave it. */
function thrown(message: string, stack: string): Error {
  const error = new TypeError(message);
  error.stack = stack;
  return error;
}

describe('describeError', () => {
  it("gives the name and message once, then where it was thrown, from Chromium's stack", () => {
    const error = thrown(
      'x is undefined',
      'TypeError: x is undefined\n    at read (https://padbench.com/_app/a.js:1:20)\n    at https://padbench.com/_app/b.js:2:5'
    );
    expect(describeError(error)).toBe(
      'TypeError: x is undefined\n  at read (https://padbench.com/_app/a.js:1:20)\n  at https://padbench.com/_app/b.js:2:5'
    );
  });

  it("and from Firefox's and WebKit's, which leave out the message", () => {
    const error = thrown('x is undefined', 'read@https://padbench.com/_app/a.js:1:20\n');
    expect(describeError(error)).toBe(
      'TypeError: x is undefined\n  read@https://padbench.com/_app/a.js:1:20'
    );
  });

  it('keeps the first twelve lines of a long stack', () => {
    const frames = Array.from({ length: 30 }, (_, i) => `f${i}@a.js:${i}:1`).join('\n');
    expect(describeError(thrown('deep', frames)).split('\n')).toHaveLength(13);
  });

  it('gives anything else thrown or rejected as text', () => {
    expect(describeError('no pad')).toBe('no pad');
    expect(describeError(undefined)).toBe('undefined');
  });
});

describe('CaughtErrors', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows at the first error, and once dismissed, again only at a new one', () => {
    const errors = new CaughtErrors();
    // Thrown from the same place, as an error in a frame's work is on every frame.
    const again = new Error('one');
    expect(errors.shown).toBe(false);
    errors.report(again);
    expect(errors.shown).toBe(true);
    errors.dismiss();
    errors.report(again);
    expect(errors.shown).toBe(false);
    errors.report(new Error('two'));
    expect(errors.shown).toBe(true);
  });

  it('copies the version, the browser, the page and each error with how often it came', () => {
    vi.stubGlobal('location', { pathname: '/about' });
    const errors = new CaughtErrors();
    const error = thrown('x is undefined', 'read@a.js:1:20');
    for (let i = 0; i < 3; i++) errors.report(error);
    errors.report('no pad');
    const lines = errors.details().split('\n');
    expect(lines[0]).toMatch(/^PadBench \d+\.\d+\.\d+/);
    expect(lines[1]).toBe(`Browser: ${navigator.userAgent}`);
    expect(lines.slice(2)).toEqual([
      'Page: /about',
      'TypeError: x is undefined (3 times)',
      '  read@a.js:1:20',
      'no pad'
    ]);
  });

  it('keeps five errors, and counts the rest', () => {
    vi.stubGlobal('location', { pathname: '/' });
    const errors = new CaughtErrors();
    for (let i = 0; i < 8; i++) errors.report(`error ${i}`);
    const lines = errors.details().split('\n');
    expect(lines.filter((line) => line.startsWith('error '))).toHaveLength(5);
    expect(lines.at(-1)).toBe('And 3 more errors');
  });
});
