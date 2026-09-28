<!--
  The Debug tab (docs/plan.md, Hidden things), once A B X Y Y B A has shown it: what the source
  reported, verbatim, so a tester can copy it into a report; the pad's touchpad, motion and
  battery as read; and for an engine pad, what thinning keeps, with the box that turns it off. The
  raw live readings, Copy details and Compare join it with the dialogs.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { m } from '$lib/paraglide/messages.js';
  import ExtrasReadout from '../ExtrasReadout.svelte';

  let { controller }: { controller: Controller } = $props();

  const engine = getEngine();
  const info = $derived(controller.info);

  /** Asks the engine for a pad's full stream or its thinned one. The box changes at once; the
   * pad's next device line, the engine's answer, sets it again, as does every attach, which puts
   * the pad back on its thinned stream. The engine refuses only a pad that is gone. */
  function askStream(event: Event & { currentTarget: HTMLInputElement }) {
    engine.stream(info.id, event.currentTarget.checked ? 'full' : 'thinned');
  }
</script>

<section class="reported">
  <h3>{m.device_details()}</h3>
  <dl>
    {#if info.reported}
      <dt>{m.details_id()}</dt>
      <dd><code>{JSON.stringify(info.reported.id)}</code></dd>
      <dt>{m.details_mapping()}</dt>
      <dd><code>{JSON.stringify(info.reported.mapping)}</code></dd>
      <dt>{m.details_counts()}</dt>
      <dd>
        {m.details_counts_value({
          buttons: String(info.reported.buttons),
          axes: String(info.reported.axes)
        })}
      </dd>
    {/if}
    {#if info.hid}
      <dt>{m.details_product()}</dt>
      <dd><code>{JSON.stringify(info.hid.productName)}</code></dd>
      <dt>{m.details_collections()}</dt>
      <dd><code>{JSON.stringify(info.hid.collections)}</code></dd>
    {/if}
    <dt>{m.details_key()}</dt>
    <dd><code>{info.key}</code></dd>
    {#if info.stream}
      <dt>{m.details_samples()}</dt>
      <dd data-samples>
        {controller.samples === undefined
          ? m.details_samples_counting()
          : m.details_samples_value({ count: String(controller.samples) })}
      </dd>
    {/if}
    <ExtrasReadout {controller} />
  </dl>
  {#if info.stream}
    <label class="stream">
      <input type="checkbox" checked={info.stream === 'full'} onchange={askStream} />
      {m.details_full_stream()}
    </label>
  {/if}
</section>

<style>
  @layer components {
    section {
      display: grid;
      gap: 8px;
      font-size: 13px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 0.2rem 0.75rem;
      margin: 0;
    }

    dl :global(dt) {
      color: var(--text-muted);
    }

    dl :global(dd) {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .stream {
      display: flex;
      gap: 0.4rem;
      align-items: center;
    }
  }
</style>
