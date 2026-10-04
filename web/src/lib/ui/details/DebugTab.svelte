<!--
  The Debug tab (docs/plan.md, Hidden things), once A B X Y Y B A has shown it: what the source
  reported, verbatim, and what it measures, with Copy details, so a tester can paste it into a
  report; Record, which records the pad as its source reads it, to a file on this device
  (docs/plan.md, Recordings), unless it plays from a recording already; the pad's touchpad, motion
  and battery as read; the raw buttons and axes live; for an engine pad, what thinning keeps, with
  the box that turns it off, unless it plays from a recording, whose stream is as it was recorded;
  and for a pad read through both the Gamepad API and WebHID, Compare.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getRecorder } from '$lib/input/recorder.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import { testDetails } from '../dialogs/test-details';
  import ExtrasReadout from '../ExtrasReadout.svelte';
  import { nameOf } from '../names';
  import { getPadWrites } from '../pad-writes.svelte';
  import { saveRecording } from '../recording';
  import { getScreen } from '../screen/screen-state.svelte';
  import { inApp } from '../screen/window';
  import CompareReadings from './CompareReadings.svelte';
  import RawLive from './RawLive.svelte';

  let { controller, labels }: { controller: Controller; labels: LabelSet } = $props();

  const engine = getEngine();
  const controllers = getControllers();
  const screen = getScreen();
  const writes = getPadWrites();
  const recorder = getRecorder();
  const id = $props.id();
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

  const measures = $derived.by(() => {
    const { buttonChanges, reportRate } = info.capabilities;
    const changes =
      buttonChanges.kind === 'complete'
        ? m.debug_changes_complete()
        : m.debug_changes_sampled({ ms: (buttonChanges.intervalUs / 1000).toFixed(1) });
    const rates = {
      reports: m.debug_rate_reports,
      state_changes: m.debug_rate_changes,
      capped: m.debug_rate_capped,
      none: m.debug_rate_none
    };
    return [changes, rates[reportRate]()];
  });

  let copied = $state(false);
  async function copy(): Promise<void> {
    const text = [
      testDetails(controller, screen.drawn(info), {
        app: inApp(),
        agent: navigator.userAgent,
        name: nameOf(controller, controllers),
        known: screen.recognise(info),
        lights: writes.answers(info.id),
        sweeps: writes.sweeps(info.id),
        switched: writes.switched(info.id)
      }),
      ...measures
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      return;
    }
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }

  /** Asks the engine for a pad's full stream or its thinned one. The box changes at once; the
   * pad's next device line, the engine's answer, sets it again, as does every attach, which puts
   * the pad back on its thinned stream. The engine refuses only a pad that is gone. */
  function askStream(event: Event & { currentTarget: HTMLInputElement }) {
    engine.stream(info.id, event.currentTarget.checked ? 'full' : 'thinned');
  }
</script>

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
      <dt>{m.details_collections()}</dt>
      <dd><code>{JSON.stringify(info.hid.collections)}</code></dd>
    {/if}
    <dt>{m.details_key()}</dt>
    <dd><code>{info.key}</code></dd>
    <dt>{m.details_model()}</dt>
    <dd><code>{screen.recognise(info).model?.id ?? '—'}</code></dd>
    {#if info.stream}
      <dt>{m.details_samples()}</dt>
      <dd data-samples>
        {controller.samples === undefined
          ? m.details_samples_counting()
          : m.details_samples_value({ count: String(controller.samples) })}
      </dd>
    {/if}
    <ExtrasReadout {controller} />
  </dl>
  {#if info.stream && !info.recording}
    <label class="stream">
      <input type="checkbox" checked={info.stream === 'full'} onchange={askStream} />
      {m.details_full_stream()}
    </label>
  {/if}
  <h3>{m.debug_measures()}</h3>
  <ul class="measures">
    {#each measures as line, i (i)}
      <li>{line}</li>
    {/each}
  </ul>
  <div>
    <button type="button" onclick={copy}>{copied ? m.debug_copied() : m.debug_copy()}</button>
  </div>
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
</section>

<section>
  <h3>{m.debug_raw()}</h3>
  <RawLive {controller} />
</section>

{#if twin}
  <CompareReadings {controller} {twin} {labels} />
{/if}

<style>
  @layer components {
    section {
      display: grid;
      gap: 8px;
      font-size: 13px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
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
