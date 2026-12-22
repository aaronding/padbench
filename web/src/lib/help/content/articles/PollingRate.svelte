<!--
  Help's article on the polling rate and timing (docs/plan.md, Help center): the rate and what each
  kind of count means, a section for each of the contract's report rates (`reports`,
  `state_changes`, `capped` and `none`), how evenly reports come, each of the Polling rate card's
  figures and its bars under a heading of its own, and why there is no latency figure.
-->
<script lang="ts">
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { m } from '$lib/paraglide/messages.js';
  import { localizeHref } from '$lib/paraglide/runtime';
  import Article from '../../Article.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES['polling-rate'];
</script>

<Article id="polling-rate">
  <p class="lead">{m.help_polling_rate_lead()}</p>
  <p class="web-only">
    <a href={resolve(localizeHref('/polling-rate-test') as Pathname)}>{m.help_try_polling()} →</a>
  </p>

  <h2 id="rate">{anchors.rate()}</h2>
  <p>{m.help_polling_rate_rate_1()}</p>
  <p>{m.help_polling_rate_rate_2()}</p>

  <h2 id="every-report">{anchors['every-report']()}</h2>
  <p>{m.help_polling_rate_every_report_1()}</p>

  <h2 id="state-changes">{anchors['state-changes']()}</h2>
  <p>{m.help_polling_rate_state_changes_1()}</p>

  <h2 id="capped">{anchors.capped()}</h2>
  <p>{m.help_polling_rate_capped_1()}</p>

  <h2 id="not-measurable">{anchors['not-measurable']()}</h2>
  <p>{m.help_polling_rate_not_measurable_1()}</p>

  <h2 id="timing">{anchors.timing()}</h2>
  <p>{m.help_polling_rate_timing_1()}</p>
  <h3>{m.help_polling_rate_median()}</h3>
  <p>{m.help_polling_rate_median_1()}</p>
  <h3>{m.help_polling_rate_jitter()}</h3>
  <p>{m.help_polling_rate_jitter_1()}</p>
  <h3>{m.help_polling_rate_longest()}</h3>
  <p>{m.help_polling_rate_longest_1()}</p>
  <h3>{m.help_polling_rate_histogram()}</h3>
  <p>{m.help_polling_rate_histogram_1()}</p>

  <h2 id="latency">{anchors.latency()}</h2>
  <p>{m.help_polling_rate_latency_1()}</p>
</Article>

<style>
  :global(:root[data-app]) .web-only {
    display: none;
  }
</style>
