<!--
  The racing test (docs/plan.md, The racing test), which Tests in the pad tools opens for one pad:
  two small exercises, Steering and Pedals, chosen by a row of segments, each as still as the
  shooter test's games, beside the readings it gives of the pad's left stick across and its
  triggers. It says what it reads and through which source, and through the Gamepad API that a
  quick pull leaves gaps that easing slowly fills. It watches the pad only while open.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { DeviceId, SourceKind } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import {
    PEDAL_TRIGGERS,
    RACING_TABS,
    hasSteering,
    pedalsOf,
    type RacingTab
  } from '$lib/input/racing-test.svelte';
  import { modelName } from '$lib/model/models';
  import type { Pedal } from '$lib/model/racing';
  import { m } from '$lib/paraglide/messages.js';
  import PedalsTab from '../games/PedalsTab.svelte';
  import SteeringTab from '../games/SteeringTab.svelte';
  import { controlLabel, nameOf } from '../names';
  import { getScreen } from '../screen/screen-state.svelte';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device
  }: { open: boolean; onclose: () => void; device: DeviceId | undefined } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const test = controllers.racingTest;

  const SOURCE_NAMES: Record<SourceKind, () => string> = {
    gamepad: m.source_name_gamepad,
    webhid: m.source_name_webhid,
    keyboard: m.source_name_keyboard,
    engine: m.source_name_engine
  };

  const TAB_NAMES: Record<RacingTab, () => string> = {
    steering: m.racing_tab_steering,
    pedals: m.racing_tab_pedals
  };

  /** The pad the test was opened for, while it is connected. */
  const pad = $derived(controllers.devices.find((c) => c.info.id === device));
  /** Its name, as the stage's heading gives it: its model's once one is recognised. */
  const padName = $derived.by(() => {
    if (!pad) return '';
    const known = screen.recognise(pad.info);
    return known.model ? modelName(known.model) : nameOf(pad, controllers);
  });
  const pedals = $derived(pad ? pedalsOf(pad.info) : []);
  /** Each pedal's trigger, by the pad's own label for it. */
  const labels = $derived.by((): Record<Pedal, string> => {
    if (!pad) return { throttle: '', brake: '' };
    const labelling = {
      labels: screen.drawn(pad.info).labels,
      printed: screen.recognise(pad.info).printed
    };
    return {
      throttle: controlLabel(pad.info, PEDAL_TRIGGERS.throttle, labelling),
      brake: controlLabel(pad.info, PEDAL_TRIGGERS.brake, labelling)
    };
  });

  // The test watches the pad only while the dialog is open.
  $effect(() => {
    if (!open || device === undefined) return;
    untrack(() => test.start(device, pedals));
    return () => untrack(() => test.stop());
  });
</script>

<Dialog {open} {onclose} name="racing-test" title={m.racing_title()} wider>
  <p class="lead">{m.racing_lead()}</p>
  {#if pad}
    <p class="note" data-reading={pad.info.source}>
      {m.racing_reading({ name: padName, source: SOURCE_NAMES[pad.info.source]() })}
    </p>
    <div class="segments tabs" role="group" aria-label={m.racing_exercises()}>
      {#each RACING_TABS as tab (tab)}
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
      {#if test.tab === 'steering'}
        <SteeringTab {test} controller={pad} steering={hasSteering(pad.info)} />
      {:else}
        <PedalsTab {test} {pedals} {labels} />
      {/if}
    {/key}
    {#if pad.info.source === 'gamepad'}
      <p class="note">{m.racing_gamepad_note()}</p>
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
