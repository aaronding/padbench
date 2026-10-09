<!--
  The notices at the foot of the stage (docs/plan.md, The stage), one at a time, the most
  important first:
    - in the app, "Keyboard capture is on", for as long as capture is, with the button that turns
      it off; nothing can hide it. Where the engine refused to start capture, a line says so;
    - a recording being made, with the controller and how long it has run, and Stop and save; or
      one that stopped by itself, because its controller went or it reached its limit, with Save
      and Discard. Nothing can hide it;
    - the recording open, whether it plays, has ended or stopped at a damaged line, with Close
      recording; or a file refused as no recording PadBench can play, until its X dismisses it;
    - how long the browser passed on nothing from a pad shown while the page was hidden, or, in
      WebKit, its window not in front, so what was pressed then is not counted, until its X
      dismisses it;
    - a pad whose controls padbench reads but can only number, as a generic HID pad's are until
      its record, a capture or SDL_GameControllerDB names them, with the button that goes to the
      guided capture, which names them, unless it plays from a recording, which has none;
    - a layout that may be drawn wrong: a pad nobody chose a drawing for, which padbench cannot
      place from its model, its ids, its name or its family, with the button that goes to the
      layout picker;
    - a known issue that says the pad shows here but sends nothing, which no card can say, with a
      link to it in Help (known-issues.ts), which comes with the later parts, as only a pad shows
      one.
  "+n more" says others wait, and its X, named "Not now", hides any but the first, remembered in
  this browser.
  The Windows app's notice joins them once there is an app to get.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { CONTROLLERS_HEADING, focusHeading } from '../headings';
  import { getControllers } from '$lib/input/controllers.svelte';
  import type { Micros } from '$lib/input/contract';
  import { hasNumbered } from '$lib/input/control-map';
  import { getRecorded } from '$lib/input/recorded.svelte';
  import { getRecorder } from '$lib/input/recorder.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { modelName } from '$lib/model/models';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Icon from '../Icon.svelte';
  import { getKeyboardMode } from '../keyboard-mode.svelte';
  import { laterParts } from '../later.svelte';
  import { nameOf } from '../names';
  import { clock, saveRecording } from '../recording';
  import { getScreen, type Notice } from './screen-state.svelte';
  import { intoHelp } from './window';

  const controllers = getControllers();
  const screen = getScreen();
  const mode = getKeyboardMode();
  const recorder = getRecorder();
  const recorded = getRecorded();

  /** The recording being made, and the controller it records, by the name the stage gives it. */
  const recording = $derived(recorder.recording);
  const recordedPad = $derived.by(() => {
    const controller = controllers.devices.find((c) => c.info.id === recording?.device);
    if (!controller) return '';
    const model = screen.recognise(controller.info).model;
    return model ? modelName(model) : nameOf(controller, controllers);
  });
  /** Page time in milliseconds, moved on each second while a recording is made, for how long it
   * has run. */
  let now = $state(0);
  $effect(() => {
    if (!recording || recording.stopped !== undefined) return;
    now = performance.now();
    const timer = setInterval(() => (now = performance.now()), 1000);
    return () => clearInterval(timer);
  });
  const recordedFor = $derived(
    recording
      ? clock(((recording.stopped ?? Math.max(now, recording.started)) - recording.started) * 1000)
      : ''
  );

  /** Stops the recording being made, and saves it from the click, as a download must be. */
  function stopAndSave(): void {
    recorder.stop();
    saveRecording(recorder);
  }

  /** Runs a notice's action that takes the notice away with the button pressed, and moves focus
   * that went with it to the controllers' heading, rather than the page's start. */
  function thenRefocus(action: () => void): () => void {
    return () => {
      action();
      void tick().then(() => {
        if (document.activeElement === document.body) focusHeading(CONTROLLERS_HEADING);
      });
    };
  }

  /** What the notice says of the recording open, or the file refused. */
  const playback = $derived.by(() => {
    const open = recorded.playback;
    if (!open) return '';
    const file = open.name;
    switch (open.state) {
      case 'playing':
        return m.playback_playing({ file });
      case 'ended':
        return m.playback_ended({ file });
      case 'damaged':
        return m.playback_damaged({ file, time: clock(open.atUs) });
      case 'refused':
        return {
          not_recording: m.playback_not_recording,
          newer_format: m.playback_newer_format,
          other_protocol: m.playback_other_protocol
        }[open.refusal]({ file });
    }
  });

  const labelSetName: Record<LabelSet, () => string> = {
    xbox: m.labels_xbox,
    playstation: m.labels_playstation,
    nintendo: m.labels_nintendo
  };

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));

  /** The chosen pad's model, and the known issue that says it shows here but sends nothing. */
  const parts = $derived(laterParts());
  const known = $derived(chosen && screen.recognise(chosen.info));
  const model = $derived(known && parts?.issueModel(known));
  const issue = $derived(chosen && known && parts?.issuesOf(chosen.info, known, 'input')[0]);

  /** The latest time the page was hidden, or out of focus, while the browser stopped reporting a
   * pad shown. */
  const hidden = $derived.by(() => {
    let latest: { from: Micros; to: Micros; cause: 'hidden' | 'unfocused' } | undefined;
    const shown = screen.all ? screen.shownOf(controllers) : chosen ? [chosen] : [];
    for (const controller of shown) {
      const { hidden } = controller;
      if (hidden && (!latest || hidden.to > latest.to)) latest = hidden;
    }
    return latest;
  });

  /** How long, in whole seconds, minutes or hours, in words. */
  function duration(us: Micros): string {
    const seconds = Math.round(us / 1_000_000);
    const minutes = Math.round(seconds / 60);
    const [unit, count] =
      seconds < 60
        ? ['second', seconds]
        : minutes < 60
          ? ['minute', minutes]
          : ['hour', Math.round(minutes / 60)];
    return new Intl.NumberFormat(getLocale(), { style: 'unit', unit, unitDisplay: 'long' }).format(
      count
    );
  }

  type Shown = 'capture' | 'failed' | 'recording' | 'playback' | 'hidden' | Notice;

  const queue = $derived.by(() => {
    const shown: Shown[] = [];
    if (mode.inApp && mode.on) shown.push('capture');
    else if (mode.failed && !mode.on) shown.push('failed');
    if (recording) shown.push('recording');
    if (recorded.playback) shown.push('playback');
    if (hidden) shown.push('hidden');
    if (!chosen || screen.all) return shown;
    const { info } = chosen;
    const decoded = info.buttons.length > 0 || info.axes.length > 0;
    // Only once the models are read, or failed to be, so a pad they place never shows it as the
    // page loads.
    const read = screen.models !== undefined || screen.modelsFailed;
    const unnamed =
      read && info.hid !== undefined && !info.recording && !info.named && hasNumbered(info);
    if (unnamed && !screen.dismissed.includes('unnamed')) shown.push('unnamed');
    // A pad drawn as itself is no guess: a pad that only presents as one says so under its name,
    // with "Which pad is this?".
    const guessed =
      decoded &&
      read &&
      !screen.chose(info) &&
      !screen.recognise(info).layoutFrom &&
      !screen.drawn(info).skin;
    if (guessed && !screen.dismissed.includes('layout')) shown.push('layout');
    if (issue && !screen.dismissed.includes('issue')) shown.push('issue');
    return shown;
  });

  const first = $derived(queue[0]);
  const more = $derived(queue.length - 1);

  /** Goes to the guided capture, at the end of the raw reports in the pad's Raw tab, which it
   * opens. */
  async function toCapture(): Promise<void> {
    screen.open('raw');
    await tick();
    const views = document.querySelectorAll<HTMLDetailsElement>('details.raw-reports');
    const view = [...views].find((details) => details.offsetParent !== null);
    if (!view) return;
    view.open = true;
    // The view builds its tables, and the capture under them, on a frame once it is open.
    for (let frame = 0; frame < 10; frame++) {
      const start = view.querySelector<HTMLButtonElement>('.capture button');
      if (start) return start.focus();
      await new Promise(requestAnimationFrame);
    }
  }

  /** Opens the layout picker, at the stage's head, with the layout it draws now focused. */
  async function changeLayout(): Promise<void> {
    const pickers = document.querySelectorAll<HTMLButtonElement>('[data-layout-picker]');
    const picker = [...pickers].find((button) => button.offsetParent !== null);
    if (!picker) return;
    if (picker.getAttribute('aria-expanded') !== 'true') picker.click();
    await tick();
    const menu = document.getElementById(picker.getAttribute('aria-controls') ?? '');
    menu?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
  }
</script>

{#if first}
  <div
    class="notice cut"
    class:warn={first === 'capture' ||
      first === 'failed' ||
      first === 'recording' ||
      first === 'hidden' ||
      first === 'issue'}
    role="status"
    data-notice={first}
  >
    {#if first === 'capture'}
      <p class="message">{m.keyboard_capture_on()}</p>
      <span class="actions">
        <button type="button" onclick={() => mode.capture({})}>{m.keyboard_capture_stop()}</button>
      </span>
    {:else if first === 'failed'}
      <p class="message">{m.keyboard_capture_failed()}</p>
    {:else if first === 'recording' && recording}
      {#if recording.stopped === undefined}
        <!-- The time moves on each second, which the notice's live region would read out each
             time: screen readers hear the same words without it. -->
        <p class="message">
          <span aria-hidden="true">{m.recording_on({ name: recordedPad, time: recordedFor })}</span>
          <span class="visually-hidden">{m.recording_on_spoken({ name: recordedPad })}</span>
        </p>
        <span class="actions">
          <button type="button" onclick={thenRefocus(stopAndSave)}>{m.recording_stop()}</button>
        </span>
      {:else}
        <p class="message">
          {(recording.ended === 'full' ? m.recording_full : m.recording_gone)({
            time: recordedFor
          })}
        </p>
        <span class="actions">
          <button type="button" onclick={thenRefocus(() => saveRecording(recorder))}>
            {m.recording_save()}
          </button>
          <button type="button" onclick={thenRefocus(() => recorder.discard())}>
            {m.recording_discard()}
          </button>
        </span>
      {/if}
    {:else if first === 'playback' && recorded.playback}
      <p class="message">{playback}</p>
      {#if recorded.playback.state === 'refused'}
        <button
          type="button"
          class="icon-button not-now"
          aria-label={m.notice_dismiss()}
          title={m.notice_dismiss()}
          onclick={thenRefocus(() => recorded.close())}
        >
          <Icon name="close" />
        </button>
      {:else}
        <span class="actions">
          <button type="button" onclick={thenRefocus(() => recorded.close())}>
            {m.playback_close()}
          </button>
        </span>
      {/if}
    {:else if first === 'hidden' && hidden}
      <p class="message">
        {(hidden.cause === 'hidden' ? m.notice_hidden : m.notice_unfocused)({
          time: duration(hidden.to - hidden.from)
        })}
      </p>
      <button
        type="button"
        class="icon-button not-now"
        aria-label={m.notice_dismiss()}
        title={m.notice_dismiss()}
        onclick={() => controllers.dismissHidden()}
      >
        <Icon name="close" />
      </button>
    {:else if first === 'unnamed'}
      <p class="message">{m.notice_unnamed()}</p>
      <span class="actions">
        <button type="button" onclick={toCapture}>{m.notice_unnamed_capture()}</button>
      </span>
      <button
        type="button"
        class="icon-button not-now"
        aria-label={m.notice_not_now()}
        title={m.notice_not_now()}
        onclick={() => screen.dismiss('unnamed')}
      >
        <Icon name="close" />
      </button>
    {:else if first === 'layout' && chosen}
      <p class="message">
        {m.notice_layout({ labels: labelSetName[screen.drawn(chosen.info).labels]() })}
      </p>
      <span class="actions">
        <button type="button" onclick={changeLayout}>{m.notice_layout_change()}</button>
      </span>
      <button
        type="button"
        class="icon-button not-now"
        aria-label={m.notice_not_now()}
        title={m.notice_not_now()}
        onclick={() => screen.dismiss('layout')}
      >
        <Icon name="close" />
      </button>
    {:else if first === 'issue' && issue && model && parts}
      <p class="message" data-issue={issue.id}>{issue.says()}</p>
      <span class="actions">
        <a href={parts.issuesHref(model)} target="_blank" rel="noopener" onclick={intoHelp}
          >{m.issue_help()}</a
        >
      </span>
      <button
        type="button"
        class="icon-button not-now"
        aria-label={m.notice_not_now()}
        title={m.notice_not_now()}
        onclick={() => screen.dismiss('issue')}
      >
        <Icon name="close" />
      </button>
    {/if}
    {#if more > 0}
      <span class="more">{m.notice_more({ count: String(more) })}</span>
    {/if}
  </div>
{/if}

<style>
  @layer components {
    /* Cut corners, drawn behind it (see components.css). Its width is set, so "Not now" sits at
       its far end, away from the action it declines. Its shadow is a box's, clipped at the cut
       corners along the cuts, with room left round its straight edges, as a control's glow is
       (base.css): a drop-shadow filter would follow the cuts itself, but the browser draws a
       filter again whenever anything near it is drawn, as the stick circles under it are while
       their sticks move (docs/plan.md, Performance). */
    .notice {
      --c: 9px;
      --cut-fill: var(--surface-raised);
      --cut-line: var(--border);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 10px;
      inline-size: min(46rem, 94%);
      padding-block: 7px;
      padding-inline: 12px 8px;
      font-size: 13px;
      box-shadow: 0 4px 10px var(--shadow);
      clip-path: polygon(
        calc(var(--c) + 24px) -24px,
        calc(100% + 24px) -24px,
        calc(100% + 24px) calc(100% - var(--c) - 24px),
        calc(100% - var(--c) - 24px) calc(100% + 24px),
        -24px calc(100% + 24px),
        -24px calc(var(--c) + 24px)
      );
    }

    /* Mirrored in a right-to-left page, as its cut corners are. */
    .notice:dir(rtl) {
      clip-path: polygon(
        -24px -24px,
        calc(100% - var(--c) - 24px) -24px,
        calc(100% + 24px) calc(var(--c) + 24px),
        calc(100% + 24px) calc(100% + 24px),
        calc(var(--c) + 24px) calc(100% + 24px),
        -24px calc(100% - var(--c) - 24px)
      );
    }

    /* Forced colours square the corners and drop the shadow, so nothing is clipped. */
    @media (forced-colors: active) {
      .notice,
      .notice:dir(rtl) {
        clip-path: none;
      }
    }

    /* What the player must know is edged in the warning colour and heavier, so it reads without
       colour too. */
    .notice.warn {
      --cut-line: var(--warn);
      --cut-width: 2px;
    }

    @media (forced-colors: active) {
      .notice.warn {
        border-width: 2px;
      }
    }

    /* Its X, at the far end of the message's line, away from the action it declines. */
    .not-now {
      order: -1;
      align-self: start;
      margin-block: -3px;
      margin-inline-start: auto;
    }

    /* The message has its line, which the X ends; the actions come under it. */
    .message {
      order: -2;
      flex: 1 1 calc(100% - 50px);
      margin: 0;
      line-height: 1.35;
    }

    .warn .message {
      font-weight: 600;
    }

    .actions {
      display: flex;
      gap: 6px;
      align-items: center;
    }

    .more {
      font-size: 11px;
      color: var(--text-muted);
      white-space: nowrap;
    }
  }
</style>
