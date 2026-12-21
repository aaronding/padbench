<!--
  The check of every control's guide (docs/plan.md, Sending a pad's details), opened from the pad's
  Controller tab. It first says what will happen and what the recording holds, and Start begins
  it; then it asks for one control at a time, the pad's drawing ringing the one to use, with how
  far along it is, Skip for a control that does not respond, Back to undo the latest step, as
  after a wrong press, and Stop; and at its end it says how
  it went, and offers the recording, the pad's details inside it, to share or save, and the details
  to copy. A pad whose controls are only numbered is mapped instead: each stick pushed one way,
  then each control the drawing rings, and at the end this browser names them by the map. So is a
  pad named by a guess, whose guess Start sets aside, so the check asks for every control. Closing
  it ends a check under way, whose recording the Controller tab then offers. In a browser the
  keyboard's test area is here while the check runs, beside its steps, so the keys are pressed where
  they are read, and focus in it goes to the guide's first button when the check ends.
-->
<script lang="ts">
  import { flushSync, tick, untrack } from 'svelte';
  import type { DeviceId } from '$lib/input/contract';
  import { getNamedControls } from '$lib/input/control-map';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { getRecorder } from '$lib/input/recorder.svelte';
  import { sendCheck } from '$lib/input/seen-checks';
  import { DIRECTIONS, type CheckStep } from '$lib/model/pad-check';
  import { m } from '$lib/paraglide/messages.js';
  import {
    backStep,
    planCheck,
    recordingCheck,
    ringOf,
    settleCheck,
    skipStep,
    startCheck,
    stepKey,
    stepName,
    stopCheck,
    viewOf
  } from '../check';
  import { LABEL_MARK } from '../control-glyph';
  import { detailsText, toClipboard } from '../details/copy-details';
  import { listsTouchpad } from '../drawn';
  import { guesses } from '../guesses.svelte';
  import KeyboardArea from '../KeyboardArea.svelte';
  import LabelledMessage from '../LabelledMessage.svelte';
  import LivePad from '../LivePad.svelte';
  import { getPadNames } from '../pad-names.svelte';
  import { getPadWrites } from '../pad-writes.svelte';
  import { saveFile, shareFile, shareable } from '../recording';
  import { getScreen } from '../screen/screen-state.svelte';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device
  }: { open: boolean; onclose: () => void; device: DeviceId | undefined } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const writes = getPadWrites();
  const recorder = getRecorder();
  const names = getPadNames();
  const named = getNamedControls();

  const controller = $derived(controllers.devices.find((c) => c.info.id === device));
  const drawn = $derived(controller && screen.drawn(controller.info));
  /** Whether the pad's record gives it a touchpad's button, which a board's drawing shows. */
  const touchpad = $derived(!!controller && listsTouchpad(screen.recognise(controller.info)));
  const now = $derived.by(() => {
    if (!controller) return undefined;
    void controller.version;
    return viewOf(controller.check);
  });
  /** Whether the pad is named by a guess, which the check sets aside as it starts. */
  const guessed = $derived(controller?.info.named === 'guess');
  /** The check the pad would take now, which the guide describes before Start: a mapping, or
   * none at all where nothing is drawn for it to ask for; for a pad named by a guess, the mapping
   * of the pad as its source declared it. */
  const planned = $derived.by(() => {
    if (!controller || !drawn) return undefined;
    const source = guessed ? named.source(controller.info.id) : undefined;
    return planCheck(controller, drawn, touchpad, source);
  });
  /** Whether Start was pressed since the dialog last opened: before it, the guide says what will
   * happen. */
  let started = $state(false);
  /** The pad checked, kept as the dialog closes, when its history entry, and with it which pad the
   * dialog is about, is already gone. */
  let checked: Controller | undefined;
  const running = $derived(
    started &&
      controller !== undefined &&
      now !== undefined &&
      !now.over &&
      recordingCheck(controller, recorder)
  );
  const over = $derived(started && now?.over === true);
  /** Whether the keyboard is read in this guide's test area: in a browser, not in the app, whose
   * engine reads the keys wherever focus is, and not where it plays from a recording. */
  const keys = $derived(
    controller?.info.source === 'keyboard' && controller.info.recording === undefined
  );
  let area: KeyboardArea | undefined = $state();

  // The test area goes with the steps: focus in it, when the check ends, goes to the first of the
  // buttons the guide then offers, before the area is taken away.
  $effect.pre(() => {
    if (running || !untrack(() => area?.focused())) return;
    const dialog = document.activeElement?.closest('dialog');
    void tick().then(() => dialog?.querySelector<HTMLButtonElement>('.foot button')?.focus());
  });

  function settle(pad: Controller): void {
    settleCheck(pad, recorder, names, {
      declared: named.source(pad.info.id),
      describe: () => detailsText(pad, controllers, screen, writes),
      send: controllers.report ? sendCheck : undefined
    });
  }

  // Closing the dialog ends a check under way, and the next opening starts with the guide again.
  $effect(() => {
    if (open) return;
    untrack(() => {
      if (checked?.check && !checked.check.over) {
        stopCheck(checked);
        settle(checked);
      }
      checked = undefined;
      started = false;
    });
  });

  // The check's end, however it came: every step done or skipped, Stop, or its recording stopped.
  $effect(() => {
    void now;
    void recorder.recording;
    const pad = controller;
    if (!pad) return;
    untrack(() => settle(pad));
  });

  function start(): void {
    if (!controller || !drawn) return;
    const pad = controller;
    // A guess set aside, the pad is declared again with its controls as its source numbered them,
    // before the check is planned from them.
    if (guessed) {
      guesses.setAside(pad.info, true);
      flushSync();
    }
    if (!drawn || !startCheck(pad, recorder, drawn, touchpad)) {
      guesses.setAside(pad.info, false);
      return;
    }
    checked = pad;
    started = true;
    if (keys) void tick().then(() => area?.focus());
  }

  /** A control's step, as LabelledMessage draws it, and whether it is a trigger, pulled rather
   * than pressed. */
  const labelled = (step: CheckStep & { kind: 'control' | 'find' }) =>
    drawn ? [{ id: ringOf(step), text: stepName(step, drawn) }] : [];
  const pulled = (step: CheckStep & { kind: 'control' | 'find' }) =>
    step.kind === 'control'
      ? step.control.kind === 'trigger'
      : step.control === 'left_trigger' || step.control === 'right_trigger';

  /** The words for a stick pushed one way, by its side and the way. */
  const PUSH = {
    left: { right: m.check_push_left_right, down: m.check_push_left_down },
    right: { right: m.check_push_right_right, down: m.check_push_right_down }
  };

  const skippedNames = $derived(
    drawn && now?.skipped.map((step) => stepName(step, drawn)).join(', ')
  );
  const absentNames = $derived(
    drawn && now?.absent.map((step) => stepName(step, drawn)).join(', ')
  );

  /** The recording as the share sheet takes it, where the browser shares files at all. */
  const toShare = $derived(now?.file && shareable(now.file));

  let copied = $state(false);
  async function copy(): Promise<void> {
    if (!controller) return;
    if (!(await toClipboard(detailsText(controller, controllers, screen, writes)))) return;
    copied = true;
    setTimeout(() => (copied = false), 2000);
  }
</script>

<Dialog {open} {onclose} name="check" title={m.check_title()} wide>
  {#if !controller || !drawn}
    <p>{m.check_gone()}</p>
  {:else if !started}
    {#if planned?.steps.length === 0}
      <p class="note" id="check-busy">{m.check_nothing()}</p>
    {:else}
      <p>
        {guessed
          ? m.check_intro_guessed()
          : planned?.mapping
            ? m.check_intro_map()
            : m.check_intro_steps()}
      </p>
      <p>{controllers.report ? m.check_intro_file_sent() : m.check_intro_file()}</p>
    {/if}
    {#if planned?.steps.length && !recorder.canRecord(controller.info.id)}
      <p class="note" id="check-busy">
        {recorder.recording?.device === controller.info.id ? m.check_busy_self() : m.check_busy()}
      </p>
    {/if}
  {:else if running && now?.asked}
    {@const asked = now.asked}
    {@const passed = now.done + now.skipped.length + now.absent.length}
    <div class="progress">
      <p data-progress>
        {m.check_progress({ step: String(passed + 1), total: String(now.total) })}
      </p>
      <div class="bar" aria-hidden="true">
        <span style:inline-size="{(passed / now.total) * 100}%"></span>
      </div>
    </div>
    <div class="drawing">
      <LivePad
        {controller}
        layout={drawn.layout}
        labels={drawn.labels}
        printed={drawn.printed}
        skin={drawn.skin}
        asked={ringOf(asked)}
      />
    </div>
    <p class="asked" role="status" data-asked={stepKey(asked)}>
      {#if asked.kind === 'stick'}
        {(asked.side === 'left' ? m.check_roll_left : m.check_roll_right)()}
        <span class="directions">
          {m.check_directions({ reached: String(now.reached), total: String(DIRECTIONS) })}
        </span>
      {:else if asked.kind === 'push'}
        {PUSH[asked.side][asked.way]()}
      {:else}
        <LabelledMessage
          message={(pulled(asked) ? m.check_pull : m.check_press)({
            control: LABEL_MARK
          })}
          controls={labelled(asked)}
          labels={drawn.labels}
        />
      {/if}
    </p>
    {#if keys}
      <KeyboardArea bind:this={area} />
    {/if}
    <p class="note">{m.check_skip_about()}</p>
  {:else if over && now}
    <p role="status" data-check-over>
      {m.check_over({ done: String(now.done), total: String(now.total) })}
      {#if skippedNames}{m.check_over_skipped({ controls: skippedNames })}{/if}
      {#if absentNames}{m.check_over_absent({ controls: absentNames })}{/if}
    </p>
    {#if now.named}
      <p data-check-named>{m.check_map_named()}</p>
    {/if}
    {#if now.upload === 'sending'}
      <p class="note" data-check-upload="sending">{m.check_uploading()}</p>
    {:else if now.upload === 'sent'}
      <p data-check-upload="sent">{m.check_uploaded()}</p>
    {:else if now.upload === 'failed'}
      <p class="note" data-check-upload="failed">{m.check_upload_failed()}</p>
    {/if}
    {#if now.file}
      <p class:note={!!now.upload}>{now.upload ? m.check_save_optional() : m.check_send()}</p>
    {:else}
      <p class="note">{m.check_saved_elsewhere()}</p>
    {/if}
  {/if}

  {#snippet foot(close)}
    {#if controller && !started}
      {@const can = recorder.canRecord(controller.info.id) && !!planned?.steps.length}
      <button
        type="button"
        class="primary"
        aria-describedby={can ? undefined : 'check-busy'}
        disabled={!can}
        onclick={start}
      >
        {m.check_begin()}
      </button>
      <button type="button" onclick={close}>{m.check_cancel()}</button>
    {:else if controller && running}
      <button type="button" disabled={!now?.canGoBack} onclick={() => backStep(controller)}>
        {m.check_back()}
      </button>
      <button type="button" onclick={() => skipStep(controller)}>{m.check_skip()}</button>
      <button type="button" onclick={() => stopCheck(controller)}>{m.check_stop()}</button>
    {:else if over && now}
      {#if now.upload}
        <button type="button" class="primary" onclick={close}>{m.check_done()}</button>
      {/if}
      {#if now.file}
        {@const file = now.file}
        {#if toShare}
          <button type="button" class:primary={!now.upload} onclick={() => shareFile(toShare)}>
            {m.check_share()}
          </button>
        {/if}
        <button
          type="button"
          class:primary={!now.upload && !toShare}
          onclick={() => saveFile(file)}
        >
          {m.check_save()}
        </button>
      {/if}
      <button type="button" onclick={copy}>{copied ? m.debug_copied() : m.debug_copy()}</button>
      {#if !now.upload}
        <button type="button" onclick={close}>{m.check_done()}</button>
      {/if}
    {:else}
      <button type="button" onclick={close}>{m.check_done()}</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    .note,
    .directions,
    [data-progress] {
      color: var(--text-muted);
    }

    .progress {
      display: grid;
      gap: 6px;
    }

    .bar {
      block-size: 6px;
      border-radius: 3px;
      background: var(--accent-soft);
      overflow: hidden;
    }

    .bar span {
      display: block;
      block-size: 100%;
      background: var(--accent);
      transition: inline-size 0.2s ease-out;
    }

    .drawing {
      inline-size: min(100%, 420px);
      margin-inline: auto;
    }

    .asked {
      font-size: 18px;
      font-weight: 650;
      text-align: center;
      max-inline-size: none;
    }

    .directions {
      display: block;
      font-size: 13px;
      font-weight: 400;
    }

    @media (forced-colors: active) {
      .bar {
        border: 1px solid CanvasText;
      }

      .bar span {
        background: Highlight;
      }
    }
  }
</style>
