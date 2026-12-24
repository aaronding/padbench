import { describe, expect, it } from 'vitest';
import type { Controller } from '$lib/input/controllers.svelte';
import { compactModelName, shortened, tabNames } from './names';

describe('shortened', () => {
  it('drops the generic words at the end of a name', () => {
    expect(shortened('DualSense Wireless Controller')).toBe('DualSense');
    expect(shortened('Xbox 360 Controller')).toBe('Xbox 360');
    expect(shortened('8BitDo Ultimate 2C Wireless Controller')).toBe('8BitDo Ultimate 2C');
    expect(shortened('Logitech Gamepad F310')).toBe('Logitech Gamepad F310');
  });

  it('keeps a name whole where too little would be left', () => {
    expect(shortened('Wireless Controller')).toBe('Wireless Controller');
    expect(shortened('Pro Controller')).toBe('Pro Controller');
  });
});

describe('compactModelName', () => {
  it('keeps household platform models concise without prepending redundant brand words', () => {
    expect(compactModelName({ brand: 'Sony', name: 'DualSense' })).toBe('DualSense');
    expect(compactModelName({ brand: 'Sony', name: 'DualShock 4' })).toBe('DualShock 4');
    expect(compactModelName({ brand: 'Nintendo', name: 'Nintendo Switch Pro Controller' })).toBe(
      'Switch Pro'
    );
    expect(compactModelName({ brand: 'Microsoft', name: 'Xbox Wireless Controller' })).toBe(
      'Xbox Wireless'
    );
    expect(
      compactModelName({ brand: 'Microsoft', name: 'Xbox Elite Wireless Controller Series 2' })
    ).toBe('Xbox Elite Series 2');
    expect(compactModelName({ brand: 'Open Stick Community', name: 'GP2040-CE' })).toBe(
      'GP2040-CE'
    );
  });

  it('keeps brand + model for third-party controllers and strips platform suffixes', () => {
    expect(compactModelName({ brand: 'Beitong', name: 'A1N2' })).toBe('Beitong A1N2');
    expect(compactModelName({ brand: '8BitDo', name: 'M30' })).toBe('8BitDo M30');
    expect(compactModelName({ brand: 'GameSir', name: 'G7 SE Wired Controller for Xbox' })).toBe(
      'GameSir G7 SE'
    );
    expect(
      compactModelName({
        brand: 'HORI',
        name: 'Fighting Commander OCTA Designed for Xbox Series X|S'
      })
    ).toBe('Fighting Commander OCTA');
  });
});

describe('tabNames', () => {
  const pad = (name?: string) => ({ info: { name }, number: 1 }) as unknown as Controller;
  const model = { id: 'gamesir-tarantula-pro', brand: 'GameSir', name: 'Tarantula Pro' };

  it('calls a recognised pad by its full model for speech, concise model on its tab, and brand where narrow', () => {
    expect(tabNames(pad('Controller'), { model })).toEqual({
      name: 'GameSir Tarantula Pro',
      short: 'GameSir Tarantula Pro',
      brand: 'GameSir'
    });
    expect(
      tabNames(pad('Wireless Controller'), {
        model: { id: 'sony-dualsense', brand: 'Sony', name: 'DualSense' }
      })
    ).toEqual({
      name: 'Sony DualSense',
      short: 'DualSense',
      brand: 'Sony'
    });
  });

  it("calls any other pad by its short name, with its ids' maker where they are its own", () => {
    expect(tabNames(pad('DualSense Wireless Controller'), { maker: 'Sony' })).toEqual({
      name: 'DualSense',
      short: 'DualSense',
      brand: 'Sony'
    });
    // A copied id's maker made the pad it copies.
    expect(tabNames(pad('Controller'), { maker: 'Microsoft', listed: { copied: true } })).toEqual({
      name: 'Controller',
      short: 'Controller'
    });
    // A brand no shorter than the name says nothing more.
    expect(tabNames(pad('HORIPAD'), { maker: 'HORI Co., Ltd.' })).toEqual({
      name: 'HORIPAD',
      short: 'HORIPAD'
    });
  });
});
