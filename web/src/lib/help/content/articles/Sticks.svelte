<!--
  Help's article on sticks (docs/plan.md, Help center): where a stick rests once let go and its
  drift, the dead zone a game leaves it, how far and how round it reaches along its edge, what an
  estimate is, read without the pad's own calibration, and each axis in the Raw tab, as the tester
  measures them (model/rest.ts and model/stats.ts) and in the words the Sticks card uses.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import EdgeFigure from '../figures/EdgeFigure.svelte';
  import RestFigure from '../figures/RestFigure.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.sticks;
</script>

<Article id="sticks">
  <p class="lead">{m.help_sticks_lead()}</p>

  <h3 id="drift">{anchors.drift()}</h3>
  <p>{m.help_sticks_drift_1()}</p>
  <p>{m.help_sticks_drift_2()}</p>
  <RestFigure />
  <p>{m.help_sticks_drift_3()}</p>
  <p>{m.help_sticks_drift_4()}</p>

  <h3 id="dead-zone">{anchors['dead-zone']()}</h3>
  <p>{m.help_sticks_dead_zone_1()}</p>
  <p>{m.help_sticks_dead_zone_2()}</p>

  <h3 id="edge">{anchors.edge()}</h3>
  <p>{m.help_sticks_edge_1()}</p>
  <p>{m.help_sticks_edge_2()}</p>
  <EdgeFigure />
  <p>{m.help_sticks_edge_3()}</p>

  <h3 id="estimates">{anchors.estimates()}</h3>
  <p>{m.help_sticks_estimates_1()}</p>
  <p>{m.help_sticks_estimates_2()}</p>

  <h3 id="axes">{anchors.axes()}</h3>
  <p>{m.help_sticks_axes_1()}</p>
</Article>
