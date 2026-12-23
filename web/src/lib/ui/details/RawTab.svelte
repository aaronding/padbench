<!--
  The Raw panel (docs/plan.md, Details panel), for every pad: what the source reported (with Copy
  details in its header and recorded details when playing back a recording), Help improve
  (SendDetails.svelte) for unmapped or guessed pads (or a finished check), SOCD results once known,
  live raw buttons and axes with bounces, axes, motion, reading comparison, raw HID reports (with
  guided capture in debug mode), and Record / Open recording at the bottom behind debug mode. For
  the keyboard, its test area and key mapping sit at the top.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import {
    NUMBERED_AXIS,
    NUMBERED_BUTTON,
    type Bus,
    type Rgb,
    type SourceKind
  } from '$lib/input/contract';
  import { hasNumbered } from '$lib/input/control-map';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getRecorded } from '$lib/input/recorded.svelte';
  import { getRecorder } from '$lib/input/recorder.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { EXPLAINED } from '$lib/help/explain';
  import { stickCalibration, type StickCalibration } from '$lib/model/axes';
  import type { LabelSet } from '$lib/model/controls';
  import { deviceLabel } from '$lib/model/labels';
  import { decodedBuses, unreported, webHidReadsOn } from '$lib/model/unreported';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Axes from '../Axes.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import Explain from '../Explain.svelte';
  import ExtrasReadout from '../ExtrasReadout.svelte';
  import { CONTROLLERS_HEADING, focusHeading, headingId } from '../headings';
  import KeyboardMode from '../KeyboardMode.svelte';
  import { areaInDialog } from '../keyboard-mode.svelte';
  import { lightsText } from '../lights';
  import MotionReadout from '../MotionReadout.svelte';
  import { chooseWebHid, webHidOffered } from '../pad-source';
  import { getPadWrites } from '../pad-writes.svelte';
  import { playChosen, RECORDING_TYPES, saveRecording } from '../recording';
  import RawReports from '../RawReports.svelte';
  import { getScreen } from '../screen/screen-state.svelte';
  import SocdResults from '../SocdResults.svelte';
  import WhichPad from '../WhichPad.svelte';
  import BounceList from './BounceList.svelte';
  import CompareReadings from './CompareReadings.svelte';
  import { detailsText, toClipboard } from './copy-details';
  import HidCollections from './HidCollections.svelte';
  import RawLive from './RawLive.svelte';
  import SendDetails from './SendDetails.svelte';

  let {
    controller,
    labels,
    name,
    heading
  }: { controller: Controller; labels: LabelSet; name: string; heading: string } = $props();

  const engine = getEngine();
  const webhid = getWebHid();
  const controllers = getControllers();
  const screen = getScreen();
  const writes = getPadWrites();
  const recorder = getRecorder();
  const recorded = getRecorded();
  const id = $props.id();
  let file = $state<HTMLInputElement>();
  const info = $derived(controller.info);
  const known = $derived(screen.recognise(info));

  const DPAD = /^dpad_/;

  /** Whether this pad's controls are unmapped or only guessed, so Help improve offers Check every
   * control to map them. Standard Gamepad API pads that merely expose extra numbered buttons past
   * the standard 17 (e.g. a DualShock 4 touchpad button) are already mapped. */
  const unmapped = $derived(
    !info.recording &&
      (info.named === 'guess' ||
        (!info.named &&
          (info.hid !== undefined
            ? hasNumbered(info)
            : info.source === 'gamepad' &&
              ((info.buttons.some((b) => NUMBERED_BUTTON.test(b.id)) &&
                info.buttons.every((b) => NUMBERED_BUTTON.test(b.id) || DPAD.test(b.id))) ||
                (info.buttons.length === 0 && info.axes.some((a) => NUMBERED_AXIS.test(a.id)))))))
  );
  const hasCheck = $derived.by(() => {
    void controller.version;
    return controller.check !== undefined;
  });

  let copied = $state(false);
  async function copy(): Promise<void> {
    if (!(await toClipboard(detailsText(controller, controllers, screen, writes)))) return;
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }

  const busText: Record<Bus, () => string> = {
    usb: m.bus_usb,
    bluetooth: m.bus_bluetooth,
    dongle: m.bus_dongle,
    unknown: m.device_connection_unknown
  };

  const sourceName: Record<SourceKind, () => string> = {
    gamepad: m.source_name_gamepad,
    webhid: m.source_name_webhid,
    keyboard: m.source_name_keyboard,
    engine: m.source_name_engine
  };

  const calibrationText: Record<StickCalibration, () => string> = {
    read: m.device_calibration_read,
    unread: m.device_calibration_unread,
    partly: m.device_calibration_partly
  };

  const offered = $derived(webHidOffered(info, controllers, screen));
  const switchable = $derived(writes.support(info, 'full') === 'after_switch');
  const switchText = $derived.by(() => {
    if (writes.switching === info.id) return m.switch_switching();
    return writes.switched(info.id)?.full === false ? m.switch_not_taken() : '';
  });

  function switchToFull(): void {
    if (writes.switching === info.id) return;
    writes.askSwitch(info);
    openDialog('switch', info.id);
  }

  function forget(): void {
    const twin = controllers.linkOf(controller);
    webhid.forget(info.id);
    if (twin) {
      const same = twin.info.id;
      screen.choose(same);
      void tick().then(() => focusHeading(headingId(same)));
    } else {
      focusHeading(CONTROLLERS_HEADING);
    }
  }

  const note = $derived.by(() => {
    if (info.source === 'webhid') return undefined;
    const ids = unreported(info, (known.model ?? known.presenting)?.extras);
    if (ids.length === 0) return undefined;
    const locale = getLocale();
    const controls = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
      ids.map((controlId) => deviceLabel({ id: controlId }, screen.drawn(info)))
    );
    const readable = webHidReadsOn(info, ids);
    const everywhere = decodedBuses(info).every((bus) => readable.includes(bus));
    const buses = new Intl.ListFormat(locale, { type: 'disjunction' }).format(
      readable.filter((bus) => bus !== 'unknown').map((bus) => busText[bus]())
    );
    return { controls, readable: readable.length > 0, everywhere, buses };
  });

  const lights = $derived(
    info.playerLights && lightsText(controller.playerLights, info.playerLights.count, getLocale())
  );
  const colours = $derived.by(() => {
    const stored = info.colours;
    if (!stored) return undefined;
    const hex = (rgb: Rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    const [body, buttons] = [hex(stored.body), hex(stored.buttons)];
    return stored.grips
      ? m.colours_four({ body, buttons, left: hex(stored.grips[0]), right: hex(stored.grips[1]) })
      : m.colours_two({ body, buttons });
  });
  const calibration = $derived(stickCalibration(info.axes));

  const opposite = $derived.by(() => {
    void controller.version;
    const { socd } = controller;
    return {
      known: (['horizontal', 'vertical'] as const).some(
        (pair) => socd.pairs[pair].outcome !== undefined || socd.pairs[pair].together > 0
      ),
      checked: socd.started
    };
  });

  /** Whether this pad is being recorded now, and whether its recording stopped by itself and
   * waits to be saved or discarded in the stage's notice. */
  const recording = $derived(
    recorder.recording?.device === info.id && recorder.recording.stopped === undefined
  );
  const waiting = $derived(recorder.recording?.device === info.id && !recording);
  /** What the status line under Record says while recording or when another pad records. */
  const recordText = $derived(
    recording
      ? m.debug_recording()
      : waiting
        ? m.debug_recording_stopped()
        : recorder.recording
          ? m.debug_recording_other()
          : ''
  );

  /** Stops this pad's recording, and saves it from the click, as a download must be. */
  function stopAndSave(): void {
    recorder.stop();
    saveRecording(recorder);
  }
  const twin = $derived(controllers.twinOf(controller));
  const areaElsewhere = $derived(areaInDialog(controller, controllers));

  /** Asks the engine for a pad's full stream or its thinned one. The box changes at once; the
   * pad's next device line, the engine's answer, sets it again, as does every attach, which puts
   * the pad back on its thinned stream. The engine refuses only a pad that is gone. */
  function askStream(event: Event & { currentTarget: HTMLInputElement }) {
    engine.stream(info.id, event.currentTarget.checked ? 'full' : 'thinned');
  }
</script>

<!-- Its sections, one under another, a line between each two. -->
<div class="sections">
  {#if info.keyboard && !info.recording}
    <KeyboardMode area={!areaElsewhere} />
  {/if}

  <section class="reported">
    <div class="head">
      <h3>{m.device_details()}</h3>
      <button type="button" class="link copy" onclick={copy}>
        {copied ? m.debug_copied() : m.debug_copy()}
      </button>
    </div>
    <dl>
      {#if info.recording !== undefined}
        <dt>{m.device_source()}</dt>
        <dd data-source={info.source}>
          {m.via_recording({ source: sourceName[info.source](), file: info.recording })}
        </dd>
      {:else if !info.keyboard}
        <dt>{m.device_source()}</dt>
        <dd data-source={info.source}>
          <span>{sourceName[info.source]()}</span>
          {#if info.source === 'webhid'}
            <button type="button" class="link" aria-describedby={heading} onclick={forget}
              >{m.source_forget()}</button
            >
          {:else if offered}
            <button
              type="button"
              class="link"
              aria-describedby={heading}
              onclick={() => chooseWebHid({ webhid, screen, controllers }, info)}
              >{m.tile_use_webhid()}</button
            >
          {/if}
        </dd>
      {/if}
      {#if switchable}
        <dd class="under" data-switch>
          <p id="{id}-offer">{m.switch_offer()}</p>
          <button
            type="button"
            aria-describedby="{heading} {id}-offer {id}-switch"
            onclick={switchToFull}
          >
            {m.switch_to_full()}
          </button>
          <span id="{id}-switch" role="status">{switchText}</span>
        </dd>
      {/if}
      {#if note}
        <dd class="under" data-unreported>
          {m.unreported({ controls: note.controls })}
          {#if note.readable && controllers.sources.webhid === 'live'}
            {note.everywhere
              ? m.unreported_webhid()
              : m.unreported_webhid_on({ buses: note.buses })}
          {:else if note.readable}
            {note.everywhere
              ? m.unreported_elsewhere()
              : m.unreported_elsewhere_on({ buses: note.buses })}
          {/if}
        </dd>
      {/if}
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
      <dd data-model={known.model?.id}><code>{known.model?.id ?? '—'}</code></dd>
      <ExtrasReadout {controller} />
      {#if lights}
        <dt>{m.device_player_lights()}</dt>
        <dd data-player-lights>{lights}</dd>
      {/if}
      {#if colours}
        <dt>{m.device_colours()}</dt>
        <dd class="num" data-colours>{colours}</dd>
      {/if}
      {#if calibration}
        <dt>{m.device_calibration()}<Explain explanation={EXPLAINED.calibration} /></dt>
        <dd data-calibration={calibration}>{calibrationText[calibration]()}</dd>
      {/if}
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
    <WhichPad {controller} />
    {#if info.stream && !info.recording}
      <label class="stream">
        <input type="checkbox" checked={info.stream === 'full'} onchange={askStream} />
        {m.details_full_stream()}
      </label>
    {/if}
    {#if info.recording && recorded.details}
      <details class="sent">
        <summary>{m.send_recorded_details()}</summary>
        <pre data-recorded-details>{recorded.details}</pre>
      </details>
    {/if}
  </section>

  {#if !info.recording && (unmapped || hasCheck || controllers.details)}
    <SendDetails {controller} />
  {/if}

  {#if opposite.known}
    <section aria-labelledby="{id}-socd-title" data-socd-results>
      <h3 id="{id}-socd-title">{m.socd_title()}</h3>
      <SocdResults {controller} />
      <p>
        <button type="button" aria-haspopup="dialog" onclick={() => openDialog('socd', info.id)}>
          {opposite.checked ? m.socd_check_again() : m.socd_check()}
        </button>
      </p>
    </section>
  {/if}

  <section>
    <h3>{m.debug_raw()}</h3>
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

  {#if controllers.details || recording || waiting}
    <div class="record" data-record>
      <div class="record-actions">
        {#if !info.recording}
          <!-- One button, Record or Stop and save, so focus stays on it as it turns from one to
               the other. -->
          <button
            type="button"
            aria-describedby={recordText ? `${id}-record` : undefined}
            disabled={!recording && !recorder.canRecord(info.id)}
            onclick={() => (recording ? stopAndSave() : recorder.start(info.id))}
          >
            {recording ? m.recording_stop() : m.debug_record()}
          </button>
        {/if}
        <button type="button" onclick={() => file?.click()}>{m.open_recording()}</button>
        <input
          type="file"
          accept={RECORDING_TYPES}
          hidden
          bind:this={file}
          onchange={() => file && playChosen(file, recorded)}
        />
      </div>
      <p class="record-status" id="{id}-record" role="status">{recordText}</p>
    </div>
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

    .head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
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

    .copy {
      margin-inline-start: 0;
      font-size: 12px;
      font-weight: 600;
    }

    .sent summary {
      cursor: pointer;
      font-size: 13px;
    }

    .sent pre {
      margin: 6px 0 0;
      font-size: 12px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      align-items: baseline;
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

    .under {
      grid-column: 2;
      color: var(--text-muted);
    }

    [data-switch] {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
    }

    [data-switch] p {
      flex-basis: 100%;
      margin: 0;
    }

    .link {
      --cut-control: 0px;
      min-block-size: 0;
      margin-inline-start: 0.6em;
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font-size: inherit;
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .link:hover {
      background: none;
      text-decoration-thickness: 2px;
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

    .record-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .record p,
    [data-socd-results] p {
      margin: 0;
      color: var(--text-muted);
    }

    .record-status:empty {
      position: absolute;
    }
  }
</style>
