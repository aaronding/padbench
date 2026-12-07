import { describe, expect, it } from 'vitest';
import { notRead } from './not-read';

describe('the pads named but not read', () => {
  it('names a DualShock 3 by the model it is recognised as', () => {
    const model = { id: 'sony-dualshock-3', brand: 'Sony', name: 'DualShock 3', ids: [] };
    expect(notRead({ model })).toBe('sony-dualshock-3');
  });

  it('names no pad of another model, nor one nothing settles, as a board presenting its ids', () => {
    const model = { id: 'sony-dualshock-4', brand: 'Sony', name: 'DualShock 4', ids: [] };
    expect(notRead({ model })).toBeUndefined();
    expect(notRead({})).toBeUndefined();
  });
});
