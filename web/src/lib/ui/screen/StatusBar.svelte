<!--
  The status bar (docs/plan.md, Status bar): chips that show only when they have something to say.
  The input source shows when it needs attention, such as the app's engine starting, restarting or
  stopped; the Gamepad API needs no label, and WebHID marks each pad it reads instead. The debugging
  details, once shown, say so, with Open recording, which opens the system's file picker for a
  recording to play back (docs/plan.md, Recordings), and a button that hides them. Every source's
  status is also on the bar as a data attribute, which the page's tests read. It begins with
  "Private by default", which opens Privacy, and ends with what is about PadBench rather than the
  controllers: the mode, High contrast, the language, which says "AI-translated" beside it where
  no native speaker has reviewed it, a mark that opens Feedback, Help, About and Feedback. Help opens Help's
  home beside the tester: on the website in a new tab, and in the app in Help's own window
  (docs/plan.md, Help center). Its link names no part of Help's tree, which would bring every
  article's words with the tester.
-->
<script lang="ts">
  import type { SourceKind, SourceStatus } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getRecorded } from '$lib/input/recorded.svelte';
  import { unreviewed } from '$lib/languages';
  import { m } from '$lib/paraglide/messages.js';
  import type { Pathname } from '$app/types';
  import { resolve } from '$app/paths';
  import { localizeHref } from '$lib/paraglide/runtime';
  import { openDialog, type RoutedDialog } from '../dialogs/dialogs';
  import Icon from '../Icon.svelte';
  import LanguagePicker from '../LanguagePicker.svelte';
  import ModePicker from '../ModePicker.svelte';
  import { playChosen, RECORDING_TYPES } from '../recording';
  import SkinToggle from '../SkinToggle.svelte';
  import { intoHelp } from './window';

  const controllers = getControllers();
  const recorded = getRecorded();
  let file: HTMLInputElement | undefined = $state();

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

  /** About and Privacy are links to their own addresses, which open over the tester in place;
   * a press with a modifier opens the address as a link would. */
  function routed(event: MouseEvent, name: RoutedDialog): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    openDialog(name);
  }

  const sources = $derived(Object.entries(controllers.sources) as [SourceKind, SourceStatus][]);
  const attention = $derived(sources.filter(([kind, status]) => needsAttention(kind, status)));
  const attributes = $derived(
    Object.fromEntries(sources.map(([kind, status]) => [`data-${kind}`, status]))
  );
</script>

<footer class="status" {...attributes}>
  <a
    class="plain private"
    href={resolve(localizeHref('/privacy') as Pathname)}
    onclick={(e) => routed(e, 'privacy')}
  >
    <Icon name="lock" />{m.privacy_link()}
  </a>
  {#each attention as [kind, status] (kind)}
    <span role="status">
      <button
        type="button"
        class="chip"
        data-source={kind}
        aria-haspopup="dialog"
        onclick={() => openDialog('source')}
      >
        <span class="dot" class:bad={status !== 'starting' && status !== 'restarting'}></span>
        {sourceText[kind]()}
        {statusText[status]()}
      </button>
    </span>
  {/each}
  {#if controllers.details}
    <span class="debug">
      <Icon name="debug" />
      {m.debug_on()}
      <button type="button" class="link" onclick={() => file?.click()}>{m.open_recording()}</button>
      <input
        type="file"
        accept={RECORDING_TYPES}
        hidden
        bind:this={file}
        onchange={() => file && playChosen(file, recorded)}
      />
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
  <span class="spacer"></span>
  <ModePicker compact />
  <SkinToggle />
  <span class="rule" aria-hidden="true"></span>
  <LanguagePicker compact />
  {#if unreviewed()}
    <button
      type="button"
      class="plain unreviewed"
      aria-haspopup="dialog"
      title={m.translation_unreviewed_about({ feedback: m.feedback() })}
      onclick={() => openDialog('feedback')}
      data-unreviewed
    >
      {m.translation_unreviewed()}
    </button>
  {/if}
  <span class="rule" aria-hidden="true"></span>
  <a
    class="plain"
    href={resolve(localizeHref('/help') as Pathname)}
    target="_blank"
    rel="noopener"
    onclick={intoHelp}>{m.help_title()}</a
  >
  <a
    class="plain"
    href={resolve(localizeHref('/about') as Pathname)}
    onclick={(e) => routed(e, 'about')}>{m.about()}</a
  >
  <button type="button" class="plain" aria-haspopup="dialog" onclick={() => openDialog('feedback')}>
    {m.feedback()}
  </button>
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
      background: var(--bar);
      border-block-start: 1px solid var(--border-subtle);
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-muted);
      user-select: none;
    }

    .spacer {
      flex: 1;
    }

    /* A hairline between the bar's groups: the mode and High contrast, the language, and the
       links. */
    .rule {
      inline-size: 1px;
      block-size: 14px;
      background: var(--border-subtle);
    }

    /* The links: plain words, as an editor's status bar has them, lit and underlined under the
       pointer. */
    .plain {
      --cut-control: 0px;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-block-size: 24px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-muted);
      font-size: inherit;
      text-decoration: underline transparent;
      text-underline-offset: 4px;
      transition:
        color 120ms,
        text-decoration-color 120ms;
    }

    .plain:hover {
      color: var(--text);
      text-decoration-color: var(--accent);
    }

    /* The promise, in the accent, since it is what the bar says first. */
    .private {
      color: var(--accent-text);
    }

    /* The mark of a translation nobody has reviewed: boxed, so it reads as a mark on the language
       beside it rather than as one more link. */
    .unreviewed {
      min-block-size: 20px;
      padding-inline: 6px;
      border: 1px solid var(--border-subtle);
    }

    .plain :global(.icon) {
      inline-size: 13px;
      block-size: 13px;
    }

    .chip {
      display: inline-flex;
      font-size: inherit;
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
    :global(:where(:root[data-phone])) .status {
      display: none;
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
