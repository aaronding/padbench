<!--
  What a language no native speaker has reviewed says of itself (docs/plan.md, Translations from
  day one): that AI made the translation, with Feedback, named in the sentence, as the way to
  correct it. In About alone, which comes after the first paint; the status bar and the phone's
  menu say it in two words beside the language instead. A reviewed language shows nothing.
-->
<script lang="ts">
  import { unreviewed } from '$lib/languages';
  import { m } from '$lib/paraglide/messages.js';
  import { openDialog } from './dialogs/dialogs';

  /** The sentence's words before and after Feedback's name, which its message is given as a
   * character no translation holds, so each language puts the link where its words need it. */
  const text = m.translation_unreviewed_about({ feedback: '' });
  const at = text.indexOf('');
</script>

{#if unreviewed()}
  <p class="unreviewed" data-unreviewed>
    {text.slice(0, at)}<button
      type="button"
      aria-haspopup="dialog"
      onclick={() => openDialog('feedback')}>{m.feedback()}</button
    >{text.slice(at + 1)}
  </p>
{/if}

<style>
  @layer components {
    /* A line set apart, as Help's is where its pages are in another language. */
    .unreviewed {
      margin: 0;
      padding-block: 8px;
      padding-inline: 12px;
      border-inline-start: 2px solid var(--accent);
      background: var(--accent-soft);
      color: var(--text-muted);
      font-size: 13px;
    }

    button {
      --cut-control: 0px;
      min-block-size: 0;
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font: inherit;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    button:hover:not(:disabled) {
      background: none;
      color: var(--text);
    }
  }
</style>
