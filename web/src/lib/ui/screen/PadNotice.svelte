<!--
  The two notices about the pad shown (docs/plan.md, The stage), which come with the later parts, as
  the pad does, so the first paint waits on neither: a pad whose controls padbench reads but can
  only number, with the button that goes to the guided capture, which names them, or for a pad the
  Gamepad API reads, which gives no raw reports to capture, the one that opens the check of every
  control, its words saying, where the browser does not number the pad as a HID pad, that it does
  not say which is which and Chrome or Edge on Windows or a Mac does; and a layout that may be drawn
  wrong, with the button that goes to the layout picker. Each ends in its X, "Not now".
  Notices.svelte says which notice shows, and frames it.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import type { DeviceInfo } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { numberingOf } from '$lib/input/gamepad';
  import { getRecorder } from '$lib/input/recorder.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import { openDialog } from '../dialogs/dialogs';
  import Icon from '../Icon.svelte';
  import { getScreen, type Notice } from './screen-state.svelte';

  let { notice, controller }: { notice: Notice; controller: Controller } = $props();

  const screen = getScreen();
  const recorder = getRecorder();

  const labelSetName: Record<LabelSet, () => string> = {
    xbox: m.labels_xbox,
    playstation: m.labels_playstation,
    nintendo: m.labels_nintendo
  };

  /** Whether this browser numbers a pad it gives no standard layout as padbench numbers a HID pad,
   * as Chrome and Edge on Windows and macOS do, and Firefox on Windows (input/gamepad.ts,
   * `numberingOf`), so a map for that numbering, its record's or its ids', names it here wherever
   * one does (docs/plan.md, Model matching), and no other browser would say more of it. */
  function numbersAsHid(info: DeviceInfo): boolean {
    return numberingOf(info, navigator.userAgent) === 'hid';
  }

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

{#if notice === 'unnamed' && controller.info.hid !== undefined}
  <p class="message">{m.notice_unnamed()}</p>
  <span class="actions">
    <button type="button" onclick={toCapture}>{m.notice_unnamed_capture()}</button>
  </span>
{:else if notice === 'unnamed'}
  {@const { info } = controller}
  <p class="message">
    {numbersAsHid(info) ? m.notice_unnamed() : m.notice_unnamed_browser()}
  </p>
  <span class="actions">
    <button
      type="button"
      disabled={!recorder.canRecord(info.id)}
      onclick={() => openDialog('check', info.id)}>{m.notice_unnamed_check()}</button
    >
  </span>
{:else}
  <p class="message">
    {m.notice_layout({ labels: labelSetName[screen.drawn(controller.info).labels]() })}
  </p>
  <span class="actions">
    <button type="button" onclick={changeLayout}>{m.notice_layout_change()}</button>
  </span>
{/if}
<button
  type="button"
  class="icon-button not-now"
  aria-label={m.notice_not_now()}
  title={m.notice_not_now()}
  onclick={() => screen.dismiss(notice)}
>
  <Icon name="close" />
</button>
