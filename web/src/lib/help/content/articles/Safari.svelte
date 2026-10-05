<!--
  Help's article on Safari, iPhone and iPad (docs/plan.md, Help center, Troubleshooting, and Known
  limits to design around): the pads Apple's framework shows, what Safari reads of them, and what
  it cannot write.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.safari;
</script>

<Article id="safari">
  <p class="lead">{m.help_safari_lead()}</p>

  <h3 id="pads">{anchors.pads()}</h3>
  <p>{m.help_safari_pads_1()}</p>

  <h3 id="limits">{anchors.limits()}</h3>
  <p>{m.help_safari_limits_1()}</p>

  <h3 id="writes">{anchors.writes()}</h3>
  <p>{m.help_safari_writes_1()}</p>
</Article>
