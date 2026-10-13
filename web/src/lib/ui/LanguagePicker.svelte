<!--
  The language, in the bottom bar (docs/plan.md, Translations from day one): every language
  padbench is translated into, each named in itself, the open list naming one more fully where
  its short name could be mistaken, as Traditional Chinese's says it is Taiwan's.
  Choosing one saves it and goes to the same page at that language's address, such as /zh-Hans/,
  so a shared link opens in the language it was shared in. In a
  top bar, `bar`, it is as tall as the top bar's icon buttons, with a globe before the name; in the
  bottom bar, `compact`, it is that small, unboxed, with the globe too; otherwise, as in the phone's
  menu, boxed, with the name alone.
  The chosen language's short name is drawn over the dropdown, which lies under it unseen but for
  its box, so the box is as wide as that name and the open list can name each in full.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import { LANGUAGES } from '$lib/languages';
  import { getLocale, setLocale, type Locale } from '$lib/paraglide/runtime';
  import Icon from './Icon.svelte';

  let { bar = false, compact = false }: { bar?: boolean; compact?: boolean } = $props();

  const id = $props.id();

  /** A language's name in that language, as someone looking for their own will read it. */
  function nameOf(locale: Locale): string {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  }

  /** The open list's names, where a language's short name says less than its readers look for. */
  const FULL: Partial<Record<Locale, string>> = { 'zh-Hant': '繁體（台灣正體）' };
</script>

<label class="visually-hidden" for={id}>{m.language()}</label>
<span class="language" class:bar class:compact>
  {#if bar || compact}<Icon name="globe" />{/if}
  <span class="shown" lang={getLocale()} aria-hidden="true">{nameOf(getLocale())}</span>
  <select
    {id}
    value={getLocale()}
    onchange={(event) => setLocale(event.currentTarget.value as Locale)}
    data-language
  >
    {#each LANGUAGES as locale (locale)}
      <option value={locale} lang={locale}>{FULL[locale] ?? nameOf(locale)}</option>
    {/each}
  </select>
</span>

<style>
  @layer components {
    .language {
      position: relative;
      display: inline-flex;
    }

    /* The box: drawn by the page rather than the system, over the whole of the name, its own text
       unseen. Its list's names are seen as the system draws them. */
    select {
      --cut-control: 4px;
      position: absolute;
      inset: 0;
      appearance: none;
      box-sizing: border-box;
      inline-size: 100%;
      block-size: 100%;
      padding: 0;
      border: 1px solid var(--border);
      background-color: var(--surface-raised);
      color: transparent;
      font-size: 12px;
    }

    option {
      background-color: var(--surface-raised);
      color: var(--text);
    }

    /* The chosen language's name, over the box, with the arrow at its end: a set line height
       inside a set height, so the name is centred whatever the system's font does. */
    .shown {
      position: relative;
      z-index: 1;
      box-sizing: border-box;
      block-size: 24px;
      padding-inline: 6px 17px;
      border: 1px solid transparent;
      background-image:
        linear-gradient(45deg, transparent 50%, currentColor 50%),
        linear-gradient(-45deg, transparent 50%, currentColor 50%);
      background-size: 4px 4px;
      background-repeat: no-repeat;
      background-position:
        calc(100% - 9px) 55%,
        calc(100% - 5px) 55%;
      color: var(--text);
      font-size: 12px;
      line-height: 22px;
      white-space: nowrap;
      pointer-events: none;
    }

    /* In a top bar: as tall as its icon buttons, borderless until pointed at, with a globe before
       the name. */
    .bar :global(.icon) {
      position: absolute;
      z-index: 1;
      inset-block-start: 50%;
      inset-inline-start: 8px;
      inline-size: 16px;
      block-size: 16px;
      translate: 0 -50%;
      pointer-events: none;
    }

    .bar .shown {
      block-size: 32px;
      padding-inline: 28px 17px;
      line-height: 30px;
      font-size: 13px;
    }

    .bar select {
      border-color: transparent;
      background-color: transparent;
    }

    .bar select:hover {
      background-color: var(--accent-soft);
    }

    /* In the bottom bar: as small as the mode's box, unboxed, with the globe before the name. */
    .compact :global(.icon) {
      position: absolute;
      z-index: 1;
      inset-block-start: 50%;
      inset-inline-start: 5px;
      inline-size: 14px;
      block-size: 14px;
      translate: 0 -50%;
      color: var(--text-muted);
      pointer-events: none;
    }

    .compact .shown {
      padding-inline: 22px 17px;
      color: var(--text-muted);
      font: inherit;
      line-height: 22px;
    }

    .compact select {
      border-color: transparent;
      background-color: transparent;
    }

    .compact select:hover {
      background-color: var(--accent-soft);
    }

    .compact:hover .shown {
      color: var(--text);
    }

    /* The arrow sits at the end the text runs to, where the padding already is. */
    :global([dir='rtl']) .shown {
      background-position:
        5px 55%,
        9px 55%;
    }

    /* Forced colours would show the box's own name under the one drawn over it. */
    @media (forced-colors: active) {
      select {
        forced-color-adjust: none;
        border-color: CanvasText;
        background-color: Canvas;
        color: transparent;
      }

      .bar select,
      .compact select {
        border-color: transparent;
      }
    }
  }
</style>
