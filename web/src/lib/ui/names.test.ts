import { describe, expect, it } from 'vitest';
import { shortened } from './names';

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
