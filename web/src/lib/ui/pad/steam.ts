// Valve's Steam Controller, drawn as itself (docs/plan.md, Controller drawings): which model and
// ids are drawn so. Its drawing's table is in steam-pad.ts, which only the drawings load; which
// pads are drawn as themselves, skins.ts says.

/** The Steam Controller, drawn as itself. */
export const STEAM_SKIN = 'steam-controller';
export type SteamSkin = typeof STEAM_SKIN;

/** It, by the id of its model in web/models/. */
export const STEAM_MODELS: Readonly<Record<string, SteamSkin>> = {
  'valve-steam-controller': STEAM_SKIN
};

/** The ids that present as it, Valve's own, as SDL's list gives them: over USB, over Bluetooth, and
 * through either of the receivers that link it, the Puck that comes with it and the one SDL calls
 * Nereid. Not the original Steam Controller's, nor the Steam Deck's, nor `28de:11ff`, the virtual
 * Xbox pad Steam makes for whatever pad it is mapping. */
export const STEAM_IDS: Readonly<Record<string, SteamSkin>> = {
  '28de:1302': STEAM_SKIN,
  '28de:1303': STEAM_SKIN,
  '28de:1304': STEAM_SKIN,
  '28de:1305': STEAM_SKIN
};
