<!--
  Help's article on recognising controllers (docs/plan.md, Help center, and Model matching): the
  ids and names a pad reports, what a pad presents as, "Which pad is this?", and numbered controls,
  the maps that name them and the guess at a pad none of them names.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';

  const { anchors } = ARTICLES.recognition;
</script>

<Article id="recognition">
  <p class="lead">{m.help_recognition_lead()}</p>

  <h3 id="ids">{anchors.ids()}</h3>
  <p>{m.help_recognition_ids_1()}</p>
  <p>{m.help_recognition_ids_2()}</p>

  <h3 id="presents-as">{anchors['presents-as']()}</h3>
  <p>{m.help_recognition_presents_as_1()}</p>
  <p>{m.help_recognition_presents_as_2()}</p>

  <h3 id="which-pad">{anchors['which-pad']()}</h3>
  <p>{m.help_recognition_which_pad_1()}</p>
  <p>{m.help_recognition_which_pad_2()}</p>

  <h3 id="numbered">{anchors.numbered()}</h3>
  <p>{m.help_recognition_numbered_1()}</p>
  <p>{m.help_recognition_numbered_2()}</p>
  <p>{m.help_recognition_numbered_3()}</p>
  <SeeAlso topic="recordings#capture" />
</Article>
