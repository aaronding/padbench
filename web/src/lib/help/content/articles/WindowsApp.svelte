<!--
  Help's article on the Windows app (docs/plan.md, Help center, Getting started): what it adds to
  the website and what it needs. On the website it says the app hasn't been released, and what
  WebHID reads without it; in the app, neither.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';
  import WebOrApp from '../../WebOrApp.svelte';

  const { anchors } = ARTICLES['windows-app'];

  const adds = [
    m.help_windows_app_adds_rate,
    m.help_windows_app_adds_xbox,
    m.help_windows_app_adds_extras,
    m.help_windows_app_adds_focus,
    m.help_windows_app_adds_keyboard
  ];
</script>

<Article id="windows-app">
  <WebOrApp class="lead" web={m.help_windows_app_lead} app={m.help_windows_app_lead_app} />

  <h3 id="adds">{anchors.adds()}</h3>
  <ul>
    {#each adds as add, i (i)}
      <li>{add()}</li>
    {/each}
  </ul>
  <WebOrApp web={m.help_windows_app_adds_web} />
  <SeeAlso topic="sources#engine" />

  <h3 id="needs">{anchors.needs()}</h3>
  <p>{m.help_windows_app_needs_1()}</p>
</Article>
