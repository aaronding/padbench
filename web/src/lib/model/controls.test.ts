import { describe, expect, it } from 'vitest';
import { STANDARD_AXES, STANDARD_BUTTONS } from '$lib/input/contract';
import { LABEL_SETS, LABELS } from './controls';

describe('label sets', () => {
  it('name the same controls in every set', () => {
    const named = (set: (typeof LABEL_SETS)[number]) => Object.keys(LABELS[set]).sort();
    for (const set of LABEL_SETS) expect(named(set)).toEqual(named('xbox'));
  });

  it('name only real controls', () => {
    const controls: readonly string[] = [...STANDARD_BUTTONS, ...STANDARD_AXES];
    for (const set of LABEL_SETS) {
      for (const control of Object.keys(LABELS[set])) expect(controls).toContain(control);
    }
  });
});
