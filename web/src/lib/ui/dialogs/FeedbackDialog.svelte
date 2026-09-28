<!--
  Feedback (docs/plan.md, Feedback), until its form and Send come with the Worker's endpoint in
  milestone 11: the address to write to, and the test details to paste in, shown in full. Nothing
  is sent from here.
-->
<script lang="ts">
  import { getControllers } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { nameOf } from '../names';
  import { getScreen } from '../screen/screen-state.svelte';
  import { inApp } from '../screen/window';
  import Dialog from './Dialog.svelte';
  import { testDetails } from './test-details';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const CONTACT = 'contact@padbench.com';

  const chosen = $derived(controllers.devices.find((c) => c.info.id === screen.chosen));
  // Built as the dialog opens, from what was measured by then.
  const details = $derived.by(() => {
    if (!open) return '';
    return testDetails(chosen, chosen && screen.drawn(chosen.info), {
      app: inApp(),
      agent: navigator.userAgent,
      name: chosen ? nameOf(chosen, controllers) : ''
    });
  });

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

<Dialog {open} {onclose} name="feedback" title={m.feedback()} wide>
  <p>{m.feedback_later()}</p>
  <div class="mailbox">
    <a class="address" href="mailto:{CONTACT}">{CONTACT}</a>
    <button type="button" onclick={() => copy('address')}>
      {copied === 'address' ? m.feedback_copied() : m.feedback_copy_address()}
    </button>
  </div>
  <section>
    <h3>{m.feedback_details_heading()}</h3>
    <p class="note">{m.feedback_details_note()}</p>
    <pre data-test-details>{details}</pre>
    <div>
      <button type="button" onclick={() => copy('details')}>
        {copied === 'details' ? m.feedback_copied() : m.feedback_copy_details()}
      </button>
    </div>
  </section>
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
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
      font-family: ui-monospace, monospace;
      font-size: 14px;
    }

    section {
      display: grid;
      gap: 6px;
    }

    h3 {
      margin: 0;
      font-size: 13px;
    }

    .note {
      font-size: 13px;
      color: var(--text-muted);
    }

    pre {
      margin: 0;
      padding: 10px;
      border: 1px solid var(--border-subtle);
      background: var(--bg);
      font-size: 12px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  }
</style>
