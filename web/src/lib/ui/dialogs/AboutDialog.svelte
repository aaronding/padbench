<!--
  About (docs/plan.md, Dialogs), also at padbench.com/about: what PadBench is, its version, how
  to get in touch, and what it is built with. The donation link joins it once PadBench has
  traffic, and in the app the update check with the app's updates.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Dialog from './Dialog.svelte';
  import { version } from './test-details';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const CONTACT = 'contact@padbench.com';

  /** The open-source parts, by name, which are not translated, and licence. */
  const WEBSITE = [
    ['Svelte', 'MIT'],
    ['SvelteKit', 'MIT'],
    ['Paraglide JS', 'MIT']
  ] as const;
  const APP = [
    ['Tauri', 'MIT / Apache-2.0'],
    ['serde', 'MIT / Apache-2.0']
  ] as const;
</script>

<Dialog {open} {onclose} name="about" title={m.about_title()} address="padbench.com/about">
  <p>{m.about_what()}</p>
  <p>{m.about_free()}</p>
  <dl class="facts">
    <dt>{m.about_version()}</dt>
    <dd class="num">{version}</dd>
    <dt>{m.about_contact()}</dt>
    <dd><a href="mailto:{CONTACT}">{CONTACT}</a></dd>
  </dl>
  <p class="note">{m.about_not_affiliated()}</p>
  <section>
    <h3>{m.about_built_with()}</h3>
    <ul>
      {#each WEBSITE as [name, licence] (name)}
        <li><bdi>{name}</bdi> · {m.about_licence({ licence })}</li>
      {/each}
    </ul>
    <p class="note">{m.about_in_app()}</p>
    <ul>
      {#each APP as [name, licence] (name)}
        <li><bdi>{name}</bdi> · {m.about_licence({ licence })}</li>
      {/each}
    </ul>
  </section>
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    .facts {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 2px 14px;
      margin: 0;
    }

    dt {
      color: var(--text-muted);
    }

    dd {
      margin: 0;
    }

    h3 {
      margin: 0;
      font-size: 13px;
    }

    section {
      display: grid;
      gap: 6px;
    }

    ul {
      margin: 0;
      padding-inline-start: 1.2em;
    }

    .note {
      font-size: 13px;
      color: var(--text-muted);
    }
  }
</style>
