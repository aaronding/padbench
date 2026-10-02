<!--
  The light panel on the PlayStation stage (docs/plan.md, The stage, and Light test), which Light in
  the pad tools opens: the light bar's colour as a swatch, and on a DualSense its five player
  lights, each as padbench last set it, which is nothing until the light test or the player sets
  them, since no pad says what its lights show; and where nothing here can set them yet, what can.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import type { Skin } from './pad/sony';
  import PanelSource from './PanelSource.svelte';

  let { controller, pad }: { controller: Controller; pad: Skin } = $props();

  const id = $props.id();
</script>

<section class="light-panel cut" aria-labelledby="{id}-heading" data-light-panel>
  <h3 id="{id}-heading">{m.light_panel()}</h3>
  <dl>
    <dt>{m.light_bar()}</dt>
    <dd>
      <span class="swatch" aria-hidden="true"></span>
      {m.light_unset()}
    </dd>
    {#if pad === 'dualsense'}
      <dt>{m.light_players()}</dt>
      <dd>
        <span class="players" aria-hidden="true">
          {#each [0, 1, 2, 3, 4] as i (i)}<i></i>{/each}
        </span>
        {m.light_unset()}
      </dd>
    {/if}
  </dl>
  <div class="source">
    <PanelSource info={controller.info} sets="light" />
  </div>
</section>

<style>
  @layer components {
    .light-panel {
      --c: 9px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      display: grid;
      align-content: start;
      gap: 8px;
      inline-size: min(100%, 24rem);
      padding: 10px 12px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    dl {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 6px 12px;
      margin: 0;
      font-size: 13px;
    }

    dt {
      color: var(--text-muted);
    }

    dd {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0;
    }

    /* Unlit: an empty swatch, and the player lights as five unlit marks. */
    .swatch {
      inline-size: 1.4rem;
      block-size: 0.8rem;
      border: 1px solid var(--border);
      background: repeating-linear-gradient(
        135deg,
        transparent 0 3px,
        color-mix(in oklab, var(--border), transparent 50%) 3px 4px
      );
    }

    .players {
      display: inline-flex;
      gap: 3px;
    }

    .players i {
      inline-size: 6px;
      block-size: 4px;
      border: 1px solid var(--border);
    }

    .source {
      display: grid;
      gap: 6px;
    }
  }
</style>
