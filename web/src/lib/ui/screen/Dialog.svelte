<!--
  A dialog over the screen: a native <dialog> opened with showModal(), so focus, Escape and the
  backdrop come from the browser (docs/plan.md, Dialogs). A press on the backdrop closes it too.
  The app shows it in its own window, never a new one.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Icon from '../Icon.svelte';

  let {
    open = $bindable(false),
    title,
    children
  }: { open?: boolean; title: string; children: Snippet } = $props();

  const id = $props.id();
  let dialog: HTMLDialogElement;

  $effect(() => {
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  });

  // The dialog element itself is hit only outside its frame, on the backdrop.
  function backdrop(event: MouseEvent): void {
    if (event.target === dialog) dialog.close();
  }
</script>

<dialog
  class="dialog"
  aria-labelledby={id}
  bind:this={dialog}
  onclose={() => (open = false)}
  onclick={backdrop}
>
  <div class="frame">
    <div class="head">
      <h2 {id}>{title}</h2>
      <button
        type="button"
        class="icon-button"
        aria-label={m.dialog_close()}
        onclick={() => dialog.close()}
      >
        <Icon name="close" />
      </button>
    </div>
    <div class="body">
      {@render children()}
    </div>
  </div>
</dialog>

<style>
  @layer components {
    .dialog {
      inline-size: min(32rem, calc(100vw - 32px));
      max-block-size: min(85dvh, 48rem);
      padding: 0;
      border: 1px solid var(--border);
      background: var(--surface-raised);
      color: var(--text);
    }

    .dialog::backdrop {
      background: var(--scrim);
    }

    .head {
      display: flex;
      align-items: center;
      gap: 10px;
      padding-block: 12px 10px;
      padding-inline: 16px 12px;
      border-block-end: 1px solid var(--border-subtle);
    }

    h2 {
      flex: 1;
      margin: 0;
      font-size: 17px;
    }

    .body {
      display: grid;
      gap: 12px;
      padding-block: 14px 18px;
      padding-inline: 16px;
    }
  }
</style>
