<!--
  The light panel on the PlayStation stage (docs/plan.md, The stage, and Light test), which Light in
  the pad tools opens. Where the pad's source can set them: the light bar's colour, a swatch of
  what padbench set and a picker that sets it as it moves, with Off; on a DualSense its player
  lights in the three groups it lights together, the middle, the inner pair and the outer pair,
  each lit or not (model/player-lights.ts); and the light test, a button per light that steps it
  through its colours or counts it up, the drawing showing the player lights magnified as they
  count, then asks whether the player saw it, and keeps the answer for the test details. Nothing
  is set until the player asks, a Bluetooth pad in its reduced mode only after the warning, and
  the panel puts back what it set as it closes, which it also does as another pad is chosen
  (pad-writes.svelte.ts). Where the source reading the pad cannot set them yet, it says so.
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { PLAYER_GROUPS, PLAYER_STEPS, type PlayerGroup } from '$lib/model/player-lights';
  import { m } from '$lib/paraglide/messages.js';
  import { openDialog } from './dialogs/dialogs';
  import type { SonySkin } from './pad/sony';
  import PanelSource from './PanelSource.svelte';
  import { getPadWrites, type Rgb } from './pad-writes.svelte';

  let { controller, pad }: { controller: Controller; pad: SonySkin } = $props();

  const writes = getPadWrites();
  const id = $props.id();

  const info = $derived(controller.info);
  const set = $derived(writes.of(info.id));
  const answers = $derived(writes.answers(info.id));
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

  /** The test running, and the light whose test asks whether the player saw it. */
  let testing = $state<'light' | 'players' | undefined>();
  let asking = $state<'light' | 'players' | undefined>();
  /** Counts tests started, so one cut short stops where it is. */
  let run = 0;

  /** Sets the test running, and while it counts the player lights, has the drawing show them
   * magnified. */
  function running(which: 'light' | 'players' | undefined): void {
    testing = which;
    if (which === 'players') writes.counting = info.id;
    else if (writes.counting === info.id) writes.counting = undefined;
  }

  function test(which: 'light' | 'players'): void {
    ask(which, () => void steps(which));
  }

  async function steps(which: 'light' | 'players'): Promise<void> {
    const mine = ++run;
    const before = writes.of(info.id);
    running(which);
    asking = undefined;
    const each =
      which === 'light'
        ? COLOURS.map((c) => ({ light: c }))
        : PLAYER_STEPS.map((p) => ({ players: p }));
    for (const step of each) {
      if (run !== mine) return;
      writes.setLights(info, step);
      await new Promise((resolve) => setTimeout(resolve, STEP_MS));
    }
    if (run !== mine) return;
    // Back as the player had it; where they had set nothing, as the test's last step left it, since
    // the pad never said what it showed before.
    if (which === 'light' && before.light) writes.setLights(info, { light: before.light });
    if (which === 'players' && before.players !== undefined) {
      writes.setLights(info, { players: before.players });
    }
    running(undefined);
    asking = which;
  }

  function answer(saw: boolean): void {
    if (asking) writes.answer(info.id, asking, saw);
    asking = undefined;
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
  // stage keys the panel by pad, so it puts back the pad it was open for.
  onDestroy(() => {
    run++;
    running(undefined);
    writes.putBackLights(info.id);
  });
</script>

<section class="light-panel cut" aria-labelledby="{id}-heading" data-light-panel>
  <h3 id="{id}-heading">{m.light_panel()}</h3>
  <dl>
    <dt>{m.light_bar()}</dt>
    <dd>
      <span
        class="swatch"
        class:lit={lit(set.light)}
        style:--swatch={lit(set.light) ? hex(set.light) : undefined}
        aria-hidden="true"
        data-swatch
      ></span>
      {#if light === 'none'}
        {m.light_unset()}
      {:else}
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
      {/if}
    </dd>
    {#if pad === 'dualsense'}
      <dt>{m.light_players()}</dt>
      <dd>
        <span
          class="players"
          role={players === 'none' ? undefined : 'group'}
          aria-label={players === 'none' ? undefined : m.light_players()}
        >
          {#if players === 'none'}
            {#each [0, 1, 2, 3, 4] as light (light)}
              <i class:on={(((set.players ?? 0) >> light) & 1) === 1} aria-hidden="true"></i>
            {/each}
          {:else}
            <!-- A button for each group the pad lights together, its lights drawn among the five:
                 pressed while the whole group is lit. -->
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
        </span>
        {#if players === 'none'}{m.light_unset()}{/if}
      </dd>
    {/if}
  </dl>
  {#if light !== 'none'}
    <div class="tests">
      <button type="button" disabled={testing !== undefined} onclick={() => test('light')}>
        {m.light_test_bar()}
      </button>
      {#if players !== 'none'}
        <button type="button" disabled={testing !== undefined} onclick={() => test('players')}>
          {m.light_test_players()}
        </button>
      {/if}
    </div>
    <p class="said" role="status" data-light-test={testing ?? asking ?? ''}>
      {#if testing === 'light'}
        {m.light_watch_bar()}
      {:else if testing === 'players'}
        {m.light_watch_players()}
      {:else if asking}
        {asking === 'light' ? m.light_ask_bar() : m.light_ask_players()}
      {:else if writes.failedOn(info.id, 'lights')}
        {m.light_failed()}
      {/if}
    </p>
    {#if asking}
      <div class="answer">
        <button type="button" onclick={() => answer(true)}>{m.light_yes()}</button>
        <button type="button" onclick={() => answer(false)}>{m.light_no()}</button>
      </div>
    {/if}
    {#if answers.light !== undefined || answers.players !== undefined}
      <dl class="answers">
        {#if answers.light !== undefined}
          <dt>{m.light_test_bar()}</dt>
          <dd data-answer="light">{answers.light ? m.light_seen() : m.light_unseen()}</dd>
        {/if}
        {#if answers.players !== undefined}
          <dt>{m.light_test_players()}</dt>
          <dd data-answer="players">{answers.players ? m.light_seen() : m.light_unseen()}</dd>
        {/if}
      </dl>
    {/if}
  {:else}
    <div class="source">
      <PanelSource sets="light" />
    </div>
  {/if}
</section>

<style>
  @layer components {
    .light-panel {
      --c: 9px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      display: grid;
      align-content: start;
      gap: 8px;
      inline-size: min(100%, 24rem);
      padding: 10px 12px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    dl {
      display: grid;
      grid-template-columns: auto 1fr;
      align-items: center;
      gap: 6px 12px;
      margin: 0;
      font-size: 13px;
    }

    dt {
      color: var(--text-muted);
    }

    dd {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      margin: 0;
    }

    /* Unlit: an empty swatch, crossed; lit, the colour padbench set. */
    .swatch {
      inline-size: 1.4rem;
      block-size: 0.8rem;
      border: 1px solid var(--border);
      background: repeating-linear-gradient(
        135deg,
        transparent 0 3px,
        color-mix(in oklab, var(--border), transparent 50%) 3px 4px
      );
    }

    .swatch.lit {
      background: var(--swatch);
    }

    input[type='color'] {
      inline-size: 2.4rem;
      block-size: 1.6rem;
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

    /* A group of player lights as a button, as tall as a finger can press, the five lights drawn
       inside as the drawing has them: its group's lit, the others faint. Pressed, it is bordered
       in the accent and filled, as the pad tools' toggles are, at its size, so nothing moves. */
    .group {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 2px;
      inline-size: 44px;
      block-size: 22px;
      min-block-size: 0;
      padding: 0;
    }

    .group i {
      inline-size: 6px;
      border: none;
      background-color: color-mix(in oklab, currentColor 22%, transparent);
    }

    .group .on {
      background-color: currentColor;
    }

    .group[aria-pressed='true'] {
      border: 2px solid var(--accent);
      background: var(--accent-soft);
    }

    .tests,
    .answer {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .tests button,
    .answer button,
    dd button {
      min-block-size: 28px;
      padding-inline: 10px;
      font-size: 12px;
    }

    .said {
      margin: 0;
      min-block-size: 1lh;
      font-size: 12px;
      color: var(--text-muted);
    }

    /* Empty, it takes no room, and stays in the accessibility tree, so what it says later is
       heard. */
    .said:empty {
      position: absolute;
    }

    .answers {
      font-size: 12px;
    }

    .source {
      display: grid;
      gap: 6px;
    }

    /* Forced colours drop the fills: a light is outlined and, lit, filled in the text's colour,
       and a pressed group takes the system's Highlight, as a chosen segment does. */
    @media (forced-colors: active) {
      .group i {
        border: 1px solid CanvasText;
      }

      .players .on {
        background-color: CanvasText;
      }

      .group[aria-pressed='true'] {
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
