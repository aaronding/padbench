<!--
  Tests, in the pad tools (docs/plan.md, Pad tools): a button that opens the tests the chosen pad
  can take, each in a dialog of its own about that pad: Fighting-game motions
  (MotionTestDialog.svelte), for a pad with a d-pad or a left stick; Shooter
  (ShooterTestDialog.svelte), for one with a right stick or a right trigger; Racing
  (RacingTestDialog.svelte), for one with a left stick or a trigger; Open world
  (OpenWorldTestDialog.svelte), for one with a stick; Rhythm (RhythmTestDialog.svelte), for any with
  a button; and Shoot 'em up (DodgeTestDialog.svelte), for one with a d-pad or a stick. On a narrow
  stage the button keeps only its icon, its name in its tooltip and for screen readers.
-->
<script lang="ts">
  import type { DeviceInfo } from '$lib/input/contract';
  import { takesDodgeTest } from '$lib/input/dodge-test.svelte';
  import { takesMotionTest } from '$lib/input/motion-test.svelte';
  import { takesOpenWorldTest } from '$lib/input/openworld-test.svelte';
  import { takesRacingTest } from '$lib/input/racing-test.svelte';
  import { takesRhythmTest } from '$lib/input/rhythm-test.svelte';
  import { takesShooterTest } from '$lib/input/shooter-test.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import Menu from './Menu.svelte';

  let { info }: { info: DeviceInfo } = $props();

  type TestDialog =
    | 'motion-test'
    | 'shooter-test'
    | 'racing-test'
    | 'openworld-test'
    | 'rhythm-test'
    | 'dodge-test';

  function test(name: TestDialog, done: () => void): void {
    done();
    openDialog(name, info.id);
  }
</script>

<Menu class="tool" label={m.toolbar_tests()} title={m.toolbar_tests()} end data-tests-menu="">
  {#snippet button()}
    <Icon name="tests" /><span class="label">{m.toolbar_tests()}</span>
  {/snippet}
  {#snippet items(done)}
    {#if takesMotionTest(info)}
      <li>
        <button type="button" aria-haspopup="dialog" onclick={() => test('motion-test', done)}>
          {m.tests_motions()}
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
    {#if takesOpenWorldTest(info)}
      <li>
        <button type="button" aria-haspopup="dialog" onclick={() => test('openworld-test', done)}>
          {m.tests_openworld()}
        </button>
      </li>
    {/if}
    {#if takesRhythmTest(info)}
      <li>
        <button type="button" aria-haspopup="dialog" onclick={() => test('rhythm-test', done)}>
          {m.tests_rhythm()}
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
  {/snippet}
</Menu>
