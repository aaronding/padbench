<!--
  What the first-person shooter test shows over its view (docs/plan.md, The first-person shooter
  test): the crosshair, whose gap is the rifle's spread, giving way to a dot down the sights; a mark
  where a shot hit a bot; the health and the rounds left, and the reload under way; the edge of
  the view reddened when the player is hit; and, across the middle, what the game waits for.
  Nothing counts bots downed or says which wave it is, since that would be a score. Like the view
  it is drawn, not read, so it is hidden from screen readers.
-->
<script lang="ts">
  import type { Phase } from '$lib/model/shooter/game';
  import { m } from '$lib/paraglide/messages.js';

  let {
    spread,
    aimed,
    health,
    rounds,
    magazine,
    reloading,
    phase,
    paused,
    resume,
    marker,
    hurt
  }: {
    /** The spread's half-angle, as a share of the view's half-height. */
    spread: number;
    /** How far down the sights, from 0 to 1. */
    aimed: number;
    health: number;
    rounds: number;
    magazine: number;
    /** How far the reload has come, from 0 to 1, or undefined while there is none. */
    reloading: number | undefined;
    phase: Phase;
    paused: boolean;
    /** The label of the control that goes on from a pause. */
    resume: string;
    /** A hit on a bot just now: in its body, its head, or the one that downed it. */
    marker: 'body' | 'head' | 'down' | undefined;
    /** How red the view's edge is, from 0 to 1. */
    hurt: number;
  } = $props();

  const message = $derived(
    paused
      ? m.shooter_paused({ control: resume })
      : phase === 'waiting'
        ? m.shooter_begin()
        : phase === 'coming'
          ? m.shooter_coming()
          : phase === 'down'
            ? m.shooter_down()
            : undefined
  );
</script>

<div
  class="hud"
  aria-hidden="true"
  style:--spread={spread}
  style:--aimed={aimed}
  style:--hurt={hurt}
  data-hud
  data-phase={phase}
>
  <div class="edge"></div>
  <div class="crosshair">
    <i class="tick up"></i>
    <i class="tick down"></i>
    <i class="tick left"></i>
    <i class="tick right"></i>
    <i class="dot"></i>
  </div>
  {#if marker}
    <div class="marker {marker}" data-marker={marker}>
      <i></i><i></i><i></i><i></i>
    </div>
  {/if}
  {#if message}
    <p class="message" data-message>{message}</p>
  {/if}
  <div class="health" class:low={health < 35}>
    <span class="label">{m.shooter_health()}</span>
    <span class="bar"><span class="fill" style:inline-size="{health}%"></span></span>
  </div>
  <div class="rounds num" data-rounds>
    {#if reloading !== undefined}
      <span class="label">{m.shooter_reloading()}</span>
      <span class="bar"><span class="fill" style:inline-size="{reloading * 100}%"></span></span>
    {:else}
      <span class="count">{rounds}</span><span class="of"
        >{m.shooter_magazine({ magazine: String(magazine) })}</span
      >
    {/if}
  </div>
</div>

<style>
  @layer components {
    /* Over the whole view, which is its container, catching nothing. The game's world has its own
       colours, so what is drawn over it is white, outlined in black, to read on any of them. */
    .hud {
      position: absolute;
      inset: 0;
      pointer-events: none;
      color: var(--view-ink);
      font-weight: 650;
      text-shadow:
        0 0 2px var(--view-shade),
        0 1px 2px var(--view-shade);
    }

    /* The edge of the view reddens when the player is hit, fading as it heals. */
    .edge {
      position: absolute;
      inset: 0;
      background: radial-gradient(ellipse at center, transparent 55%, var(--view-hurt) 100%);
      opacity: var(--hurt);
    }

    /* Four ticks round the middle, as far out as the spread reaches, fading as the sights come up,
       when only the dot stays. */
    .crosshair {
      position: absolute;
      inset-block-start: 50%;
      inset-inline-start: 50%;
      inline-size: 0;
      block-size: 0;
    }

    .tick,
    .dot {
      position: absolute;
      background: var(--view-ink);
      box-shadow: 0 0 0 1px var(--view-shade);
    }

    .tick {
      --out: calc(var(--spread) * 50cqh + 3px);
      opacity: calc(1 - var(--aimed));
    }

    .up,
    .down {
      inline-size: 2px;
      block-size: 9px;
      inset-inline-start: -1px;
    }

    .left,
    .right {
      inline-size: 9px;
      block-size: 2px;
      inset-block-start: -1px;
    }

    .up {
      inset-block-end: var(--out);
    }

    .down {
      inset-block-start: var(--out);
    }

    .left {
      inset-inline-end: var(--out);
    }

    .right {
      inset-inline-start: var(--out);
    }

    .dot {
      inline-size: 3px;
      block-size: 3px;
      inset-inline-start: -1.5px;
      inset-block-start: -1.5px;
      border-radius: 50%;
    }

    /* A hit: an X round the middle, larger and red for the shot that downed the bot. */
    .marker {
      position: absolute;
      inset-block-start: 50%;
      inset-inline-start: 50%;
      inline-size: 0;
      block-size: 0;
    }

    .marker i {
      position: absolute;
      inline-size: 8px;
      block-size: 2px;
      background: var(--view-ink);
      box-shadow: 0 0 0 1px var(--view-shade);
    }

    .marker i:nth-child(1) {
      transform: translate(5px, 5px) rotate(45deg);
    }

    .marker i:nth-child(2) {
      transform: translate(-13px, 5px) rotate(-45deg);
    }

    .marker i:nth-child(3) {
      transform: translate(5px, -7px) rotate(-45deg);
    }

    .marker i:nth-child(4) {
      transform: translate(-13px, -7px) rotate(45deg);
    }

    .marker.head i {
      background: var(--view-head);
    }

    .marker.down i {
      inline-size: 12px;
      background: var(--view-down);
    }

    .message {
      position: absolute;
      inset-inline: 0;
      inset-block-start: 30%;
      margin: 0;
      text-align: center;
      font-size: clamp(14px, 4cqh, 26px);
      letter-spacing: 0.02em;
    }

    .health,
    .rounds {
      position: absolute;
      inset-block-end: 10px;
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: clamp(11px, 3cqh, 16px);
    }

    .health {
      inset-inline-start: 12px;
    }

    .rounds {
      inset-inline-end: 12px;
    }

    .count {
      font-size: clamp(16px, 5cqh, 28px);
    }

    .of {
      opacity: 0.85;
    }

    .label {
      text-transform: uppercase;
      letter-spacing: 0.06em;
      font-size: 0.8em;
    }

    .bar {
      display: block;
      inline-size: clamp(60px, 18cqw, 160px);
      block-size: 6px;
      background: var(--view-shade);
      box-shadow: 0 0 0 1px var(--view-shade);
    }

    .fill {
      display: block;
      block-size: 100%;
      background: var(--view-ink);
    }

    .health.low .fill {
      background: var(--view-down);
    }
  }
</style>
