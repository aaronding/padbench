<!--
  What the fighting-game test shows over its view (docs/plan.md, The fighting-game test): the
  dummy's health, a bar that empties as it is hit and fills again once it stands free; the name of
  each special as it comes out, with the command that did it, fading after a moment; and across the
  middle, Paused. Nothing counts hits, combos or knockdowns, since that would be a score. Like the
  view it is drawn, not read, so it is hidden from screen readers: the dialog's own live region
  says each command performed.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';

  let {
    health,
    callout,
    paused,
    resume,
    action,
    move,
    dummy,
    facingLeft,
    side
  }: {
    /** The dummy's health, from 0 to 1. */
    health: number;
    /** The latest special: its name, its command, and an id that tells two alike apart. */
    callout: { name: string; command: string; id: number } | undefined;
    paused: boolean;
    /** The label of the control that goes on from a pause. */
    resume: string;
    /** What the fighter is doing and its move, what the dummy is doing, which way the fighter
     * faces and the side it is on, 1 for 1P or -1 for 2P, for the page's tests. */
    action: string;
    move: string | undefined;
    dummy: string;
    facingLeft: boolean;
    side: 1 | -1;
  } = $props();
</script>

<div
  class="hud"
  aria-hidden="true"
  data-hud
  data-action={action}
  data-move={move ?? ''}
  data-dummy={dummy}
  data-facing={facingLeft ? 'left' : 'right'}
  data-side={side === 1 ? '1p' : '2p'}
  data-health={Math.round(health * 100)}
>
  <div class="health" class:low={health < 0.3}>
    <span class="label">{m.fight_dummy()}</span>
    <span class="bar"><span class="fill" style:inline-size="{health * 100}%"></span></span>
  </div>
  {#if callout}
    {#key callout.id}
      <p class="callout" data-callout>
        <span class="name">{callout.name}</span>
        <bdi class="command" dir="ltr">{callout.command}</bdi>
      </p>
    {/key}
  {/if}
  {#if paused}
    <p class="message" data-message>{m.fight_paused({ control: resume })}</p>
  {/if}
</div>

<style>
  @layer components {
    /* Over the whole view, which is its container, catching nothing. The stage has its own colours,
       so what is drawn over it is white, outlined in black, to read on any of them. */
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

    /* The dummy's health, at the top, clear of Fullscreen in the corner. */
    .health {
      position: absolute;
      inset-block-start: 10px;
      inset-inline-end: 54px;
      display: grid;
      justify-items: end;
      gap: 3px;
      font-size: clamp(10px, 2.6cqh, 14px);
    }

    .label {
      text-transform: uppercase;
      letter-spacing: 0.06em;
    }

    .bar {
      display: flex;
      justify-content: flex-end;
      inline-size: clamp(90px, 30cqw, 300px);
      block-size: clamp(6px, 2cqh, 12px);
      background: var(--view-shade);
      box-shadow: 0 0 0 1px var(--view-shade);
    }

    .fill {
      display: block;
      block-size: 100%;
      background: var(--view-health);
      transition: inline-size 120ms linear;
    }

    .health.low .fill {
      background: var(--view-down);
    }

    /* The special that came out, named, fading after a moment. */
    .callout {
      position: absolute;
      inset-block-start: 10px;
      inset-inline-start: 12px;
      display: flex;
      align-items: baseline;
      gap: 0.5em;
      margin: 0;
      font-size: clamp(14px, 4.4cqh, 28px);
      animation: callout 1.5s ease-out both;
    }

    .command {
      font-size: 0.6em;
      letter-spacing: 0.05em;
      opacity: 0.9;
    }

    @keyframes callout {
      0% {
        opacity: 0;
        transform: translateX(-6px);
      }
      8%,
      70% {
        opacity: 1;
        transform: none;
      }
      100% {
        opacity: 0;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .callout {
        animation-name: callout-still;
      }

      @keyframes callout-still {
        0%,
        70% {
          opacity: 1;
        }
        100% {
          opacity: 0;
        }
      }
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
  }
</style>
