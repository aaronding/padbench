<script lang="ts">
  import { labelOf, type LabelSet } from '$lib/model/controls';
  import { mirror, smooth, triggerFill, type Half, type Point } from './shapes';

  // The shoulder buttons and analog triggers of a pad drawn as itself, a Sony pad's or an Xbox
  // pad's, from the right ones its table gives, the left mirrored. They are drawn first, behind the
  // body, so only what stands above its top edge shows, as on the pad: the triggers, then the
  // shoulders in front of them. Since a trigger stands behind its shoulder too, its fill rises from
  // behind the shoulder, in the shoulder's shape, so all of the trigger that shows fills from the
  // first pull (see triggerFill), with --value set on the trigger as on every drawing.
  let {
    shoulder,
    trigger,
    labels
  }: {
    shoulder: { outline: Half; label: Point };
    trigger: { outline: Half; label: Point; base: number };
    labels: LabelSet;
  } = $props();

  const clip = $props.id();
  const label = (control: Parameters<typeof labelOf>[1]) => labelOf(labels, control);

  const sides = $derived(
    (['left', 'right'] as const).map((side) => {
      const flip = (points: Half) => (side === 'left' ? points.map(mirror) : points);
      const outline = smooth(flip(shoulder.outline));
      const fill = triggerFill({ trigger });
      return {
        side,
        trigger: {
          control: `${side}_trigger` as const,
          d: smooth(flip(trigger.outline)),
          fill: {
            ...fill,
            shoulder: outline,
            x: side === 'left' ? 600 - fill.x - fill.width : fill.x
          },
          label: flip([trigger.label])[0]
        },
        shoulder: {
          control: `${side}_shoulder` as const,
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
