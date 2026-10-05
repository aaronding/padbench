<!--
  Help's article on opposite directions (docs/plan.md, Help center): the results the SOCD check
  gives (model/socd.ts), how the check goes, what GP2040-CE's settings read as, and tournaments'
  rules, in the words the Controller tab's block uses.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.socd;

  const results = [
    m.help_socd_results_both,
    m.help_socd_results_neutral,
    m.help_socd_results_last,
    m.help_socd_results_first,
    m.help_socd_results_one
  ];

  const settings = [
    m.help_socd_gp2040_ce_up,
    m.help_socd_gp2040_ce_neutral,
    m.help_socd_gp2040_ce_last,
    m.help_socd_gp2040_ce_first,
    m.help_socd_gp2040_ce_off
  ];
</script>

<Article id="socd">
  <p class="lead">{m.help_socd_lead()}</p>

  <h3 id="results">{anchors.results()}</h3>
  <p>{m.help_socd_results_1()}</p>
  <ul>
    {#each results as result, i (i)}
      <li>{result()}</li>
    {/each}
  </ul>

  <h3 id="check">{anchors.check()}</h3>
  <p>{m.help_socd_check_1()}</p>
  <p>{m.help_socd_check_2()}</p>
  <p>{m.help_socd_check_3()}</p>

  <h3 id="gp2040-ce">{anchors['gp2040-ce']()}</h3>
  <p>{m.help_socd_gp2040_ce_1()}</p>
  <ul>
    {#each settings as setting, i (i)}
      <li>{setting()}</li>
    {/each}
  </ul>
  <p>{m.help_socd_gp2040_ce_2()}</p>

  <h3 id="tournaments">{anchors.tournaments()}</h3>
  <p>{m.help_socd_tournaments_1()}</p>
</Article>
