<!--
  The guided capture, on the raw report view: one step at a time, it asks the person holding the
  pad to hold one control, and records it by itself. It first records the pad at rest; then, for
  each step, it waits for a report that differs from rest in a control's bits (see
  input/hid/capture.ts), records while the difference lasts a second, and moves on once the pad
  is back at rest. The labels come from the person, not from a decoder: the capture notices only
  that something is held, never what. Record now takes a second of reports by hand, for a pad or
  a control it does not notice, and refuses one that did not change from rest. At the end the
  capture is saved as a file on the device, for shared/fixtures/hid/; nothing is sent. A finished
  capture of a pad whose controls are only numbered, as a generic pad's are, also names them in
  this browser from its labels, until the pad's record names them for everyone.

  A pad that reports only when something changes sends nothing while a control is held still, so
  a hold is timed rather than counted in reports, and a recording that hears none takes the latest
  report of each id instead.
-->
<script lang="ts">
  import type { AxisInfo, DeviceInfo, RawReport } from '$lib/input/contract';
  import { getNamedControls, wholeSticks } from '$lib/input/control-map';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { captureReportOf, sendCheck } from '$lib/input/seen-checks';
  import {
    captureFile,
    captureFileName,
    captureSteps,
    changedFromRest,
    controlBits,
    controlsFrom,
    RECORD_MS,
    restTest,
    settledReports,
    sample,
    type CaptureStep
  } from '$lib/input/hid/capture';
  import { deviceLabel } from '$lib/model/labels';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { onDestroy, tick } from 'svelte';
  import { getPadNames } from './pad-names.svelte';
  import { getScreen } from './screen/screen-state.svelte';

  let { controller }: { controller: Controller } = $props();

  const screen = getScreen();
  const names = getPadNames();
  const namedControls = getNamedControls();
  // On padbench.com, for now, any map a capture makes goes there (input/seen-checks.ts).
  const { report } = getControllers();

  const count = new Intl.NumberFormat(getLocale());

  /** The pad as it was when the capture started, and its steps; none before it starts. */
  let capture: { info: DeviceInfo; steps: CaptureStep[] } | undefined = $state.raw();
  let index = $state(0);
  /**
   * `resting`: recording the pad at rest. `waiting`: for a control to be held. `holding`: one is,
   * and it records until it has been held for a second. `release`: a step was taken, and the next
   * waits for the pad to be back at rest. `recording`: Record now, by hand. `unchanged` and
   * `no_reports`: Record now heard nothing held, or nothing at all.
   */
  let phase:
    'resting' | 'waiting' | 'holding' | 'release' | 'recording' | 'unchanged' | 'no_reports' =
    $state('waiting');
  /** Each step's kept reports, by its index; a skipped step has none. */
  let recorded: (RawReport[] | undefined)[] = $state.raw([]);
  /** Whether the finished capture named the pad's numbered controls in this browser. */
  let named = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The reports of the recording in progress. Not reactive. */
  let heard: RawReport[] = [];
  /** Whether a report shows something held, once the pad at rest is recorded. Not reactive. */
  let isHeld: ((report: RawReport) => boolean) | undefined;

  let startButton: HTMLButtonElement | undefined = $state();
  let recordButton: HTMLButtonElement | undefined = $state();
  let saveButton: HTMLButtonElement | undefined = $state();

  const step = $derived(capture?.steps[index]);

  const HOLD: Record<string, (inputs: { label: string }) => string> = {
    south: m.capture_hold_south,
    east: m.capture_hold_east,
    west: m.capture_hold_west,
    north: m.capture_hold_north,
    left_shoulder: m.capture_hold_left_shoulder,
    right_shoulder: m.capture_hold_right_shoulder,
    left_trigger_max: m.capture_pull_left_trigger,
    right_trigger_max: m.capture_pull_right_trigger,
    left_stick: m.capture_hold_left_stick,
    right_stick: m.capture_hold_right_stick,
    back: m.capture_hold_back,
    start: m.capture_hold_start,
    guide: m.capture_hold_guide
  };
  const PLAIN: Record<string, () => string> = {
    rest: m.capture_rest,
    dpad_up: m.capture_hold_dpad_up,
    dpad_right: m.capture_hold_dpad_right,
    dpad_down: m.capture_hold_dpad_down,
    dpad_left: m.capture_hold_dpad_left,
    lefty_min: m.capture_push_left_up,
    leftx_max: m.capture_push_left_right,
    lefty_max: m.capture_push_left_down,
    leftx_min: m.capture_push_left_left,
    righty_min: m.capture_push_right_up,
    rightx_max: m.capture_push_right_right,
    righty_max: m.capture_push_right_down,
    rightx_min: m.capture_push_right_left,
    touchpad: m.capture_hold_touchpad
  };

  /** What a step asks, with the control's label as the pad prints it. */
  function prompt(info: DeviceInfo, step: CaptureStep): string {
    const plain = PLAIN[step.key];
    if (plain) return plain();
    const [axisId] = Object.keys(step.axes) as AxisInfo['id'][];
    const control = axisId
      ? (info.axes.find((axis) => axis.id === axisId) ?? {
          id: axisId,
          raw: axisId,
          min: 0,
          max: 255,
          center: 0,
          inverted: false
        })
      : { id: step.buttons[0] };
    // As the pad is drawn, so the capture names each control as the drawing does.
    const label = deviceLabel(control, screen.drawn(info));
    return (HOLD[step.key] ?? m.capture_hold_other)({ label });
  }

  function stopTimer(): void {
    clearTimeout(timer);
    timer = undefined;
  }

  function stopListening(): void {
    stopTimer();
    controller.recorder = undefined;
  }

  onDestroy(stopListening);

  /** Every report while the capture runs: kept while recording, and watched for holds. */
  function hear(report: RawReport): void {
    if (phase === 'resting' || phase === 'holding' || phase === 'recording') heard.push(report);
    if (!isHeld || index === 0) return;
    const held = isHeld(report);
    if (phase === 'release' && !held) {
      phase = 'waiting';
    } else if ((phase === 'waiting' || phase === 'unchanged' || phase === 'no_reports') && held) {
      phase = 'holding';
      heard = [report];
      timer = setTimeout(() => {
        timer = undefined;
        next(sample(settledReports(heard)), 'release');
      }, RECORD_MS);
    } else if (phase === 'holding' && !held) {
      // Let go too soon: the step waits for a hold again.
      stopTimer();
      phase = 'waiting';
    }
  }

  /** After a skip or a step back: whether to wait for the pad to be let go first, so a control
   * still held is not taken for the next step's. */
  function settled(): 'waiting' | 'release' {
    const latest = [...controller.reports.values()];
    return isHeld && latest.some(isHeld) ? 'release' : 'waiting';
  }

  /** The reports heard, or, from a pad that sent none, the latest of each id. */
  function taken(): RawReport[] {
    return heard.length > 0 ? heard : [...controller.reports.values()];
  }

  async function start(): Promise<void> {
    const known = screen.recognise(controller.info);
    const listed = (known.model ?? known.presenting)?.extras;
    capture = { info: controller.info, steps: captureSteps(controller.info, listed) };
    recorded = [];
    named = false;
    controller.recorder = hear;
    await tick();
    recordButton?.focus();
    recordRest();
  }

  /** Records the first step, the pad at rest, which the others are told from. */
  function recordRest(): void {
    stopTimer();
    index = 0;
    isHeld = undefined;
    phase = 'resting';
    heard = [];
    timer = setTimeout(() => {
      timer = undefined;
      const reports = taken();
      if (reports.length === 0) {
        phase = 'no_reports';
        return;
      }
      isHeld = restTest(reports, capture && controlBits(capture.info));
      next(sample(reports), 'waiting');
    }, RECORD_MS);
  }

  /** Record now: a second of reports, by hand. */
  function record(): void {
    if (!capture || phase === 'recording') return;
    if (index === 0) {
      recordRest();
      return;
    }
    stopTimer();
    phase = 'recording';
    heard = [];
    timer = setTimeout(() => {
      timer = undefined;
      const reports = taken();
      if (reports.length === 0) {
        phase = 'no_reports';
        return;
      }
      if (!changedFromRest(recorded[0] ?? [], reports, controlBits(capture!.info))) {
        phase = 'unchanged';
        return;
      }
      next(sample(settledReports(reports)), 'release');
    }, RECORD_MS);
  }

  async function next(
    reports: RawReport[] | undefined,
    then: 'waiting' | 'release'
  ): Promise<void> {
    stopTimer();
    const kept = [...recorded];
    kept[index] = reports;
    recorded = kept;
    index += 1;
    phase = then;
    if (capture && index >= capture.steps.length) {
      nameControls(capture.info);
      await tick();
      saveButton?.focus();
    }
  }

  /** The steps recorded, with their reports; the skipped ones left out. */
  function stepsRecorded(steps: readonly CaptureStep[]) {
    return steps.flatMap((step, i) => {
      const reports = recorded[i];
      return reports ? [{ step, reports }] : [];
    });
  }

  /** Names the numbered controls of the pad captured, from its labels, in this browser; it says so
   * where nothing comes before the capture's map, such as the pad's record. */
  function nameControls(info: DeviceInfo): void {
    const found = controlsFrom(info, stepsRecorded(capture!.steps));
    const map = found && wholeSticks(found);
    if (!map) return;
    names.teach(info, map);
    named = names.resolve(screen, info)?.from === 'capture';
    if (report) {
      const sent = captureReportOf(info, map, { declared: namedControls.source(info.id) });
      if (sent) void sendCheck(sent);
    }
  }

  function back(): void {
    if (index <= 1) {
      recordRest();
      return;
    }
    stopTimer();
    index -= 1;
    phase = settled();
  }

  async function stop(): Promise<void> {
    stopListening();
    capture = undefined;
    await tick();
    startButton?.focus();
  }

  function save(): void {
    if (!capture) return;
    const now = new Date();
    const { info } = capture;
    // A generic pad's descriptor says nothing of how it is connected; its record may.
    const bus = info.bus === 'unknown' ? (screen.recognise(info).bus ?? info.bus) : info.bus;
    const file = captureFile(info, stepsRecorded(capture.steps), now, bus);
    const blob = new Blob([`${JSON.stringify(file, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = captureFileName(info, now, bus);
    link.click();
    // The download has taken what it needs once the click is handled.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
</script>

<section class="capture">
  <p>{report ? m.capture_intro_sent() : m.capture_intro()}</p>
  {#if !capture}
    <button type="button" onclick={start} bind:this={startButton}>{m.capture_start()}</button>
  {:else if step}
    <p>{m.capture_how()}</p>
    <p class="progress">
      {m.capture_progress({
        step: count.format(index + 1),
        total: count.format(capture.steps.length)
      })}
    </p>
    <p class="prompt" aria-live="polite" data-step={step.key}>
      {prompt(capture.info, step)}
      {#if phase === 'resting'}
        <span class="status">{m.capture_resting()}</span>
      {:else if phase === 'holding' || phase === 'recording'}
        <span class="status">{m.capture_recording()}</span>
      {:else if phase === 'release'}
        <span class="status">{m.capture_let_go()}</span>
      {:else if phase === 'unchanged'}
        <span class="status">{m.capture_unchanged()}</span>
      {:else if phase === 'no_reports'}
        <span class="status">{m.capture_no_reports()}</span>
      {/if}
    </p>
    <div class="actions">
      <button
        type="button"
        onclick={record}
        aria-disabled={phase === 'recording'}
        bind:this={recordButton}
      >
        {m.capture_record()}
      </button>
      {#if index > 0}
        <button
          type="button"
          onclick={() => next(undefined, settled())}
          disabled={phase === 'recording'}
        >
          {m.capture_skip()}
        </button>
        <button type="button" onclick={back} disabled={phase === 'recording'}>
          {m.capture_back()}
        </button>
      {/if}
      <button type="button" onclick={stop}>{m.capture_stop()}</button>
    </div>
  {:else}
    <p aria-live="polite">
      {m.capture_done()}
      {#if named}{m.capture_named()}{/if}
    </p>
    <div class="actions">
      <button type="button" onclick={save} bind:this={saveButton}>{m.capture_save()}</button>
      <button type="button" onclick={start}>{m.capture_again()}</button>
      <button type="button" onclick={back}>{m.capture_back()}</button>
    </div>
  {/if}
</section>

<style>
  @layer components {
    .capture {
      margin-block-start: 1rem;
    }

    .capture p {
      margin-block: 0.5rem 0;
    }

    .prompt {
      font-weight: bold;
    }

    .status {
      display: block;
      font-weight: normal;
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-block-start: 0.5rem;
    }
  }
</style>
