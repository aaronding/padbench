<!--
  The fighting-game test's dummy's settings (docs/plan.md, The fighting-game test), on one line
  above the game: how it stands, Stand, Crouch or Jump, on the spot again and again, and what it
  blocks, None, All, or After first hit. They hold for the visit, and nothing of them is kept on
  the device.
-->
<script lang="ts">
  import type { DummyBlock, DummySettings, DummyStance } from '$lib/model/fight/dummy';
  import { m } from '$lib/paraglide/messages.js';

  let {
    settings,
    onchange
  }: {
    settings: DummySettings;
    onchange: (settings: Partial<DummySettings>) => void;
  } = $props();

  const id = $props.id();

  const STANCES: { stance: DummyStance; name: () => string }[] = [
    { stance: 'stand', name: m.fight_stance_stand },
    { stance: 'crouch', name: m.fight_stance_crouch },
    { stance: 'jump', name: m.fight_stance_jump }
  ];
  const BLOCKS: { block: DummyBlock; name: () => string }[] = [
    { block: 'none', name: m.fight_block_none },
    { block: 'all', name: m.fight_block_all },
    { block: 'after-first', name: m.fight_block_after_first }
  ];
</script>

<section class="settings" aria-labelledby="{id}-heading" data-dummy-settings>
  <h3 id="{id}-heading">{m.fight_dummy_settings()}</h3>
  <div class="setting">
    <span class="name" id="{id}-stance">{m.fight_stance()}</span>
    <div class="segments" role="group" aria-labelledby="{id}-stance">
      {#each STANCES as { stance, name } (stance)}
        <button
          type="button"
          aria-pressed={settings.stance === stance}
          onclick={() => onchange({ stance })}
          data-stance={stance}
        >
          <span class="bold-width" data-text={name()}>{name()}</span>
        </button>
      {/each}
    </div>
  </div>
  <div class="setting">
    <span class="name" id="{id}-block">{m.fight_block()}</span>
    <div class="segments" role="group" aria-labelledby="{id}-block">
      {#each BLOCKS as { block, name } (block)}
        <button
          type="button"
          aria-pressed={settings.block === block}
          onclick={() => onchange({ block })}
          data-block={block}
        >
          <span class="bold-width" data-text={name()}>{name()}</span>
        </button>
      {/each}
    </div>
  </div>
</section>

<style>
  @layer components {
    .settings {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 20px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .setting {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .name {
      font-size: 13px;
    }

    .segments {
      flex-wrap: wrap;
    }

    .segments > button {
      font-size: 12px;
      padding-inline: 8px;
    }
  }
</style>
