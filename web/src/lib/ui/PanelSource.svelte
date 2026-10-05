<!--
  What a panel of the PlayStation, Nintendo or Xbox stage says where the source reading the pad
  cannot set what it sets (docs/plan.md, The stage): that PadBench can't, there. The panel keeps its
  place, so the stage keeps its shape when it can. The Gamepad API never gets here: on a pad it
  reads, Light and Triggers choose WebHID instead, and the motor test shows only where the browser
  rumbles the pad (PadTools.svelte).
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';

  let { sets }: { sets: 'light' | 'triggers' | 'motors' } = $props();

  const TEXT = {
    light: m.light_later,
    triggers: m.triggers_later,
    motors: m.motors_later
  } as const;
</script>

<p class="source-note" data-panel-source="later">{TEXT[sets]()}</p>

<style>
  @layer components {
    .source-note {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
      text-wrap: pretty;
    }
  }
</style>
