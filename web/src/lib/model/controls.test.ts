import { describe, expect, it } from 'vitest';
import { AXES, BUTTONS, LABEL_SETS, LABELS } from './controls';

describe('label sets', () => {
  it('name the same controls in every set', () => {
    const named = (set: (typeof LABEL_SETS)[number]) => Object.keys(LABELS[set]).sort();
    for (const set of LABEL_SETS) expect(named(set)).toEqual(named('xbox'));
  });

  it('name only real controls', () => {
    const controls: readonly string[] = [...BUTTONS, ...AXES];
    for (const set of LABEL_SETS) {
      for (const control of Object.keys(LABELS[set])) expect(controls).toContain(control);
    }
  });
});
