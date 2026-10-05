import { describe, expect, it } from 'vitest';
import { featuresOf, listedFeatures, settablesOf } from './pad-features';

describe("a pad's features", () => {
  it('gives each pad its own, and any other pad Vibrate alone', () => {
    expect(featuresOf('dualsense')).toEqual(['vibrate', 'light', 'triggers']);
    expect(featuresOf('dualshock-4')).toEqual(['vibrate', 'light']);
    expect(featuresOf('switch-pro')).toEqual(['vibrate', 'light']);
    expect(featuresOf('xbox')).toEqual(['vibrate']);
    expect(featuresOf(undefined)).toEqual(['vibrate']);
  });

  it('asks for the lights each pad has', () => {
    expect(settablesOf('light', 'dualsense')).toEqual(['light', 'players']);
    expect(settablesOf('light', 'dualshock-4')).toEqual(['light']);
    expect(settablesOf('light', 'switch-pro')).toEqual(['players', 'home']);
    expect(settablesOf('vibrate', 'xbox')).toEqual(['rumble', 'triggerRumble']);
  });

  it('lists only those padbench can reach, with how', () => {
    const reach = { vibrate: 'here', light: 'webhid', triggers: undefined } as const;
    expect(listedFeatures('dualsense', (feature) => reach[feature])).toEqual([
      { feature: 'vibrate', reach: 'here' },
      { feature: 'light', reach: 'webhid' }
    ]);
    expect(listedFeatures('xbox', () => undefined)).toEqual([]);
  });
});
