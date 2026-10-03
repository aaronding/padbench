<!--
  The chosen controller's details, in the details panel (docs/plan.md, Details panel): its name,
  which source it came through when several run, or which it was recorded through and from which
  recording, and the open tab: Controller, Timing, Sticks,
  Motion, or once A B X Y Y B A has shown it, Debug. The same details show a pad read
  through the Gamepad API or WebHID in a browser and through the engine in the app, with its
  controls in the same order and in the label set it is drawn with.
-->
<script lang="ts">
  import { SOURCE_KINDS, type SourceKind } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import ControllerTab from './details/ControllerTab.svelte';
  import DebugTab from './details/DebugTab.svelte';
  import MotionTab from './details/MotionTab.svelte';
  import SticksTab from './details/SticksTab.svelte';
  import TimingTab from './details/TimingTab.svelte';
  import { headingId } from './headings';
  import { nameOf } from './names';
  import type { Tab } from './screen/screen-state.svelte';

  let { controller, labels, tab }: { controller: Controller; labels: LabelSet; tab: Tab } =
    $props();

  const controllers = getControllers();

  const viaText: Record<SourceKind, () => string> = {
    gamepad: m.via_gamepad,
    webhid: m.via_webhid,
    keyboard: m.via_keyboard,
    engine: m.via_engine
  };

  /** A source's name, to tell one pad's readings apart when two sources read it. */
  const sourceName: Record<SourceKind, () => string> = {
    gamepad: m.source_name_gamepad,
    webhid: m.source_name_webhid,
    keyboard: m.source_name_keyboard,
    engine: m.source_name_engine
  };

  /** Whether more than one source reads pads here, so the details say which it came through. The
   * keyboard reads nothing until keyboard mode is on, so it does not count. */
  const several = $derived(
    SOURCE_KINDS.filter((kind) => {
      const status = controllers.sources[kind];
      return kind !== 'keyboard' && status !== undefined && status !== 'unavailable';
    }).length > 1
  );

  const info = $derived(controller.info);
  const name = $derived(nameOf(controller, controllers));
  const heading = $derived(headingId(info.id));
  // With several sources, one pad has a reading from each, under the same name: the name its
  // controls are announced by says which source this is.
  const label = $derived(
    several ? m.controller_through({ name, source: sourceName[info.source]() }) : name
  );
</script>

<article class="controller">
  <!-- Headings take focus from script only, when the control a keyboard user was on goes away. -->
  <h2 id={heading} tabindex="-1" aria-label={several ? label : undefined}>{name}</h2>
  {#if info.recording !== undefined}
    <p class="via">
      {m.via_recording({ source: sourceName[info.source](), file: info.recording })}
    </p>
  {:else if several}
    <p class="via">{viaText[info.source]()}</p>
  {/if}
  {#if tab === 'controller'}
    <ControllerTab {controller} {labels} name={label} {heading} />
  {:else if tab === 'timing'}
    <TimingTab {controller} {labels} />
  {:else if tab === 'sticks'}
    <SticksTab {controller} {labels} name={label} />
  {:else if tab === 'motion'}
    <MotionTab {controller} {labels} />
  {:else}
    <DebugTab {controller} {labels} />
  {/if}
</article>

<style>
  @layer components {
    .controller {
      display: grid;
      gap: 14px;
    }

    h2 {
      margin: 0;
      font-size: 16px;
    }

    .via {
      margin-block: -10px 0;
      font-size: 12px;
      color: var(--text-muted);
    }
  }
</style>
