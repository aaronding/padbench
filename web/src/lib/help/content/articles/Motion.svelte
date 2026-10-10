<!--
  Help's article on the motion sensors (docs/plan.md, Help center): what the gyroscope and the
  accelerometer read in the Motion tab, where they can be read, how the 3D pad keeps its tilt and
  why its yaw drifts, the gyroscope's own drift (model/orientation.ts), and the calibration a pad
  stores, which padbench applies where it reads the pad through WebHID, its gyroscope's bias left
  in, as it is on a Switch 2 Pro Controller, which stores nothing else.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.motion;
</script>

<Article id="motion">
  <p class="lead">{m.help_motion_lead()}</p>

  <h3 id="sensors">{anchors.sensors()}</h3>
  <p>{m.help_motion_sensors_1()}</p>
  <p>{m.help_motion_sensors_2()}</p>

  <h3 id="reading">{anchors.reading()}</h3>
  <p>{m.help_motion_reading_1()}</p>
  <SeeAlso topic="not-measurable#extras" />

  <h3 id="tilt">{anchors.tilt()}</h3>
  <p>{m.help_motion_tilt_1()}</p>
  <p>{m.help_motion_tilt_2()}</p>

  <h3 id="gyro-drift">{anchors['gyro-drift']()}</h3>
  <p>{m.help_motion_gyro_drift_1()}</p>

  <h3 id="calibration">{anchors.calibration()}</h3>
  <p>{m.help_motion_calibration_1()}</p>
  <p>{m.help_motion_calibration_2()}</p>
  <p>{m.help_motion_calibration_3()}</p>
</Article>
