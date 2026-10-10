import { describe, expect, it } from 'vitest';
import type { Recognition } from '$lib/model/models';
import { presentsAsSwitch } from './nintendo';

const known = (id?: string) => ({ model: id ? ({ id } as Recognition['model']) : undefined });

describe("Nintendo's stage", () => {
  it('is for a pad presenting as a Switch Pro Controller by its ids, whoever made it', () => {
    expect(presentsAsSwitch({ vendor: 0x057e, product: 0x2009 }, known())).toBe('switch-pro');
    // GameSir's G7 Pro 8K in its Switch mode, answered as itself, presents the same ids.
    expect(presentsAsSwitch({ vendor: 0x057e, product: 0x2009 }, known('gamesir-g7-pro-8k'))).toBe(
      'switch-pro'
    );
  });

  it('is for the Switch 2 Pro Controller by its ids, or failing them its record', () => {
    expect(presentsAsSwitch({ vendor: 0x057e, product: 0x2069 }, known())).toBe('switch-2-pro');
    expect(presentsAsSwitch({}, known('nintendo-switch-2-pro-controller'))).toBe('switch-2-pro');
  });

  it("is for no other pad's ids, whatever it is recognised as", () => {
    // A Joy-Con, Nintendo's own.
    expect(presentsAsSwitch({ vendor: 0x057e, product: 0x2006 }, known())).toBeUndefined();
    expect(presentsAsSwitch({ vendor: 0x054c, product: 0x0ce6 }, known())).toBeUndefined();
    expect(
      presentsAsSwitch({ vendor: 0x2dc8, product: 0x6012 }, known('nintendo-switch-pro-controller'))
    ).toBeUndefined();
  });

  it('is, for a pad that reports no ids, as in Safari, for the model it is recognised as', () => {
    expect(presentsAsSwitch({}, known('nintendo-switch-pro-controller'))).toBe('switch-pro');
    expect(presentsAsSwitch({}, known('sony-dualsense'))).toBeUndefined();
    expect(presentsAsSwitch({}, known())).toBeUndefined();
  });

  it('is, for a pad that reports no ids, for the model its name presents it as', () => {
    // Safari's "Pro Controller", which only the Switch Pro Controller could be.
    const presenting = {
      presenting: { id: 'nintendo-switch-pro-controller' } as Recognition['model']
    };
    expect(presentsAsSwitch({}, presenting)).toBe('switch-pro');
  });
});
