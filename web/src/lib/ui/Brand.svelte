<!--
  The logo and the name, the page's main heading (docs/plan.md, Logo and name), at every width, a
  little smaller on a phone, where `short` leaves the logo alone, as Help's top bar asks, the name
  still read by screen readers. With `link`, as in Help's top bar, the logo and name are one link
  back to the tester. The two are drawn at one scale, their boxes equally tall, so they stand as
  the lockup: the name's tall letters level with the top of the pad, and its foot with the pad's.
  Both take the tokens' colours, so they follow the mode and the skin: the logo filled from the
  accent to the violet, and the name with "pad" in the text colour and "bench" a colour per letter
  on the way between them. They power on as a pad's player lights do, the logo filling and then
  "bench" lighting letter by letter, as the page loads and again as the first pad connects (`on`),
  and stay still with reduced motion. brand/ holds the copies just icons writes from
  shared/brand/, never edited by hand.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import logo from './brand/logo.svg?raw';
  import name from './brand/name.svg?raw';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';

  let {
    short = false,
    link = false,
    on = false,
    heading = true
  }: { short?: boolean; link?: boolean; on?: boolean; heading?: boolean } = $props();

  /** The logo's gradient, by an id of this heading's own. */
  const uid = $props.id();
  const gradient = `${uid}-brand`;

  /** How many times the lockup has powered on: once as the page loads, then each time a pad
   * comes to a screen that had none, which plays it again. */
  let boots = $state(0);
  let wasOn = false;
  $effect.pre(() => {
    if (on && !wasOn) untrack(() => boots++);
    wasOn = on;
  });
</script>

{#snippet mark()}
  {#key boots}
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- the committed copies of our own files -->
    <span class="logo">{@html logo}</span>
    <!-- eslint-disable-next-line svelte/no-at-html-tags -- the committed copies of our own files -->
    <span class="name">{@html name}</span>
  {/key}
  <span class="visually-hidden">{m.site_name()}</span>
{/snippet}

<!-- The logo's gradient, beside the heading, in a box of no size rather than one not shown, which
     some browsers would draw no gradient from. -->
<svg class="defs" aria-hidden="true" focusable="false" width="0" height="0">
  <linearGradient id={gradient} gradientUnits="userSpaceOnUse" x1="4" y1="17" x2="60" y2="47">
    <stop offset="0" class="start" />
    <stop offset="1" class="end" />
  </linearGradient>
</svg>
{#if heading}
  <h1 class="brand" class:short style:--brand-fill="url(#{gradient})">
    {#if link}
      <a class="home" href={resolve(localizeHref('/') as Pathname)}>{@render mark()}</a>
    {:else}
      {@render mark()}
    {/if}
  </h1>
{:else}
  <div class="brand" class:short style:--brand-fill="url(#{gradient})">
    {#if link}
      <a class="home" href={resolve(localizeHref('/') as Pathname)}>{@render mark()}</a>
    {:else}
      {@render mark()}
    {/if}
  </div>
{/if}

<style>
  @layer components {
    /* --u is one unit of the lockup's drawing: the logo is 60 units square, the name 204.2 units
       wide and as tall, and 8.5 units lie between them. */
    .brand {
      --u: 0.55px;
      display: flex;
      align-items: center;
      gap: calc(8.5 * var(--u));
      margin: 0;
      font-size: inherit;
    }

    .defs {
      position: absolute;
      inline-size: 0;
      block-size: 0;
    }

    .start {
      stop-color: var(--brand-start);
    }

    .end {
      stop-color: var(--brand-end);
    }

    /* The link holds the logo and name as the heading would, with nothing of a link's look. */
    .home {
      display: flex;
      align-items: center;
      gap: inherit;
      color: inherit;
      text-decoration: none;
    }

    .logo,
    .name {
      display: block;
      flex: none;
    }

    .logo :global(svg) {
      display: block;
      inline-size: calc(60 * var(--u));
      block-size: calc(60 * var(--u));
    }

    /* The source's gradient is the icons' own, halfway between the modes; the top bar's follows
       the mode and the skin instead. */
    .logo :global([fill='url(#logo-paint)']) {
      fill: var(--brand-fill);
    }

    .logo :global([stroke='url(#logo-paint)']) {
      stroke: var(--brand-fill);
    }

    .name :global(svg) {
      display: block;
      inline-size: calc(204.2 * var(--u));
      block-size: calc(60 * var(--u));
    }

    /* The source's own style sheet is left out of the copy, since a style sheet inside inline
       SVG would reach every SVG on the page; its rules are here instead. */
    .name :global(path) {
      fill: none;
      stroke-width: 5;
      stroke-linejoin: miter;
      stroke-linecap: square;
    }

    .name :global(.ink) {
      stroke: var(--text);
    }

    .name :global(.b1) {
      stroke: var(--brand-start);
    }

    .name :global(.b2) {
      stroke: color-mix(in oklab, var(--brand-start), var(--brand-end) 25%);
    }

    .name :global(.b3) {
      stroke: color-mix(in oklab, var(--brand-start), var(--brand-end));
    }

    .name :global(.b4) {
      stroke: color-mix(in oklab, var(--brand-start), var(--brand-end) 75%);
    }

    .name :global(.b5) {
      stroke: var(--brand-end);
    }

    /* Powering on: the logo fills in under half a second, then each letter of "bench" flares
       and settles, a tenth of a second after the one before it. */
    @media (prefers-reduced-motion: no-preference) {
      .logo :global(svg) {
        animation: brand-fill 0.45s ease-out both;
      }

      .name :global(:is(.b1, .b2, .b3, .b4, .b5)) {
        animation: brand-letter 0.3s ease-out both;
      }

      .name :global(.b1) {
        animation-delay: 0.35s;
      }

      .name :global(.b2) {
        animation-delay: 0.45s;
      }

      .name :global(.b3) {
        animation-delay: 0.55s;
      }

      .name :global(.b4) {
        animation-delay: 0.65s;
      }

      .name :global(.b5) {
        animation-delay: 0.75s;
      }
    }

    @keyframes brand-fill {
      from {
        opacity: 0.15;
      }
    }

    @keyframes brand-letter {
      0% {
        opacity: 0.12;
      }
      45% {
        opacity: 1;
        filter: brightness(1.7);
      }
    }

    /* Smaller on a phone and in a window narrower than 45em, and in the app's title bar, so the
       controllers' tabs keep room beside it. */
    @media (max-width: 44.99em),
      (orientation: landscape) and (max-height: 30em) and (pointer: coarse) {
      .brand {
        --u: 0.45px;
      }

      .short .name {
        display: none;
      }
    }

    :global(:root[data-app]) .brand {
      --u: 0.45px;
    }
  }
</style>
