<!--
  What the tester says of a known issue that holds for a pad here (docs/plan.md, Help center, Known
  issues), where it shows what the issue affects: the issue's words, edged in the warning colour,
  and a link to the pad's part of Help's Known issues, which opens as every link into Help does.
  Nothing where none holds.
-->
<script lang="ts">
  import type { Affects } from '$lib/help/issues';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { issueModel, issuesHref, issuesOf } from './known-issues';
  import { getScreen } from './screen/screen-state.svelte';
  import { intoHelp } from './screen/window';

  let { controller, affects }: { controller: Controller; affects: Affects } = $props();

  const screen = getScreen();
  const known = $derived(screen.recognise(controller.info));
  const model = $derived(issueModel(known));
  const issues = $derived(issuesOf(controller.info, known, affects));
</script>

{#if model}
  {#each issues as issue (issue.id)}
    <p class="known-issue" data-issue={issue.id}>
      {issue.says()}
      <a href={issuesHref(model)} target="_blank" rel="noopener" onclick={intoHelp}
        >{m.issue_help()}</a
      >
    </p>
  {/each}
{/if}

<style>
  @layer components {
    .known-issue {
      margin: 0;
      padding-inline-start: 8px;
      border-inline-start: 2px solid var(--warn);
      font-size: 12px;
      line-height: 1.4;
      text-wrap: pretty;
    }

    a {
      color: var(--accent-text);
      white-space: nowrap;
    }
  }
</style>
