<!--
  Help's article on how a pad talks to a computer (docs/plan.md, Help center): reports and the
  polling rate, USB, Bluetooth and dongles, HID and XInput, and why one pad can read differently
  on each connection and in each browser.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.reports;
</script>

<Article id="reports">
  <p class="lead">{m.help_reports_lead()}</p>

  <h3 id="reports">{anchors.reports()}</h3>
  <p>{m.help_reports_reports_1()}</p>
  <p>{m.help_reports_reports_2()}</p>
  <p>{m.help_reports_reports_3()}</p>
  <SeeAlso topic="polling-rate" />

  <h3 id="connections">{anchors.connections()}</h3>
  <p>{m.help_reports_connections_1()}</p>
  <p>{m.help_reports_connections_2()}</p>
  <p>{m.help_reports_connections_3()}</p>

  <h3 id="hid-xinput">{anchors['hid-xinput']()}</h3>
  <p>{m.help_reports_hid_xinput_1()}</p>
  <p>{m.help_reports_hid_xinput_2()}</p>

  <h3 id="same-pad">{anchors['same-pad']()}</h3>
  <p>{m.help_reports_same_pad_1()}</p>
  <p>{m.help_reports_same_pad_2()}</p>
  <SeeAlso topic="recognition#presents-as" />
</Article>
