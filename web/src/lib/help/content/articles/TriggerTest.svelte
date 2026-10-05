<!--
  Help's article on the trigger and motor tests (docs/plan.md, Help center, Measurements, Trigger
  test and Vibration test): a DualSense's trigger effects, each in a line, turning them off, and the
  motor test of the PlayStation, Nintendo and Xbox stages (ui/MotorTest.svelte): strength,
  frequency where the pad plays tones, a DualSense's through its audio, an Xbox pad's trigger
  motors, and the sweeps.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES['trigger-test'];

  const effects = [
    m.help_trigger_test_off,
    m.help_trigger_test_feedback,
    m.help_trigger_test_weapon,
    m.help_trigger_test_vibration,
    m.help_trigger_test_slope,
    m.help_trigger_test_multi_feedback,
    m.help_trigger_test_multi_vibration,
    m.help_trigger_test_bow,
    m.help_trigger_test_galloping,
    m.help_trigger_test_machine
  ];
</script>

<Article id="trigger-test">
  <p class="lead">{m.help_trigger_test_lead()}</p>
  <SeeAlso topic="compatibility#features" />

  <h3 id="effects">{anchors.effects()}</h3>
  <p>{m.help_trigger_test_effects_1()}</p>
  <ul>
    {#each effects as effect, i (i)}
      <li>{effect()}</li>
    {/each}
  </ul>

  <h3 id="off">{anchors.off()}</h3>
  <p>{m.help_trigger_test_effects_off_1()}</p>
  <SeeAlso topic="full-report" />

  <h3 id="motors">{anchors.motors()}</h3>
  <p>{m.help_trigger_test_motors_1()}</p>
  <p>{m.help_trigger_test_motors_2()}</p>
  <p>{m.help_trigger_test_motors_3()}</p>
  <p>{m.help_trigger_test_motors_4()}</p>
  <p>{m.help_trigger_test_motors_5()}</p>
  <SeeAlso topic="vibration#motors" />
</Article>
