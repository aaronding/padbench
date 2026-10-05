<script lang="ts">
  // A pad's two motors, one in each grip, which the drawing shows while Vibrate tests them
  // (docs/plan.md, Controller drawings, and Vibration test). The right one sits at `x` and `y`, and
  // the left mirrors it, as the drawings' tables give their right parts. A spinning motor is drawn
  // from its side, its can and the weight its shaft spins off centre, the left one's weight the
  // heavier, as the pads have them; `coil`, a DualSense's voice coil or a Switch Pro Controller's
  // linear actuator, is seen from its face, a round magnet in its ring. They show only while the
  // drawing's data-motors is set, to the motor or motors playing or to `still` between steps; the
  // one playing is lit and shakes, the left in wider, slower strokes than the right, and where less
  // motion is asked for it is lit and keeps still. They show what padbench asked for, never what
  // the pad did.
  //
  // `triggers` places an Xbox pad's trigger motors, smaller spinning motors on its triggers, the
  // right one at the point given, turned as its trigger is, at its scale or 0.6 of a grip's, and
  // the left mirroring it. They show only while the motor test plays one of them, as data-motors
  // names it.
  let {
    x,
    y,
    coil = false,
    triggers
  }: {
    x: number;
    y: number;
    coil?: boolean;
    triggers?: { x: number; y: number; tilt: number; scale?: number };
  } = $props();

  /** The left one first, its shaft turned in towards the middle, as the right's is. */
  const motors = $derived([
    { side: 'left', at: `translate(${600 - x} ${y})`, weight: 8 },
    { side: 'right', at: `translate(${x} ${y}) scale(-1 1)`, weight: 5.5 }
  ]);
  const triggerMotors = $derived.by(() => {
    if (!triggers) return [];
    const { x, y, tilt, scale = 0.6 } = triggers;
    return [
      {
        side: 'left-trigger',
        at: `translate(${600 - x} ${y}) rotate(${-tilt}) scale(${scale})`,
        weight: 8
      },
      {
        side: 'right-trigger',
        at: `translate(${x} ${y}) rotate(${tilt}) scale(${-scale} ${scale})`,
        weight: 5.5
      }
    ];
  });
</script>

{#snippet spinning(weight: number)}
  <path class="waves" d="M -27 -8 Q -31 0 -27 8 M -33 -12 Q -39 0 -33 12" />
  <path class="waves" d="M 26 -8 Q 30 0 26 8 M 32 -12 Q 38 0 32 12" />
  <rect class="can" x="-22" y="-10" width="24" height="20" rx="4" />
  <rect class="can" x="2" y="-5" width="3" height="10" />
  <rect class="shaft" x="5" y="-1.25" width="8" height="2.5" />
  <path class="weight" d="M {13 - weight} 0 A {weight} {weight} 0 0 1 {13 + weight} 0 Z" />
{/snippet}

{#each motors as motor (motor.side)}
  <g class="motor" data-motor={motor.side} transform={motor.at}>
    <g class="shake">
      {#if coil}
        <path class="waves" d="M -17 -8 Q -21 0 -17 8 M -23 -12 Q -29 0 -23 12" />
        <path class="waves" d="M 17 -8 Q 21 0 17 8 M 23 -12 Q 29 0 23 12" />
        <circle class="can" r="12" />
        <circle class="weight" r="7" />
        <circle class="can" r="2.5" />
      {:else}
        {@render spinning(motor.weight)}
      {/if}
    </g>
  </g>
{/each}
{#each triggerMotors as motor (motor.side)}
  <g class="trigger-motor" data-motor={motor.side} transform={motor.at}>
    <g class="shake">
      {@render spinning(motor.weight)}
    </g>
  </g>
{/each}

<style>
  @layer components {
    /* Hidden until the drawing's data-motors says the test is playing; the trigger motors until it
       plays one of them. */
    .motor,
    .trigger-motor {
      display: none;
    }

    :global(.pad-drawing[data-motors]) .motor,
    :global(.pad-drawing[data-motors$='-trigger']) .trigger-motor {
      display: inline;
    }

    .can,
    .weight {
      stroke: var(--edge);
      stroke-width: 1.5;
    }

    .can {
      fill: var(--button);
    }

    .weight {
      fill: color-mix(in oklab, var(--button), var(--edge) 45%);
    }

    .shaft {
      fill: var(--edge);
    }

    .waves {
      fill: none;
      stroke: var(--lit);
      stroke-width: 2.5;
      stroke-linecap: round;
      visibility: hidden;
    }

    /* Playing: lit and outlined more heavily, as a pressed control is, with lines either side,
       so it shows without colour and without motion too. */
    :global(.pad-drawing:is([data-motors='left'], [data-motors='both']))
      [data-motor='left']
      :is(.can, .weight),
    :global(.pad-drawing:is([data-motors='right'], [data-motors='both']))
      [data-motor='right']
      :is(.can, .weight),
    :global(.pad-drawing:is([data-motors='left-trigger'], [data-motors='both-trigger']))
      [data-motor='left-trigger']
      :is(.can, .weight),
    :global(.pad-drawing:is([data-motors='right-trigger'], [data-motors='both-trigger']))
      [data-motor='right-trigger']
      :is(.can, .weight) {
      fill: var(--lit);
      stroke: var(--label);
      stroke-width: 2.5;
    }

    :global(.pad-drawing:is([data-motors='left'], [data-motors='both'])) [data-motor='left'] .waves,
    :global(.pad-drawing:is([data-motors='right'], [data-motors='both']))
      [data-motor='right']
      .waves,
    :global(.pad-drawing:is([data-motors='left-trigger'], [data-motors='both-trigger']))
      [data-motor='left-trigger']
      .waves,
    :global(.pad-drawing:is([data-motors='right-trigger'], [data-motors='both-trigger']))
      [data-motor='right-trigger']
      .waves {
      visibility: visible;
    }

    /* And shaking, unless less motion is asked for: the left, the heavier, in wider and slower
       strokes than the right. */
    @media (prefers-reduced-motion: no-preference) {
      :global(.pad-drawing:is([data-motors='left'], [data-motors='both']))
        [data-motor='left']
        .shake,
      :global(.pad-drawing:is([data-motors='left-trigger'], [data-motors='both-trigger']))
        [data-motor='left-trigger']
        .shake {
        animation: heavy 90ms linear infinite;
      }

      :global(.pad-drawing:is([data-motors='right'], [data-motors='both']))
        [data-motor='right']
        .shake,
      :global(.pad-drawing:is([data-motors='right-trigger'], [data-motors='both-trigger']))
        [data-motor='right-trigger']
        .shake {
        animation: light 60ms linear infinite;
      }
    }

    @keyframes heavy {
      25% {
        transform: translate(2.5px, -1.5px);
      }

      50% {
        transform: translate(-2px, 1.5px);
      }

      75% {
        transform: translate(1.5px, 2px);
      }
    }

    @keyframes light {
      25% {
        transform: translate(1.2px, -0.8px);
      }

      50% {
        transform: translate(-1px, 0.8px);
      }

      75% {
        transform: translate(0.8px, 1px);
      }
    }
  }
</style>
