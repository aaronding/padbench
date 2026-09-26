<script lang="ts">
  import { cutRect } from './shapes';

  // The direction in numpad notation, in a small box near a leverless board's direction buttons or
  // a fight pad's d-pad. The input code sets the text of the element with data-readout="numpad"
  // from numpad() in model/notation.ts.
  let { x, y }: { x: number; y: number } = $props();
</script>

<g class="readout" transform="translate({x} {y})">
  <path class="well" d={cutRect(-16, -15, 32, 30, 5)} />
  <text class="label" data-readout="numpad" font-size="18">5</text>
</g>
