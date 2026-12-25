<!--
  About (docs/plan.md, Dialogs), also at padbench.com/about, kept short: what PadBench is, its
  version and how to get in touch, in a language no native speaker has reviewed that AI translated
  it, and the third-party notices folded away. The donation link
  joins it once PadBench has traffic, and in the app the update check with the app's updates.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import TranslationNote from '../TranslationNote.svelte';
  import Dialog from './Dialog.svelte';
  import { version } from '../../../../package.json';

  let {
    open,
    onclose,
    primary = false
  }: { open: boolean; onclose: () => void; primary?: boolean } = $props();

  const CONTACT = 'contact@padbench.com';

  /** The open-source parts, by name, which are not translated, and licence: the code the website
   * and the app are built with, then the lists models.json is written from (see its sources). */
  const NOTICES = [
    ['Svelte', 'MIT'],
    ['SvelteKit', 'MIT'],
    ['devalue', 'MIT'],
    ['clsx', 'MIT'],
    ['Paraglide JS', 'MIT'],
    ['three.js', 'MIT'],
    ['Tauri', 'MIT / Apache-2.0'],
    ['serde', 'MIT / Apache-2.0'],
    ['SDL', 'Zlib'],
    ['SDL_GameControllerDB', 'Zlib'],
    ['usb.ids', 'BSD-3-Clause']
  ] as const;
</script>

<Dialog
  {open}
  {onclose}
  {primary}
  name="about"
  title={m.about_title()}
  address="padbench.com/about"
>
  <p>{m.about_what()}</p>
  <dl class="facts">
    <dt>{m.about_version()}</dt>
    <dd class="num">{version}</dd>
    <dt>{m.about_contact()}</dt>
    <dd><a href="mailto:{CONTACT}">{CONTACT}</a></dd>
  </dl>
  <TranslationNote />
  <details>
    <summary>{m.about_notices()}</summary>
    <ul>
      {#each NOTICES as [name, licence] (name)}
        <li><bdi>{name}</bdi> · {m.about_licence({ licence })}</li>
      {/each}
    </ul>
    <p>{m.about_not_affiliated()}</p>
  </details>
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

    details {
      display: grid;
      gap: 6px;
      font-size: 13px;
      color: var(--text-muted);
    }

    summary {
      cursor: pointer;
    }

    ul {
      margin-block: 6px;
      margin-inline: 0;
      padding-inline-start: 1.2em;
    }
  }
</style>
