<!--
  The open-world test (docs/plan.md, The open-world test), which Tests in the pad tools opens for
  one pad: two small exercises, Walk and Camera, chosen by a row of segments, each as still as the
  shooter test's games, beside the readings it gives of the pad's left or right stick. It says what
  it reads and through which source. It watches the pad only while open.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { DeviceId, SourceKind } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import {
    OPEN_WORLD_TABS,
    hasLeftStick,
    type OpenWorldTab
  } from '$lib/input/openworld-test.svelte';
  import { hasRightStick } from '$lib/input/shooter-test.svelte';
  import { modelName } from '$lib/model/models';
  import { m } from '$lib/paraglide/messages.js';
  import CameraTab from '../games/CameraTab.svelte';
  import WalkTab from '../games/WalkTab.svelte';
  import { nameOf } from '../names';
  import { getScreen } from '../screen/screen-state.svelte';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device
  }: { open: boolean; onclose: () => void; device: DeviceId | undefined } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const test = controllers.openWorldTest;

  const SOURCE_NAMES: Record<SourceKind, () => string> = {
    gamepad: m.source_name_gamepad,
    webhid: m.source_name_webhid,
    keyboard: m.source_name_keyboard,
    engine: m.source_name_engine
  };

  const TAB_NAMES: Record<OpenWorldTab, () => string> = {
    walk: m.openworld_tab_walk,
    camera: m.openworld_tab_camera
  };

  /** The pad the test was opened for, while it is connected. */
  const pad = $derived(controllers.devices.find((c) => c.info.id === device));
  /** Its name, as the stage's heading gives it: its model's once one is recognised. */
  const padName = $derived.by(() => {
    if (!pad) return '';
    const known = screen.recognise(pad.info);
    return known.model ? modelName(known.model) : nameOf(pad, controllers);
  });

  // The test watches the pad only while the dialog is open.
  $effect(() => {
    if (!open || device === undefined) return;
    untrack(() => test.start(device));
    return () => untrack(() => test.stop());
  });
</script>

<Dialog {open} {onclose} name="openworld-test" title={m.openworld_title()} wider>
  <p class="lead">{m.openworld_lead()}</p>
  {#if pad}
    <p class="note" data-reading={pad.info.source}>
      {m.openworld_reading({ name: padName, source: SOURCE_NAMES[pad.info.source]() })}
    </p>
    <div class="segments tabs" role="group" aria-label={m.racing_exercises()}>
      {#each OPEN_WORLD_TABS as tab (tab)}
        <button
          type="button"
          aria-pressed={test.tab === tab}
          data-tab={tab}
          onclick={() => (test.tab = tab)}
        >
          <span class="bold-width" data-text={TAB_NAMES[tab]()}>{TAB_NAMES[tab]()}</span>
        </button>
      {/each}
    </div>
    {#key test.tab}
      {#if test.tab === 'walk'}
        <WalkTab {test} controller={pad} stick={hasLeftStick(pad.info)} />
      {:else}
        <CameraTab {test} stick={hasRightStick(pad.info)} />
      {/if}
    {/key}
    {#if pad.info.source === 'gamepad'}
      <p class="note">{m.openworld_gamepad_note()}</p>
    {/if}
  {:else}
    <p class="note gone">{m.racing_gone()}</p>
  {/if}
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    .note {
      font-size: 13px;
      color: var(--text-muted);
    }

    .gone {
      color: var(--warn);
    }

    .tabs {
      display: flex;
      justify-self: start;
    }

    .tabs > button {
      white-space: nowrap;
    }
  }
</style>
