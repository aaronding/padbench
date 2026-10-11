<!--
  The language, in the bottom bar (docs/plan.md, Translations from day one): every language
  padbench is translated into, each named in itself. Choosing one goes to the same page at that
  language's address, such as /ja/, so a shared link opens in the language it was shared in. In a
  top bar, `bar`, it is as tall as the top bar's icon buttons, with a globe before the name; in the
  bottom bar, `compact`, it is that small, unboxed, with the globe too; otherwise, as in the phone's
  menu, boxed, with the name alone.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, locales, setLocale, type Locale } from '$lib/paraglide/runtime';
  import Icon from './Icon.svelte';

  let { bar = false, compact = false }: { bar?: boolean; compact?: boolean } = $props();

  const id = $props.id();

  /** A language's name in that language, as someone looking for their own will read it. */
  function nameOf(locale: Locale): string {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  }
</script>

<label class="visually-hidden" for={id}>{m.language()}</label>
<span class="language" class:bar class:compact>
  {#if bar || compact}<Icon name="globe" />{/if}
  <select
    {id}
    value={getLocale()}
    onchange={(event) => setLocale(event.currentTarget.value as Locale)}
    data-language
  >
    {#each locales as locale (locale)}
      <option value={locale} lang={locale}>{nameOf(locale)}</option>
    {/each}
  </select>
</span>

<style>
  @layer components {
    /* Drawn by the page rather than the system, with a set line height inside a set height, so
       the name is centred whatever the system's own dropdown and font do. */
    select {
      --cut-control: 4px;
      appearance: none;
      box-sizing: border-box;
      block-size: 24px;
      padding-block: 0;
      padding-inline: 6px 20px;
      line-height: 22px;
      border: 1px solid var(--border);
      background-color: var(--surface-raised);
      background-image:
        linear-gradient(45deg, transparent 50%, currentColor 50%),
        linear-gradient(-45deg, transparent 50%, currentColor 50%);
      background-size: 4px 4px;
      background-repeat: no-repeat;
      background-position:
        calc(100% - 11px) 55%,
        calc(100% - 7px) 55%;
      color: var(--text);
      font-size: 12px;
    }

    .language {
      position: relative;
      display: inline-flex;
    }

    /* In a top bar: as tall as its icon buttons, borderless until pointed at, with a globe before
       the name. */
    .bar :global(.icon) {
      position: absolute;
      inset-block-start: 50%;
      inset-inline-start: 9px;
      inline-size: 16px;
      block-size: 16px;
      translate: 0 -50%;
      pointer-events: none;
    }

    .bar select {
      block-size: 32px;
      padding-inline: 31px 22px;
      line-height: 30px;
      border-color: transparent;
      background-color: transparent;
      font-size: 13px;
    }

    .bar select:hover {
      background-color: var(--accent-soft);
    }

    /* In the bottom bar: as small as the mode's box, unboxed, with the globe before the name. */
    .compact :global(.icon) {
      position: absolute;
      inset-block-start: 50%;
      inset-inline-start: 6px;
      inline-size: 14px;
      block-size: 14px;
      translate: 0 -50%;
      color: var(--text-muted);
      pointer-events: none;
    }

    .compact select {
      padding-inline: 25px 20px;
      border-color: transparent;
      background-color: transparent;
      color: var(--text-muted);
      font: inherit;
    }

    .compact select:hover {
      background-color: var(--accent-soft);
      color: var(--text);
    }

    :global([dir='rtl']) .compact select {
      padding-inline: 25px 20px;
    }

    /* The arrow sits at the end the text runs to. */
    :global([dir='rtl']) select {
      padding-inline: 20px 6px;
      background-position:
        7px 55%,
        11px 55%;
    }

    :global([dir='rtl']) .bar select {
      padding-inline: 31px 22px;
    }
  }
</style>
