<!--
  What the global error handler shows (docs/plan.md, Feedback): a notice that something went wrong,
  over whatever page is open, with Copy details, what the details are, and where to send them, since
  PadBench reports nothing itself. The root layout shows it from the first error nothing caught (see
  errors.svelte.ts), and its X hides it until a new one.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import { caughtErrors } from './errors.svelte';
  import Icon from './Icon.svelte';

  const CONTACT = 'contact@padbench.com';

  /** The details as last shown, filled in as they open. */
  let details = $state('');
  let copied = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(caughtErrors.details());
    } catch {
      return;
    }
    copied = true;
    clearTimeout(timer);
    timer = setTimeout(() => (copied = false), 2000);
  }
</script>

<div class="error-notice cut" role="alert">
  <p class="message">{m.error_notice()}</p>
  <button
    type="button"
    class="icon-button dismiss"
    aria-label={m.notice_dismiss()}
    title={m.notice_dismiss()}
    onclick={() => caughtErrors.dismiss()}
  >
    <Icon name="close" />
  </button>
  <p class="help">
    {m.error_notice_help()}
    <a href="mailto:{CONTACT}">{CONTACT}</a>
  </p>
  <button type="button" class="copy" onclick={copy}>
    <Icon name="copy" />{copied ? m.error_copied() : m.error_copy()}
  </button>
  <details
    ontoggle={(event) => {
      if (event.currentTarget.open) details = caughtErrors.details();
    }}
  >
    <summary>{m.error_details_what()}</summary>
    <pre>{details}</pre>
  </details>
</div>

<style>
  @layer components {
    /* Over the screen, above the status bar, edged in the warning colour like the stage's notices
       the player must know. */
    .error-notice {
      --c: 9px;
      --cut-fill: var(--surface-raised);
      --cut-line: var(--warn);
      --cut-width: 2px;
      position: fixed;
      inset-block-end: 40px;
      inset-inline: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 10px;
      box-sizing: border-box;
      inline-size: min(34rem, calc(100% - 24px));
      max-block-size: calc(100dvh - 80px);
      margin-inline: auto;
      padding-block: 8px;
      padding-inline: 12px 8px;
      overflow: auto;
      font-size: 13px;
      filter: drop-shadow(0 4px 10px var(--shadow));
    }

    @media (forced-colors: active) {
      .error-notice {
        border-width: 2px;
      }
    }

    /* Near the screen's foot on a phone, which has no status bar. */
    @media (max-width: 44.99em),
      (orientation: landscape) and (max-height: 30em) and (pointer: coarse) {
      .error-notice {
        inset-block-end: 12px;
      }
    }

    .message {
      flex: 1 1 calc(100% - 50px);
      margin: 0;
      font-weight: 600;
      line-height: 1.35;
    }

    .dismiss {
      align-self: start;
      margin-block: -3px;
      margin-inline-start: auto;
    }

    .help {
      flex: 1 1 100%;
      margin: 0;
      line-height: 1.35;
    }

    .copy {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }

    .copy :global(.icon) {
      inline-size: 13px;
      block-size: 13px;
    }

    details {
      flex: 1 1 100%;
      color: var(--text-muted);
    }

    summary {
      cursor: pointer;
    }

    pre {
      margin-block: 6px 0;
      font-size: 11px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      user-select: text;
    }
  }
</style>
