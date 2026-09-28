<!--
  The status bar (docs/plan.md, Status bar): chips that show only when they have something to
  say. The input source shows when it needs attention, such as the app's engine starting,
  restarting or stopped; the Gamepad API needs no label, and advanced mode marks each pad it
  reads instead. The debugging details, once shown, say so, with a button that hides them. Every
  source's status is also on the bar as a data attribute, which the page's tests read.
  "Private by default", About and Feedback join it with their dialogs.
-->
<script lang="ts">
  import type { SourceKind, SourceStatus } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';

  const controllers = getControllers();

  const sourceText: Record<SourceKind, () => string> = {
    gamepad: m.source_gamepad,
    webhid: m.source_webhid,
    keyboard: m.source_keyboard,
    engine: m.source_engine
  };

  const statusText: Record<SourceStatus, () => string> = {
    starting: m.status_starting,
    live: m.status_live,
    restarting: m.status_restarting,
    failed: m.status_failed,
    incompatible: m.status_incompatible,
    unavailable: m.status_unavailable
  };

  /** A source needs attention when the engine is not ready, or any source failed. */
  function needsAttention(kind: SourceKind, status: SourceStatus): boolean {
    if (status === 'failed' || status === 'incompatible') return true;
    return kind === 'engine' && (status === 'starting' || status === 'restarting');
  }

  const sources = $derived(Object.entries(controllers.sources) as [SourceKind, SourceStatus][]);
  const attention = $derived(sources.filter(([kind, status]) => needsAttention(kind, status)));
  const attributes = $derived(
    Object.fromEntries(sources.map(([kind, status]) => [`data-${kind}`, status]))
  );
</script>

<footer class="status" {...attributes}>
  {#each attention as [kind, status] (kind)}
    <span class="chip" role="status" data-source={kind}>
      <span class="dot" class:bad={status !== 'starting' && status !== 'restarting'}></span>
      {sourceText[kind]()}
      {statusText[status]()}
    </span>
  {/each}
  {#if controllers.details}
    <span class="debug">
      <Icon name="debug" />
      {m.debug_on()}
      <button
        type="button"
        class="link"
        aria-label={m.debug_turn_off()}
        onclick={() => controllers.toggleDetails()}
      >
        {m.debug_off()}
      </button>
    </span>
  {/if}
</footer>

<style>
  @layer components {
    .status {
      grid-area: status;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 12px;
      min-block-size: 30px;
      padding-block: 3px;
      padding-inline: 12px;
      background: var(--surface);
      border-block-start: 1px solid var(--border-subtle);
      font-size: 12px;
      color: var(--text-muted);
    }

    .chip {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-block-size: 24px;
      padding-inline: 8px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text);
    }

    .dot {
      inline-size: 8px;
      block-size: 8px;
      background: var(--warn);
    }

    .dot.bad {
      background: var(--bad);
    }

    .debug {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--warn);
      font-weight: 600;
    }

    /* A phone has no room for it; the stage says what matters there. */
    @media (max-width: 44.99em) {
      .status {
        display: none;
      }
    }

    .link {
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font-size: inherit;
      text-decoration: underline;
      text-underline-offset: 2px;
    }
  }
</style>
