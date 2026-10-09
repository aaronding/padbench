<!--
  Help's article on a controller that is not detected (docs/plan.md, Help center, Troubleshooting,
  and Known limits to design around): what to try, in order, from the press a browser waits for to
  a Bluetooth pad that stays after it is turned off.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES['not-detected'];
</script>

<Article id="not-detected">
  <p class="lead">{m.help_not_detected_lead()}</p>
  <SeeAlso topic="compatibility#computers" />

  <h3 id="press">{anchors.press()}</h3>
  <p>{m.help_not_detected_press_1()}</p>

  <h3 id="connection">{anchors.connection()}</h3>
  <p>{m.help_not_detected_connection_1()}</p>
  <SeeAlso topic="connect#mac" />

  <h3 id="other-apps">{anchors['other-apps']()}</h3>
  <p>{m.help_not_detected_other_apps_1()}</p>

  <h3 id="browser">{anchors.browser()}</h3>
  <p>{m.help_not_detected_browser_1()}</p>
  <SeeAlso topic="safari" />
  <SeeAlso topic="firefox#stops" />
  <SeeAlso topic="known-issues" />

  <h3 id="webhid">{anchors.webhid()}</h3>
  <p>{m.help_not_detected_webhid_1()}</p>

  <h3 id="ghost">{anchors.ghost()}</h3>
  <p>{m.help_not_detected_ghost_1()}</p>
</Article>
