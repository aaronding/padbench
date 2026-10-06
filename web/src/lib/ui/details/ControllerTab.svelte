<!--
  The Controller tab (docs/plan.md, Details panel), in order: what the pad is (Identity.svelte);
  for the keyboard, its test area and key mapping, unless it plays from a recording; its details,
  to send (SendDetails.svelte); its buttons (ButtonsGrid.svelte); what it does
  with opposite directions held together; and what its source measures (SourceCard.svelte). The
  pad's name on the stage opens it at what the pad is, and the Buttons tile at its buttons.

  Opposite directions: a pad whose directions are buttons pressed apart, as a leverless board's
  and a keyboard's are, gets the SOCD check's block, and so does any other once it reported a pair
  together or the check was started for it. Any other pad with a d-pad gets a line of what is
  known, with the way to the check, since a board that presents as an Xbox pad looks like one
  until it is checked; a lever or a rocker d-pad cannot press both.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import SourceCard from '../SourceCard.svelte';
  import KeyboardMode from '../KeyboardMode.svelte';
  import { getScreen } from '../screen/screen-state.svelte';
  import { outcomeText } from '../socd-text';
  import ButtonsGrid from './ButtonsGrid.svelte';
  import Identity from './Identity.svelte';
  import OppositeDirections from './OppositeDirections.svelte';
  import SendDetails from './SendDetails.svelte';

  let {
    controller,
    labels,
    name,
    heading
  }: { controller: Controller; labels: LabelSet; name: string; heading: string } = $props();

  const screen = getScreen();
  const controllers = getControllers();
  const info = $derived(controller.info);

  /** Whether the SOCD check's block shows, rather than a line of what is known. */
  const opposite = $derived.by(() => {
    void controller.version;
    if (!controller.hasDpad) return false;
    const { layout } = screen.drawn(info);
    const { socd } = controller;
    return (
      layout === 'leverless' ||
      layout === 'leverless-keys' ||
      info.keyboard === true ||
      socd.started ||
      socd.pairs.horizontal.together + socd.pairs.vertical.together > 0
    );
  });
  /** Whether the keyboard's test area is elsewhere: in the SOCD check's block, beside its steps,
   * while the check runs, and in the motion or shoot 'em up test's dialog while it watches the
   * keyboard. */
  const areaElsewhere = $derived.by(() => {
    void controller.version;
    return (
      controller.socd.step !== undefined ||
      controllers.fightingTest.device === info.id ||
      controllers.dodgeTest.device === info.id
    );
  });
  const socd = $derived.by(() => {
    void controller.version;
    return m.socd_summary({
      horizontal: outcomeText(controller.socd, 'horizontal'),
      vertical: outcomeText(controller.socd, 'vertical')
    });
  });

  let buttons: HTMLElement | undefined = $state();

  // A press on the stage that opened the tab at a part of it brings that part into view: what the
  // pad is, at the tab's top, or its buttons.
  $effect(() => {
    const part = screen.part;
    if (part !== 'identity' && part !== 'buttons') return;
    void tick().then(() => {
      if (part === 'buttons') buttons?.scrollIntoView({ block: 'start' });
      else document.getElementById('details-tab')?.scrollTo({ top: 0 });
      screen.part = undefined;
    });
  });
</script>

<Identity {controller} />

{#if info.keyboard && !info.recording}
  <KeyboardMode area={!areaElsewhere} />
{/if}

<SendDetails {controller} />

<section class="buttons" aria-labelledby="details-buttons-title" bind:this={buttons}>
  <h3 id="details-buttons-title">{m.details_buttons()}</h3>
  <ButtonsGrid {controller} {labels} {name} />
</section>

{#if opposite}
  <OppositeDirections {controller} />
{:else if controller.hasDpad}
  <section aria-labelledby="socd-title">
    <h3 id="socd-title">{m.socd_title()}</h3>
    <p data-socd-summary>{socd}</p>
    <p><button type="button" onclick={() => controller.checkSocd()}>{m.socd_check()}</button></p>
  </section>
{/if}

<SourceCard {controller} describedBy={heading} />

<style>
  @layer components {
    section {
      display: grid;
      gap: 8px;
    }

    /* Brought into view below the panel's padding, not flush with its edge. */
    .buttons {
      scroll-margin-block-start: 12px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    p {
      margin: 0;
      font-size: 13px;
    }
  }
</style>
