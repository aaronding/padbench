<!--
  The language, in the bottom bar (docs/plan.md, Translations from day one): every language
  padbench is translated into, each named in itself. Choosing one goes to the same page at that
  language's address, such as /ja/, so a shared link opens in the language it was shared in.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, locales, setLocale, type Locale } from '$lib/paraglide/runtime';
  import Icon from './Icon.svelte';

  const id = $props.id();

  /** A language's name in that language, as someone looking for their own will read it. */
  function nameOf(locale: Locale): string {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(locale) ?? locale;
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  }
</script>

<span class="language">
  <Icon name="globe" />
  <label class="visually-hidden" for={id}>{m.language()}</label>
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
    .language {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .language :global(.icon) {
      inline-size: 13px;
      block-size: 13px;
    }

    select {
      min-block-size: 24px;
      padding-block: 0;
      padding-inline: 4px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text);
      font-size: 12px;
    }
  }
</style>
