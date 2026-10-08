<!--
  Every bounce, in the Raw tab (docs/plan.md, Details panel), where the source counts chatter and a
  control has bounced: each bounce kept, the latest first, its control by its label, how long it
  was let go before it read pressed again, and how long ago, counted again each second while the
  list is open. The Buttons card rings each control that bounced in the bad colour. Folded until
  opened.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { deviceLabel, shownControls } from '$lib/model/labels';
  import { countsChatter } from '$lib/model/stats';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { LABEL_MARK } from '../control-glyph';
  import LabelledMessage from '../LabelledMessage.svelte';
  import { getScreen } from '../screen/screen-state.svelte';

  let { controller, labels }: { controller: Controller; labels: LabelSet } = $props();

  const screen = getScreen();
  const whole = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });
  const hundredths = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 2 });

  const info = $derived(controller.info);
  /** The family whose words the pad prints, for its buttons' names. */
  const printed = $derived(screen.recognise(info).printed);
  const rows = $derived(shownControls(info));
  const chatters = $derived(countsChatter(info.capabilities.buttonChanges));

  /** Whether the list is open, and the time it counts back from, read again each second while it
   * is. */
  let open = $state(false);
  let now = $state(0);
  $effect(() => {
    if (!open) return;
    now = performance.now() * 1000;
    const clock = setInterval(() => (now = performance.now() * 1000), 1000);
    return () => clearInterval(clock);
  });
  /** Every bounce kept, the latest first: its control, how long it was let go and how long ago. */
  const bounces = $derived.by(() => {
    void controller.version;
    return controller.stats.chatter.map((bounce) => {
      const row = rows.find(({ control }) => control.id === bounce.control);
      return {
        key: `${bounce.control} ${bounce.t}`,
        control: row
          ? { id: row.control.id, text: deviceLabel(row.control, { labels, printed }) }
          : { id: bounce.control, text: bounce.control },
        text: m.chatter_bounce({
          control: LABEL_MARK,
          ms: hundredths.format(bounce.gapUs / 1000),
          seconds: whole.format(Math.max(0, (now - bounce.t) / 1_000_000))
        })
      };
    });
  });
</script>

{#if chatters && bounces.length > 0}
  <details class="every" bind:open data-bounces>
    <summary>{m.buttons_every_bounce()}</summary>
    <ul>
      {#each bounces as bounce (bounce.key)}
        <li><LabelledMessage message={bounce.text} controls={[bounce.control]} {labels} /></li>
      {/each}
    </ul>
  </details>
{/if}

<style>
  @layer components {
    .every summary {
      inline-size: fit-content;
      font-size: 12px;
      font-weight: 600;
      color: var(--accent-text);
      cursor: pointer;
    }

    .every ul {
      display: grid;
      gap: 3px;
      margin: 6px 0 0;
      padding-inline-start: 1.1em;
      font-size: 12px;
    }
  }
</style>
