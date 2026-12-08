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
    - a pad padbench names but cannot read, as a DualShock 3, which sends nothing until it is
      asked to: that it is not supported, and why, until the pad changes, alone of the notices
      about it;
    - a pad whose buttons padbench reads but can only number, as a generic HID pad's are until
      its record, a capture or SDL_GameControllerDB names them, or one the Gamepad API reads with
      only numbered buttons, which the browser gives no standard layout and no map names, unless it
      plays from a recording, which has none: saying, where the browser does not number the pad as
      a HID pad, that it does not say which is which and Chrome or Edge on Windows or a Mac does;
      with the button that opens the four presses that guess them, where the pad is read through
      its descriptor or the browser numbers its buttons as a HID pad's, and otherwise the one that
      opens the check of every control, which names them;
    - a pad whose buttons a guess names from those presses, saying some may be wrong, with the
      button that opens the check of every control;
    - a layout that may be drawn wrong: a pad nobody chose a drawing for, which padbench cannot
      place from its model, its ids, its name or its family, with the button that goes to the
      layout picker;
    - a device the browser lists as a gamepad that padbench set aside as no controller, as a
      headset, a microphone or their dongle, listed for its volume and mute keys: by its name,
      that it does not appear to be a controller and is not shown, the last the browser
      lists where there are several, on the landing alone: beside a controller nobody wonders why
      nothing shows.
  The four before it, about the pad shown, are PadNotice.svelte's, which comes with the later parts,
  as the pad does, and so does what decides which of them are due (pad-notices.ts), and the last is
  OtherNotice.svelte's, which comes with them too, with what names the device (others.svelte.ts),
  so the first paint waits on none of them; they show once those are in.
  "+n more" says others wait, and its X, named "Not now", hides any but the first, remembered in
  this browser.
  The Windows app's notice joins them once there is an app to get.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { CONTROLLERS_HEADING, focusHeading } from '../headings';
  import { getControllers } from '$lib/input/controllers.svelte';
  import type { Micros } from '$lib/input/contract';
  import { getRecorded } from '$lib/input/recorded.svelte';
  import { getRecorder } from '$lib/input/recorder.svelte';
  import { modelName } from '$lib/model/models';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Icon from '../Icon.svelte';
  import { laterParts } from '../later.svelte';
  import { getKeyboardMode } from '../keyboard-mode.svelte';
  import { nameOf } from '../names';
  import { clock, saveRecording } from '../recording';
  import { getScreen, type Notice } from './screen-state.svelte';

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

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
  const parts = $derived(laterParts());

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
    // The four about the pad shown come with the later parts, as the pad does, and that of a
    // device set aside as no controller, and so does what decides them (pad-notices.ts).
    if (parts)
      shown.push(...parts.laterNotices(screen, controllers, screen.all ? undefined : chosen));
    return shown;
  });

  const first = $derived(queue[0]);
  const more = $derived(queue.length - 1);
</script>

{#if first}
  <div
    class="notice cut"
    class:warn={first === 'capture' ||
      first === 'failed' ||
      first === 'recording' ||
      first === 'hidden'}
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
    {:else if first === 'other' && parts}
      <parts.OtherNotice />
    {:else if chosen && parts}
      <parts.PadNotice notice={first as Notice} controller={chosen} />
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

    /* Its X, at the far end of the message's line, away from the action it declines. Each notice's
       parts are styled here, PadNotice.svelte's too. */
    .notice :global(.not-now) {
      order: -1;
      align-self: start;
      margin-block: -3px;
      margin-inline-start: auto;
    }

    /* The message has its line, which the X ends; the actions come under it. */
    .notice :global(.message) {
      order: -2;
      flex: 1 1 calc(100% - 50px);
      margin: 0;
      line-height: 1.35;
    }

    .warn :global(.message) {
      font-weight: 600;
    }

    .notice :global(.actions) {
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
