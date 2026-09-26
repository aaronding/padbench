<script lang="ts">
  import { cutRect } from './shapes';

  // The box of an arcade stick or a leverless board, seen from above: a rim and a top panel.
  // Drawn on a 600 × 340 box.
</script>

<path class="shadow" d={cutRect(6, 25, 588, 316, 14)} />
<path class="rim" d={cutRect(6, 18, 588, 316, 14)} />
<path class="body" d={cutRect(22, 32, 556, 286, 9)} />
