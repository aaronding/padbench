<!--
  One controller's details, in the details panel: its name, what advanced mode and its source
  measure, its buttons and triggers as pressed or not, and its axes as the device reports them;
  and, once A B X Y Y B A has shown them, what its source reported. The same card shows a pad read
  through the Gamepad API or WebHID in a browser and through the engine in the app, with its
  controls in the same order and in the label set it is drawn with. When several sources run,
  it says which one the pad came through. The details panel's tabs split it up later (docs/plan.md,
  Details panel).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { SOURCE_KINDS, type SourceKind } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import type { LabelSet } from '$lib/model/controls';
  import { deviceLabel, shownControls } from '$lib/model/labels';
  import { m } from '$lib/paraglide/messages.js';
  import AdvancedMode from './AdvancedMode.svelte';
  import Axes from './Axes.svelte';
  import ExtrasReadout from './ExtrasReadout.svelte';
  import { headingId } from './headings';
  import { nameOf } from './names';

  let {
    controller,
    labels,
    children
  }: { controller: Controller; labels: LabelSet; children?: Snippet } = $props();

  const controllers = getControllers();
  const engine = getEngine();

  /** Asks the engine for a pad's full stream or its thinned one. The box changes at once; the
   * pad's next device line, the engine's answer, sets it again, as does every attach, which puts
   * the pad back on its thinned stream. The engine refuses only a pad that is gone. */
  function askStream(event: Event & { currentTarget: HTMLInputElement }) {
    engine.stream(controller.info.id, event.currentTarget.checked ? 'full' : 'thinned');
  }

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

  /** Whether more than one source reads pads here, so the card says which it came through. The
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
  const decoded = $derived(info.buttons.length > 0 || info.axes.length > 0);
</script>

<article class="controller">
  <!-- Headings take focus from script only, when the control a keyboard user was on goes away. -->
  <h2 id={heading} tabindex="-1" aria-label={several ? label : undefined}>{name}</h2>
  {#if several}
    <p class="via">{viaText[info.source]()}</p>
  {/if}
  <!-- What the source reported, verbatim, so a tester can copy it into a report. Hidden until a
       pad presses A B X Y Y B A, since only people reporting a problem need it. -->
  {#if controllers.details}
    {@const reported = info.reported}
    {@const hid = info.hid}
    <details class="reported" open>
      <summary>{m.device_details()}</summary>
      <dl>
        {#if reported}
          <dt>{m.details_id()}</dt>
          <dd><code>{JSON.stringify(reported.id)}</code></dd>
          <dt>{m.details_mapping()}</dt>
          <dd><code>{JSON.stringify(reported.mapping)}</code></dd>
          <dt>{m.details_counts()}</dt>
          <dd>
            {m.details_counts_value({
              buttons: String(reported.buttons),
              axes: String(reported.axes)
            })}
          </dd>
        {/if}
        {#if hid}
          <dt>{m.details_product()}</dt>
          <dd><code>{JSON.stringify(hid.productName)}</code></dd>
          <dt>{m.details_collections()}</dt>
          <dd><code>{JSON.stringify(hid.collections)}</code></dd>
        {/if}
        <dt>{m.details_key()}</dt>
        <dd><code>{info.key}</code></dd>
        <!-- What thinning keeps, and the box that turns it off, to compare the rows and the work
             it saves. -->
        {#if info.stream}
          <dt>{m.details_samples()}</dt>
          <dd data-samples>
            {controller.samples === undefined
              ? m.details_samples_counting()
              : m.details_samples_value({ count: String(controller.samples) })}
          </dd>
        {/if}
        <!-- Touch, motion and battery, to check on hardware until their panels come. -->
        <ExtrasReadout {controller} />
      </dl>
      {#if info.stream}
        <label class="stream">
          <input type="checkbox" checked={info.stream === 'full'} onchange={askStream} />
          {m.details_full_stream()}
        </label>
      {/if}
    </details>
  {/if}
  {@render children?.()}
  <AdvancedMode {controller} describedBy={heading} />
  <!-- A device with no decoded controls, read through WebHID, shows only its raw reports. -->
  {#if decoded}
    <!-- A controller's left is on the left in every language. -->
    <ul class="buttons" dir="ltr" aria-label={m.controller_buttons({ name: label })}>
      {#each shownControls(info) as { kind, index, control } (control.id)}
        {@const text = deviceLabel(control, info, labels)}
        {@const pressed =
          kind === 'button' ? controller.pressed[index] : controller.triggers[index]}
        <li class="button" data-control={control.id} data-pressed={pressed}>
          <span class="label">{text}</span>
          {#if control.raw && control.raw !== text}
            <span class="raw">{control.raw}</span>
          {/if}
          {#if pressed}
            <span class="visually-hidden">{m.button_pressed()}</span>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  {#if info.axes.length > 0}
    <Axes {controller} name={label} {labels} />
  {/if}
</article>

<style>
  @layer components {
    .controller {
      display: grid;
      gap: 0.75rem;
    }

    h2 {
      margin: 0;
      font-size: 18px;
    }

    .via {
      margin-block: -0.5rem 0;
      font-size: 0.9em;
      color: var(--text-muted);
    }

    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .button {
      display: inline-flex;
      align-items: baseline;
      gap: 0.3em;
      min-inline-size: 2.5rem;
      padding-block: 0.25rem;
      padding-inline: 0.55rem;
      border: 1px solid var(--border);
      background: var(--surface-raised);
    }

    /* Pressed is a filled button with a heavier outline, not only another colour, and says so to
       screen readers. */
    .button[data-pressed='true'] {
      border: 2px solid var(--accent);
      background: var(--accent-fill);
      color: var(--on-accent);
      margin: -1px;
    }

    .label {
      font-weight: 600;
    }

    .raw {
      font-family: ui-monospace, monospace;
      font-size: 0.75em;
      color: var(--text-muted);
    }

    .button[data-pressed='true'] .raw {
      color: inherit;
    }

    .reported {
      font-size: 0.85em;
    }

    .reported dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 0.2rem 0.75rem;
      margin-block: 0.4rem 0;
    }

    .reported dd {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .stream {
      display: flex;
      gap: 0.4rem;
      align-items: center;
      margin-block-start: 0.4rem;
    }

    @media (forced-colors: active) {
      .button[data-pressed='true'] {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
        border-color: Highlight;
      }
    }
  }
</style>
