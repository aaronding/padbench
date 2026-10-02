import { describe, expect, it } from 'vitest';
import { NONE, type Model } from '$lib/model/models';
import { presentsAs, skinOf } from './sony';

const model = (id: string): Pick<Model, 'id'> => ({ id });
const ids = (vendor: number, product: number) => ({ vendor, product });
const unknown = { model: undefined };

describe('which pads are drawn as themselves', () => {
  it('draws a pad with a DualSense’s or a DualShock 4’s ids as one, whoever made it', () => {
    expect(skinOf(ids(0x054c, 0x0ce6), unknown, undefined)).toBe('dualsense');
    expect(skinOf(ids(0x054c, 0x05c4), unknown, undefined)).toBe('dualshock-4');
    expect(skinOf(ids(0x054c, 0x09cc), unknown, undefined)).toBe('dualshock-4');
  });

  it('draws a pad recognised as one by its name alone as one, as Safari reports no ids', () => {
    const recognised = { model: model('sony-dualsense') as Model };
    expect(skinOf({ vendor: undefined, product: undefined }, recognised, undefined)).toBe(
      'dualsense'
    );
  });

  it('draws a pad known as another model as that model, by its answer or its name', () => {
    const tarantula = { model: model('gamesir-tarantula-pro') as Model };
    expect(skinOf(ids(0x054c, 0x09cc), tarantula, 'gamesir-tarantula-pro')).toBeUndefined();
    const board = { model: model('gp2040-ce') as Model };
    expect(skinOf(ids(0x054c, 0x09cc), board, undefined)).toBeUndefined();
  });

  it('draws a pad answered "None of these" as none of the pads its ids offered', () => {
    expect(skinOf(ids(0x054c, 0x09cc), unknown, NONE)).toBeUndefined();
  });

  it('draws no other pad as itself, a DualSense Edge and a DualShock 3 among them', () => {
    expect(skinOf(ids(0x054c, 0x0df2), unknown, undefined)).toBeUndefined();
    expect(skinOf(ids(0x054c, 0x0268), unknown, undefined)).toBeUndefined();
    const edge = { model: model('sony-dualsense-edge') as Model };
    expect(skinOf(ids(0x054c, 0x0df2), edge, undefined)).toBeUndefined();
  });
});

describe('which pads get the PlayStation stage', () => {
  it('follows what a pad presents as by its ids, even once it is known as another model', () => {
    const tarantula = { model: model('gamesir-tarantula-pro') as Model };
    expect(presentsAs(ids(0x054c, 0x09cc), tarantula)).toBe('dualshock-4');
    expect(presentsAs(ids(0x054c, 0x0ce6), unknown)).toBe('dualsense');
  });

  it('follows the model a pad with no ids is recognised as', () => {
    const recognised = { model: model('sony-dualshock-4') as Model };
    expect(presentsAs({ vendor: undefined, product: undefined }, recognised)).toBe('dualshock-4');
    expect(presentsAs({ vendor: undefined, product: undefined }, unknown)).toBeUndefined();
  });

  it('gives no other pad the stage', () => {
    expect(presentsAs(ids(0x045e, 0x028e), unknown)).toBeUndefined();
    expect(presentsAs(ids(0x1532, 0x0401), unknown)).toBeUndefined();
  });
});
