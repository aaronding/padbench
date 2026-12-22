<!--
  Feedback (docs/plan.md, Feedback): what someone wants to tell PadBench, with an email in it for
  anyone who wants a reply, as its placeholder says, since there is no field for one; "Include the
  test details", whose words "test details" show exactly what they are; and the address, for
  anyone who would rather email. Send posts exactly that to padbench.com, from the website and the
  app alike, where the Worker keeps it for the developer to read (worker/src/feedback.ts); nothing
  leaves before it. The only other field is the honeypot, hidden from people and from screen
  readers, which a bot fills in, and which goes only when it is filled.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { nameOf } from '../names';
  import { getPadWrites } from '../pad-writes.svelte';
  import { getScreen } from '../screen/screen-state.svelte';
  import { inApp } from '../screen/window';
  import Dialog from './Dialog.svelte';
  import { testDetails } from './test-details';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  function optional<T>(read: () => T): T | undefined {
    try {
      return read();
    } catch {
      return undefined;
    }
  }

  const controllers = getControllers();
  const screen = optional(getScreen);
  const writes = optional(getPadWrites);
  const CONTACT = 'contact@padbench.com';
  /** The most the Worker takes of a message (LIMITS in worker/src/feedback.ts). */
  const LONGEST = 10_000;
  const id = $props.id();

  /**
   * A sentence's words before and after the link in it, which its message is given as a
   * character no translation holds, so each language puts the link where its words need it.
   */
  function around(sentence: (mark: string) => string): [string, string] {
    const text = sentence('\uE000');
    const at = text.indexOf('\uE000');
    return [text.slice(0, at), text.slice(at + 1)];
  }
  const including = around((details) => m.feedback_include({ details }));
  const emailing = around((address) => m.feedback_email_us({ address }));

  let message = $state('');
  let include = $state(true);
  /** Whether the test details are shown, by their words in "Include the test details". */
  let shown = $state(false);
  /** The honeypot's value: empty unless a bot filled it in. */
  let website = $state('');
  /** How the latest Send went, until the dialog next opens. */
  let sending: 'idle' | 'sending' | 'sent' | 'failed' = $state('idle');

  $effect(() => {
    if (open) sending = 'idle';
  });

  const chosen = $derived(
    screen ? controllers.devices.find((c) => c.info.id === screen.chosen) : undefined
  );
  // Built as the dialog opens, from what was measured by then.
  const details = $derived.by(() => {
    if (!open) return '';
    return testDetails(chosen, chosen && screen?.drawn(chosen.info), {
      app: inApp(),
      agent: navigator.userAgent,
      name: chosen ? nameOf(chosen, controllers) : '',
      known: chosen && screen?.recognise(chosen.info),
      switched: chosen && writes?.switched(chosen.info.id),
      setup: chosen && writes?.setup(chosen.info.id)
    });
  });

  /**
   * Posts what the dialog shows, and nothing else, once something is written: the browser itself
   * says so when it is not, as it does for any required field, spaces alone included.
   */
  async function send(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    if (sending === 'sending') return;
    if (message.trim() === '') {
      message = '';
      await tick();
      form.reportValidity();
      return;
    }
    sending = 'sending';
    const body = {
      message: message.trim(),
      ...(include && { details }),
      ...(website && { website })
    };
    // The app's pages are not on padbench.com, so it names it; the website posts to its own.
    const endpoint = inApp() ? 'https://padbench.com/api/feedback' : '/api/feedback';
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
      });
      sending = response.ok ? 'sent' : 'failed';
    } catch {
      sending = 'failed';
    }
    if (sending === 'sent') message = '';
  }
</script>

<Dialog {open} {onclose} name="feedback" title={m.feedback_title()} wide>
  <!-- Its parts sit in the dialog's own grid; Send, at the dialog's foot, submits it. -->
  <form id="{id}-form" onsubmit={send}>
    <label class="field">
      {m.feedback_message()}
      <textarea
        bind:value={message}
        placeholder={m.feedback_message_hint()}
        required
        maxlength={LONGEST}></textarea>
    </label>
    <div class="honeypot" aria-hidden="true">
      <label>
        {m.feedback_leave_empty()}
        <input name="website" bind:value={website} tabindex="-1" autocomplete="off" />
      </label>
    </div>
    <div class="include">
      <!-- The checkbox is named by the whole sentence, the button's words among it, which a
           label cannot hold, since a button inside one would be a second control. -->
      <input
        type="checkbox"
        id="{id}-include"
        bind:checked={include}
        aria-labelledby="{id}-before {id}-show {id}-after"
      />
      <span>
        <label for="{id}-include" id="{id}-before">{including[0]}</label><button
          type="button"
          class="link"
          id="{id}-show"
          aria-expanded={shown}
          aria-controls="{id}-details"
          onclick={() => (shown = !shown)}>{m.feedback_details()}</button
        ><label for="{id}-include" id="{id}-after">{including[1]}</label>
      </span>
    </div>
    <pre id="{id}-details" data-test-details hidden={!shown}>{details}</pre>
    <p class="email">
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- an email, not a page -->
      {emailing[0]}<a href="mailto:{CONTACT}">{CONTACT}</a>{emailing[1]}
    </p>
  </form>
  {#snippet foot()}
    <p class="said" class:failed={sending === 'failed'} role="status">
      {#if sending === 'sending'}
        {m.feedback_sending()}
      {:else if sending === 'sent'}
        {m.feedback_sent()}
      {:else if sending === 'failed'}
        {m.feedback_failed()}
      {/if}
    </p>
    <button type="submit" form="{id}-form" class="send" disabled={sending === 'sending'}>
      {m.feedback_send()}
    </button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    /* The form's parts are the dialog's, laid out by its grid. */
    form {
      display: contents;
    }

    input[type='checkbox'] {
      accent-color: var(--accent);
    }

    .field {
      display: grid;
      gap: 4px;
      font-size: 13px;
    }

    textarea {
      min-block-size: 12em;
      padding-block: 7px;
      padding-inline: 9px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      resize: vertical;
    }

    .include {
      display: flex;
      gap: 8px;
      align-items: center;
      font-size: 13px;
    }

    /* "test details", in the sentence, as the link it reads as. */
    .link {
      --cut-control: 0px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font: inherit;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .link:hover {
      background: none;
      text-decoration-thickness: 2px;
    }

    pre {
      margin: 0;
      padding: 10px;
      border: 1px solid var(--border-subtle);
      background: var(--bg);
      font-family: var(--font-mono);
      font-size: 12px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .email {
      font-size: 13px;
      color: var(--text-muted);
    }

    /* Out of sight and out of reach: only a bot, which fills in every field, finds it. */
    .honeypot {
      position: absolute;
      inset-inline-start: -10000px;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
    }

    /* How the latest Send went, beside it, from the foot's start however wide the foot is. */
    .said {
      flex: 1;
      max-inline-size: none;
      align-self: center;
      font-size: 13px;
      color: var(--text-muted);
    }

    .said.failed {
      color: var(--warn);
    }

    /* Send, the primary button. */
    .send {
      min-block-size: 34px;
      padding-inline: 14px;
      border: 1px solid var(--accent);
      background: var(--accent-fill);
      color: var(--on-accent);
      font-weight: 600;
    }

    .send:hover:not(:disabled) {
      background: color-mix(in oklab, var(--accent-fill), var(--accent) 25%);
    }

    .send:disabled {
      border-style: solid;
      color: var(--on-accent);
      opacity: 0.7;
    }
  }
</style>
