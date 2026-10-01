<!--
  The chosen controller's tools, a small bar at the end of the stage's heading (docs/plan.md, Pad
  tools): one dropdown for how it is drawn, its layout and, for a layout that does not print its
  own letters, the label set within it, both remembered for the device, as wide as the choice it
  shows; and Vibrate, only where it can run, as an icon where the stage is narrow, with a rumble
  the pad did not take said in words beside it. Where it cannot run, the pad's Device tab says why.
  The light test joins them once it exists. Nothing shows for a device with no drawing.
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
  import { rumble, rumbleSupport } from '../vibrate';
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

  /** Whether the chosen controller's source can rumble it, and whether that needs the Bluetooth
   * Sony warning first (see vibrate.ts). */
  const support = $derived.by(() => {
    void screen.rumbles;
    return chosen ? rumbleSupport(chosen.info, rumblers) : 'none';
  });

  /** Whether the latest rumble did not take on the chosen controller, here or after the
   * Bluetooth Sony warning, which the bar says beside Vibrate. A pad the browser refused to rumble
   * loses Vibrate with it, so this says why it went. */
  const failed = $derived(chosen !== undefined && screen.vibrateFailed === chosen.info.id);

  let vibrating = $state(false);
  async function vibrate(): Promise<void> {
    if (support === 'none' || !chosen || vibrating) return;
    const { info } = chosen;
    // Writing to a Bluetooth Sony pad in its reduced mode switches it: the warning asks first.
    if (support === 'after_switch') return openDialog('switch', info.id);
    vibrating = true;
    try {
      const ok = await rumble(info, rumblers).catch(() => false);
      screen.vibrateFailed = ok ? undefined : info.id;
      screen.rumbles++;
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
      {#if support !== 'none'}
        <button
          type="button"
          class="tool"
          aria-describedby={failed ? `${id}-failed` : undefined}
          title={m.vibrate()}
          data-vibrate={support}
          onclick={vibrate}
        >
          <Icon name="vibrate" /><span class="label">{m.vibrate()}</span>
        </button>
      {/if}
      <!-- Said aloud as it changes, and shown, since a tooltip shows on neither a tap nor a
           key press. -->
      <span class="failed" id="{id}-failed" role="status">{failed ? m.vibrate_failed() : ''}</span>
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

    /* On a narrow stage, Vibrate keeps only its icon, its name in its tooltip and for screen
       readers. */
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
  }
</style>
