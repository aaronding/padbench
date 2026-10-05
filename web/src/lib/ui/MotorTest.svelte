<!--
  The motor test the PlayStation, Nintendo and Xbox stages share (docs/plan.md, The stage): a card
  for one side's motors, in the stick circles' place under the drawing, headed Left or Right, which
  screen readers reach as a group named so; or on a phone, one panel for both, with Left, Right and
  Both as segments, Both playing the two sides at once. Each motor is a part of its own, with its
  strength, Play and Sweep (MotorPart.svelte): a side's grip motor, and on an Xbox pad, where
  `triggers` names them, its trigger's under it, named by the pad's label, LT or RT. One motor
  plays at a time, the others resting, so each is felt alone; the test stops as it closes, which
  it also does as another pad is chosen, and as the page is hidden. Where the source reading the
  pad can play none of its motors, the card or the panel says so instead. The phone's panel says
  too that the pad did not take what played, and why a DualSense plays no frequencies; for the
  cards, the stage says each once for both.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { ToneSide } from '$lib/input/hid/formats';
  import { m } from '$lib/paraglide/messages.js';
  import FrequencyNote from './FrequencyNote.svelte';
  import MotorPart from './MotorPart.svelte';
  import PanelSource from './PanelSource.svelte';
  import { getPadWrites, type Side } from './pad-writes.svelte';

  let {
    controller,
    side: given,
    choose = false,
    triggers
  }: {
    controller: Controller;
    /** The side it plays, or with `choose`, the one it starts on. */
    side: Side;
    /** On a phone, one test for both sides, chosen by segments. */
    choose?: boolean;
    /** On an Xbox pad, its triggers' labels, whose motors the test plays beside the grips'. */
    triggers?: Record<Side, string>;
  } = $props();

  const writes = getPadWrites();
  const id = $props.id();

  const info = $derived(controller.info);
  const tones = $derived(writes.motors(info).tones);
  /** Whether its source can play any of the pad's motors: the grips', or an Xbox pad's
   * triggers'. */
  const plays = $derived(
    writes.motors(info).support !== 'none' ||
      (triggers !== undefined && writes.support(info, 'triggerRumble') !== 'none')
  );
  /** The side the segments chose, on a phone. */
  let chosen = $state<ToneSide | undefined>();
  const side = $derived<ToneSide>(chosen ?? given);

  const NAMES: Record<ToneSide, () => string> = {
    left: m.motors_left,
    right: m.motors_right,
    both: m.motors_both
  };
  const segments: ToneSide[] = ['left', 'right', 'both'];

  /** Each motor's name, where the card holds a trigger's beside the grip's. */
  const gripName = $derived(
    triggers ? (side === 'both' ? m.motors_grips() : m.motors_grip()) : undefined
  );
  const triggerName = $derived(
    triggers &&
      (side === 'both'
        ? m.motors_both_triggers({ left: triggers.left, right: triggers.right })
        : triggers[side])
  );

  /** Chooses the side on a phone, which stops what the other played. */
  function pick(next: ToneSide): void {
    if (next === side) return;
    writes.stop(info.id);
    chosen = next;
  }

  /** What the pad did not take, said in the phone's panel: a tone or a rumble. */
  const failed = $derived(writes.failedOn(info.id, tones ? 'tones' : 'motors'));
</script>

{#snippet motors()}
  <MotorPart {controller} {side} heading={gripName} />
  {#if triggers}
    <MotorPart {controller} {side} part="trigger" heading={triggerName} />
  {/if}
{/snippet}

{#if choose}
  <section class="motor-test card cut" aria-labelledby="{id}-heading" data-motor-test-panel>
    <h3 id="{id}-heading">{m.vibrate()}</h3>
    {#if !plays}
      <PanelSource sets="motors" />
    {:else}
      <div class="segments" role="group" aria-label={m.motors_side()}>
        {#each segments as key (key)}
          <button type="button" aria-pressed={side === key} onclick={() => pick(key)}
            >{NAMES[key]()}</button
          >
        {/each}
      </div>
      {@render motors()}
      <p class="said" role="status">
        {failed ? (tones ? m.motors_failed() : m.motors_rumble_failed()) : ''}
      </p>
      <FrequencyNote {controller} />
    {/if}
  </section>
{:else}
  <section
    class="motor-test card cut"
    role="group"
    aria-labelledby="{id}-heading"
    data-motor-card={side}
  >
    <h3 id="{id}-heading">{NAMES[side]()}</h3>
    {#if !plays}
      <PanelSource sets="motors" />
    {:else}
      {@render motors()}
    {/if}
  </section>
{/if}

<style>
  @layer components {
    .motor-test {
      display: grid;
      align-content: start;
      gap: 8px;
      min-inline-size: 0;
      font-size: 12px;
    }

    /* A card in the stage's style, as the light panel and the trigger test are. */
    .card {
      --c: 9px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      padding: 10px 12px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .segments {
      display: flex;
      flex-wrap: nowrap;
      gap: 0;
    }

    .segments button {
      flex: 1;
      min-block-size: 28px;
      padding-inline: 8px;
      font-size: 12px;
    }

    .segments button[aria-pressed='true'] {
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    .said {
      margin: 0;
      min-block-size: 1lh;
      color: var(--text-muted);
    }

    /* Empty, it takes no room, and stays in the accessibility tree, so what it says later is
       heard. */
    .said:empty {
      position: absolute;
    }

    @media (forced-colors: active) {
      .segments button[aria-pressed='true'] {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
      }
    }
  }
</style>
