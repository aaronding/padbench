<!--
  Minimal editorial footer shown at the bottom of scrollable website pages (never inside the
  desktop app, and never when a controller is connected in the locked live tester).
  Shows "© 2026 PadBench" on the left and Help, About, Privacy, Feedback on the right, plus the
  compact Language picker on mobile / narrow screens where it moves out of the top bar.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import { openDialog, type RoutedDialog } from '../dialogs/dialogs';
  import LanguagePicker from '../LanguagePicker.svelte';
  import { intoHelp } from '../screen/window';

  const href = (path: string) => resolve(localizeHref(path) as Pathname);

  function routed(event: MouseEvent, name: RoutedDialog): void {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    openDialog(name);
  }
</script>

<div class="web-foot">
  <div class="foot-inner">
    <span class="foot-copy">© 2026 <strong>{m.site_name()}</strong></span>
    <div class="foot-end">
      <nav class="foot-links" aria-label={m.footer_col_site()}>
        <a href={href('/help')} target="_blank" rel="noopener" onclick={intoHelp}
          >{m.help_title()}</a
        >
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
</div>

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
      max-inline-size: 84rem;
      margin-inline: auto;
      padding-block: 18px 24px;
      padding-inline: 20px;
      font-size: 12.5px;
      color: var(--text-muted);
    }

    .foot-copy strong {
      color: var(--text);
      font-weight: 650;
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
      .foot-lang {
        display: inline-flex;
      }
    }

    :global(:where(:root[data-phone])) .foot-lang {
      display: inline-flex;
    }

    .foot-inner a,
    .foot-inner button {
      --cut-control: 0px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--text-muted);
      font-size: inherit;
      text-decoration: none;
    }

    .foot-inner a:hover,
    .foot-inner button:hover {
      background: none;
      color: var(--accent-text);
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  }
</style>
