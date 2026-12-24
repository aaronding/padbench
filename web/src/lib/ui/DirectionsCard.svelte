<!--
  Slot 1 fallback in the 2×2 workbench diagnostics grid when a controller is drawn without analog
  sticks and is not a leverless/keyboard SOCD board (for example, an arcade stick or D-pad fight
  pad): displays live 8-way directional input so the top-left slot of the 2×2 never collapses.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { takesFightingTest } from '$lib/input/game-checks';
  import { m } from '$lib/paraglide/messages.js';
  import { openDialog } from './dialogs/dialogs';
  import Icon from './Icon.svelte';

  let { controller }: { controller: Controller } = $props();

  const id = $props.id();
  const info = $derived(controller.info);

  function held(buttonId: string): boolean {
    const idx = info.buttons.findIndex((b) => b.id === buttonId);
    return idx >= 0 && controller.pressed[idx] === true;
  }

  const up = $derived(held('dpad_up'));
  const down = $derived(held('dpad_down'));
  const left = $derived(held('dpad_left'));
  const right = $derived(held('dpad_right'));

  const arrow = $derived.by(() => {
    const dy = (down ? 1 : 0) - (up ? 1 : 0);
    const dx = (right ? 1 : 0) - (left ? 1 : 0);
    if (dx === 0 && dy === -1) return '↑';
    if (dx === 1 && dy === -1) return '↗';
    if (dx === 1 && dy === 0) return '→';
    if (dx === 1 && dy === 1) return '↘';
    if (dx === 0 && dy === 1) return '↓';
    if (dx === -1 && dy === 1) return '↙';
    if (dx === -1 && dy === 0) return '←';
    if (dx === -1 && dy === -1) return '↖';
    return '•';
  });
</script>

<section class="directions-card cut" aria-labelledby="{id}-title" data-tile="directions">
  <div class="head">
    <h3 id="{id}-title">{m.tile_directions()}</h3>
  </div>
  <div class="compass-row">
    <div class="gate" aria-hidden="true">
      <span class="cell" class:on={up && left}>↖</span>
      <span class="cell" class:on={up && !left && !right}>↑</span>
      <span class="cell" class:on={up && right}>↗</span>
      <span class="cell" class:on={left && !up && !down}>←</span>
      <span class="cell center" class:on={!up && !down && !left && !right}>•</span>
      <span class="cell" class:on={right && !up && !down}>→</span>
      <span class="cell" class:on={down && left}>↙</span>
      <span class="cell" class:on={down && !left && !right}>↓</span>
      <span class="cell" class:on={down && right}>↘</span>
    </div>
    <div class="readout">
      <span class="big">{arrow === '•' ? m.directions_neutral() : arrow}</span>
      {#if takesFightingTest(info)}
        <button
          type="button"
          class="motion-btn"
          aria-haspopup="dialog"
          onclick={() => openDialog('fighting-test', info.id)}
        >
          <Icon name="kick" />
          <span>{m.tests_fighting()}</span>
        </button>
      {/if}
    </div>
  </div>
</section>

<style>
  @layer components {
    .directions-card {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      position: relative;
      display: grid;
      grid-template-rows: auto 1fr;
      gap: 10px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
    }

    .head {
      display: flex;
      align-items: center;
      min-block-size: 24px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .compass-row {
      display: flex;
      align-items: center;
      align-self: center;
      gap: 14px;
    }

    .gate {
      display: grid;
      grid-template-columns: repeat(3, 1.75rem);
      grid-template-rows: repeat(3, 1.75rem);
      gap: 3px;
      direction: ltr;
    }

    .cell {
      display: grid;
      place-items: center;
      border: 1px dashed var(--border);
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--text-muted);
    }

    .cell.on {
      border-style: solid;
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
      font-weight: 700;
    }

    .readout {
      display: grid;
      justify-items: start;
      gap: 8px;
      min-inline-size: 0;
    }

    .big {
      font-family: var(--font-mono);
      font-size: 18px;
      font-weight: 700;
      color: var(--text);
    }

    .motion-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: 28px;
      padding-inline: 8px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      font-size: 12px;
      font-weight: 600;
    }

    .motion-btn:hover {
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    .motion-btn :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
      color: var(--accent-text);
    }
  }
</style>
