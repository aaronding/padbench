<!--
  The light card on Nintendo's stage (docs/plan.md, The stage, and Light test), which Light in the
  pad tools opens, among the stage's cards. Where the pad's source can set them, a part for each
  light, side by side with a line between them where the card is wide, or one over the other: its
  four player lights, each a button that lights or puts out its light, drawn as the row of four,
  with what the pad says they show in words under them, which the buttons follow; and its Home ring,
  Off, Dim or Bright, none of them pressed until padbench has set it, since the pad cannot report
  it. Each part's Test, at the end of its buttons' row, level with them, counts the player lights up
  from one to four, as a Switch numbers its players, or lights the Home ring brightly, then dimly,
  then puts it out, a second each, and reads Stop with the seconds left while it runs; pressed
  again, it stops, and either way the light goes back to what it showed. Nothing is set until the
  player asks, and the card puts back what it set as it closes, which it also does as another pad is
  chosen: the player lights as the pad said they were, the Home ring out (pad-writes.svelte.ts).
  Where the source reading the pad cannot set them yet, it says so, and where WebHID reads a Switch
  2 Pro Controller set up already, with no pad through WebUSB known to be it, offers WebUSB's
  approval, or to try again where reading it through WebUSB failed (usb-reach.ts). On a Switch 2 Pro
  Controller, whose Home button has no light and which cannot report its player lights, the player
  lights' part alone, saying so under them, its buttons following what padbench set; its Test puts
  back what padbench had set, and where it had set nothing, leaves them as the test left them, as
  the DualSense's card does, and closing the card leaves them as they are.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { onDestroy, untrack } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { webUsb } from '$lib/input/hid/webusb-types';
  import { LIGHT_HELP } from '$lib/help/entries';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import Icon from './Icon.svelte';
  import { lightsText } from './lights';
  import PanelSource from './PanelSource.svelte';
  import { getPadWrites, type PadSet } from './pad-writes.svelte';
  import type { NintendoPad } from './screen/nintendo';
  import { intoHelp } from './screen/window';
  import UsbReach from './UsbReach.svelte';
  import { usbReach } from './usb-reach';

  let { controller, pad = 'switch-pro' }: { controller: Controller; pad?: NintendoPad } = $props();

  const writes = getPadWrites();
  const id = $props.id();
  const helpHref = resolve(localizeHref(LIGHT_HELP) as Pathname);

  const info = $derived(controller.info);
  /** The pad the card is open for, which the stage keys it by, so it never changes: the card puts
   * back what it set by this as it closes, without reading the pad as the stage takes it away
   * (see Controllers.disconnected). */
  const device = untrack(() => controller.info.id);
  const set = $derived(writes.of(info.id));
  const players = $derived(writes.support(info, 'players'));
  const home = $derived(writes.support(info, 'home'));
  /** Whether the pad has a Home ring that lights, as the Switch 2 Pro Controller has not. */
  const ring = $derived(pad === 'switch-pro');
  /** Where WebUSB could still reach a pad set up already, whose lights it sets, what the card
   * offers. */
  const reach = $derived(usbReach(writes.setup(info.id), webUsb() !== undefined));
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
  const seconds = new Intl.NumberFormat(getLocale(), {
    style: 'unit',
    unit: 'second',
    unitDisplay: 'narrow'
  });

  /** Sets lights, with what the pad says its player lights show, which putting back restores. */
  function setLights(lights: Pick<PadSet, 'players' | 'flashing' | 'home'>): void {
    writes.setLights(info, lights, reported);
  }

  /** Lights a player light, or puts it out, the others as the pad says they are. */
  function toggle(light: number): void {
    setLights({ players: lit ^ (1 << light) });
  }

  /** The test running, its steps left, and what to put back as it ends: the player lights as the
   * pad said they were, or as padbench set them, or nothing where neither is known. */
  let testing = $state<'players' | 'home' | undefined>();
  let left = $state(0);
  let before: { players?: number; flashing: number; home: number } = { flashing: 0, home: 0 };
  /** Counts tests started, so one cut short stops where it is. */
  let run = 0;

  /** Starts a light's test, or stops it where it runs. */
  function test(which: 'players' | 'home'): void {
    if (testing === which) {
      run++;
      end(which);
      return;
    }
    void steps(which);
  }

  async function steps(which: 'players' | 'home'): Promise<void> {
    const mine = ++run;
    before = {
      players: reported?.lit ?? set.players,
      flashing: reported?.flashing ?? 0,
      home: writes.home(info.id) ?? 0
    };
    testing = which;
    const each =
      which === 'players'
        ? PLAYER_STEPS.map((players) => ({ players }))
        : HOME_STEPS.map((level) => ({ home: level }));
    for (const [i, step] of each.entries()) {
      if (run !== mine) return;
      left = each.length - i;
      setLights(step);
      await new Promise((resolve) => setTimeout(resolve, STEP_MS));
    }
    if (run !== mine) return;
    end(which);
  }

  /** Back as the player had it: the player lights as the pad said, or as set, the Home ring as
   * set. */
  function end(which: 'players' | 'home'): void {
    if (which === 'players' && before.players !== undefined) {
      setLights({ players: before.players, flashing: before.flashing });
    } else if (which === 'home' && before.home > 0) setLights({ home: before.home });
    testing = undefined;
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
  // stage keys the card by pad, so it puts back the pad it was open for.
  onDestroy(() => {
    run++;
    writes.putBackLights(device);
  });
</script>

<!-- A light's Test, which reads Stop with the seconds left while it runs. -->
{#snippet tester(which: 'players' | 'home', name: string)}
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

<section class="light-panel cut" aria-labelledby="{id}-title" data-light-panel={pad}>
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
  {#if players === 'none' && home === 'none' && reach}
    <p class="usb-note" data-light-reach={reach}>
      {reach === 'allow' ? m.light_usb_allow() : m.light_usb_failed()}
    </p>
    <UsbReach device={info.id} {reach} />
  {:else if players === 'none' && home === 'none'}
    <PanelSource sets="light" />
  {:else}
    <div class="parts" class:alone={!ring}>
      <div class="part" role="group" aria-labelledby="{id}-players">
        <h4 id="{id}-players">{m.light_players()}</h4>
        <div class="row">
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
          {#if players !== 'none'}
            {@render tester('players', m.light_test_players())}
          {/if}
        </div>
        {#if ring}
          <span class="reported" data-reported
            >{m.light_reported()}: {lightsText(reported, lights.length, getLocale())}</span
          >
        {:else}
          <span class="reported" data-reported>{m.light_players_unreported()}</span>
        {/if}
      </div>
      {#if ring}
        <div class="rule" aria-hidden="true"></div>
        <div class="part" role="group" aria-labelledby="{id}-home">
          <h4 id="{id}-home">{m.light_home()}</h4>
          <div class="row">
            {#if home === 'none'}
              <span class="reported">{m.light_unset()}</span>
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
              {@render tester('home', m.light_test_home())}
            {/if}
          </div>
          <span class="reported" data-home-reported>{m.light_home_unreported()}</span>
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

    /* What the card says in place of its parts, as PanelSource.svelte says it. */
    .usb-note {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
      text-wrap: pretty;
    }

    /* One part over the other, a line between them, or side by side where the card is wide
       enough for each part's buttons and its Test on one line; or the player lights' part alone,
       across the card. */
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
      .parts:not(.alone) {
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

    /* Under the light's name, its buttons at the start and its Test at the end, on one line;
       under them, what the pad reports of it. */
    .row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    h4 {
      margin: 0;
      font-size: 12px;
      font-weight: 650;
    }

    button {
      min-block-size: 28px;
      padding-inline: 10px;
      font-size: 12px;
    }

    /* Test, as wide as the longest it says, so nothing moves as it counts; pressed while it runs,
       bordered and filled, not only coloured, as an icon button that is on. */
    .test {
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
       faint otherwise, and square, one of a row of four as the pad's are. Pressed, it is bordered
       in the accent and filled, as the pad tools' toggles are, at its size, so nothing moves. */
    .light {
      --cut-control: 0px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      inline-size: 32px;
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
      color: var(--text-muted);
    }

    .segments {
      display: flex;
    }

    .segments button[aria-pressed='true'] {
      background: var(--accent-soft);
      color: var(--accent-text);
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
       and a pressed light, chosen segment or running Test takes the system's Highlight. */
    @media (forced-colors: active) {
      .light i {
        border: 1px solid CanvasText;
      }

      .players .on {
        background-color: CanvasText;
      }

      .light[aria-pressed='true'],
      .segments button[aria-pressed='true'],
      .test[aria-pressed='true'] {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
      }
    }
  }
</style>
