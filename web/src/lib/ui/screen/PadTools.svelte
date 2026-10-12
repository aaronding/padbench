<!--
  The chosen controller's tools, a small bar at the end of the stage's heading (docs/plan.md, Pad
  tools): on the website, the source it is read through, "Gamepad API | WebHID", on a pad that has
  the choice (SourceSwitch.svelte), even one with no drawing, so a pad WebHID cannot decode can go
  back, but never on a phone or tablet, whose browsers have no WebHID; Layout, which opens how it is drawn, its layout and, for a layout that does not print its
  own letters, the label set (LayoutPicker.svelte), but not for a pad drawn as itself, a DualSense,
  a DualShock 4 or a Switch Pro Controller; Games, which opens the tests the pad can take
  (TestsMenu.svelte), for a pad with a d-pad or a stick; then the tools that write to the pad,
  after a line where Layout or Games stands before them: Vibrate, only where it can run, which plays
  the vibration test, each motor on its own and then both, with the motor playing, or a step the pad
  did not take, said in words beside it; and on the PlayStation stage, Light, and on a pad
  presenting as a DualSense, Triggers, toggles that open the stage's light card and the trigger
  test's, which stand among the cards in Motion's place and Polling rate's (Cards.svelte). On the
  PlayStation, Nintendo and Xbox stages, Vibrate opens the motor test's card as Triggers does its,
  in place of the vibration test, the two showing in turn, each closing the other. Through the
  Gamepad API, which sets none of them, the toggles are never pressed: each chooses WebHID on the
  pad, as its segment does, and opens its card once it has, or
  where the browser has no WebHID, opens the dialog that says where it runs; but the motor test
  plays strengths, which the browser's rumble sets, an Xbox pad's trigger motors' among them, so
  Vibrate opens it through the Gamepad API where the browser rumbles the pad, and chooses WebHID
  only where it cannot. Windows runs an Xbox pad's guide light, so Xbox's stage has no Light; and
  through WebHID, which reads a wired one through the device Windows makes for it, which padbench
  writes nothing to, Vibrate chooses the pad's Gamepad API reading and opens the motor test there.
  A pad played from a
  recording takes no writes, so it has none of them, nor Vibrate. The pad's Controller tab lists
  what of Vibrate, Light and Triggers padbench reaches on it (pad-features.ts). All but the source keep only their icons on a narrow stage, and
  show only for a device with a drawing.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { DeviceInfo } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { takesDodgeTest } from '$lib/input/dodge-test.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getGamepad } from '$lib/input/gamepad';
  import { takesFightingTest } from '$lib/input/fighting-test.svelte';
  import { takesRacingTest } from '$lib/input/racing-test.svelte';
  import { takesShooterTest } from '$lib/input/shooter-test.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import {
    chooseGamepad,
    chooseWebHid,
    hasWebHid,
    onPhoneOrTablet,
    sourceChoice
  } from '../pad-source';
  import { getPadWrites } from '../pad-writes.svelte';
  import { rumbleSupport, vibrationTest, webHidRumbles, type Motor } from '../vibrate';
  import LayoutPicker from './LayoutPicker.svelte';
  import { nintendoStage } from './nintendo';
  import { motorsShow, panelsShow, playstationStage } from './playstation';
  import { getScreen } from './screen-state.svelte';
  import SourceSwitch from './SourceSwitch.svelte';
  import TestsMenu from './TestsMenu.svelte';
  import { xboxMotorsShow, xboxStage } from './xbox';

  const controllers = getControllers();
  const rumblers = { gamepad: getGamepad(), webhid: getWebHid(), engine: getEngine() };
  const screen = getScreen();
  const writes = getPadWrites();
  const id = $props.id();

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
  /** The chosen controller's drawing, when it has one: a device read through WebHID with no
   * decoded controls has none. */
  const drawing = $derived.by(() => {
    if (!chosen || screen.all) return undefined;
    const { info } = chosen;
    if (info.buttons.length === 0 && info.axes.length === 0) return undefined;
    return { info, drawn: screen.drawn(info) };
  });
  /** Whether the chosen controller has a source to choose, which a phone or tablet never offers. */
  const choice = $derived(
    chosen !== undefined &&
      !screen.all &&
      !onPhoneOrTablet() &&
      sourceChoice(chosen.info, controllers)
  );
  /** The PlayStation stage the chosen pad gets, whose panels Light and Triggers open, or
   * Nintendo's, whose panels Light and Vibrate open, or Xbox's, whose motor test Vibrate opens. */
  const playstation = $derived(drawing && playstationStage(chosen, screen));
  const nintendo = $derived(drawing && nintendoStage(chosen, screen));
  const xbox = $derived(
    !!drawing &&
      xboxStage(
        chosen,
        screen,
        (info) => info.source === 'gamepad' && rumblers.gamepad.listsTriggerRumble(info.id)
      )
  );
  /** Whether those panels can show for the chosen pad: not through the Gamepad API, where Light
   * and Triggers choose WebHID on it instead. */
  const panels = $derived(chosen !== undefined && panelsShow(chosen.info));

  /** Whether Games shows: on a pad that takes any of its games. */
  const games = $derived(
    !!drawing &&
      (takesFightingTest(drawing.info) ||
        takesDodgeTest(drawing.info) ||
        takesShooterTest(drawing.info) ||
        takesRacingTest(drawing.info))
  );

  /** Whether the browser has WebHID, known once the page runs. */
  let hid = $state(true);
  onMount(() => {
    hid = hasWebHid();
  });

  /** Whether the source reading a pad plays any of its motors, its grips' or an Xbox pad's
   * triggers'. */
  const plays = (info: DeviceInfo) =>
    writes.support(info, 'rumble') !== 'none' || writes.support(info, 'triggerRumble') !== 'none';

  /** Whether the motor test can show for the chosen pad where it is: as the other panels, and
   * through the Gamepad API too, where the browser rumbles the pad; and on Xbox's stage wherever
   * its source plays any of its motors (xbox.ts). */
  const motorPanels = $derived(
    chosen !== undefined &&
      (xbox
        ? xboxMotorsShow(chosen.info, plays(chosen.info))
        : motorsShow(chosen.info, writes.support(chosen.info, 'rumble') !== 'none'))
  );

  /** On Xbox's stage, where WebHID reads the pad through the device Windows makes for it, which
   * padbench writes nothing to: its Gamepad API reading, where the browser rumbles that, which
   * Vibrate chooses, opening the test there, as Light chooses WebHID on the PlayStation stage. */
  const gamepadTwin = $derived.by(() => {
    if (!xbox || !chosen || chosen.info.source !== 'webhid' || motorPanels) return undefined;
    const twin = controllers.linkOf(chosen);
    return twin?.info.source === 'gamepad' && plays(twin.info) ? twin : undefined;
  });

  /** Whether Vibrate opens the motor test, on the PlayStation, Nintendo and Xbox stages, rather
   * than playing the vibration test: wherever it can show, or WebHID can be chosen for it and
   * could rumble the pad; on Xbox's stage, where it can show, or where the pad's Gamepad API
   * reading can play it. Where neither, nothing here can rumble the pad, which has no Vibrate. */
  const motorTest = $derived.by(() => {
    if (!chosen || chosen.info.recording || !(nintendo || playstation || xbox)) return false;
    if (motorPanels) return true;
    if (xbox) return gamepadTwin !== undefined;
    return hid && webHidRumbles(chosen.info, controllers, screen);
  });

  /** Opens or closes a panel's card; the trigger test's and the motor test's show in turn, so
   * opening one closes the other. */
  function show(panel: 'lightOpen' | 'triggersOpen' | 'motorsOpen', open: boolean): void {
    screen[panel] = open;
    if (open && panel === 'triggersOpen') screen.motorsOpen = false;
    if (open && panel === 'motorsOpen') screen.triggersOpen = false;
  }

  /** Light, Triggers, or Vibrate where it opens the motor test: opens or closes its panel; or
   * where the panel cannot show through the Gamepad API, chooses WebHID on the pad from the click,
   * as its segment does, and opens the panel once it has, which a cancelled picker leaves as it
   * was; where the browser has no WebHID, the dialog that says where it runs opens instead. On
   * Xbox's stage through WebHID, Vibrate chooses the pad's Gamepad API reading, and opens the
   * motor test there. */
  function toggle(panel: 'lightOpen' | 'triggersOpen' | 'motorsOpen'): void {
    if (!chosen) return;
    if (panel === 'motorsOpen' ? motorPanels : panels) {
      show(panel, !screen[panel]);
    } else if (panel === 'motorsOpen' && gamepadTwin) {
      chooseGamepad({ webhid: rumblers.webhid, screen, controllers }, chosen.info);
      show(panel, true);
    } else if (!hid) {
      openDialog('webhid');
    } else {
      void chooseWebHid({ webhid: rumblers.webhid, screen, controllers }, chosen.info).then(
        (chose) => {
          if (chose) show(panel, true);
        }
      );
    }
  }

  /** Whether the chosen controller's source can rumble it, and whether that needs the Bluetooth
   * Sony warning first (see vibrate.ts). */
  const support = $derived.by(() => {
    void screen.rumbles;
    return chosen ? rumbleSupport(chosen.info, rumblers) : 'none';
  });

  /** Whether a tool that writes to the pad shows: Vibrate, or Light, with Triggers after it. */
  const writing = $derived(
    (!!drawing && !drawing.info.keyboard && (motorTest || support !== 'none')) ||
      (!!(playstation || nintendo) && !chosen?.info.recording)
  );

  /** Whether the latest rumble did not take on the chosen controller, here or after the
   * Bluetooth Sony warning, which the bar says beside Vibrate. A pad the browser refused to rumble
   * loses Vibrate with it, so this says why it went. */
  const failed = $derived(chosen !== undefined && screen.vibrateFailed === chosen.info.id);
  /** The motor the vibration test is at on the chosen controller, which the bar says beside
   * Vibrate while it plays. */
  const playing = $derived(
    chosen !== undefined && screen.vibrating?.device === chosen.info.id
      ? screen.vibrating.motor
      : undefined
  );
  const MOTOR_NAMES: Record<Motor, () => string> = {
    left: m.vibrate_left,
    right: m.vibrate_right,
    both: m.vibrate_both
  };

  /** Plays the vibration test, which a press while it plays leaves as it is. */
  function vibrate(): void {
    if (support === 'none' || !chosen || playing) return;
    const { info } = chosen;
    // Writing to a Bluetooth Sony pad in its reduced mode switches it: the warning asks first.
    if (support === 'after_switch') return openDialog('switch', info.id);
    void vibrationTest(info, rumblers, screen, controllers);
  }
</script>

{#if chosen && (drawing || choice)}
  <div class="pad-tools cut">
    {#if choice}
      <SourceSwitch info={chosen.info} />
    {/if}
    {#if drawing && !drawing.drawn.skin}
      {@const { info, drawn } = drawing}
      <LayoutPicker {info} {drawn} />
    {/if}
    {#if drawing && games}
      <TestsMenu info={drawing.info} />
    {/if}
    {#if drawing && (!drawing.drawn.skin || games) && writing}
      <span class="divider" aria-hidden="true"></span>
    {/if}
    {#if drawing && !drawing.info.keyboard}
      {#if motorTest}
        <!-- On the PlayStation, Nintendo and Xbox stages, Vibrate opens the motor test, which
             plays each motor as the vibration test would, at any strength, on a Switch Pro
             Controller at any frequency, and on an Xbox pad its trigger motors too. -->
        <button
          type="button"
          class="tool"
          aria-pressed={motorPanels && screen.motorsOpen}
          aria-haspopup={motorPanels || hid ? undefined : 'dialog'}
          title={m.vibrate()}
          data-tool="vibrate"
          onclick={() => toggle('motorsOpen')}
        >
          <Icon name="vibrate" /><span class="label bold-width" data-text={m.vibrate()}
            >{m.vibrate()}</span
          >
        </button>
      {:else if support !== 'none'}
        <button
          type="button"
          class="tool"
          aria-describedby={failed && !playing ? `${id}-said` : undefined}
          title={m.vibrate()}
          data-vibrate={support}
          onclick={vibrate}
        >
          <Icon name="vibrate" /><span class="label">{m.vibrate()}</span>
        </button>
      {/if}
      <!-- Said aloud as it changes, and shown, since a tooltip shows on neither a tap nor a
           key press: the motor playing, or a rumble the pad did not take. -->
      <span class="said" class:failed={failed && !playing} id="{id}-said" role="status"
        >{playing ? MOTOR_NAMES[playing]() : failed ? m.vibrate_failed() : ''}</span
      >
    {/if}
    {#if (playstation || nintendo) && !chosen.info.recording}
      <button
        type="button"
        class="tool"
        aria-pressed={panels && screen.lightOpen}
        aria-haspopup={panels || hid ? undefined : 'dialog'}
        title={m.toolbar_light()}
        data-tool="light"
        onclick={() => toggle('lightOpen')}
      >
        <Icon name="light" /><span class="label bold-width" data-text={m.toolbar_light()}
          >{m.toolbar_light()}</span
        >
      </button>
      {#if playstation === 'dualsense'}
        <button
          type="button"
          class="tool"
          aria-pressed={panels && screen.triggersOpen}
          aria-haspopup={panels || hid ? undefined : 'dialog'}
          title={m.toolbar_triggers()}
          data-tool="triggers"
          onclick={() => toggle('triggersOpen')}
        >
          <Icon name="trigger" /><span class="label bold-width" data-text={m.toolbar_triggers()}
            >{m.toolbar_triggers()}</span
          >
        </button>
      {/if}
    {/if}
  </div>
{/if}

<style>
  @layer components {
    /* A small bar, as wide as what it holds, never across the stage, cut at its outer corners as
       a row of segments is, as it floats on the stage as the cards do. With its padding, its cut
       runs parallel to the cut of the first or last of what it holds, while that is chosen or on.
       Its outline and fill are drawn behind it as a card's are (see components.css), not clipped
       as a control's, since Layout's and Games' menus open out of it; and over what follows on
       the stage, the notices and the details panel's edge among them, so the menus open over the
       drawing, but under the top bar's menus, which open over it. On a stage narrower than all it
       holds, as a narrow window on a computer is with the source's segments, the tools wrap onto
       a line of their own rather than run past the stage's edge. */
    .pad-tools {
      --c: 10px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--cut-line);
      z-index: 5;
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      max-inline-size: 100%;
      padding: 5px;
    }

    /* Its cut edge is as heavy as its others, without the mark a card's takes. */
    .pad-tools::after {
      background: var(--cut-fill);
    }

    /* Layout's and Games' buttons, which their menus draw, and Vibrate: unboxed in the bar's
       one box, as the source's segment not chosen is, so only what is chosen or on is boxed. */
    .pad-tools :global(.tool) {
      --tool-padding: 10px;
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: 6px;
      min-block-size: 32px;
      padding-inline: calc(var(--tool-padding) + 1px - var(--bw));
      border-color: transparent;
      background: none;
    }

    .pad-tools :global(.tool:hover) {
      background: var(--accent-soft);
    }

    .pad-tools :global(.source > button:not([aria-pressed='true'])) {
      border-color: transparent;
      background: none;
    }

    /* The source stands apart from the tools, which act on the pad it reads; and those that read
       it, Layout and Games, from those that write to it, Vibrate, Light and Triggers, by a line
       as long and as far from each, the room around the mark of the source's "?" counted in. */
    .pad-tools :global(.choice) {
      padding-inline-end: 2px;
      border-inline-end: 1px solid var(--border-subtle);
    }

    .divider {
      align-self: stretch;
      inline-size: 1px;
      background: var(--border-subtle);
    }

    /* On a narrow stage, as on a phone or beside the docked details panel on a small screen, each
       keeps only its icon, its name in its tooltip and for screen readers, so the bar stays small
       beside the pad's name. The stage is the container. */
    @container (max-width: 55.99rem) {
      .pad-tools :global(.tool) {
        --tool-padding: 8px;
      }

      .pad-tools :global(.tool .label) {
        position: absolute;
        inline-size: 1px;
        block-size: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }

    /* The motor the vibration test plays, or a rumble that did not take, said in words beside
       Vibrate, until the test ends or the next rumble takes. */
    .said {
      flex: 0 1 auto;
      min-inline-size: 0;
      max-inline-size: 16rem;
      font-size: 12px;
    }

    .failed {
      color: var(--warn);
    }

    /* With nothing to say, it takes no room and adds no gap, but stays for screen readers, so
       what it says next is heard. */
    .said:empty {
      position: absolute;
      inset-block-start: 0;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .pad-tools :global(.tool .icon) {
      inline-size: 15px;
      block-size: 15px;
    }

    /* Light and Triggers, while their panels show: bordered and filled, not only coloured, as an
       icon button that is on, its border as heavy, cut edges and all, and its padding a pixel
       less, so nothing moves; and bold, laid out at its bold width from the start. */
    .tool[aria-pressed='true'] {
      --bw: 2px;
      border: 2px solid var(--accent);
      background: var(--accent-soft);
      font-weight: 700;
    }
  }
</style>
