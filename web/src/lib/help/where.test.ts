import { describe, expect, it } from 'vitest';
import { whereRead } from './where';

// Where Help is read, told from what browsers say of themselves (where.ts): their user-agent
// strings as current versions send them, reduced as Chrome's are.

const AGENTS = {
  chromeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  edgeWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0',
  firefoxWindows:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:143.0) Gecko/20100101 Firefox/143.0',
  chromeMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  safariMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
  firefoxMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:143.0) Gecko/20100101 Firefox/143.0',
  chromeLinux:
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0',
  epiphanyLinux:
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  chromeOs:
    'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
  chromeAndroid:
    'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
  firefoxAndroid: 'Mozilla/5.0 (Android 15; Mobile; rv:143.0) Gecko/143.0 Firefox/143.0',
  safariIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  chromeIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/141.0.0.0 Mobile/15E148 Safari/604.1'
};

describe('where Help is read', () => {
  it('tells a computer by its system and browser', () => {
    expect(whereRead(AGENTS.chromeWindows, 0)).toEqual({ system: 'windows', browser: 'chromium' });
    expect(whereRead(AGENTS.edgeWindows, 10)).toEqual({ system: 'windows', browser: 'chromium' });
    expect(whereRead(AGENTS.firefoxWindows, 0)).toEqual({ system: 'windows', browser: 'firefox' });
    expect(whereRead(AGENTS.chromeMac, 0)).toEqual({ system: 'macos', browser: 'chromium' });
    expect(whereRead(AGENTS.safariMac, 0)).toEqual({ system: 'macos', browser: 'safari' });
    expect(whereRead(AGENTS.firefoxMac, 0)).toEqual({ system: 'macos', browser: 'firefox' });
    expect(whereRead(AGENTS.chromeLinux, 0)).toEqual({ system: 'linux', browser: 'chromium' });
    expect(whereRead(AGENTS.firefoxLinux, 0)).toEqual({ system: 'linux', browser: 'firefox' });
  });

  it('takes Safari for Apple’s alone, and ChromeOS for none of the systems', () => {
    expect(whereRead(AGENTS.epiphanyLinux, 0)).toEqual({ system: 'linux' });
    expect(whereRead(AGENTS.chromeOs, 0)).toEqual({});
    expect(whereRead('', 0)).toEqual({});
  });

  it('tells a phone or tablet by its system alone', () => {
    expect(whereRead(AGENTS.chromeAndroid, 5)).toEqual({ system: 'android' });
    expect(whereRead(AGENTS.firefoxAndroid, 5)).toEqual({ system: 'android' });
    expect(whereRead(AGENTS.safariIphone, 5)).toEqual({ system: 'ios' });
    expect(whereRead(AGENTS.chromeIphone, 5)).toEqual({ system: 'ios' });
  });

  it('tells an iPad, which says it is a Mac, by its touch screen', () => {
    expect(whereRead(AGENTS.safariMac, 5)).toEqual({ system: 'ios' });
  });
});
