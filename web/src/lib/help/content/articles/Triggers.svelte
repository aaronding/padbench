<!--
  Help's article on triggers (docs/plan.md, Help center): their travel, the points where one counts
  as pressed and released (`TRIGGER_PRESS` and `TRIGGER_RELEASE` in input/contract.ts), and the
  triggers that only click.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.triggers;
</script>

<Article id="triggers">
  <p class="lead">{m.help_triggers_lead()}</p>

  <h2 id="range">{anchors.range()}</h2>
  <p>{m.help_triggers_range_1()}</p>

  <h2 id="press-points">{anchors['press-points']()}</h2>
  <p>{m.help_triggers_press_points_1()}</p>
  <p>{m.help_triggers_press_points_2()}</p>

  <h2 id="clicks">{anchors.clicks()}</h2>
  <p>{m.help_triggers_clicks_1()}</p>
  <SeeAlso topic="trigger-test" />
</Article>
