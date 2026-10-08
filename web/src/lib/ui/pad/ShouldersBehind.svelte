<script module lang="ts">
  import type { Control } from '$lib/model/controls';

  type Side = 'left' | 'right';

  /** A pad's: its shoulder buttons in front, its triggers behind. */
  const SHOULDERS: Record<Side, readonly [front: Control, behind: Control]> = {
    left: ['left_shoulder', 'left_trigger'],
    right: ['right_shoulder', 'right_trigger']
  };
</script>

<script lang="ts">
  import { labelOf, type LabelSet } from '$lib/model/controls';
  import { mirror, smooth, triggerFill, type Half, type Point } from './shapes';

  // The shoulder buttons and analog triggers of a pad, from the right ones its table gives, the
  // left mirrored: a pad drawn as itself, a Sony pad or an Xbox pad, and every pad drawn in its
  // family's likeness. A fight pad has other controls there (see Pad.svelte). They are drawn
  // first, behind the body, so only what stands above its top edge shows, as on the pad: the
  // triggers, then the shoulders in front of them. Since a trigger stands behind its shoulder too, its fill rises from behind the
  // shoulder, in the shoulder's shape, so all of the trigger that shows fills from the first pull
  // (see triggerFill), with --value set on the fill, the `rise`, as every drawing takes it; a
  // button there, as a fight pad's R3, only takes the pressed class.
  let {
    shoulder,
    trigger,
    labels,
    controls = SHOULDERS
  }: {
    shoulder: { outline: Half; label: Point };
    trigger: { outline: Half; label: Point; base: number };
    labels: LabelSet;
    /** Each side's control in front, where a shoulder button is, and behind, where a trigger is. */
    controls?: Record<Side, readonly [front: Control, behind: Control]>;
  } = $props();

  const clip = $props.id();
  const label = (control: Control) => labelOf(labels, control);

  const sides = $derived(
    (['left', 'right'] as const).map((side) => {
      const flip = (points: Half) => (side === 'left' ? points.map(mirror) : points);
      const outline = smooth(flip(shoulder.outline));
      const fill = triggerFill({ trigger });
      return {
        side,
        trigger: {
          control: controls[side][1],
          d: smooth(flip(trigger.outline)),
          fill: {
            ...fill,
            shoulder: outline,
            x: side === 'left' ? 600 - fill.x - fill.width : fill.x
          },
          label: flip([trigger.label])[0]
        },
        shoulder: {
          control: controls[side][0],
          d: outline,
          label: flip([shoulder.label])[0]
        }
      };
    })
  );
</script>

{#each sides as { side, trigger } (side)}
  <g class="control trigger" data-control={trigger.control}>
    <clipPath id="{clip}-{side}"><path d={trigger.d} /></clipPath>
    <path class="cap" d={trigger.d} />
    <g clip-path="url(#{clip}-{side})">
      <g class="rise" style:--reach={trigger.fill.reach}>
        <path d={trigger.fill.shoulder} />
        <rect
          x={trigger.fill.x}
          y={trigger.fill.y}
          width={trigger.fill.width}
          height={trigger.fill.reach}
        />
      </g>
    </g>
    <path class="outline" d={trigger.d} />
    <text class="label" x={trigger.label[0]} y={trigger.label[1]} font-size="12"
      >{label(trigger.control)}</text
    >
  </g>
{/each}

{#each sides as { side, shoulder } (side)}
  <g class="control bar" data-control={shoulder.control}>
    <path class="cap" d={shoulder.d} />
    <text class="label" x={shoulder.label[0]} y={shoulder.label[1]} font-size="12"
      >{label(shoulder.control)}</text
    >
  </g>
{/each}
