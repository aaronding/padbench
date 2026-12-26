<!--
  Help's article on sticks (docs/plan.md, Help center): where a stick rests once let go and its
  drift, the dead zone a game leaves it, how far and how round it reaches along its edge, what an
  estimate is, read without the pad's own calibration, and each axis in the Raw tab, as the tester
  measures them (model/rest.ts and model/stats.ts) and in the words the Sticks card uses.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import Article from '../../Article.svelte';
  import EdgeFigure from '../figures/EdgeFigure.svelte';
  import RestFigure from '../figures/RestFigure.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.sticks;
</script>

<Article id="sticks">
  <p class="lead">{m.help_sticks_lead()}</p>
  <p class="web-only">
    <a href={resolve(localizeHref('/stick-drift-test') as Pathname)}>{m.help_try_drift()} →</a>
  </p>

  <h2 id="drift">{anchors.drift()}</h2>
  <p>{m.help_sticks_drift_1()}</p>
  <p>{m.help_sticks_drift_2()}</p>
  <RestFigure />
  <p>{m.help_sticks_drift_3()}</p>
  <p>{m.help_sticks_drift_4()}</p>

  <h2 id="dead-zone">{anchors['dead-zone']()}</h2>
  <p>{m.help_sticks_dead_zone_1()}</p>
  <p>{m.help_sticks_dead_zone_2()}</p>

  <h2 id="edge">{anchors.edge()}</h2>
  <p>{m.help_sticks_edge_1()}</p>
  <p>{m.help_sticks_edge_2()}</p>
  <EdgeFigure />
  <p>{m.help_sticks_edge_3()}</p>

  <h2 id="estimates">{anchors.estimates()}</h2>
  <p>{m.help_sticks_estimates_1()}</p>
  <p>{m.help_sticks_estimates_2()}</p>

  <h2 id="axes">{anchors.axes()}</h2>
  <p>{m.help_sticks_axes_1()}</p>
</Article>
