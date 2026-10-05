<!--
  A link from one part of Help to another, "Read more in Triggers", by its topic in the tree, so it
  can name only what exists.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import { ARTICLES, articleOf, helpHref, type Topic } from './tree';

  let { topic }: { topic: Topic } = $props();
</script>

<p class="see-also">
  <a href={helpHref(topic)}>{m.help_read_more({ page: ARTICLES[articleOf(topic)].title() })}</a>
</p>
