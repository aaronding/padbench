import { describe, expect, it } from 'vitest';
import { usbReach } from './usb-reach';

describe('usbReach', () => {
  it("offers WebUSB's approval for a pad set up already whose memory was not read", () => {
    expect(usbReach({ phase: 'reporting' }, true)).toBe('allow');
    // Not where the page has no WebUSB.
    expect(usbReach({ phase: 'reporting' }, false)).toBeUndefined();
  });

  it('offers to read again where the reads failed, and nothing while they run or once done', () => {
    const failed = {
      phase: 'failed',
      at: 'claim',
      call: 'claimInterface(1)',
      error: 'NetworkError'
    } as const;
    expect(usbReach({ phase: 'reporting', read: failed }, true)).toBe('again');
    expect(usbReach({ phase: 'reporting', read: { phase: 'running' } }, true)).toBeUndefined();
    const outcome = { answered: 7, requests: 7, unanswered: [], reported: true };
    expect(
      usbReach({ phase: 'reporting', read: { phase: 'done', outcome } }, true)
    ).toBeUndefined();
  });

  it('offers nothing for a pad that needs no setup or is being set up', () => {
    expect(usbReach(undefined, true)).toBeUndefined();
    expect(usbReach({ phase: 'approval' }, true)).toBeUndefined();
    expect(usbReach({ phase: 'running' }, true)).toBeUndefined();
  });
});
