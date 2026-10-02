<!--
  "Gamepad API | WebHID", first in the chosen pad's tools (docs/plan.md, Pad tools, and WebHID:
  opt-in, pad by pad): the source the pad is read through, remembered per device key. WebHID on a
  pad not yet approved opens the browser's picker from that click, for its model alone; on a pad
  whose ids another pad shares, it asks for a press on this one, said in words beside it, which
  links its two readings. Where the browser has no WebHID, WebHID opens a dialog that says what it
  measures and where it runs. The segments keep their words at every width, since they name the
  sources the Sources dialog explains.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { DeviceInfo } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { openDialog } from '../dialogs/dialogs';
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

  // The picker opens only from a click, so it is asked for before anything else.
  function webhid(): void {
    if (info.source === 'webhid') return;
    if (hid) chooseWebHid(ways, info);
    else openDialog('webhid');
  }

  function gamepad(): void {
    if (info.source !== 'gamepad') chooseGamepad(ways, info);
  }
</script>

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
<!-- Said aloud as it changes, and shown, since a tooltip shows on neither a tap nor a key
     press. -->
<span class="press" id="{id}-press" role="status">{linking ? m.pad_source_press() : ''}</span>

<style>
  @layer components {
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
      color: var(--accent-text);
    }

    /* A press on this pad links its readings: said in words beside the segments, until it does. */
    .press {
      flex: 0 1 auto;
      min-inline-size: 0;
      max-inline-size: 16rem;
      font-size: 12px;
      color: var(--accent-text);
    }

    .press:empty {
      display: none;
    }
  }
</style>
