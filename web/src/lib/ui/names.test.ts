import { describe, expect, it } from 'vitest';
import type { Controller } from '$lib/input/controllers.svelte';
import { shortened, tabNames } from './names';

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

describe('tabNames', () => {
  const pad = (name?: string) => ({ info: { name }, number: 1 }) as unknown as Controller;
  const model = { id: 'gamesir-tarantula-pro', brand: 'GameSir', name: 'Tarantula Pro' };

  it("calls a recognised pad by its model, with the model's brand where that does not fit", () => {
    expect(tabNames(pad('Controller'), { model })).toEqual({
      name: 'GameSir Tarantula Pro',
      brand: 'GameSir'
    });
  });

  it("calls any other pad by its short name, with its ids' maker where they are its own", () => {
    expect(tabNames(pad('DualSense Wireless Controller'), { maker: 'Sony' })).toEqual({
      name: 'DualSense',
      brand: 'Sony'
    });
    // A copied id's maker made the pad it copies.
    expect(tabNames(pad('Controller'), { maker: 'Microsoft', listed: { copied: true } })).toEqual({
      name: 'Controller'
    });
    // A brand no shorter than the name says nothing more.
    expect(tabNames(pad('HORIPAD'), { maker: 'HORI Co., Ltd.' })).toEqual({ name: 'HORIPAD' });
  });
});
