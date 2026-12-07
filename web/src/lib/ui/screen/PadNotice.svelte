<!--
  The four notices about the pad shown (docs/plan.md, The stage), which come with the later parts,
  as the pad does, so the first paint waits on none of them: a pad padbench names but cannot read,
  as a DualShock 3, saying it is not supported, and why; a pad whose controls padbench reads
  but can only number, its words saying, where the browser does not number the pad as a HID pad,
  that it does not say which is which and Chrome or Edge on Windows or a Mac does, with the button
  that opens the four presses that guess its buttons, where the pad is read through its descriptor
  or the browser numbers its buttons as a HID pad's (guesses.svelte.ts), and otherwise the one that
  opens the check of every control; a pad whose buttons a guess names, with the button that opens
  the check of every control, which names each from what is pressed; and a layout that may be drawn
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
  import { guesses } from '../guesses.svelte';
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

{#if notice === 'unread'}
  <p class="message">{m.notice_unread_dualshock_3()}</p>
{:else if notice === 'unnamed' && guesses.guessable(controller.info)}
  {@const { info } = controller}
  <p class="message">
    {info.hid !== undefined || numbersAsHid(info) ? m.notice_unnamed() : m.notice_unnamed_browser()}
  </p>
  <span class="actions">
    <button type="button" onclick={() => openDialog('guess', info.id)}>
      {m.notice_unnamed_guess()}
    </button>
  </span>
{:else if notice === 'guessed'}
  {@const { info } = controller}
  <p class="message">{m.notice_guessed()}</p>
  <span class="actions">
    <button
      type="button"
      disabled={!recorder.canRecord(info.id)}
      onclick={() => openDialog('check', info.id)}>{m.check_start()}</button
    >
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
