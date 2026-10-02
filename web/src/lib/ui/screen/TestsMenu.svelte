<!--
  Tests, in the pad tools (docs/plan.md, Pad tools): a button that opens the tests the chosen pad
  can take, each in a dialog of its own about that pad. For now the one test is Fighting-game
  motions (see MotionTestDialog.svelte), for a pad with a d-pad or a left stick. On a phone the
  button keeps only its icon, its name in its tooltip and for screen readers.
-->
<script lang="ts">
  import type { DeviceInfo } from '$lib/input/contract';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import Menu from './Menu.svelte';

  let { info }: { info: DeviceInfo } = $props();

  function motions(done: () => void): void {
    done();
    openDialog('motion-test', info.id);
  }
</script>

<Menu class="tool" label={m.toolbar_tests()} title={m.toolbar_tests()} end data-tests-menu="">
  {#snippet button()}
    <Icon name="tests" /><span class="label">{m.toolbar_tests()}</span>
  {/snippet}
  {#snippet items(done)}
    <li>
      <button type="button" aria-haspopup="dialog" onclick={() => motions(done)}>
        {m.tests_motions()}
      </button>
    </li>
  {/snippet}
</Menu>
