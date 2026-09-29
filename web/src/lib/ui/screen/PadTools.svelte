<!--
  The chosen controller's tools, a small bar at the top of the stage (docs/plan.md, Pad tools):
  one dropdown for how it is drawn, its layout and, for a layout that does not print its own
  letters, the label set within it, both remembered for the device, as wide as the choice it
  shows; and Vibrate and Light, each saying why where it cannot run, as icons where the stage is
  narrow. Nothing shows for a device with no drawing.
-->
<script lang="ts">
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getGamepad } from '$lib/input/gamepad';
  import { LABEL_SETS, type LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { LAYOUTS, printsOwnLetters, type Layout } from '../pad/layouts';
  import { getScreen } from './screen-state.svelte';

  const controllers = getControllers();
  const gamepad = getGamepad();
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

  /** Counts the rumbles the browser refused, so Vibrate asks again whether it can run. */
  let refused = $state(0);

  /** Why Vibrate cannot run for the chosen controller, or nothing when it can. The Gamepad API
   * rumbles a pad where the browser gives it an actuator that plays the rumble; advanced mode and
   * the app come later. */
  const vibrateBlocked = $derived.by(() => {
    void refused;
    if (!chosen) return m.vibrate_none();
    if (chosen.info.source !== 'gamepad') return m.vibrate_later();
    return gamepad.canVibrate(chosen.info.id) ? undefined : m.vibrate_unsupported();
  });

  /** The light test waits for writes to the pad, in advanced mode and the app (milestone 6). */
  const lightBlocked = $derived(
    chosen?.info.source === 'gamepad' ? m.light_test_gamepad() : m.light_test_later()
  );

  let vibrating = $state(false);
  async function vibrate(): Promise<void> {
    if (vibrateBlocked || !chosen || vibrating) return;
    vibrating = true;
    if (!(await gamepad.vibrate(chosen.info.id))) refused++;
    vibrating = false;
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
      <span class="visually-hidden" id="{id}-vibrate">{vibrateBlocked}</span>
      <button
        type="button"
        class="tool"
        aria-disabled={vibrateBlocked !== undefined}
        aria-describedby={vibrateBlocked ? `${id}-vibrate` : undefined}
        title={vibrateBlocked ?? m.vibrate()}
        onclick={vibrate}
      >
        <Icon name="vibrate" /><span class="label">{m.vibrate()}</span>
      </button>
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
