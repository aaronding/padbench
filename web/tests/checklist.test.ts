import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import type { JSONReport, JSONReportSuite } from '@playwright/test/reporter';
import { beforeAll, describe, expect, it } from 'vitest';
import { KEYBOARD_CAPABILITIES, type Capabilities } from '../src/lib/input/contract';
import { gamepadCapabilities } from '../src/lib/input/gamepad';
import { playedBack } from '../src/lib/input/recorded.svelte';
import { CHECKLIST, COLUMNS, type Cell, type Claim, type Column, type Tests } from './checklist';

// The checklist (checklist.ts) held to what it names, so it cannot go stale: every test it names
// is one Playwright runs, and every reason a source's capabilities give is what that source
// declares. A unit test, which Vitest runs with the rest, so a test renamed or a capability
// changed fails at once, whichever end-to-end tests the change itself runs. Its gaps are listed
// as todos, so `just test` counts them.

/** Every end-to-end test `just test-e2e` runs, as Playwright lists them: its file, any describe
 * blocks, then its title, joined by ›. */
function listed(): Set<string> {
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
  const report = JSON.parse(
    execFileSync(
      process.execPath,
      [
        cli,
        'test',
        '--list',
        '--reporter=json',
        '--project=chromium',
        '--project=games',
        '--project=budget'
      ],
      { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8', maxBuffer: 1 << 26 }
    )
  ) as JSONReport;
  const titles = new Set<string>();
  const walk = (suite: JSONReportSuite, path: string[]) => {
    for (const spec of suite.specs) titles.add([...path, spec.title].join(' › '));
    for (const inner of suite.suites ?? []) walk(inner, [...path, inner.title]);
  };
  for (const suite of report.suites) walk(suite, [suite.title]);
  return titles;
}

/** Every capability at its fullest: every write taken, every extra read, every report counted. */
const FULLEST: Required<Capabilities> = {
  buttonChanges: { kind: 'complete' },
  reportRate: 'reports',
  touch: 'read',
  motion: 'read',
  battery: 'read',
  rumble: 'write',
  light: 'write',
  players: 'write',
  triggers: 'write',
  home: 'write',
  tones: 'write',
  playerLights: 'read',
  triggerRumble: 'write',
  capsense: 'read'
};

/** What a source declares of every pad it reads, where that is the same whatever the pad: the
 * Gamepad API's, at any interval, and the keyboard's; and what a recording declares whatever its
 * pad's source could, which is none of the writes. WebHID's and the engine's depend on the pad, so
 * no capability of theirs is a reason anything is not on them. */
const DECLARED: Readonly<Partial<Record<Column, Capabilities>>> = {
  gamepad: gamepadCapabilities(16_667),
  keyboard: KEYBOARD_CAPABILITIES,
  recording: playedBack(FULLEST)
};

/** A capability's value as a claim gives it: the kind alone for button changes, and `none` for
 * one left out, as the contract reads it. */
function declared(caps: Capabilities, name: keyof Claim): string {
  return name === 'buttonChanges' ? caps.buttonChanges.kind : (caps[name] ?? 'none');
}

/** Each cell of the source rows, with where it stands. */
const CELLS = Object.entries(CHECKLIST.pads).flatMap(([part, rows]) =>
  Object.entries(rows).flatMap(([row, cells]) =>
    COLUMNS.map((column): { at: string; column: Column; cell: Cell } => ({
      at: `${part} › ${row} › ${column}`,
      column,
      cell: cells[column]
    }))
  )
);

/** The tests a cell names: those that cover it, or that show it is not there. */
function testsOf(cell: Cell): Tests | readonly [] {
  if (Array.isArray(cell)) return cell as Tests;
  return 'not' in cell ? (cell.shownBy ?? []) : [];
}

describe('the checklist of end-to-end tests', () => {
  let tests: Set<string>;
  beforeAll(() => {
    tests = listed();
  }, 120_000);

  it('names only tests Playwright runs', () => {
    const named = [
      ...CELLS.flatMap(({ at, cell }) => testsOf(cell).map((test) => ({ at, test }))),
      ...Object.entries(CHECKLIST.page).flatMap(([row, cell]) =>
        cell.map((test) => ({ at: `The page › ${row}`, test }))
      )
    ];
    expect(named.length).toBeGreaterThan(0);
    const missing = named.filter(({ test }) => !tests.has(test));
    expect(missing).toEqual([]);
  });

  it('names a test once in a cell', () => {
    const twice = CELLS.filter(({ cell }) => new Set(testsOf(cell)).size < testsOf(cell).length);
    expect(twice.map(({ at }) => at)).toEqual([]);
  });

  it("gives a source's capabilities as a reason only as the source declares them", () => {
    const wrong: string[] = [];
    for (const { at, column, cell } of CELLS) {
      if (Array.isArray(cell) || !('not' in cell) || typeof cell.not === 'string') continue;
      const caps = DECLARED[column];
      for (const [name, value] of Object.entries(cell.not) as [keyof Claim, string][]) {
        const actual = caps ? declared(caps, name) : 'whatever the pad declares';
        if (actual !== value) wrong.push(`${at}: ${name} is ${actual}, not ${value}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  // What is still to be tested, which `just test` counts among its todos.
  for (const { at, cell } of CELLS) {
    if (!Array.isArray(cell) && 'gap' in cell) it.todo(`${at}: ${cell.gap}`);
  }
});
