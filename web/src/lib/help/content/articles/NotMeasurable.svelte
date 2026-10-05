<!--
  Help's article on "Not measurable here" (docs/plan.md, Help center, Troubleshooting): every figure
  a source cannot give, the polling rate and chatter, motion, touch and battery, and the buttons
  the browser leaves out, by the words the screen uses, and where each can be measured.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES['not-measurable'];
</script>

<Article id="not-measurable">
  <p class="lead">{m.help_not_measurable_lead()}</p>

  <h3 id="rate">{anchors.rate()}</h3>
  <p>{m.help_not_measurable_rate_1()}</p>
  <SeeAlso topic="polling-rate#not-measurable" />

  <h3 id="extras">{anchors.extras()}</h3>
  <p>{m.help_not_measurable_extras_1()}</p>
  <SeeAlso topic="full-report" />

  <h3 id="buttons">{anchors.buttons()}</h3>
  <p>{m.help_not_measurable_buttons_1()}</p>

  <h3 id="where">{anchors.where()}</h3>
  <p>{m.help_not_measurable_where_1()}</p>
  <SeeAlso topic="sources#webhid" />
</Article>
