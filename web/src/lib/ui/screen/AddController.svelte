<!--
  "+", after the controller tabs (docs/plan.md, Top bar, and WebHID: opt-in, pad by pad): adds a
  controller the Gamepad API does not list, through the browser's picker for any controller,
  opened straight from the click. Only where the browser has WebHID and it reads; each pad's own
  source is chosen in its pad tools. Before any pad, as on the website's landing, it says what it
  does, "+ Add a controller", since a first visit has no other way to learn it; once a pad shows,
  it is "+" alone. The top bar leaves it out in the app, whose engine reads HID itself.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getWebHid } from '$lib/input/webhid';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { hasWebHid, pickInWebHid } from '../pad-source';

  let { labelled = false }: { labelled?: boolean } = $props();

  const controllers = getControllers();
  const webhid = getWebHid();

  /** Whether the browser has WebHID, known once the page runs. */
  let hid = $state(false);
  onMount(() => {
    hid = hasWebHid();
  });
</script>

{#if hid && controllers.sources.webhid === 'live'}
  <!-- The browser's picker opens only from a click, so it is asked for at once. -->
  <button
    type="button"
    class="add"
    class:icon-button={!labelled}
    class:labelled
    aria-label={m.webhid_add()}
    title={m.webhid_add()}
    onclick={() => void pickInWebHid({ webhid })}
  >
    <Icon name="plus" />{#if labelled}<span>{m.webhid_add_short()}</span>{/if}
  </button>
{/if}

<style>
  @layer components {
    /* Outlined as keyboard mode's toggle is. */
    .add {
      flex: none;
      border-color: var(--border-subtle);
    }

    .labelled {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-block-size: 32px;
      padding-inline: 10px 12px;
      background: var(--surface);
      white-space: nowrap;
    }
  }
</style>
