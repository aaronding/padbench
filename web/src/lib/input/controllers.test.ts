import { describe, expect, it } from 'vitest';
import type { DeviceInfo, DeviceState } from './contract';
import { Controllers } from './controllers.svelte';

// A pad with one trigger, 0 at rest and 255 fully pulled.
const info: DeviceInfo = {
  id: 'engine:test:1',
  source: 'engine',
  key: 'unknown',
  bus: 'unknown',
  buttons: [{ id: 'south', raw: '0x1000' }],
  axes: [{ id: 'left_trigger', raw: 'bLeftTrigger', min: 0, max: 255, center: 0, inverted: false }],
  capabilities: { buttonChanges: { kind: 'complete' }, reportRate: 'none' }
};

const at = (t: number, trigger: number): DeviceState => ({
  t,
  held: [],
  axes: [trigger],
  changeCount: 0
});

// 128 is past the press point, 31 between the release and press points.
describe('Controllers, a trigger across a new state', () => {
  it('keeps a pressed trigger resting between the thresholds pressed', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 128));
    expect(controllers.devices[0].triggers[0]).toBe(true);
    controllers.changed(info, at(100, 31));
    expect(controllers.devices[0].triggers[0]).toBe(true);
  });

  it('reads a state after lost input as it is', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 128));
    // Everything between was lost: the trigger may have been let go and touched again.
    controllers.gap({ device: info.id, from: 0, to: 100, lost: 'all' });
    controllers.changed(info, at(100, 31));
    expect(controllers.devices[0].triggers[0]).toBe(false);
  });

  it('reads a state after lost axis rows as it is too, since they may hold its crossings', () => {
    const controllers = new Controllers();
    controllers.connected(info, at(0, 128));
    controllers.gap({ device: info.id, from: 0, to: 100, lost: 'axes' });
    controllers.changed(info, at(100, 31));
    expect(controllers.devices[0].triggers[0]).toBe(false);
  });
});
