import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Bus, SourceKind } from '$lib/input/contract';
import { modelName, type ModelRecord } from '$lib/model/models';
import { AFFECTS, ISSUES, issuesFor, issuesOfModel } from './issues';
import { ARTICLES } from './tree';

// The known issues (docs/plan.md, Help center, Known issues): each names pads with a record, has
// its words and a date, and fits an address by its id; Help's article has a part for every pad
// they name, and none for a pad they don't, each named as its record names it; and an issue holds
// only for its pads, where it was seen, on its connections, or on one the source cannot tell.

const MODELS = fileURLToPath(new URL('../../../models/', import.meta.url));

/** A pad's record, by its id. */
function record(id: string): ModelRecord {
  return JSON.parse(readFileSync(`${MODELS}${id}.json`, 'utf8'));
}

/** A pad read through `source` on `bus`. */
function at(bus: Bus, source: SourceKind = 'gamepad'): { source: SourceKind; bus: Bus } {
  return { source, bus };
}

/** The ids of the issues found. */
function ids(found: readonly { id: string }[]): string[] {
  return found.map((issue) => issue.id);
}

describe('the known issues', () => {
  it('each has an id fit for an address, its words, a date and what it affects', () => {
    for (const issue of ISSUES) {
      expect(issue.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(issue.says(), issue.id).not.toBe('');
      expect(issue.checked, issue.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Number.isNaN(Date.parse(issue.checked)), issue.id).toBe(false);
      expect(AFFECTS, issue.id).toContain(issue.affects);
      expect(issue.places.length, issue.id).toBeGreaterThan(0);
      expect(issue.buses.length, issue.id).toBeGreaterThan(0);
    }
    expect(new Set(ISSUES.map((issue) => issue.id)).size).toBe(ISSUES.length);
  });

  it('name only pads with a record, and Help has a part for each, named as its record names it', () => {
    const records = readdirSync(MODELS)
      .filter((file) => file.endsWith('.json') && file !== 'overrides.json')
      .map((file) => file.slice(0, -'.json'.length));
    const named = new Set(ISSUES.flatMap((issue) => issue.models));
    for (const model of named) expect(records).toContain(model);
    const { anchors } = ARTICLES['known-issues'];
    expect(Object.keys(anchors).toSorted()).toEqual([...named].toSorted());
    for (const [model, heading] of Object.entries(anchors)) {
      expect(heading()).toBe(modelName(record(model)));
      expect(issuesOfModel(model).length).toBeGreaterThan(0);
    }
  });

  it('hold only for their pads, where they were seen, and on their connections', () => {
    const windows = { system: 'windows', place: 'chromium' } as const;
    expect(ids(issuesFor('sony-dualsense', at('bluetooth'), windows, 'motion'))).toEqual([
      'dualsense-windows-bluetooth-motion'
    ]);
    expect(
      ids(issuesFor('sony-dualsense', at('bluetooth'), { ...windows, place: 'app' }, 'motion'))
    ).toEqual(['dualsense-windows-bluetooth-motion']);
    // Not over USB, not on a Mac, not in Firefox, not for another pad, nor for another card.
    expect(issuesFor('sony-dualsense', at('usb'), windows, 'motion')).toEqual([]);
    expect(
      issuesFor('sony-dualsense', at('bluetooth'), { ...windows, system: 'macos' }, 'motion')
    ).toEqual([]);
    expect(
      issuesFor('sony-dualsense', at('bluetooth'), { ...windows, place: 'firefox' }, 'motion')
    ).toEqual([]);
    expect(issuesFor('sony-dualshock-4', at('bluetooth'), windows, 'motion')).toEqual([]);
    expect(issuesFor('sony-dualsense', at('bluetooth'), windows, 'rate')).toEqual([]);
    // Nothing settles the pad, or the system or the browser is none of the issues'.
    expect(issuesFor(undefined, at('bluetooth'), windows, 'motion')).toEqual([]);
    expect(issuesFor('sony-dualsense', at('bluetooth'), { system: 'windows' }, 'motion')).toEqual(
      []
    );
    expect(issuesFor('sony-dualsense', at('bluetooth'), { place: 'chromium' }, 'motion')).toEqual(
      []
    );
  });

  it('hold for every pad one names, and on every connection one names', () => {
    const mac = { system: 'macos', place: 'chromium' } as const;
    for (const model of ['sony-dualsense', 'sony-dualshock-4']) {
      expect(ids(issuesFor(model, at('bluetooth'), mac, 'rate')), model).toEqual([
        'sony-mac-bluetooth-rate'
      ]);
    }
    const safari = { system: 'macos', place: 'safari' } as const;
    for (const bus of ['usb', 'bluetooth'] as const) {
      expect(ids(issuesFor('sony-dualshock-4', at(bus), safari, 'buttons')), bus).toEqual([
        'dualshock-4-safari-touchpad'
      ]);
    }
    expect(issuesFor('sony-dualshock-4', at('dongle'), safari, 'buttons')).toEqual([]);
  });

  it('hold through their source alone, where they name one', () => {
    const chrome = { system: 'windows', place: 'chromium' } as const;
    const xbox = 'microsoft-xbox-one-controller';
    expect(ids(issuesFor(xbox, at('unknown', 'webhid'), chrome, 'buttons'))).toEqual([
      'xbox-one-windows-webhid-buttons'
    ]);
    expect(issuesFor(xbox, at('unknown', 'gamepad'), chrome, 'buttons')).toEqual([]);
  });

  it('hold on a connection the source cannot tell, as the Gamepad API cannot', () => {
    const firefox = { system: 'macos', place: 'firefox' } as const;
    expect(ids(issuesFor('sony-dualsense', at('unknown'), firefox, 'input'))).toEqual([
      'dualsense-firefox-mac-bluetooth'
    ]);
    expect(issuesFor('sony-dualsense', at('usb'), firefox, 'input')).toEqual([]);
  });
});
