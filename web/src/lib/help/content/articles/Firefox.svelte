<!--
  Help's article on Firefox (docs/plan.md, Help center, Troubleshooting, and Known limits to design
  around): when it stops reading a pad, when it shows none, and what it cannot measure.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.firefox;
</script>

<Article id="firefox">
  <p class="lead">{m.help_firefox_lead()}</p>

  <h3 id="stops">{anchors.stops()}</h3>
  <p>{m.help_firefox_stops_1()}</p>

  <h3 id="no-pads">{anchors['no-pads']()}</h3>
  <p>{m.help_firefox_no_pads_1()}</p>

  <h3 id="limits">{anchors.limits()}</h3>
  <p>{m.help_firefox_limits_1()}</p>
</Article>
