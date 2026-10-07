<!--
  The shoot 'em up test's backdrop (docs/plan.md, The shoot 'em up test): the sea and its islands
  seen from above, under two clouds and their shadows, darkening a little towards the edges so the
  eye rests on the middle. It never changes, so it is a layer of its own, which the browser draws
  once and keeps, under the planes and their bullets.
-->
<script lang="ts">
  import { FIELD } from '$lib/model/field';
  import { CLOUDS, SEA, SHAPES } from './sea';

  const id = $props.id();
</script>

<svg
  class="sea"
  viewBox="0 0 {FIELD.width} {FIELD.height}"
  preserveAspectRatio="none"
  aria-hidden="true"
  focusable="false"
>
  <defs>
    <linearGradient id="{id}-water" x1="0" y1="0" x2="0.35" y2="1">
      <stop offset="0" stop-color={SEA.deep} />
      <stop offset="1" stop-color={SEA.open} />
    </linearGradient>
    <!-- Softened edges for the clouds, and more for their shadows. -->
    <filter id="{id}-soft" x="-20%" y="-30%" width="140%" height="160%">
      <feGaussianBlur stdDeviation="0.45" />
    </filter>
    <filter id="{id}-blur" x="-20%" y="-30%" width="140%" height="160%">
      <feGaussianBlur stdDeviation="1.6" />
    </filter>
    <radialGradient id="{id}-edges" cx="0.5" cy="0.55" r="0.75">
      <stop offset="0.55" stop-color={SEA.cloudShade} stop-opacity="0" />
      <stop offset="1" stop-color={SEA.cloudShade} stop-opacity="0.38" />
    </radialGradient>
  </defs>
  <rect width={FIELD.width} height={FIELD.height} fill="url(#{id}-water)" />
  {#each SHAPES as shape, i (i)}
    <path
      d={shape.d}
      fill={shape.fill ?? 'none'}
      stroke={shape.stroke}
      stroke-width={shape.strokeWidth}
      stroke-linecap="round"
      opacity={shape.opacity}
    />
  {/each}
  {#each CLOUDS as cloud, i (i)}
    <path d={cloud.shadow} fill={SEA.cloudShade} opacity="0.2" filter="url(#{id}-blur)" />
  {/each}
  {#each CLOUDS as cloud, i (i)}
    <g filter="url(#{id}-soft)" opacity="0.92">
      <path d={cloud.body} fill={SEA.cloud} />
      <path d={cloud.tops} fill={SEA.cloudTop} />
    </g>
  {/each}
  <rect width={FIELD.width} height={FIELD.height} fill="url(#{id}-edges)" />
</svg>

<style>
  @layer components {
    /* A layer of its own, so the planes moving over it never have it drawn again. */
    .sea {
      position: absolute;
      inset: 0;
      inline-size: 100%;
      block-size: 100%;
      will-change: transform;
    }
  }
</style>
