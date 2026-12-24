<script lang="ts">
  import { labelOf } from '$lib/model/controls';
  import Dpad from './Dpad.svelte';
  import Glyph from './Glyph.svelte';
  import Round from './Round.svelte';
  import { smooth, whole } from './shapes';
  import ShouldersBehind from './ShouldersBehind.svelte';
  import Stick from './Stick.svelte';
  import { XBOX_SERIES } from './xbox-series-pad';

  // Lean first-paint drawing of the Xbox Wireless Controller (Series X|S) for the disconnected
  // workbench on / and /polling-rate-test and the stage's empty ghost: identical geometry and
  // data-control structure to <XboxPad skin="xbox-series" />, without pulling Motors.svelte or
  // the Xbox One / Elite Series 2 traces into the initial bundle.
  const pad = XBOX_SERIES;
  const body = smooth(whole(pad.outline));
  const label = (control: Parameters<typeof labelOf>[1]) => labelOf('xbox', control);
  const share = pad.share!;

  const FACE = [
    ['north', 0, -1],
    ['west', -1, 0],
    ['east', 1, 0],
    ['south', 0, 1]
  ] as const;
</script>

<ShouldersBehind shoulder={pad.shoulder} trigger={pad.trigger} labels="xbox" />

<path class="shadow" d={body} transform="translate(0 7)" />
<path class="body" d={body} />

<Dpad x={pad.dpad.x} y={pad.dpad.y} kind={pad.dpad.kind} scale={pad.dpad.scale} />

{#each FACE as [control, dx, dy] (control)}
  <Round
    {control}
    x={pad.face.x + dx * pad.face.spread}
    y={pad.face.y + dy * pad.face.spread}
    r={pad.face.r}
    label={label(control)}
  />
{/each}

<Stick
  control="left_stick"
  stick="left"
  x={pad.sticks[0][0]}
  y={pad.sticks[0][1]}
  label={label('left_stick')}
/>
<Stick
  control="right_stick"
  stick="right"
  x={pad.sticks[1][0]}
  y={pad.sticks[1][1]}
  label={label('right_stick')}
/>

<Round control="back" x={600 - pad.start.x} y={pad.start.y} r={pad.start.r} glyph="view" small />
<Round control="start" x={pad.start.x} y={pad.start.y} r={pad.start.r} glyph="menu" small />

<g class="control slim small" data-control="misc1" transform="translate({share.x} {share.y})">
  <g class="face">
    <rect
      class="socket"
      x={-share.width / 2 - 2}
      y={-share.height / 2 - 2}
      width={share.width + 4}
      height={share.height + 4}
      rx={share.height / 2 + 2}
    />
    <rect
      class="cap"
      x={-share.width / 2}
      y={-share.height / 2}
      width={share.width}
      height={share.height}
      rx={share.height / 2}
    />
    <Glyph name="share" size={share.height * 0.8} />
  </g>
</g>

<Round control="guide" x={pad.guide.x} y={pad.guide.y} r={pad.guide.r} glyph="home" small />
