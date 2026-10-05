<!--
  Help's article on vibration and lights (docs/plan.md, Help center): the vibration test
  (ui/vibrate.ts), which the motor test replaces on the PlayStation, Nintendo and Xbox stages, what
  each pad should feel like, where padbench can write to a pad, the contract's `write`,
  `after_switch` and `none`, and the lights it can set and test.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.vibration;

  const feel = [
    m.help_vibration_feel_ds4_xbox,
    m.help_vibration_feel_dualsense,
    m.help_vibration_feel_triggers,
    m.help_vibration_feel_switch,
    m.help_vibration_feel_none
  ];
</script>

<Article id="vibration">
  <p class="lead">{m.help_vibration_lead()}</p>

  <h3 id="motors">{anchors.motors()}</h3>
  <p>{m.help_vibration_motors_1()}</p>
  <p>{m.help_vibration_motors_2()}</p>
  <p>{m.help_vibration_motors_3()}</p>
  <SeeAlso topic="trigger-test#motors" />

  <h3 id="feel">{anchors.feel()}</h3>
  <ul>
    {#each feel as pad, i (i)}
      <li>{pad()}</li>
    {/each}
  </ul>

  <h3 id="where">{anchors.where()}</h3>
  <p>{m.help_vibration_where_1()}</p>
  <p>{m.help_vibration_where_2()}</p>
  <SeeAlso topic="compatibility#features" />
  <SeeAlso topic="full-report" />

  <h3 id="lights">{anchors.lights()}</h3>
  <p>{m.help_vibration_lights_1()}</p>
  <p>{m.help_vibration_lights_2()}</p>
  <p>{m.help_vibration_lights_3()}</p>
</Article>
