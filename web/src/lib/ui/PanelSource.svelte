<!--
  What a panel of the stage says where the source reading the pad cannot set what it sets
  (docs/plan.md, The stage): that PadBench can't, there, and where WebHID can read the pad on the
  website, a one-click Use WebHID button right beside the note.
-->
<script lang="ts">
  import type { DeviceInfo } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import { chooseWebHid, webHidOffered } from './pad-source';
  import { getScreen } from './screen/screen-state.svelte';

  let { sets, info }: { sets: 'light' | 'triggers' | 'motors'; info?: DeviceInfo } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const webhid = getWebHid();

  const offered = $derived(info !== undefined && webHidOffered(info, controllers, screen));

  const TEXT = {
    light: m.light_later,
    triggers: m.triggers_later,
    motors: m.motors_later
  } as const;
</script>

<div class="source-box" data-panel-source={offered ? 'webhid' : 'later'}>
  <p class="source-note">{TEXT[sets]()}</p>
  {#if offered && info}
    <button
      type="button"
      class="use-webhid"
      onclick={() => chooseWebHid({ webhid, screen, controllers }, info)}
    >
      {m.tile_use_webhid()}
    </button>
  {/if}
</div>

<style>
  @layer components {
    .source-box {
      display: grid;
      justify-items: start;
      gap: 8px;
    }

    .source-note {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
      text-wrap: pretty;
    }

    .use-webhid {
      min-block-size: 30px;
      padding-inline: 10px;
      border-color: var(--extra-line);
      background: var(--extra-soft);
      color: var(--extra-text);
      font-size: 12.5px;
      font-weight: 600;
    }

    .use-webhid:hover {
      background: color-mix(in oklab, var(--extra-soft), var(--extra) 18%);
    }
  }
</style>
