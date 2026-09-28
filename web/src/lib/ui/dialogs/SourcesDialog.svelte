<!--
  The input sources (docs/plan.md, Dialogs, "the source's details"): each way PadBench reads
  controllers here, how it is doing, and what it can measure. The status bar's chip for a source
  that needs attention opens it.
-->
<script lang="ts">
  import type { SourceKind, SourceStatus } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Dialog from './Dialog.svelte';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const controllers = getControllers();

  const sourceText: Record<SourceKind, () => string> = {
    gamepad: m.source_gamepad,
    webhid: m.source_webhid,
    keyboard: m.source_keyboard,
    engine: m.source_engine
  };

  const measures: Record<SourceKind, () => string> = {
    gamepad: m.source_measures_gamepad,
    webhid: m.source_measures_webhid,
    keyboard: m.source_measures_keyboard,
    engine: m.source_measures_engine
  };

  const statusText: Record<SourceStatus, () => string> = {
    starting: m.status_starting,
    live: m.status_live,
    restarting: m.status_restarting,
    failed: m.status_failed,
    incompatible: m.status_incompatible,
    unavailable: m.status_unavailable
  };

  const sources = $derived(Object.entries(controllers.sources) as [SourceKind, SourceStatus][]);
</script>

<Dialog {open} {onclose} name="source" title={m.sources_title()}>
  <p>{m.sources_lead()}</p>
  {#each sources as [kind, status] (kind)}
    <section data-source={kind}>
      <h3>{sourceText[kind]()}</h3>
      <p class="status" class:bad={status === 'failed' || status === 'incompatible'}>
        {statusText[status]()}
      </p>
      <p class="note">{measures[kind]()}</p>
    </section>
  {/each}
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    section {
      display: grid;
      gap: 2px;
    }

    h3 {
      margin: 0;
      font-size: 13px;
    }

    .status {
      font-weight: 600;
    }

    .status.bad {
      color: var(--bad);
    }

    .note {
      font-size: 13px;
      color: var(--text-muted);
    }
  }
</style>
