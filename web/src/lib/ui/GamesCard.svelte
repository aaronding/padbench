<!--
  Slot 4 fallback in the 2×2 workbench diagnostics grid when vibration cannot run on the active
  reading (recordings, keyboard mode, fightsticks without rumble, or browsers without rumble):
  offers one-click launchers into PadBench's playable genre tests so the 2×2 grid always keeps four
  live cards without rendering MotorTest (`[data-motor-test]`).
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { takesSocdCheck } from '$lib/model/socd';
  import { m } from '$lib/paraglide/messages.js';
  import { openDialog } from './dialogs/dialogs';
  import Icon from './Icon.svelte';
  import { GAMES } from './screen/TestsMenu.svelte';

  let { controller }: { controller: Controller } = $props();

  const id = $props.id();
  const info = $derived(controller.info);
  const playable = $derived(GAMES.filter(([, takes]) => takes(info)));
  const canSocd = $derived(takesSocdCheck(info));
</script>

<section class="games-card cut" aria-labelledby="{id}-title" data-tile="games">
  <div class="head">
    <h3 id="{id}-title">{m.tile_games()}</h3>
  </div>
  <div class="body">
    <p class="note">{m.games_card_note()}</p>
    <div class="grid">
      {#each GAMES as [dialogName, takes, icon, label] (dialogName)}
        <button
          type="button"
          class="game-btn"
          aria-haspopup="dialog"
          disabled={!takes(info)}
          onclick={() => openDialog(dialogName, info.id)}
        >
          <Icon name={icon} />
          <span>{label()}</span>
        </button>
      {/each}
      {#if playable.length === 0 && canSocd}
        <button
          type="button"
          class="game-btn"
          aria-haspopup="dialog"
          onclick={() => openDialog('socd', info.id)}
        >
          <Icon name="opposite" />
          <span>{m.tests_socd()}</span>
        </button>
      {/if}
    </div>
  </div>
</section>

<style>
  @layer components {
    .games-card {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      position: relative;
      display: grid;
      grid-template-rows: auto 1fr;
      gap: 8px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
    }

    .body {
      display: grid;
      align-self: center;
      gap: 8px;
      min-inline-size: 0;
    }

    .head {
      display: flex;
      align-items: center;
      gap: 6px;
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

    .note {
      margin: 0;
      font-size: 11.5px;
      line-height: 1.35;
      color: var(--text-muted);
    }

    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
    }

    .game-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: 32px;
      padding-inline: 8px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text);
      font-size: 12px;
      font-weight: 600;
      text-align: start;
    }

    .game-btn:hover:not(:disabled) {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    .game-btn:disabled {
      opacity: 0.45;
    }

    .game-btn :global(.icon) {
      flex: none;
      inline-size: 14px;
      block-size: 14px;
      color: var(--accent-text);
    }
  }
</style>
