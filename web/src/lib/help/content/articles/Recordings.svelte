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

  <h2 id="record">{anchors.record()}</h2>
  <p>{m.help_recordings_record_1()}</p>
  <p>{m.help_recordings_record_2()}</p>
  <SeeAlso topic="sources#debug" />

  <h2 id="open">{anchors.open()}</h2>
  <p>{m.help_recordings_open_1()}</p>

  <h2 id="limits">{anchors.limits()}</h2>
  <p>{m.help_recordings_limits_1()}</p>

  <h2 id="capture">{anchors.capture()}</h2>
  <p>{m.help_recordings_capture_1()}</p>
  <p>{m.help_recordings_capture_2()}</p>
</Article>
