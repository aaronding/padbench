<!--
  The chosen controller's Raw details (docs/plan.md, Details panel): its name, for screen readers
  alone, since the stage heads it already, and with several sources, which one this reading came
  through; then RawTab with device details, copy/check/recording tools, live raw values, axes,
  motion, comparison, and raw HID reports.
-->
<script lang="ts">
  import { SOURCE_KINDS, type SourceKind } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import RawTab from './details/RawTab.svelte';
  import { nameOf } from './names';

  let { controller, labels }: { controller: Controller; labels: LabelSet } = $props();

  const controllers = getControllers();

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
  /** The heading's id, which the controls that act on the whole pad are described by. */
  const heading = $props.id();
  // With several sources, one pad has a reading from each, under the same name: the name its
  // controls are announced by says which source this is.
  const label = $derived(
    several ? m.controller_through({ name, source: sourceName[info.source]() }) : name
  );
</script>

<article class="controller">
  <h2 id={heading} class="visually-hidden" aria-label={several ? label : undefined}>{name}</h2>
  <RawTab {controller} {labels} name={label} {heading} />
</article>

<style>
  @layer components {
    .controller {
      display: grid;
      gap: 14px;
    }
  }
</style>
