// The known issues (docs/plan.md, Help center, Known issues) that hold for a pad where the tester
// reads it: by its model, as recognising it settles one, or failing one the pad it presents as, as
// every pad presenting a DualShock 4's ids does, the connection its source tells, the
// system and browser the page is read in, told on the device from what the browser says of itself,
// or the Windows app. None for the keyboard or a recording, which were read elsewhere. Each shows
// where the tester shows what it affects, and links to its pad's part of Help's Known issues. It
// comes with the later parts, since only a pad shows one.

import { resolve } from '$app/paths';
import type { Pathname, ResolvedPathname } from '$app/types';
import { KNOWN_ISSUES } from '$lib/help/entries';
import { issuesFor, type Affects, type Here, type Issue, type Place } from '$lib/help/issues';
import { whereRead, type Browser } from '$lib/help/where';
import type { DeviceInfo } from '$lib/input/contract';
import type { Recognition } from '$lib/model/models';
import { localizeHref } from '$lib/paraglide/runtime';
import { inApp } from './screen/window';

let here: Here | undefined;

/** Where the page is read: its system, and its browser or the app, told once. What works where
 * leaves out the browser on a phone or tablet, which its tables go by the system for; here every
 * browser on iPhone and iPad is Apple's WebKit, as Safari is, and on Android, Firefox or else
 * Chromium's. */
function hereNow(): Here {
  if (here) return here;
  const agent = navigator.userAgent;
  const { system, browser } = whereRead(agent, navigator.maxTouchPoints);
  const phone: Browser | undefined =
    system === 'ios'
      ? 'safari'
      : system === 'android'
        ? /Firefox\//.test(agent)
          ? 'firefox'
          : 'chromium'
        : undefined;
  here = { system, place: inApp() ? 'app' : (browser ?? phone) };
  return here;
}

/** The browser the page is read in, or the app: on iPhone and iPad, Apple's WebKit, as Safari. */
export function placeHere(): Place | undefined {
  return hereNow().place;
}

/** The id of the pad a device's issues are those of: the model it is recognised as, or failing
 * one the pad it presents as. */
export function issueModel(known: Recognition): string | undefined {
  return (known.model ?? known.presenting ?? known.copiedFrom)?.id;
}

/** The known issues affecting `affects` that hold for a pad here, as `known` recognises it. */
export function issuesOf(
  info: Pick<DeviceInfo, 'source' | 'bus' | 'keyboard' | 'recording'>,
  known: Recognition,
  affects: Affects
): Issue[] {
  if (info.keyboard || info.recording !== undefined) return [];
  return issuesFor(issueModel(known), info, hereNow(), affects);
}

/**
 * Whether a pad gets the Motion card: where its source reads the motion sensors, or would once
 * the pad is switched to its full report, as a Bluetooth Sony pad's does, where padbench can
 * switch it (`switchable`), which the card offers, or where a known issue says motion can't be
 * tested here, which the card says in their place.
 */
export function hasMotionCard(
  info: Pick<DeviceInfo, 'source' | 'bus' | 'keyboard' | 'recording' | 'motion' | 'capabilities'>,
  known: Recognition,
  switchable: boolean
): boolean {
  if (info.motion !== undefined) return true;
  if (info.capabilities.motion !== 'after_switch') return false;
  return switchable || issuesOf(info, known, 'motion').length > 0;
}

/** Help's address for the part of Known issues on a pad, in the page's language. */
export function issuesHref(model: string): ResolvedPathname {
  return resolve(localizeHref(`${KNOWN_ISSUES}#${model}`) as Pathname);
}
