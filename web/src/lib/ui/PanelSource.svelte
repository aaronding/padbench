<!--
  What a panel of the PlayStation stage says where nothing here can set what it sets yet
  (docs/plan.md, The stage): through the Gamepad API, that WebHID can, with the button that chooses
  WebHID on the pad, or where the browser has no WebHID, that setting it takes WebHID in Chrome or
  Edge; and through a source that will write it, that it comes later. The panel keeps its place,
  so the stage keeps its shape when it can.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { DeviceInfo } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from './Icon.svelte';
  import { chooseWebHid, hasWebHid, webHidOffered } from './pad-source';
  import { getScreen } from './screen/screen-state.svelte';

  let { info, sets }: { info: DeviceInfo; sets: 'light' | 'triggers' } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const webhid = getWebHid();

  /** Whether the browser has WebHID, known once the page runs. */
  let hid = $state(true);
  onMount(() => {
    hid = hasWebHid();
  });

  const TEXT = {
    light: { webhid: m.light_webhid, browser: m.light_browser, later: m.light_later },
    triggers: { webhid: m.triggers_webhid, browser: m.triggers_browser, later: m.triggers_later }
  } as const;

  /** Through the Gamepad API, WebHID where it could read the pad, or where the browser has none,
   * where it runs; through any other source, later. */
  const reach = $derived(
    info.source !== 'gamepad'
      ? 'later'
      : webHidOffered(info, controllers)
        ? 'webhid'
        : hid
          ? 'later'
          : 'browser'
  );
</script>

<p class="source-note" data-panel-source={reach}>{TEXT[sets][reach]()}</p>
{#if reach === 'webhid'}
  <button
    type="button"
    class="use-webhid"
    onclick={() => chooseWebHid({ webhid, screen, controllers }, info)}
  >
    <Icon name="hid" />{m.tile_use_webhid()}
  </button>
{/if}

<style>
  @layer components {
    .source-note {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
      text-wrap: pretty;
    }

    .use-webhid {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      justify-self: start;
      min-block-size: 30px;
      padding-inline: 10px;
      font-size: 12px;
    }

    .use-webhid :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
      color: var(--accent-text);
    }
  }
</style>
