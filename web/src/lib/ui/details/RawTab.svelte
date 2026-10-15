<!--
  The Raw tab (docs/plan.md, Details panel), for every pad: the pad as its source reports it, before
  padbench reads it. What the source reported, verbatim but for a HID pad's collections, laid out
  to be read (HidCollections.svelte), and what it measures, each with a "?" chosen by the source's
  value; Record, which records the pad as its source reads it, to a file on this device
  (docs/plan.md, Recordings), unless it plays from a recording already, and Open recording, which
  plays one back; the pad's touchpad and battery as read, and whether its motion is read and
  calibrated; for an engine pad, the axis and motion rows that reach the page a second, what
  thinning keeps, with the box that turns it off, unless it plays from a recording, whose stream
  is as it was recorded; the buttons and axes live, each control by its label beside where it
  sits in the pad's report, the keyboard's test area over them in a browser, so its keys are pressed
  where they show, and every bounce, where any control bounced (BounceList.svelte); each
  axis as padbench reads it, with the lowest and highest it reached (Axes.svelte); the motion as
  padbench reads it, the tilt and the sensors' values (MotionReadout.svelte); for a pad read through
  both the Gamepad API and WebHID, how the two readings compare (CompareReadings.svelte); and where
  the source passes on raw reports, the raw report view, with the guided capture at its end, which
  the stage's notice for a pad whose controls are only numbered opens. A line stands between each
  two of its sections.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getRecorded } from '$lib/input/recorded.svelte';
  import { getRecorder } from '$lib/input/recorder.svelte';
  import { changesExplained, rateExplained } from '$lib/help/explain';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import Axes from '../Axes.svelte';
  import KeyboardArea from '../KeyboardArea.svelte';
  import { areaInDialog } from '../keyboard-mode.svelte';
  import MotionReadout from '../MotionReadout.svelte';
  import { measuresOf } from '../dialogs/test-details';
  import Explain from '../Explain.svelte';
  import ExtrasReadout from '../ExtrasReadout.svelte';
  import { playChosen, RECORDING_TYPES, saveRecording } from '../recording';
  import RawReports from '../RawReports.svelte';
  import { getScreen } from '../screen/screen-state.svelte';
  import BounceList from './BounceList.svelte';
  import CompareReadings from './CompareReadings.svelte';
  import HidCollections from './HidCollections.svelte';
  import RawLive from './RawLive.svelte';

  let { controller, labels, name }: { controller: Controller; labels: LabelSet; name: string } =
    $props();

  const engine = getEngine();
  const controllers = getControllers();
  const screen = getScreen();
  const recorder = getRecorder();
  const recorded = getRecorded();
  const id = $props.id();
  let file: HTMLInputElement;
  const info = $derived(controller.info);
  /** Whether this pad is being recorded now, and whether its recording stopped by itself and
   * waits to be saved or discarded in the stage's notice. */
  const recording = $derived(
    recorder.recording?.device === info.id && recorder.recording.stopped === undefined
  );
  const waiting = $derived(recorder.recording?.device === info.id && !recording);
  /** What the line over Record says: what it does, or why it cannot now. */
  const recordText = $derived(
    recording
      ? m.debug_recording()
      : waiting
        ? m.debug_recording_stopped()
        : recorder.recording
          ? m.debug_recording_other()
          : m.debug_record_about()
  );

  /** Stops this pad's recording, and saves it from the click, as a download must be. */
  function stopAndSave(): void {
    recorder.stop();
    saveRecording(recorder);
  }
  const twin = $derived(controllers.twinOf(controller));
  /** Whether the keyboard's test area is here, over its buttons live: for the keyboard read in a
   * browser, not played from a recording, unless a dialog has the area. */
  const keys = $derived(
    info.source === 'keyboard' &&
      info.recording === undefined &&
      !areaInDialog(controller, controllers)
  );

  const measures = $derived(measuresOf(info));
  /** The "?" beside each of them, in their order, button changes then the polling rate, each
   * chosen by the source's value. */
  const explained = $derived([
    changesExplained(info.capabilities.buttonChanges.kind),
    rateExplained(info.capabilities.reportRate, 'raw')
  ]);

  /** Asks the engine for a pad's full stream or its thinned one. The box changes at once; the
   * pad's next device line, the engine's answer, sets it again, as does every attach, which puts
   * the pad back on its thinned stream. The engine refuses only a pad that is gone. */
  function askStream(event: Event & { currentTarget: HTMLInputElement }) {
    engine.stream(info.id, event.currentTarget.checked ? 'full' : 'thinned');
  }
</script>

<!-- Its sections, one under another, a line between each two. -->
<div class="sections">
  <section class="reported">
    <h3>{m.device_details()}</h3>
    <dl>
      {#if info.reported}
        <dt>{m.details_id()}</dt>
        <dd><code>{JSON.stringify(info.reported.id)}</code></dd>
        <dt>{m.details_mapping()}</dt>
        <dd><code>{JSON.stringify(info.reported.mapping)}</code></dd>
        <dt>{m.details_counts()}</dt>
        <dd>
          {m.details_counts_value({
            buttons: String(info.reported.buttons),
            axes: String(info.reported.axes)
          })}
        </dd>
      {/if}
      {#if info.hid}
        <dt>{m.details_product()}</dt>
        <dd><code>{JSON.stringify(info.hid.productName)}</code></dd>
        <HidCollections collections={info.hid.collections} />
      {/if}
      <dt>{m.details_key()}</dt>
      <dd><code>{info.key}</code></dd>
      <dt>{m.details_model()}</dt>
      <dd><code>{screen.recognise(info).model?.id ?? '—'}</code></dd>
      <ExtrasReadout {controller} />
      <!-- What reaches the page of a stream the engine thins, beside the box that turns thinning
           off. Every row WebHID reads reaches it, so there the counts would repeat the report
           rate. -->
      {#if info.stream}
        <dt>{m.details_samples()}</dt>
        <dd data-samples>
          {controller.samples === undefined
            ? m.details_samples_counting()
            : m.details_samples_value({ count: String(controller.samples) })}
        </dd>
        {#if info.motion}
          <dt>{m.details_motion_samples()}</dt>
          <dd data-motion-samples>
            {controller.motionSamples === undefined
              ? m.details_samples_counting()
              : m.details_samples_value({ count: String(controller.motionSamples) })}
          </dd>
        {/if}
      {/if}
    </dl>
    {#if info.stream && !info.recording}
      <label class="stream">
        <input type="checkbox" checked={info.stream === 'full'} onchange={askStream} />
        {m.details_full_stream()}
      </label>
    {/if}
  </section>

  <section>
    <h3>{m.debug_measures()}</h3>
    <ul class="measures">
      {#each measures as line, i (i)}
        <li>{line}<Explain explanation={explained[i]} /></li>
      {/each}
    </ul>
    {#if !info.recording}
      <!-- One button, Record or Stop and save, so focus stays on it as it turns from one to the
           other. -->
      <div class="record" data-record>
        <p id="{id}-record" role="status">{recordText}</p>
        <button
          type="button"
          aria-describedby="{id}-record"
          disabled={!recording && !recorder.canRecord(info.id)}
          onclick={() => (recording ? stopAndSave() : recorder.start(info.id))}
        >
          {recording ? m.recording_stop() : m.debug_record()}
        </button>
      </div>
    {/if}
    <div>
      <button type="button" onclick={() => file.click()}>{m.open_recording()}</button>
      <input
        type="file"
        accept={RECORDING_TYPES}
        hidden
        bind:this={file}
        onchange={() => playChosen(file, recorded)}
      />
    </div>
  </section>

  <section>
    <h3>{m.debug_raw()}</h3>
    {#if keys}
      <KeyboardArea />
    {/if}
    <RawLive {controller} {labels} />
    <BounceList {controller} {labels} />
  </section>

  <Axes {controller} {name} {labels} />

  <MotionReadout {controller} />

  {#if twin}
    <CompareReadings {controller} {twin} {labels} />
  {/if}

  {#if info.hid}
    <RawReports {controller} />
  {/if}
</div>

<style>
  @layer components {
    .sections {
      display: grid;
      gap: 14px;
    }

    /* A line between each two sections, whichever show (docs/plan.md, Details panel). */
    .sections > :global(* + *) {
      padding-block-start: 14px;
      border-block-start: 1px solid var(--border-subtle);
    }

    section {
      display: grid;
      gap: 8px;
      font-size: 13px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 0.2rem 0.75rem;
      margin: 0;
    }

    dl :global(dt) {
      color: var(--text-muted);
    }

    dl :global(dd) {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .measures {
      display: grid;
      gap: 2px;
      margin: 0;
      padding-inline-start: 1.2em;
    }

    .stream {
      display: flex;
      gap: 0.4rem;
      align-items: center;
    }

    .record {
      display: grid;
      justify-items: start;
      gap: 6px;
    }

    .record p {
      margin: 0;
      color: var(--text-muted);
    }
  }
</style>
