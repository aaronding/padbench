<!--
  "Gamepad API | WebHID", first in the chosen pad's tools (docs/plan.md, Pad tools, and WebHID:
  opt-in, pad by pad): the source the pad is read through, kept for the pad this visit and
  remembered per device key as the source a pad of its model starts in. WebHID on a pad not yet
  approved opens the browser's picker from that click, for its model alone; on a pad whose ids
  another pad shares, it asks for a press on this one, said in words beside it, which links its two
  readings, and once asked, it opens the picker again, which may have approved the other pad;
  Gamepad API, while it asks, ends the request.
  Where the browser has no WebHID, WebHID opens a dialog that says what it measures and where it
  runs. The segments keep their words at every width, since they name the sources the Sources
  dialog explains. Their "?" says what the source chosen can measure of the pad, chosen by the
  contract's values, never by the source: what its report rate counts, then whether every press
  arrives.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { DeviceInfo } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { sourceExplained } from '$lib/help/explain';
  import { m } from '$lib/paraglide/messages.js';
  import { openDialog } from '../dialogs/dialogs';
  import Explain from '../Explain.svelte';
  import Icon from '../Icon.svelte';
  import { chooseGamepad, chooseWebHid, hasWebHid } from '../pad-source';
  import { getScreen } from './screen-state.svelte';

  let { info }: { info: DeviceInfo } = $props();

  const screen = getScreen();
  const controllers = getControllers();
  const ways = { webhid: getWebHid(), screen, controllers };
  const id = $props.id();

  /** Whether the browser has WebHID, known once the page runs. */
  let hid = $state(true);
  onMount(() => {
    hid = hasWebHid();
  });

  /** Whether this pad waits for a press to link its two readings. */
  const linking = $derived(screen.linking === info.id);
  /** Whether another pad in use shares its ids, which the request names; otherwise the only
   * other reading is one the player never sees, as the Bluetooth device Windows keeps for a pad
   * on its cable. */
  const others = $derived.by(() => {
    const controller = controllers.devices.find((c) => c.info.id === info.id);
    return controller !== undefined && controllers.matchesOthersInUse(controller);
  });

  // The picker opens only from a click, so it is asked for before anything else.
  function webhid(): void {
    if (info.source === 'webhid') return;
    if (hid) chooseWebHid(ways, info);
    else openDialog('webhid');
  }

  // A pad asked for a press shows through the Gamepad API already, and choosing it there ends
  // the request.
  function gamepad(): void {
    if (info.source !== 'gamepad' || linking) chooseGamepad(ways, info);
  }
</script>

<div class="choice">
  <div
    class="segments source"
    role="group"
    aria-label={m.pad_source_label()}
    aria-describedby={linking ? `${id}-press` : undefined}
  >
    <button
      type="button"
      aria-pressed={info.source === 'gamepad'}
      title={m.pad_source_gamepad_title()}
      onclick={gamepad}
    >
      <span class="bold-width" data-text={m.pad_source_gamepad()}>{m.pad_source_gamepad()}</span>
    </button>
    <button
      type="button"
      aria-pressed={info.source === 'webhid'}
      aria-haspopup={hid ? undefined : 'dialog'}
      title={m.pad_source_webhid_title()}
      onclick={webhid}
    >
      <Icon name="hid" />
      <span class="bold-width" data-text={m.pad_source_webhid()}>{m.pad_source_webhid()}</span>
    </button>
  </div>
  <Explain explanation={sourceExplained(info.capabilities)} />
</div>
<!-- Said aloud as it changes, and shown, since a tooltip shows on neither a tap nor a key
     press. -->
<span class="press" id="{id}-press" role="status"
  >{linking ? (others ? m.pad_source_press() : m.pad_source_press_alone()) : ''}</span
>

<style>
  @layer components {
    /* The segments and their "?", together, the room around its mark standing for a gap. */
    .choice {
      display: inline-flex;
      flex: none;
      align-items: center;
    }

    .source {
      flex: none;
    }

    .source > button {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-block-size: 32px;
      white-space: nowrap;
    }

    .source :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
      color: var(--extra-text);
    }

    /* WebHID chosen is boxed in the violet that marks what it adds, rather than the accent. */
    .source > button:last-child[aria-pressed='true'] {
      border-color: var(--extra);
      background: var(--extra-soft);
    }

    /* A press on this pad links its readings: said in words beside the segments, until it does. */
    .press {
      flex: 0 1 auto;
      min-inline-size: 0;
      max-inline-size: 16rem;
      font-size: 12px;
      color: var(--accent-text);
    }

    /* Empty, it takes no room, yet stays a live region screen readers know, so they hear what it
       says once it speaks. */
    .press:empty {
      position: absolute;
    }
  }
</style>
