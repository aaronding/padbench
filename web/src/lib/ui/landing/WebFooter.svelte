<!--
  Minimal editorial footer shown at the bottom of scrollable website pages (never inside the
  desktop app). Shows "© 2026 PadBench" on the left and About, Privacy, Feedback on the right
  (plus the compact Language picker on narrow desktop windows below 45em where there is no phone
  hamburger menu and it moves out of the top bar; on phones Language lives in the hamburger menu).
  When a source fails or debugging details are turned on, shows the source attention chip and the
  debug chip (with Open recording and Off) inline so desktop web keeps every diagnostic control.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import type { SourceKind, SourceStatus } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { getRecorded } from '$lib/input/recorded.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import { openDialog, type RoutedDialog } from '../dialogs/dialogs';
  import Icon from '../Icon.svelte';
  import LanguagePicker from '../LanguagePicker.svelte';
  import { playChosen, RECORDING_TYPES } from '../recording';
  import { getScreen } from '../screen/screen-state.svelte';

  const controllers = getControllers();
  const recorded = getRecorded();
  const screen = getScreen();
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

  function needsAttention(kind: SourceKind, status: SourceStatus): boolean {
    if (status === 'failed' || status === 'incompatible') return true;
    return kind === 'engine' && (status === 'starting' || status === 'restarting');
  }

  const attention = $derived(
    (Object.entries(controllers.sources) as [SourceKind, SourceStatus][]).filter(([k, s]) =>
      needsAttention(k, s)
    )
  );

  const href = (path: string) => resolve(localizeHref(path) as Pathname);

  function routed(event: MouseEvent, name: RoutedDialog): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    openDialog(name, undefined, { shallow: screen.view !== 'home' });
  }
</script>

<footer class="web-foot">
  <div class="foot-inner">
    <div class="foot-start">
      <span class="foot-copy">© 2026 <strong>{m.site_name()}</strong></span>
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
          <button type="button" class="dbg-link" onclick={() => file?.click()}
            >{m.open_recording()}</button
          >
          <input
            type="file"
            accept={RECORDING_TYPES}
            hidden
            bind:this={file}
            onchange={() => file && playChosen(file, recorded)}
          />
          <button
            type="button"
            class="dbg-link"
            aria-label={m.debug_turn_off()}
            onclick={() => controllers.toggleDetails()}
          >
            {m.debug_off()}
          </button>
        </span>
      {/if}
    </div>
    <div class="foot-end">
      <nav class="foot-links" aria-label={m.footer_col_site()}>
        <a href={href('/about')} onclick={(e) => routed(e, 'about')}>{m.about()}</a>
        <a href={href('/privacy')} onclick={(e) => routed(e, 'privacy')}>{m.privacy_title()}</a>
        <button type="button" aria-haspopup="dialog" onclick={() => openDialog('feedback')}>
          {m.feedback()}
        </button>
      </nav>
      <span class="foot-lang">
        <LanguagePicker compact />
      </span>
    </div>
  </div>
</footer>

<style>
  @layer components {
    .web-foot {
      border-block-start: 1px solid var(--border-faint);
      background: var(--bg);
    }

    .foot-inner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px 20px;
      inline-size: 100%;
      max-inline-size: 84rem;
      margin-inline-start: max(
        0px,
        min(calc((100% + var(--panel-live, 0px) - 84rem) / 2), calc(100% - 84rem))
      );
      margin-inline-end: auto;
      padding-block: 18px 24px;
      padding-inline: 20px;
      font-size: 12.5px;
      color: var(--text-muted);
    }

    .foot-start {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 14px;
    }

    .foot-copy strong {
      color: var(--text);
      font-weight: 650;
    }

    .chip,
    .debug {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 8px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text);
      font-size: 12px;
      white-space: nowrap;
    }

    .chip:hover {
      border-color: var(--border);
      background: var(--accent-soft);
    }

    .dot {
      inline-size: 6px;
      block-size: 6px;
      border-radius: 50%;
      background: var(--warn);
    }

    .dot.bad {
      background: var(--bad);
    }

    .debug :global(.icon) {
      inline-size: 13px;
      block-size: 13px;
      color: var(--accent-text);
    }

    .debug .dbg-link {
      color: var(--accent-text);
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .foot-end {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px 18px;
    }

    .foot-links {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 18px;
    }

    .foot-lang {
      display: none;
    }

    @media (max-width: 44.99em) {
      :global(:where(:root:not([data-phone]))) .foot-lang {
        display: inline-flex;
      }
    }

    :global(:where(:root[data-phone])) .foot-inner {
      padding-block: 12px 16px;
      padding-inline: 14px;
    }

    :global(:where(:root[data-phone])) .debug {
      display: none;
    }

    .foot-links a,
    .foot-links button,
    .debug .dbg-link {
      --cut-control: 0px;
      padding: 0;
      border: 0;
      background: none;
      font-size: inherit;
      text-decoration: none;
    }

    .foot-links a,
    .foot-links button {
      color: var(--text-muted);
    }

    .foot-links a:hover,
    .foot-links button:hover,
    .debug .dbg-link:hover {
      background: none;
      color: var(--accent-text);
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  }
</style>
