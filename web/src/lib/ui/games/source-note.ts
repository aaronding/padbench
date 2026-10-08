// What every game's card says at its top, beside what the game is (docs/plan.md, The first-person
// shooter test, What every game says of its source): the pad and the source reading it, and
// through the Gamepad API, which the page reads once a frame, that a quick input can be missed,
// and where every input is read instead, with Use WebHID where WebHID would read the pad, here or
// in Chrome or Edge. And the reading a game watches, which follows the pad to WebHID once it is
// chosen there, as the stage does.

import type { DeviceId, SourceKind } from '$lib/input/contract';
import type { Controller, Controllers } from '$lib/input/controllers.svelte';
import { modelName } from '$lib/model/models';
import { m } from '$lib/paraglide/messages.js';
import type { IconName } from '../Icon.svelte';
import { nameOf } from '../names';
import type { WebHidOffer, WebHidReach } from '../pad-source';
import type { Screen } from '../screen/screen-state.svelte';

/** What a game's card says of the pad and the source reading it. */
export interface SourceNote {
  /** Its words, a sentence each: what reads the pad and how, what the game adds, and where every
   * input is read, where the Gamepad API reads it. */
  lines: string[];
  /** The source reading the pad, which the words name. */
  source: SourceKind;
  /** Whether it stands out, in the violet that marks what WebHID adds, since another source
   * would read more of the pad. */
  offer: boolean;
  icon: IconName;
  /** Where Use WebHID would read the pad, where the card offers it. */
  webhid?: WebHidReach;
}

const SOURCE_NAMES: Record<SourceKind, () => string> = {
  gamepad: m.source_name_gamepad,
  webhid: m.source_name_webhid,
  keyboard: m.source_name_keyboard,
  engine: m.source_name_engine
};

const SOURCE_ICONS: Record<SourceKind, IconName> = {
  gamepad: 'timing',
  webhid: 'hid',
  keyboard: 'keyboard',
  engine: 'device'
};

/**
 * What a game's card says of its pad, named as the stage's heading names it, its model's name
 * once one is recognised: through the Gamepad API, live, that it is read once a frame, so a quick
 * input can be missed, and that WebHID reads every input, standing out with Use WebHID, where
 * WebHID would read the pad, here or in Chrome or Edge, or otherwise that the Windows app does;
 * for the keyboard read as a controller, that its test area is below; and through any other
 * source, or played from a recording, only which.
 */
export function sourceNote(
  pad: Controller,
  { controllers, screen }: { controllers: Controllers; screen: Pick<Screen, 'recognise'> },
  toWebHid: WebHidOffer
): SourceNote {
  const { info } = pad;
  const icon = info.recording === undefined ? SOURCE_ICONS[info.source] : 'recording';
  const plain = (line: string): SourceNote => ({
    lines: [line],
    source: info.source,
    offer: false,
    icon
  });
  if (info.recording === undefined && info.source === 'keyboard') {
    return plain(m.game_reading_keyboard());
  }
  const known = screen.recognise(info);
  const name = known.model ? modelName(known.model) : nameOf(pad, controllers);
  if (info.recording !== undefined || info.source !== 'gamepad') {
    return plain(m.game_reading({ name, source: SOURCE_NAMES[info.source]() }));
  }
  const webhid = toWebHid.reach(info);
  return {
    lines: [m.game_reading_gamepad({ name }), webhid ? m.game_webhid_reads() : m.game_app_reads()],
    source: 'gamepad',
    offer: webhid !== undefined,
    icon,
    webhid
  };
}

/** The reading of the pad a game was opened for that the screen shows: where both sources read
 * it and their readings are linked, the one chosen for it, so Use WebHID moves the game to
 * WebHID's reading, starting over there, as it moves the stage. */
export function chosenReading(
  controllers: Controllers,
  screen: Pick<Screen, 'sourceOf'>,
  device: DeviceId | undefined
): Controller | undefined {
  const opened = controllers.devices.find((c) => c.info.id === device);
  const twin = opened && controllers.linkOf(opened);
  if (!opened || !twin) return opened;
  return screen.sourceOf(opened.info, twin.info.id) === twin.info.source ? twin : opened;
}
