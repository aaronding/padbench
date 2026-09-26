<script lang="ts">
  import Glyph from './Glyph.svelte';
  import type { DpadKind } from './pads';

  // A d-pad, each direction its own control: a cross, a cross on a round disc, or four separate
  // buttons pointing inward.
  let { x, y, kind }: { x: number; y: number; kind: DpadKind } = $props();

  const ARMS = [
    ['dpad_up', 0],
    ['dpad_right', 90],
    ['dpad_down', 180],
    ['dpad_left', 270]
  ] as const;

  type Shape = {
    well?: string;
    plate?: number;
    hub?: number;
    socket?: string;
    arm: string;
    arrow: number;
  };

  // Each arm is the up direction; the others are it, turned. `arrow` is where its arrow sits,
  // `plate` the radius of a round plate under the cross, and `hub` half the centre square.
  const SHAPES: Record<DpadKind, Shape> = {
    cross: {
      well:
        'M -20 -20 V -47 L -15 -52 H 15 L 20 -47 V -20 H 47 L 52 -15 V 15 L 47 20 H 20 V 47 ' +
        'L 15 52 H -15 L -20 47 V 20 H -47 L -52 15 V -15 L -47 -20 Z',
      hub: 15,
      arm: 'M -15 -15 V -43 L -11 -47 H 11 L 15 -43 V -15 Z',
      arrow: -33
    },
    // A narrower cross, on a round plate set in a round well.
    disc: {
      well: 'M 0 -49 A 49 49 0 1 1 0 49 A 49 49 0 1 1 0 -49 Z',
      plate: 44,
      hub: 12,
      arm: 'M -12 -12 V -36 L -9 -39 H 9 L 12 -36 V -12 Z',
      arrow: -27
    },
    // A button whose inner end points at the centre.
    split: {
      socket: 'M -15 -59 H 15 L 19 -55 V -27 L 0 -10 L -19 -27 V -55 Z',
      arm: 'M -12 -56 H 12 L 16 -52 V -28 L 0 -14 L -16 -28 V -52 Z',
      arrow: -41
    }
  };

  const shape = $derived(SHAPES[kind]);
</script>

<g class="dpad" transform="translate({x} {y})">
  {#if shape.well}
    <path class="well" d={shape.well} />
  {/if}
  {#if shape.plate}
    <circle class="plate" r={shape.plate} />
  {/if}
  {#if shape.hub}
    <rect class="hub" x={-shape.hub} y={-shape.hub} width={shape.hub * 2} height={shape.hub * 2} />
  {/if}
  {#each ARMS as [control, turn] (control)}
    <g class="control arm" data-control={control} transform="rotate({turn})">
      {#if shape.socket}
        <path class="socket" d={shape.socket} />
      {/if}
      <path class="cap" d={shape.arm} />
      <g transform="translate(0 {shape.arrow})"><Glyph name="arrow" size={12} /></g>
    </g>
  {/each}
</g>
