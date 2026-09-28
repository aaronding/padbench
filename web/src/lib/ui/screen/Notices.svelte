<!--
  The notices at the foot of the stage (docs/plan.md, The stage), one at a time, the most
  important first:
    - in the app, "Keyboard capture is on", for as long as capture is, with the button that turns
      it off; nothing can hide it. Where the engine refused to start capture, a line says so;
    - a layout that may be drawn wrong: a pad nobody chose a drawing for, from a vendor whose pads
      padbench cannot tell apart yet, with the button that goes to the layout picker;
    - advanced mode, for a pad WebHID can read in this browser.
  "+n more" says others wait, and its X, named "Not now", hides any but the first, remembered in
  this browser.
  The Windows app's notice joins them once there is an app to get.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import { advancedOffered, readInAdvancedMode } from '../advanced';
  import Icon from '../Icon.svelte';
  import { getKeyboardMode } from '../keyboard-mode.svelte';
  import { getScreen, type Notice } from './screen-state.svelte';

  const controllers = getControllers();
  const screen = getScreen();
  const mode = getKeyboardMode();
  const webhid = getWebHid();

  /** Vendors whose pads the vendor's label set draws right, until models are matched: Sony,
   * Nintendo and Microsoft. Any other pad's drawing is a guess. */
  const KNOWN_VENDORS = new Set([0x054c, 0x057e, 0x045e]);

  const labelSetName: Record<LabelSet, () => string> = {
    xbox: m.labels_xbox,
    playstation: m.labels_playstation,
    nintendo: m.labels_nintendo
  };

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));

  type Shown = 'capture' | 'failed' | Notice;

  const queue = $derived.by(() => {
    const shown: Shown[] = [];
    if (mode.inApp && mode.on) shown.push('capture');
    else if (mode.failed && !mode.on) shown.push('failed');
    if (!chosen || screen.all) return shown;
    const { info } = chosen;
    const decoded = info.buttons.length > 0 || info.axes.length > 0;
    const guessed =
      decoded &&
      !screen.chose(info) &&
      (info.vendor === undefined || !KNOWN_VENDORS.has(info.vendor));
    if (guessed && !screen.dismissed.includes('layout')) shown.push('layout');
    if (advancedOffered(info, controllers) && !screen.dismissed.includes('advanced')) {
      shown.push('advanced');
    }
    return shown;
  });

  const first = $derived(queue[0]);
  const more = $derived(queue.length - 1);

  /** Goes to the layout picker: in the toolbar, or on a phone in the details. */
  async function changeLayout(): Promise<void> {
    if (matchMedia('(max-width: 44.99em)').matches) screen.open('device');
    await tick();
    const pickers = document.querySelectorAll<HTMLSelectElement>('select[data-layout-picker]');
    [...pickers].find((picker) => picker.offsetParent !== null)?.focus();
  }
</script>

{#if first}
  <div
    class="notice cut"
    class:promo={first === 'advanced'}
    class:warn={first === 'capture' || first === 'failed'}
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
    {:else if first === 'advanced' && chosen}
      <p class="message">
        <strong>{m.notice_advanced_title()}</strong>
        {m.notice_advanced()}
      </p>
      <span class="actions">
        <button
          type="button"
          class="primary"
          onclick={() => readInAdvancedMode(webhid, chosen.info)}
        >
          {m.notice_advanced_use()}
        </button>
      </span>
      <button
        type="button"
        class="icon-button not-now"
        aria-label={m.notice_not_now()}
        title={m.notice_not_now()}
        onclick={() => screen.dismiss('advanced')}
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
       its far end, away from the action it declines. */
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
      filter: drop-shadow(0 4px 10px var(--shadow));
    }

    /* A suggestion is edged in the accent; what the player must know, in the warning colour and
       heavier, so it reads without colour too. */
    .notice.promo {
      --cut-line: var(--accent);
    }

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

    .primary {
      border-color: var(--accent);
      background: var(--accent-fill);
      color: var(--on-accent);
      font-weight: 600;
    }

    .primary:hover {
      background: color-mix(in oklab, var(--accent-fill), var(--accent) 25%);
    }

    .more {
      font-size: 11px;
      color: var(--text-muted);
      white-space: nowrap;
    }
  }
</style>
