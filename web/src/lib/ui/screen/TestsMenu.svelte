<!--
  Tests, in the pad tools (docs/plan.md, Pad tools): a button that opens the tests the chosen pad
  can take, each in a dialog of its own about that pad: Fighting game
  (FightingTestDialog.svelte), for a pad with a d-pad or a left stick, Shoot 'em up
  (DodgeTestDialog.svelte), for one with a d-pad or a stick, First-person shooter
  (ShooterTestDialog.svelte), for one with both sticks, and Racing (RacingTestDialog.svelte), for
  one with a left stick, and triggers or shoulders. On a narrow stage the button keeps only its
  icon, its name in its tooltip and for screen readers.
-->
<script lang="ts">
  import type { DeviceInfo } from '$lib/input/contract';
  import { takesDodgeTest } from '$lib/input/dodge-test.svelte';
  import { takesFightingTest } from '$lib/input/fighting-test.svelte';
  import { takesRacingTest } from '$lib/input/racing-test.svelte';
  import { takesShooterTest } from '$lib/input/shooter-test.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import Menu from './Menu.svelte';

  let { info }: { info: DeviceInfo } = $props();

  function test(
    name: 'fighting-test' | 'dodge-test' | 'shooter-test' | 'racing-test',
    done: () => void
  ): void {
    done();
    openDialog(name, info.id);
  }
</script>

<Menu class="tool" label={m.toolbar_tests()} title={m.toolbar_tests()} end data-tests-menu="">
  {#snippet button()}
    <Icon name="tests" /><span class="label">{m.toolbar_tests()}</span>
  {/snippet}
  {#snippet items(done)}
    {#if takesFightingTest(info)}
      <li>
        <button type="button" aria-haspopup="dialog" onclick={() => test('fighting-test', done)}>
          {m.tests_fighting()}
        </button>
      </li>
    {/if}
    {#if takesDodgeTest(info)}
      <li>
        <button type="button" aria-haspopup="dialog" onclick={() => test('dodge-test', done)}>
          {m.tests_dodge()}
        </button>
      </li>
    {/if}
    {#if takesShooterTest(info)}
      <li>
        <button type="button" aria-haspopup="dialog" onclick={() => test('shooter-test', done)}>
          {m.tests_shooter()}
        </button>
      </li>
    {/if}
    {#if takesRacingTest(info)}
      <li>
        <button type="button" aria-haspopup="dialog" onclick={() => test('racing-test', done)}>
          {m.tests_racing()}
        </button>
      </li>
    {/if}
  {/snippet}
</Menu>
