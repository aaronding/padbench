<script lang="ts">
  import type { LabelSet } from '$lib/model/controls';
  import type { Family } from '$lib/model/models';
  import ArcadeStick from './ArcadeStick.svelte';
  import type { ExtraButton, Layout } from './layouts';
  import Leverless from './Leverless.svelte';
  import LeverlessKeys from './LeverlessKeys.svelte';
  import NintendoPad from './NintendoPad.svelte';
  import Pad from './Pad.svelte';
  import PadFrame from './PadFrame.svelte';
  import { FIGHT_PADS, PADS } from './pads';
  import type { Skin } from './skins';
  import SonyPad from './SonyPad.svelte';
  import SteamPad from './SteamPad.svelte';
  import { isXbox } from './xbox';
  import XboxPad from './XboxPad.svelte';
  import type { Motor, TriggerMotor } from '../vibrate';

  // The controller drawing, in its frame (PadFrame.svelte). It is built once; live input only
  // changes it through the DOM, never by rebuilding it:
  //   - the class `pressed` on an element with data-control="south" (and so on) lights it;
  //   - --x and --y (-1 to 1) on the knob (`.knob`) inside an element with data-stick="left",
  //     "right" or "dpad" move a stick or the lever, and the class `moved` on the element with
  //     data-stick, while it is off centre, lights a stick's gate ring or the lever's ball, so a
  //     moved stick never looks like a clicked one;
  //   - --value (0 to 1) on the fill (`.rise`) inside a trigger's data-control element fills it.
  //     Each custom property goes on the part it moves rather than on the group around it, since
  //     custom properties are inherited: one set on a group would restyle every part in it, as
  //     often as a stick or a trigger moves;
  //   - the text of an element with data-readout="numpad", on the arcade stick's ball and beside
  //     the fight pad's d-pad, shows the direction in numpad notation (model/notation.ts);
  //   - on a pad with a touchpad, each element with data-finger inside the one with data-fingers is
  //     a finger: shown while it is down, with its tip moved to where it is and its trail through
  //     where it just was. A pad with several touch surfaces, as the Steam Controller's trackpads,
  //     has an element with data-fingers for each, in the order the pad declares them, each naming
  //     the control whose `.cap` outlines it (`touchpad` where it names none);
  //   - the class `touched` on an element with data-capsense="left_stick" (and so on, as SDL
  //     names a pad's touch sensors) lights it while that sensor is touched: the Steam
  //     Controller's sticks' tops and its grips.
  // It is hidden from screen readers, who get the Controller tab's grid of controls, and always
  // runs left to right: a controller's left stick is on the left in every language.
  //
  // `extras` lists the buttons a drawing shows only when the device has them: a pad's or a fight
  // pad's back buttons or paddles, and C, the Switch 2's, where the pad has a place for it, and an
  // arcade stick's or a leverless board's touchpad's button among its small buttons (layouts.ts).
  // They carry the words of the family `printed` names where it prints its own. `skin` draws a
  // DualSense, a DualShock 4, a Switch Pro Controller, a Switch 2 Pro Controller, an Xbox One,
  // Series X|S or Elite Series 2 controller or a Steam Controller as itself, in the colours every
  // drawing has, whatever the layout, with its lights as `lights` says. A Sony pad's light bar and
  // player lights are drawn as padbench set them; the light bar glows while it is lit (data-lit),
  // and `lens` shows the player lights magnified while the light test counts them. A Switch Pro
  // Controller's player lights are drawn as the pad reports them, lit and flashing, and its Home
  // ring as padbench last set it, or as unknown until then. `motors` shows a drawing's motors in
  // its grips while Vibrate tests them (data-motors): the one playing, both, or `still` between
  // steps, and an Xbox pad's trigger motors while the motor test plays one (Motors.svelte).
  let {
    layout,
    labels,
    printed,
    extras = [],
    skin,
    lights,
    lens = false,
    motors
  }: {
    layout: Layout;
    labels: LabelSet;
    printed?: Family;
    extras?: readonly ExtraButton[];
    skin?: Skin;
    /** The light bar's colour; the player lights lit, and on a Switch Pro Controller those
     * flashing, a bit each from player 1's; and a Switch Pro Controller's Home ring, its
     * brightness from 0 to 15, where padbench has set one. */
    lights?: {
      light?: readonly [number, number, number];
      players?: number;
      flashing?: number;
      home?: number;
    };
    lens?: boolean;
    motors?: Motor | TriggerMotor | 'still';
  } = $props();
</script>

<PadFrame {layout} {skin} light={lights?.light} {motors}>
  {#if skin === 'switch-pro' || skin === 'switch-2-pro'}
    <NintendoPad {skin} players={lights?.players} flashing={lights?.flashing} home={lights?.home} />
  {:else if skin && isXbox(skin)}
    <XboxPad {skin} />
  {:else if skin === 'steam-controller'}
    <SteamPad />
  {:else if skin}
    <SonyPad {skin} players={lights?.players} {lens} />
  {:else if layout === 'pad'}
    <Pad pad={PADS[labels]} {labels} {printed} {extras} />
  {:else if layout === 'fight-pad'}
    <Pad pad={FIGHT_PADS[labels]} {labels} {printed} {extras} />
  {:else if layout === 'arcade'}
    <ArcadeStick {labels} touchpad={extras.includes('touchpad')} />
  {:else if layout === 'leverless'}
    <Leverless {labels} touchpad={extras.includes('touchpad')} />
  {:else}
    <LeverlessKeys {labels} touchpad={extras.includes('touchpad')} />
  {/if}
</PadFrame>
