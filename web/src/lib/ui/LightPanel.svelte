<!--
  The light card on the PlayStation stage (docs/plan.md, The stage, and Light test), which Light in
  the pad tools opens, among the stage's cards. Where the pad's source can set them, a part for each
  light, side by side with a line between them where the card is wide, or one over the other: the
  light bar, a picker that sets its colour as it moves, with Off; and on a DualSense its player
  lights, in the three groups it lights together, the middle, the inner pair and the outer pair,
  each a button lit or not (model/player-lights.ts). Each part's Test, at the end of the row of what
  sets its light, level with it, steps its light through its colours or counts it up, a second each,
  the drawing showing the player lights magnified as they count, and reads Stop with the seconds
  left while it runs; pressed again, it stops, and either way the light goes back to what the player
  had set. Nothing is set until the player asks, a Bluetooth pad in its reduced mode only after the
  warning, and the card puts back what it set as it closes, which it also does as another pad is
  chosen (pad-writes.svelte.ts). Where the source reading the pad cannot set them yet, it says so.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { onDestroy, untrack } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { LIGHT_HELP } from '$lib/help/entries';
  import { PLAYER_GROUPS, PLAYER_STEPS, type PlayerGroup } from '$lib/model/player-lights';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import { openDialog } from './dialogs/dialogs';
  import Icon from './Icon.svelte';
  import type { SonySkin } from './pad/sony';
  import PanelSource from './PanelSource.svelte';
  import { getPadWrites, type PadSet, type Rgb } from './pad-writes.svelte';
  import { intoHelp } from './screen/window';

  let { controller, pad }: { controller: Controller; pad: SonySkin } = $props();

  const writes = getPadWrites();
  const id = $props.id();
  const helpHref = resolve(localizeHref(LIGHT_HELP) as Pathname);

  const info = $derived(controller.info);
  /** The pad the card is open for, which the stage keys it by, so it never changes: the card puts
   * back what it set by this as it closes, without reading the pad as the stage takes it away
   * (see Controllers.disconnected). */
  const device = untrack(() => controller.info.id);
  const set = $derived(writes.of(info.id));
  const light = $derived(writes.support(info, 'light'));
  const players = $derived(pad === 'dualsense' ? writes.support(info, 'players') : 'none');

  /** The light test's steps, a second each: the light bar's colours, and the player lights from
   * one to five (PLAYER_STEPS). */
  const COLOURS: Rgb[] = [
    [255, 0, 0],
    [0, 255, 0],
    [0, 0, 255],
    [255, 255, 255]
  ];
  const STEP_MS = 1000;

  /** Each group of player lights by its name. */
  const GROUP_NAMES: Record<PlayerGroup['name'], () => string> = {
    middle: m.light_player_middle,
    inner: m.light_player_inner,
    outer: m.light_player_outer
  };

  const lit = (rgb: Rgb | undefined): rgb is Rgb => rgb !== undefined && rgb.some((c) => c > 0);
  const hex = (rgb: Rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
  const rgbOf = (value: string): Rgb => [
    parseInt(value.slice(1, 3), 16),
    parseInt(value.slice(3, 5), 16),
    parseInt(value.slice(5, 7), 16)
  ];
  const seconds = new Intl.NumberFormat(getLocale(), {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'narrow'
  });

  /** Sets lights, after the Bluetooth Sony warning where the write would switch the pad. */
  function ask(what: 'light' | 'players', write: () => void): void {
    if (writes.ask(info, what, write)) openDialog('switch', info.id);
  }

  function pick(value: string): void {
    ask('light', () => writes.setLights(info, { light: rgbOf(value) }));
  }

  /** Lights a group of player lights, or puts it out. */
  function toggle(group: number): void {
    const bits = (set.players ?? 0) ^ group;
    ask('players', () => writes.setLights(info, { players: bits }));
  }

  /** The test running, its steps left, and what to put back as it ends. */
  let testing = $state<'light' | 'players' | undefined>();
  let left = $state(0);
  let before: Pick<PadSet, 'light' | 'players'> = {};
  /** Counts tests started, so one cut short stops where it is. */
  let run = 0;

  /** Sets the test running, and while it counts the player lights, has the drawing show them
   * magnified. */
  function running(which: 'light' | 'players' | undefined): void {
    testing = which;
    if (which === 'players') writes.counting = device;
    else if (writes.counting === device) writes.counting = undefined;
  }

  /** Starts a light's test, or stops it where it runs. */
  function test(which: 'light' | 'players'): void {
    if (testing === which) {
      run++;
      end(which);
      return;
    }
    ask(which, () => void steps(which));
  }

  async function steps(which: 'light' | 'players'): Promise<void> {
    const mine = ++run;
    before = writes.of(info.id);
    running(which);
    const each =
      which === 'light'
        ? COLOURS.map((c) => ({ light: c }))
        : PLAYER_STEPS.map((p) => ({ players: p }));
    for (const [i, step] of each.entries()) {
      if (run !== mine) return;
      left = each.length - i;
      writes.setLights(info, step);
      await new Promise((resolve) => setTimeout(resolve, STEP_MS));
    }
    if (run !== mine) return;
    end(which);
  }

  /** Back as the player had it; where they had set nothing, as the test left it, since the pad
   * never said what it showed before. */
  function end(which: 'light' | 'players'): void {
    if (which === 'light' && before.light) writes.setLights(info, { light: before.light });
    if (which === 'players' && before.players !== undefined) {
      writes.setLights(info, { players: before.players });
    }
    running(undefined);
  }

  // Hidden, the page puts every light back; a test going on stops with it.
  $effect(() => {
    const hidden = () => {
      if (document.visibilityState !== 'hidden') return;
      run++;
      running(undefined);
    };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  });

  // Closed, or another pad chosen, which closes it for this one: what it set is put back. The
  // stage keys the card by pad, so it puts back the pad it was open for.
  onDestroy(() => {
    run++;
    running(undefined);
    writes.putBackLights(device);
  });
</script>

<!-- A light's Test, which reads Stop with the seconds left while it runs. -->
{#snippet tester(which: 'light' | 'players', name: string)}
  <button
    type="button"
    class="test"
    aria-pressed={testing === which}
    aria-label={testing === which ? undefined : name}
    disabled={testing !== undefined && testing !== which}
    onclick={() => test(which)}
    data-light-test={which}
  >
    {#if testing === which}
      {m.motors_stop()} <span class="num">{seconds.format(left)}</span>
    {:else}
      {m.light_test()}
    {/if}
  </button>
{/snippet}

<section class="light-panel cut" aria-labelledby="{id}-title" data-light-panel>
  <div class="head">
    <h3 id="{id}-title">{m.light_panel()}</h3>
    <a
      class="help"
      href={helpHref}
      target="_blank"
      rel="noopener"
      onclick={intoHelp}
      aria-label={m.tile_light_help()}
      title={m.tile_light_help()}><Icon name="help" /></a
    >
  </div>
  {#if light === 'none'}
    <PanelSource sets="light" />
  {:else}
    <div class="parts" class:two={pad === 'dualsense'}>
      <div class="part" role="group" aria-labelledby="{id}-bar">
        <h4 id="{id}-bar">{m.light_bar()}</h4>
        <div class="row">
          <div class="controls">
            <input
              type="color"
              aria-label={m.light_colour()}
              value={lit(set.light) ? hex(set.light) : '#3060ff'}
              disabled={testing !== undefined}
              oninput={(event) => pick(event.currentTarget.value)}
            />
            <button
              type="button"
              disabled={!lit(set.light) || testing !== undefined}
              onclick={() => ask('light', () => writes.setLights(info, { light: [0, 0, 0] }))}
            >
              {m.light_off()}
            </button>
          </div>
          {@render tester('light', m.light_test_bar())}
        </div>
      </div>
      {#if pad === 'dualsense'}
        <div class="rule" aria-hidden="true"></div>
        <div class="part" role="group" aria-labelledby="{id}-players">
          <h4 id="{id}-players">{m.light_players()}</h4>
          <div class="row">
            <div class="controls">
              {#if players === 'none'}
                <span class="players" aria-hidden="true">
                  {#each [0, 1, 2, 3, 4] as light (light)}
                    <i class:on={(((set.players ?? 0) >> light) & 1) === 1}></i>
                  {/each}
                </span>
                <span class="unset">{m.light_unset()}</span>
              {:else}
                <!-- A button for each group the pad lights together, its lights drawn among the
                     five: pressed while the whole group is lit. -->
                {#each PLAYER_GROUPS as group (group.name)}
                  <button
                    type="button"
                    class="group"
                    aria-pressed={((set.players ?? 0) & group.mask) === group.mask}
                    aria-label={GROUP_NAMES[group.name]()}
                    disabled={testing !== undefined}
                    onclick={() => toggle(group.mask)}
                  >
                    {#each [0, 1, 2, 3, 4] as light (light)}
                      <i class:on={((group.mask >> light) & 1) === 1}></i>
                    {/each}
                  </button>
                {/each}
              {/if}
            </div>
            {#if players !== 'none'}
              {@render tester('players', m.light_test_players())}
            {/if}
          </div>
        </div>
      {/if}
    </div>
    <p class="said" role="status">
      {writes.failedOn(info.id, 'lights') ? m.light_failed() : ''}
    </p>
  {/if}
</section>

<style>
  @layer components {
    /* A card as the stage's others are, cut as they are (see components.css). */
    .light-panel {
      container-type: inline-size;
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      position: relative;
      display: grid;
      align-content: start;
      gap: 8px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
      font-size: 12px;
    }

    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-block-size: 24px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .help {
      display: inline-grid;
      place-items: center;
      inline-size: 24px;
      block-size: 24px;
      color: var(--text-muted);
    }

    .help:hover {
      color: var(--accent-text);
    }

    .help :global(.icon) {
      inline-size: 16px;
      block-size: 16px;
    }

    /* One part over the other, a line between them, or side by side where the card is wide
       enough for each part's buttons and its Test on one line. */
    .parts {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 10px;
    }

    .rule {
      block-size: 1px;
      background: var(--border-subtle);
    }

    @container (width >= 33rem) {
      .parts.two {
        grid-template-columns: minmax(0, 1fr) 1px minmax(0, 1fr);
        gap: 12px;
      }

      .rule {
        block-size: auto;
      }
    }

    .part {
      display: grid;
      align-content: start;
      gap: 8px;
      min-inline-size: 0;
    }

    /* Under the light's name, what sets it at the start and its Test at the end, on one line with
       the picker or the buttons, which wrap before the Test leaves it. */
    .row {
      display: flex;
      align-items: start;
      justify-content: space-between;
      gap: 6px;
    }

    h4 {
      margin: 0;
      font-size: 12px;
      font-weight: 650;
    }

    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      min-inline-size: 0;
    }

    button {
      min-block-size: 28px;
      padding-inline: 10px;
      font-size: 12px;
    }

    /* Test, as wide as the longest it says, so nothing moves as it counts; pressed while it runs,
       bordered and filled, not only coloured, as an icon button that is on. */
    .test {
      flex: none;
      min-inline-size: 5.5rem;
      white-space: nowrap;
    }

    .test[aria-pressed='true'] {
      border-color: var(--accent);
      box-shadow: inset 0 0 0 1px var(--accent);
      background: var(--accent-soft);
      font-weight: 700;
    }

    .test .num {
      font-variant-numeric: tabular-nums;
    }

    input[type='color'] {
      inline-size: 4rem;
      block-size: 28px;
      padding: 0;
      border: 1px solid var(--border);
      background: none;
    }

    .players {
      display: inline-flex;
      gap: 3px;
    }

    /* A player light: a small bar, filled when lit. */
    .players i {
      inline-size: 6px;
      block-size: 4px;
      border: 1px solid var(--border);
    }

    .players .on {
      background-color: var(--text);
    }

    .unset {
      color: var(--text-muted);
    }

    /* A group of player lights as a button, as tall as a finger can press, the five lights drawn
       inside as the drawing has them: its group's lit, the others faint. Pressed, it is bordered
       in the accent and filled, as the pad tools' toggles are, at its size, so nothing moves. */
    .group {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 2px;
      inline-size: 48px;
      block-size: 28px;
      padding: 0;
    }

    .group i {
      inline-size: 6px;
      block-size: 4px;
      background-color: color-mix(in oklab, currentColor 22%, transparent);
    }

    .group .on {
      background-color: currentColor;
    }

    .group[aria-pressed='true'] {
      border: 2px solid var(--accent);
      background: var(--accent-soft);
    }

    .said {
      margin: 0;
      color: var(--text-muted);
    }

    /* Empty, it takes no room, and stays in the accessibility tree, so what it says later is
       heard. */
    .said:empty {
      position: absolute;
    }

    /* Forced colours drop the fills: a light is outlined and, lit, filled in the text's colour,
       and a pressed group or Test takes the system's Highlight, as a chosen segment does. */
    @media (forced-colors: active) {
      .group i {
        border: 1px solid CanvasText;
      }

      .players .on {
        background-color: CanvasText;
      }

      .group[aria-pressed='true'],
      .test[aria-pressed='true'] {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
      }

      .group[aria-pressed='true'] i {
        border-color: HighlightText;
      }

      .group[aria-pressed='true'] .on {
        background-color: HighlightText;
      }
    }
  }
</style>
