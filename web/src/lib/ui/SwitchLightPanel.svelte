<!--
  The light panel on Nintendo's stage (docs/plan.md, The stage, and Light test), which Light in the
  pad tools opens. Where the pad's source can set them: its four player lights, each a button that
  lights or puts out its light, drawn as the row of four, with what the pad says they show in words,
  which the buttons follow; its Home ring, Off, Dim or Bright, none of them pressed until padbench
  has set it, since the pad cannot report it; and the light test, a button per light that counts the
  player lights up from one to four, as a Switch numbers its players, or lights the Home ring
  brightly, then dimly, then puts it out, then asks whether the player saw it, and keeps the answer
  for the test details. Nothing is set until the player asks, and the panel puts back what it set as
  it closes, which it also does as another pad is chosen: the player lights as the pad said they
  were, the Home ring out (pad-writes.svelte.ts). Where the source reading the pad cannot set them
  yet, it says so.
-->
<script lang="ts">
  import { onDestroy } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { lightsText } from './lights';
  import PanelSource from './PanelSource.svelte';
  import { getPadWrites, type PadSet } from './pad-writes.svelte';

  let { controller }: { controller: Controller } = $props();

  const writes = getPadWrites();
  const id = $props.id();

  const info = $derived(controller.info);
  const set = $derived(writes.of(info.id));
  const answers = $derived(writes.answers(info.id));
  const players = $derived(writes.support(info, 'players'));
  const home = $derived(writes.support(info, 'home'));
  /** What the pad says its player lights show, which the buttons follow; until it says, what
   * padbench set. */
  const reported = $derived(controller.playerLights);
  const lit = $derived(reported?.lit ?? set.players ?? 0);
  const lights = $derived(
    Array.from({ length: info.playerLights?.count ?? 4 }, (_, light) => light)
  );

  /** The light test's steps, a second each: the player lights counting from one to four, one
   * light more each time, and the Home ring bright, dim, then out. */
  const PLAYER_STEPS = [0b0001, 0b0011, 0b0111, 0b1111];
  const HOME_STEPS = [15, 8, 0];
  const STEP_MS = 1000;
  /** The Home ring's settings, as brightnesses from 0 to 15. */
  const LEVELS = [
    { level: 0, text: m.light_home_off },
    { level: 8, text: m.light_home_dim },
    { level: 15, text: m.light_home_bright }
  ];

  /** Sets lights, with what the pad says its player lights show, which putting back restores. */
  function setLights(lights: Pick<PadSet, 'players' | 'flashing' | 'home'>): void {
    writes.setLights(info, lights, reported);
  }

  /** Lights a player light, or puts it out, the others as the pad says they are. */
  function toggle(light: number): void {
    setLights({ players: lit ^ (1 << light) });
  }

  /** The test running, and the light whose test asks whether the player saw it. */
  let testing = $state<'players' | 'home' | undefined>();
  let asking = $state<'players' | 'home' | undefined>();
  /** Counts tests started, so one cut short stops where it is. */
  let run = 0;

  async function test(which: 'players' | 'home'): Promise<void> {
    const mine = ++run;
    const before = {
      players: lit,
      flashing: reported?.flashing ?? 0,
      home: writes.home(info.id) ?? 0
    };
    testing = which;
    asking = undefined;
    const steps =
      which === 'players'
        ? PLAYER_STEPS.map((players) => ({ players }))
        : HOME_STEPS.map((level) => ({ home: level }));
    for (const step of steps) {
      if (run !== mine) return;
      setLights(step);
      await new Promise((resolve) => setTimeout(resolve, STEP_MS));
    }
    if (run !== mine) return;
    // Back as the player had it: the player lights as the pad said, the Home ring as set.
    if (which === 'players') setLights({ players: before.players, flashing: before.flashing });
    else if (before.home > 0) setLights({ home: before.home });
    testing = undefined;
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
      testing = undefined;
    };
    document.addEventListener('visibilitychange', hidden);
    return () => document.removeEventListener('visibilitychange', hidden);
  });

  // Closed, or another pad chosen, which closes it for this one: what it set is put back. The
  // stage keys the panel by pad, so it puts back the pad it was open for.
  onDestroy(() => {
    run++;
    writes.putBackLights(info.id);
  });
</script>

<section class="light-panel cut" aria-labelledby="{id}-heading" data-light-panel="switch-pro">
  <h3 id="{id}-heading">{m.light_panel()}</h3>
  <dl>
    <dt>{m.light_players()}</dt>
    <dd>
      <span
        class="players"
        role={players === 'none' ? undefined : 'group'}
        aria-label={players === 'none' ? undefined : m.light_players()}
      >
        {#each lights as light (light)}
          {#if players === 'none'}
            <i class:on={((lit >> light) & 1) === 1} aria-hidden="true"></i>
          {:else}
            <!-- A button for each light, drawn as the row of four: pressed while it is lit. -->
            <button
              type="button"
              class="light"
              aria-pressed={((lit >> light) & 1) === 1}
              aria-label={m.light_player({ n: light + 1 })}
              disabled={testing !== undefined}
              data-player-light={light}
              onclick={() => toggle(light)}
            >
              <i class:on={((lit >> light) & 1) === 1}></i>
            </button>
          {/if}
        {/each}
      </span>
      <span class="reported" data-reported
        >{m.light_reported()}: {lightsText(reported, lights.length, getLocale())}</span
      >
    </dd>
    <dt>{m.light_home()}</dt>
    <dd>
      {#if home === 'none'}
        {m.light_unset()}
      {:else}
        <span class="segments" role="group" aria-label={m.light_home()}>
          {#each LEVELS as { level, text } (level)}
            <button
              type="button"
              aria-pressed={writes.home(info.id) === level}
              disabled={testing !== undefined}
              data-home={level}
              onclick={() => setLights({ home: level })}>{text()}</button
            >
          {/each}
        </span>
      {/if}
      <span class="reported" data-home-reported>{m.light_home_unreported()}</span>
    </dd>
  </dl>
  {#if players !== 'none' || home !== 'none'}
    <div class="tests">
      {#if players !== 'none'}
        <button type="button" disabled={testing !== undefined} onclick={() => test('players')}>
          {m.light_test_players()}
        </button>
      {/if}
      {#if home !== 'none'}
        <button type="button" disabled={testing !== undefined} onclick={() => test('home')}>
          {m.light_test_home()}
        </button>
      {/if}
    </div>
    <p class="said" role="status" data-light-test={testing ?? asking ?? ''}>
      {#if testing === 'players'}
        {m.light_watch_players_four()}
      {:else if testing === 'home'}
        {m.light_watch_home()}
      {:else if asking}
        {asking === 'players' ? m.light_ask_players_four() : m.light_ask_home()}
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
    {#if answers.players !== undefined || answers.home !== undefined}
      <dl class="answers">
        {#if answers.players !== undefined}
          <dt>{m.light_test_players()}</dt>
          <dd data-answer="players">{answers.players ? m.light_seen() : m.light_unseen()}</dd>
        {/if}
        {#if answers.home !== undefined}
          <dt>{m.light_test_home()}</dt>
          <dd data-answer="home">{answers.home ? m.light_seen() : m.light_unseen()}</dd>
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

    .players {
      display: inline-flex;
      gap: 3px;
    }

    /* A player light: a small bar, filled when lit, as the drawing has it. */
    .players i {
      inline-size: 8px;
      block-size: 4px;
      border: 1px solid var(--border);
    }

    .players .on {
      background-color: var(--text);
    }

    /* A player light as a button, as tall as a finger can press, its light drawn inside: lit,
       faint otherwise. Pressed, it is bordered in the accent and filled, as the pad tools'
       toggles are, at its size, so nothing moves. */
    .light {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: 30px;
      block-size: 22px;
      min-block-size: 0;
      padding: 0;
    }

    .light i {
      border: none;
      background-color: color-mix(in oklab, currentColor 22%, transparent);
    }

    .light .on {
      background-color: currentColor;
    }

    .light[aria-pressed='true'] {
      border: 2px solid var(--accent);
      background: var(--accent-soft);
    }

    .reported {
      font-size: 12px;
      color: var(--text-muted);
    }

    .segments {
      display: flex;
    }

    .segments button {
      flex: 1;
      min-block-size: 28px;
      padding-inline: 10px;
      font-size: 12px;
    }

    .segments button[aria-pressed='true'] {
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    .tests,
    .answer {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .tests button,
    .answer button {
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
       and a pressed light or chosen segment takes the system's Highlight. */
    @media (forced-colors: active) {
      .light i {
        border: 1px solid CanvasText;
      }

      .players .on {
        background-color: CanvasText;
      }

      .light[aria-pressed='true'],
      .segments button[aria-pressed='true'] {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
      }
    }
  }
</style>
