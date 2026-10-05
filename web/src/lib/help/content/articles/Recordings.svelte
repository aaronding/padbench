<!--
  Help's article on recordings and captures (docs/plan.md, Help center, and Recordings): recording
  a pad to a file, playing one back, what a recording cannot do, and the guided capture of a pad's
  raw reports.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.recordings;
</script>

<Article id="recordings">
  <p class="lead">{m.help_recordings_lead()}</p>

  <h3 id="record">{anchors.record()}</h3>
  <p>{m.help_recordings_record_1()}</p>
  <p>{m.help_recordings_record_2()}</p>
  <SeeAlso topic="sources#debug" />

  <h3 id="open">{anchors.open()}</h3>
  <p>{m.help_recordings_open_1()}</p>

  <h3 id="limits">{anchors.limits()}</h3>
  <p>{m.help_recordings_limits_1()}</p>

  <h3 id="capture">{anchors.capture()}</h3>
  <p>{m.help_recordings_capture_1()}</p>
  <p>{m.help_recordings_capture_2()}</p>
</Article>
