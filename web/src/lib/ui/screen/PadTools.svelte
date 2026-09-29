<!--
  The chosen controller's tools, a small bar at the top of the stage (docs/plan.md, Pad tools):
  one dropdown for how it is drawn, its layout and, for a layout that does not print its own
  letters, the label set within it, both remembered for the device, as wide as the choice it
  shows; and Vibrate and Light, each saying why where it cannot run, as icons where the stage is
  narrow, with a rumble the pad did not take said in words between them. Nothing shows for a
  device with no drawing.
-->
<script lang="ts">
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getGamepad } from '$lib/input/gamepad';
  import { getWebHid } from '$lib/input/webhid';
  import { LABEL_SETS, type LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import { LAYOUTS, printsOwnLetters, type Layout } from '../pad/layouts';
  import { advancedRumbles, rumble, rumbleSupport } from '../vibrate';
  import { getScreen } from './screen-state.svelte';

  const controllers = getControllers();
  const rumblers = { gamepad: getGamepad(), webhid: getWebHid(), engine: getEngine() };
  const screen = getScreen();
  const id = $props.id();

  const layoutName: Record<Layout, () => string> = {
    pad: m.layout_pad,
    'fight-pad': m.layout_fight_pad,
    retro: m.layout_retro,
    gamecube: m.layout_gamecube,
    arcade: m.layout_arcade,
    leverless: m.layout_leverless,
    'leverless-keys': m.layout_leverless_keys
  };

  const labelSetName: Record<LabelSet, () => string> = {
    xbox: m.labels_xbox,
    playstation: m.labels_playstation,
    nintendo: m.labels_nintendo
  };

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
  /** The chosen controller's drawing, when it has one: a device read through WebHID with no
   * decoded controls has none. */
  const drawing = $derived.by(() => {
    if (!chosen || screen.all) return undefined;
    const { info } = chosen;
    if (info.buttons.length === 0 && info.axes.length === 0) return undefined;
    return { info, drawn: screen.drawn(info) };
  });

  /** A drawing as the dropdown's value: the layout, and its label set where it takes one. */
  const valueOf = (layout: Layout, labels: LabelSet) =>
    printsOwnLetters(layout) ? layout : `${layout}:${labels}`;

  function pick(value: string): void {
    if (!drawing) return;
    const [layout, labels] = value.split(':') as [Layout, LabelSet | undefined];
    screen.setDrawn(drawing.info, labels ? { layout, labels } : { layout });
  }

  /** Counts the rumbles that did not take, so Vibrate asks again whether it can run. */
  let refused = $state(0);

  /** Whether the chosen controller's source can rumble it, and whether that needs the Bluetooth
   * Sony warning first (see vibrate.ts). */
  const support = $derived.by(() => {
    void refused;
    return chosen ? rumbleSupport(chosen.info, rumblers) : 'none';
  });

  /** Why Vibrate cannot run for the chosen controller, or nothing when it can: the Gamepad API
   * rumbles a pad where the browser's actuator plays the rumble, and advanced mode and the app a
   * pad whose output report padbench knows. For a pad the browser cannot rumble and advanced mode
   * could, as Chrome cannot a DualSense on Windows, it says so. */
  const vibrateBlocked = $derived.by(() => {
    if (!chosen) return m.vibrate_none();
    if (support !== 'none') return undefined;
    if (chosen.info.source !== 'gamepad') return m.vibrate_cannot();
    return advancedRumbles(chosen.info, controllers)
      ? m.vibrate_advanced()
      : m.vibrate_unsupported();
  });
  /** Whether the latest rumble did not take on the chosen controller, here or after the
   * Bluetooth Sony warning, which the bar says beside Vibrate. */
  const failed = $derived(chosen !== undefined && screen.vibrateFailed === chosen.info.id);
  /** What Vibrate's description says: why it cannot run, or that the latest rumble did not take. */
  const vibrateNote = $derived(vibrateBlocked ?? (failed ? m.vibrate_failed() : undefined));

  /** The light test waits for writes to the pad, in advanced mode and the app (milestone 6). */
  const lightBlocked = $derived(
    chosen?.info.source === 'gamepad' ? m.light_test_gamepad() : m.light_test_later()
  );

  let vibrating = $state(false);
  async function vibrate(): Promise<void> {
    if (vibrateBlocked || !chosen || vibrating) return;
    const { info } = chosen;
    // Writing to a Bluetooth Sony pad in its reduced mode switches it: the warning asks first.
    if (support === 'after_switch') return openDialog('switch', info.id);
    vibrating = true;
    try {
      const ok = await rumble(info, rumblers).catch(() => false);
      screen.vibrateFailed = ok ? undefined : info.id;
      if (!ok) refused++;
    } finally {
      vibrating = false;
    }
  }
</script>

{#if drawing}
  {@const { info, drawn } = drawing}
  <div class="pad-tools">
    <label class="visually-hidden" for="{id}-layout">{m.toolbar_layout()}</label>
    <select
      id="{id}-layout"
      class="pick"
      data-layout-picker
      value={valueOf(drawn.layout, drawn.labels)}
      onchange={(event) => pick(event.currentTarget.value)}
    >
      {#each LAYOUTS as layout (layout)}
        {#if printsOwnLetters(layout)}
          <option value={layout}>{layoutName[layout]()}</option>
        {:else}
          <optgroup label={layoutName[layout]()}>
            {#each LABEL_SETS as set (set)}
              <option value={valueOf(layout, set)}>
                {m.layout_with_labels({
                  layout: layoutName[layout](),
                  labels: labelSetName[set]()
                })}
              </option>
            {/each}
          </optgroup>
        {/if}
      {/each}
    </select>
    {#if !info.keyboard}
      <span class="visually-hidden" id="{id}-vibrate">{vibrateNote}</span>
      <button
        type="button"
        class="tool"
        aria-disabled={vibrateBlocked !== undefined}
        aria-describedby={vibrateNote ? `${id}-vibrate` : undefined}
        title={vibrateNote ?? m.vibrate()}
        data-vibrate={support}
        onclick={vibrate}
      >
        <Icon name="vibrate" /><span class="label">{m.vibrate()}</span>
      </button>
      <!-- Said aloud as it changes, and shown, since a tooltip shows on neither a tap nor a
           key press. -->
      <span class="failed" role="status">{failed ? m.vibrate_failed() : ''}</span>
      <span class="visually-hidden" id="{id}-light">{lightBlocked}</span>
      <button
        type="button"
        class="tool"
        aria-disabled="true"
        aria-describedby="{id}-light"
        title={lightBlocked}
      >
        <Icon name="bulb" /><span class="label">{m.light_test()}</span>
      </button>
    {/if}
  </div>
{/if}

<style>
  @layer components {
    /* A small bar, as wide as what it holds, never across the stage. */
    .pad-tools {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-inline-size: 100%;
      padding: 4px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
    }

    /* As wide as the choice it shows, where the browser can size it so; elsewhere as wide as its
       longest, but never more than the bar allows. */
    .pick {
      appearance: none;
      field-sizing: content;
      flex: 0 1 auto;
      min-inline-size: 0;
      max-inline-size: 18rem;
      min-block-size: 32px;
      padding-inline: 10px 28px;
      border: 1px solid var(--border);
      background-color: var(--surface-raised);
      background-image:
        linear-gradient(45deg, transparent 50%, currentColor 50%),
        linear-gradient(-45deg, transparent 50%, currentColor 50%);
      background-size: 5px 5px;
      background-repeat: no-repeat;
      background-position:
        calc(100% - 13px) 55%,
        calc(100% - 8px) 55%;
      color: var(--text);
    }

    /* The arrow sits at the end the text runs to. */
    :global([dir='rtl']) .pick {
      background-position:
        8px 55%,
        13px 55%;
    }

    .tool {
      display: inline-flex;
      flex: none;
      align-items: center;
      gap: 6px;
      min-block-size: 32px;
      padding-inline: 10px;
    }

    /* On a narrow stage, Vibrate and Light keep only their icons, their names in their tooltips
       and for screen readers. */
    @media (max-width: 44.99em) {
      .tool {
        padding-inline: 8px;
      }

      .tool .label {
        position: absolute;
        inline-size: 1px;
        block-size: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }

    /* The latest rumble did not take: said in words beside Vibrate, until the next one does. */
    .failed {
      flex: 0 1 auto;
      min-inline-size: 0;
      max-inline-size: 16rem;
      font-size: 12px;
      color: var(--warn);
    }

    .failed:empty {
      display: none;
    }

    .tool :global(.icon) {
      inline-size: 15px;
      block-size: 15px;
    }

    /* Present but not available here: the reason is its tooltip and its description. */
    .tool[aria-disabled='true'] {
      color: var(--text-muted);
      border-style: dashed;
      cursor: not-allowed;
    }
  }
</style>
