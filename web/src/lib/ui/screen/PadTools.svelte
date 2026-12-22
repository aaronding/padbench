<!--
  The chosen controller's tools, a small bar at the end of the stage's heading (docs/plan.md, Pad
  tools): on the website, the source it is read through, "Gamepad API | WebHID", on a pad that has
  the choice (SourceSwitch.svelte), even one with no drawing, so a pad WebHID cannot decode can go
  back, but never on a phone or tablet, whose browsers have no WebHID; Layout, which opens how it is drawn, its layout and, for a layout that does not print its
  own letters, the label set (LayoutPicker.svelte), but not for a pad drawn as itself, a DualSense,
  a DualShock 4 or a Switch Pro Controller; then the tools that write to the pad,
  after a line where Layout stands before them: Vibrate, only where it can run, which plays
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
  import type { DeviceInfo } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { onPhoneOrTablet, sourceChoice } from '../pad-source';
  import { getPadWrites } from '../pad-writes.svelte';
  import LayoutPicker from './LayoutPicker.svelte';
  import { nintendoStage } from './nintendo';
  import { motorsShow, playstationStage } from './playstation';
  import { getScreen } from './screen-state.svelte';
  import SourceSwitch from './SourceSwitch.svelte';
  import { xboxMotorsShow } from './xbox';

  const controllers = getControllers();
  const screen = getScreen();
  const writes = getPadWrites();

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
  /** The PlayStation or Nintendo stage the chosen pad gets. */
  const playstation = $derived(drawing && playstationStage(chosen, screen));
  const nintendo = $derived(drawing && nintendoStage(chosen, screen));

  /** Whether the source reading a pad plays any of its motors, its grips' or an Xbox pad's
   * triggers'. */
  const plays = (info: DeviceInfo) =>
    writes.support(info, 'rumble') !== 'none' || writes.support(info, 'triggerRumble') !== 'none';

  const motorPanels = $derived(
    chosen !== undefined &&
      !chosen.info.keyboard &&
      (playstation || nintendo
        ? motorsShow(chosen.info, writes.support(chosen.info, 'rumble') !== 'none')
        : xboxMotorsShow(chosen.info, plays(chosen.info)))
  );

  /** On a phone held sideways (locked 100dvh landscape where there is no scroll room for a third
   * card), Vibrate stays as a compact toolbar toggle when the browser supports rumble. Everywhere
   * else (desktop, Focus mode, desktop app, tablet, and portrait phone), Vibrate shows directly
   * as a card on the stage; phones and tablets never show Light or Triggers buttons since no
   * mobile browser supports WebHID. */
  const writing = $derived(screen.sideways && motorPanels && !!drawing && !drawing.info.keyboard);
</script>

{#if chosen && (choice || (drawing && (!drawing.drawn.skin || writing)))}
  <div class="pad-tools cut">
    {#if choice}
      <SourceSwitch info={chosen.info} />
    {/if}
    {#if drawing && !drawing.drawn.skin}
      {@const { info, drawn } = drawing}
      <LayoutPicker {info} {drawn} />
    {/if}
    {#if drawing && !drawing.drawn.skin && writing}
      <span class="divider" aria-hidden="true"></span>
    {/if}
    {#if writing}
      <button
        type="button"
        class="tool"
        aria-pressed={screen.motorsOpen}
        title={m.vibrate()}
        data-tool="vibrate"
        onclick={() => (screen.motorsOpen = !screen.motorsOpen)}
      >
        <Icon name="vibrate" /><span class="label bold-width" data-text={m.vibrate()}
          >{m.vibrate()}</span
        >
      </button>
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

    .pad-tools :global(.tool .icon) {
      inline-size: 15px;
      block-size: 15px;
    }

    /* Vibrate while its card shows in landscape phone mode: bordered and filled, not only coloured,
       as an icon button that is on; and bold, laid out at its bold width from the start. */
    .tool[aria-pressed='true'] {
      --bw: 2px;
      border: 2px solid var(--accent);
      background: var(--accent-soft);
      font-weight: 700;
    }
  }
</style>
