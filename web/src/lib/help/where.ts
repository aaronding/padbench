// Where Help is read, as What works where's tables tell systems and browsers apart (docs/plan.md,
// Help center), so its article can mark the reader's own row and column. It is told from what the
// browser says of itself, on the device, and goes nowhere.

/** A system with rows of its own in the tables. */
export type System = 'windows' | 'macos' | 'linux' | 'android' | 'ios';

/** A browser the tables give a computer's rows to: Chrome and those built on Chromium, Firefox,
 * and Apple's Safari. */
export type Browser = 'chromium' | 'firefox' | 'safari';

/** The system and browser a page is read in, each left out where it is none of the tables'. */
export interface Where {
  system?: System;
  browser?: Browser;
}

/**
 * Where a page is read, from the browser's `navigator.userAgent` and `maxTouchPoints`. An iPad
 * says it is a Mac, but a Mac has no touch screen. On a phone or tablet the browser is left out,
 * since the tables go by its system there. Safari is Apple's alone, on a Mac: WebKitGTK, on
 * Linux, says it is Safari too, and reads pads otherwise. ChromeOS has no row.
 */
export function whereRead(agent: string, touchPoints: number): Where {
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && touchPoints > 1)) {
    return { system: 'ios' };
  }
  if (/Android/.test(agent)) return { system: 'android' };
  const system: System | undefined = /Windows/.test(agent)
    ? 'windows'
    : /Macintosh/.test(agent)
      ? 'macos'
      : /Linux|X11/.test(agent) && !/CrOS/.test(agent)
        ? 'linux'
        : undefined;
  if (!system) return {};
  const browser: Browser | undefined = /Firefox\//.test(agent)
    ? 'firefox'
    : /Chrome\/|Chromium\//.test(agent)
      ? 'chromium'
      : system === 'macos' && /Version\/[\d.]+.*Safari\//.test(agent)
        ? 'safari'
        : undefined;
  return browser ? { system, browser } : { system };
}
