<!--
  The logo and the name, the page's main heading (docs/plan.md, Logo and name), at every width, a
  little smaller on a phone. Both are drawn in the tokens' colours, so they follow the mode: the
  logo in the accent, and the name with "Pad" in the text colour and "Bench" in the accent. brand/
  holds the copies just icons writes from shared/brand/, never edited by hand.
-->
<script lang="ts">
  import logo from './brand/logo.svg?raw';
  import name from './brand/name.svg?raw';
  import { m } from '$lib/paraglide/messages.js';
</script>

<h1 class="brand">
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- the committed copies of our own files -->
  <span class="logo">{@html logo}</span>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- the committed copies of our own files -->
  <span class="name">{@html name}</span>
  <span class="visually-hidden">{m.site_name()}</span>
</h1>

<style>
  @layer components {
    .brand {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0;
      font-size: inherit;
    }

    .logo,
    .name {
      display: block;
      flex: none;
    }

    .logo :global(svg) {
      display: block;
      inline-size: 36px;
      block-size: 36px;
      color: var(--accent);
    }

    .name :global(svg) {
      display: block;
      inline-size: 148px;
      block-size: 26px;
    }

    /* The source's own style sheet is left out of the copy, since a style sheet inside inline
       SVG would reach every SVG on the page; its rules are here instead. */
    .name :global(path) {
      fill: none;
      stroke-width: 2;
      stroke-linejoin: miter;
      stroke-linecap: square;
    }

    .name :global(.ink) {
      stroke: var(--text);
    }

    .name :global(.accent) {
      stroke: var(--accent);
    }

    /* Smaller on a phone, so the controllers' tabs keep room beside it. */
    @media (max-width: 44.99em) {
      .brand {
        gap: 6px;
      }

      .logo :global(svg) {
        inline-size: 30px;
        block-size: 30px;
      }

      .name :global(svg) {
        inline-size: 108px;
        block-size: 19px;
      }
    }
  }
</style>
