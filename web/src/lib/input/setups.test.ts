import { describe, expect, it } from 'vitest';
import type { SetupState } from './hid/switch2-setup';
import { awaitsReports } from './setups.svelte';

describe('awaitsReports', () => {
  it('holds until the pad reports, set up by padbench or not', () => {
    const done = (reported: boolean): SetupState => ({
      phase: 'done',
      outcome: { answered: 17, requests: 17, unanswered: [], reported }
    });
    expect(awaitsReports({ phase: 'approval' })).toBe(true);
    expect(awaitsReports({ phase: 'running' })).toBe(true);
    expect(awaitsReports(done(false))).toBe(true);
    expect(awaitsReports(done(true))).toBe(false);
    expect(awaitsReports({ phase: 'reporting' })).toBe(false);
    expect(
      awaitsReports({ phase: 'failed', at: 'claim', call: 'claimInterface(1)', error: 'x' })
    ).toBe(true);
  });
});
