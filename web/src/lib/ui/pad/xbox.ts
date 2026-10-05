// The Xbox One controller, the Xbox Wireless Controller of the Series X|S and the Elite Series 2,
// drawn as themselves (docs/plan.md, Controller drawings): which models and ids are drawn so. Their
// drawings' table is in xbox-pads.ts, which only the drawings load; which pads are drawn as
// themselves, skins.ts says.

/** The Xbox pads drawn as themselves. */
export const XBOX_SKINS = ['xbox-one', 'xbox-series', 'xbox-elite-2'] as const;
export type XboxSkin = (typeof XBOX_SKINS)[number];

/** Whether a pad drawn as itself is one of these. */
export function isXbox(skin: string): skin is XboxSkin {
  return (XBOX_SKINS as readonly string[]).includes(skin);
}

/** Each Xbox pad drawn as itself, by the id of the model in web/models/. */
export const XBOX_MODELS: Readonly<Record<string, XboxSkin>> = {
  'microsoft-xbox-one-controller': 'xbox-one',
  'microsoft-xbox-wireless-controller': 'xbox-series',
  'microsoft-xbox-elite-series-2': 'xbox-elite-2'
};

/** The ids that present as each, Microsoft's own: the One's over USB, the first model's and the
 * One S's, and the One S's over Bluetooth; the Series' and the Elite's over USB and Bluetooth;
 * and the device Windows makes for any pad on its Xbox driver, `045e:02ff`, which presents as the
 * One, as the pad is drawn until the player says which it is. Not the One S's first Bluetooth id,
 * `045e:02e0`, which 8BitDo's pads present too (see web/models/overrides.json): a genuine pad has
 * moved off it with its firmware, so a pad that still presents it is more often a copy. */
export const XBOX_IDS: Readonly<Record<string, XboxSkin>> = {
  '045e:02d1': 'xbox-one',
  '045e:02dd': 'xbox-one',
  '045e:02ea': 'xbox-one',
  '045e:02fd': 'xbox-one',
  '045e:0b20': 'xbox-one',
  '045e:02ff': 'xbox-one',
  '045e:0b12': 'xbox-series',
  '045e:0b13': 'xbox-series',
  '045e:0b00': 'xbox-elite-2',
  '045e:0b05': 'xbox-elite-2',
  '045e:0b22': 'xbox-elite-2'
};
