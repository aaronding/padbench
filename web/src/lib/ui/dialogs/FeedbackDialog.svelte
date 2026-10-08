<!--
  Send feedback (docs/plan.md, Feedback): what it is about, any of the four; what happened, with an
  email in it for anyone who wants a reply, as its placeholder says, since there is no field for
  one; and "Include the test details", which shows exactly what they are; or the address and the
  details to email by hand. Send posts exactly that to padbench.com, from the website and the app
  alike, where the Worker keeps it for the developer to read (worker/src/feedback.ts); nothing
  leaves before it. The only other field is the honeypot, hidden from people and from screen
  readers, which a bot fills in, and which goes only when it is filled.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';
  import { nameOf } from '../names';
  import { getPadWrites } from '../pad-writes.svelte';
  import { getScreen } from '../screen/screen-state.svelte';
  import { inApp } from '../screen/window';
  import Dialog from './Dialog.svelte';
  import { testDetails } from './test-details';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const writes = getPadWrites();
  const CONTACT = 'contact@padbench.com';
  /** The most the Worker takes of what happened (LIMITS in worker/src/feedback.ts). */
  const LONGEST = 10_000;
  const id = $props.id();

  const CATEGORIES = [
    ['bug', m.feedback_bug],
    ['controller', m.feedback_controller],
    ['idea', m.feedback_idea],
    ['translation', m.feedback_translation]
  ] as const;
  type Category = (typeof CATEGORIES)[number][0];

  let categories: Category[] = $state([]);
  let message = $state('');
  let include = $state(true);
  /** The honeypot's value: empty unless a bot filled it in. */
  let website = $state('');
  /** How the latest Send went, until the dialog next opens. */
  let sending: 'idle' | 'sending' | 'sent' | 'failed' = $state('idle');

  $effect(() => {
    if (open) sending = 'idle';
  });

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
  // Built as the dialog opens, from what was measured by then.
  const details = $derived.by(() => {
    if (!open) return '';
    return testDetails(chosen, chosen && screen.drawn(chosen.info), {
      app: inApp(),
      agent: navigator.userAgent,
      name: chosen ? nameOf(chosen, controllers) : '',
      known: chosen && screen.recognise(chosen.info),
      switched: chosen && writes.switched(chosen.info.id)
    });
  });

  /**
   * Posts what the dialog shows, and nothing else, once what happened is written: the browser
   * itself says so when it is not, as it does for any required field, spaces alone included.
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
      about: CATEGORIES.filter(([key]) => categories.includes(key)).map(([key]) => key),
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
    if (sending === 'sent') {
      categories = [];
      message = '';
    }
  }

  /** Which button last copied, for a moment. */
  let copied: 'address' | 'details' | undefined = $state();
  let timer: ReturnType<typeof setTimeout> | undefined;

  async function copy(what: 'address' | 'details'): Promise<void> {
    try {
      await navigator.clipboard.writeText(what === 'address' ? CONTACT : details);
    } catch {
      return;
    }
    copied = what;
    clearTimeout(timer);
    timer = setTimeout(() => (copied = undefined), 2000);
  }
</script>

<Dialog {open} {onclose} name="feedback" title={m.feedback_title()} wide>
  <!-- Its parts sit in the dialog's own grid; Send, at the dialog's foot, submits it. -->
  <form id="{id}-form" onsubmit={send}>
    <fieldset class="section">
      <legend>{m.feedback_about()}</legend>
      <div class="choice">
        {#each CATEGORIES as [key, text] (key)}
          <label class:on={categories.includes(key)}>
            <input type="checkbox" value={key} bind:group={categories} />
            {text()}
          </label>
        {/each}
      </div>
    </fieldset>
    <div class="section">
      <label class="field">
        {m.feedback_happened()}
        <textarea
          bind:value={message}
          placeholder={m.feedback_happened_hint()}
          required
          maxlength={LONGEST}></textarea>
      </label>
      <div class="honeypot" aria-hidden="true">
        <label>
          {m.feedback_leave_empty()}
          <input name="website" bind:value={website} tabindex="-1" autocomplete="off" />
        </label>
      </div>
      <label class="check">
        <input type="checkbox" bind:checked={include} />
        {m.feedback_include()}
      </label>
      <details>
        <summary>{m.feedback_details_what()}</summary>
        <pre data-test-details>{details}</pre>
      </details>
      <p class="note">{m.feedback_send_note()}</p>
    </div>
  </form>
  <div class="or">{m.feedback_or()}</div>
  <div class="section">
    <h3>{m.feedback_yourself()}</h3>
    <p class="note">{m.feedback_yourself_note()}</p>
    <div class="mailbox">
      <a class="address" href="mailto:{CONTACT}">{CONTACT}</a>
      <button type="button" class="small" onclick={() => copy('address')}>
        <Icon name="copy" />{copied === 'address' ? m.feedback_copied() : m.feedback_copy_address()}
      </button>
      <button type="button" class="small" onclick={() => copy('details')}>
        <Icon name="copy" />{copied === 'details' ? m.feedback_copied() : m.feedback_copy_details()}
      </button>
    </div>
  </div>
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

    .section {
      display: grid;
      gap: 10px;
      margin: 0;
      padding: 0;
      border: 0;
    }

    legend,
    h3 {
      margin: 0;
      padding: 0;
      font-size: 13px;
      font-weight: 700;
    }

    legend {
      margin-block-end: 8px;
    }

    .choice {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }

    .choice label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding-block: 6px;
      padding-inline: 10px;
      border: 1px solid var(--border);
      cursor: pointer;
      font-size: 13px;
    }

    .choice label.on {
      border-color: var(--accent);
      background: var(--accent-soft);
      font-weight: 600;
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
      min-block-size: 5.5em;
      padding-block: 7px;
      padding-inline: 9px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      resize: vertical;
    }

    .note {
      font-size: 12px;
      color: var(--text-muted);
    }

    .check {
      display: flex;
      gap: 8px;
      align-items: center;
      font-size: 13px;
    }

    details {
      font-size: 13px;
    }

    summary {
      cursor: pointer;
      color: var(--text-muted);
    }

    pre {
      margin-block: 6px 0;
      margin-inline: 0;
      padding: 10px;
      border: 1px solid var(--border-subtle);
      background: var(--bg);
      font-size: 12px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }

    .or {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 12px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .or::before,
    .or::after {
      content: '';
      flex: 1;
      border-block-start: 1px solid var(--border-subtle);
    }

    .mailbox {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .address {
      padding-block: 4px;
      padding-inline: 8px;
      border: 1px solid var(--border-subtle);
      background: var(--bg);
      font-family: var(--font-mono);
      font-size: 14px;
    }

    .small {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: 28px;
      padding-inline: 8px;
      font-size: 12px;
    }

    .small :global(.icon) {
      inline-size: 13px;
      block-size: 13px;
    }

    /* Out of sight and out of reach: only a bot, which fills in every field, finds it. */
    .honeypot {
      position: absolute;
      inset-inline-start: -10000px;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
    }

    /* How the latest Send went, beside it. */
    .said {
      flex: 1;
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
