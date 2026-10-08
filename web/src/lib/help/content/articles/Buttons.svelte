<!--
  Help's article on buttons (docs/plan.md, Help center): the controls seen, how long each press was
  held, chatter, a switch that bounces, which sources read every change and which take readings,
  and debounce, as the tester measures them (model/stats.ts) and in the words its cards and tabs
  use.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.buttons;
</script>

<Article id="buttons">
  <p class="lead">{m.help_buttons_lead()}</p>

  <h3 id="seen">{anchors.seen()}</h3>
  <p>{m.help_buttons_seen_1()}</p>
  <p>{m.help_buttons_seen_2()}</p>

  <h3 id="press-times">{anchors['press-times']()}</h3>
  <p>{m.help_buttons_press_times_1()}</p>
  <p>{m.help_buttons_press_times_2()}</p>
  <p>{m.help_buttons_press_times_3()}</p>

  <h3 id="chatter">{anchors.chatter()}</h3>
  <p>{m.help_buttons_chatter_1()}</p>
  <p>{m.help_buttons_chatter_2()}</p>
  <p>{m.help_buttons_chatter_3()}</p>

  <h3 id="readings">{anchors.readings()}</h3>
  <p>{m.help_buttons_readings_1()}</p>

  <h3 id="debounce">{anchors.debounce()}</h3>
  <p>{m.help_buttons_debounce_1()}</p>
</Article>
