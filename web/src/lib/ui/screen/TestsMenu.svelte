<!--
  Tests, in the pad tools (docs/plan.md, Pad tools): a button that opens the tests the chosen pad
  can take, each in a dialog of its own about that pad, and each named by its game, or the SOCD
  check by what it checks, beside an icon of its own: Fighting game (FightingTestDialog.svelte), for
  a pad with a d-pad or a left stick, Shoot 'em up (DodgeTestDialog.svelte), for one with a d-pad or
  a stick, First-person shooter (ShooterTestDialog.svelte), for one with both sticks, Racing
  (RacingTestDialog.svelte), for one with a left stick, and triggers or shoulders, and Opposite
  directions (SocdDialog.svelte), the SOCD check, for one with a d-pad. On a narrow stage the button
  keeps only its icon, its name in its tooltip and for screen readers.
-->
<script lang="ts">
  import type { DeviceInfo } from '$lib/input/contract';
  import { takesDodgeTest } from '$lib/input/dodge-test.svelte';
  import { takesFightingTest } from '$lib/input/fighting-test.svelte';
  import { takesRacingTest } from '$lib/input/racing-test.svelte';
  import { takesShooterTest } from '$lib/input/shooter-test.svelte';
  import { takesSocdCheck } from '$lib/model/socd';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import Menu from './Menu.svelte';

  let { info }: { info: DeviceInfo } = $props();

  /** Each test, in the list's order: its dialog, which pads take it, its icon and its name. */
  const TESTS = [
    ['fighting-test', takesFightingTest, 'kick', m.tests_fighting],
    ['dodge-test', takesDodgeTest, 'plane', m.tests_dodge],
    ['shooter-test', takesShooterTest, 'crosshair', m.tests_shooter],
    ['racing-test', takesRacingTest, 'wheel', m.tests_racing],
    ['socd', takesSocdCheck, 'opposite', m.tests_socd]
  ] as const;

  function test(name: (typeof TESTS)[number][0], done: () => void): void {
    done();
    openDialog(name, info.id);
  }
</script>

<Menu class="tool" label={m.toolbar_tests()} title={m.toolbar_tests()} end data-tests-menu="">
  {#snippet button()}
    <Icon name="tests" /><span class="label">{m.toolbar_tests()}</span>
  {/snippet}
  {#snippet items(done)}
    {#each TESTS as [name, takes, icon, text] (name)}
      {#if takes(info)}
        <li>
          <button type="button" aria-haspopup="dialog" onclick={() => test(name, done)}>
            <Icon name={icon} />{text()}
          </button>
        </li>
      {/if}
    {/each}
  {/snippet}
</Menu>
