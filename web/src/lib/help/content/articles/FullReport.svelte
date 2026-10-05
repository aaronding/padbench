<!--
  Help's article on a Sony pad that switched its report (docs/plan.md, Help center,
  Troubleshooting, and the Bluetooth Sony warning): what switches a Bluetooth DualSense or
  DualShock 4 to its full report, why PadBench asks first, what changes, and how it switches back.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES['full-report'];
</script>

<Article id="full-report">
  <p class="lead">{m.help_full_report_lead()}</p>

  <h3 id="switches">{anchors.switches()}</h3>
  <p>{m.help_full_report_switches_1()}</p>

  <h3 id="asks">{anchors.asks()}</h3>
  <p>{m.help_full_report_asks_1()}</p>

  <h3 id="afterwards">{anchors.afterwards()}</h3>
  <p>{m.help_full_report_afterwards_1()}</p>
  <SeeAlso topic="sources#debug" />

  <h3 id="back">{anchors.back()}</h3>
  <p>{m.help_full_report_back_1()}</p>
</Article>
