<!--
  Games, in the top bar (docs/plan.md, Top bar): a button, by an arcade stick, that opens the
  tests the chosen pad can take, each in a dialog of its own about that pad, and each named by its
  game beside an icon of its own: Fighting game (FightingTestDialog.svelte), for a pad with a d-pad
  or a left stick, Shoot 'em up (DodgeTestDialog.svelte), for one with a d-pad or a stick,
  First-person shooter (ShooterTestDialog.svelte), for one with both sticks, and Racing
  (RacingTestDialog.svelte), for one with a left stick, and triggers or shoulders; then, under a
  line and the heading Check, the one test that is no game, Opposite directions
  (SocdDialog.svelte), the SOCD check, named by what it checks, for one with a d-pad. When no
  controller is connected, the menu still opens with a connect hint and the games disabled.
-->
<script lang="ts" module>
  import { takesDodgeTest } from '$lib/input/dodge-test.svelte';
  import { takesFightingTest } from '$lib/input/fighting-test.svelte';
  import { takesRacingTest } from '$lib/input/racing-test.svelte';
  import { takesShooterTest } from '$lib/input/shooter-test.svelte';
  import { m } from '$lib/paraglide/messages.js';

  /** Each game, in the list's order: its dialog, which pads take it, its icon and its name. */
  export const GAMES = [
    ['fighting-test', takesFightingTest, 'kick', m.tests_fighting],
    ['dodge-test', takesDodgeTest, 'plane', m.tests_dodge],
    ['shooter-test', takesShooterTest, 'crosshair', m.tests_shooter],
    ['racing-test', takesRacingTest, 'wheel', m.tests_racing]
  ] as const;
</script>

<script lang="ts">
  import type { DeviceInfo } from '$lib/input/contract';
  import { takesSocdCheck } from '$lib/model/socd';
  import Icon from '../Icon.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import Menu from './Menu.svelte';

  let { info, nav = false }: { info?: DeviceInfo; nav?: boolean } = $props();

  const id = $props.id();

  const available = $derived(
    info !== undefined && (GAMES.some(([, takes]) => takes(info)) || takesSocdCheck(info))
  );

  function test(name: (typeof GAMES)[number][0] | 'socd', done: () => void): void {
    if (!info) return;
    done();
    openDialog(name, info.id);
  }
</script>

<Menu
  class={nav ? 'nav-link games-trigger' : 'top-games games-trigger'}
  label={m.toolbar_games()}
  title={m.toolbar_games()}
  end={!nav}
  data-tests-menu=""
>
  {#snippet button()}
    <Icon name="games" /><span class="label">{m.toolbar_games()}</span>
  {/snippet}
  {#snippet items(done)}
    {#if available && info}
      {#each GAMES as [name, takes, icon, text] (name)}
        {#if takes(info)}
          <li>
            <button type="button" aria-haspopup="dialog" onclick={() => test(name, done)}>
              <Icon name={icon} />{text()}
            </button>
          </li>
        {/if}
      {/each}
      {#if takesSocdCheck(info)}
        <li><hr /></li>
        <li class="check" role="group" aria-labelledby="{id}-check">
          <span class="heading" id="{id}-check">{m.tests_check()}</span>
          <button type="button" aria-haspopup="dialog" onclick={() => test('socd', done)}>
            <Icon name="opposite" />{m.tests_socd()}
          </button>
        </li>
      {/if}
    {:else}
      <li class="hint">{m.tests_connect()}</li>
      {#each GAMES as [name, , icon, text] (name)}
        <li>
          <button type="button" disabled>
            <Icon name={icon} />{text()}
          </button>
        </li>
      {/each}
    {/if}
  {/snippet}
</Menu>

<style>
  @layer components {
    /* The check, under its heading, set as the Layout menu sets its label sets'. */
    .check {
      display: grid;
      gap: 2px;
    }

    .heading {
      padding-block-start: 4px;
      padding-inline: 10px;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .hint {
      padding-block: 6px 4px;
      padding-inline: 10px;
      font-size: 12px;
      color: var(--text-muted);
    }

    :global(.menu li > button:disabled) {
      opacity: 0.48;
      cursor: default;
    }

    :global(.menu li > button:disabled:hover) {
      background: none;
    }
  }
</style>
