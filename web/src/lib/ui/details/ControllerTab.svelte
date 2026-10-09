<!--
  The Controller tab (docs/plan.md, Details panel), in order: what the pad is, with its report
  rate and the source reading it (Identity.svelte); for the keyboard, its test area and key
  mapping, unless it plays from a recording; its details, to send (SendDetails.svelte); and what it
  does with opposite directions held together. The pad's name on the stage opens it at what the
  pad is.

  Opposite directions: once something is known of what the pad does with them held together, from
  the SOCD check or from both reported while it was used, the results (SocdResults.svelte), with
  Check again, which opens the check's dialog; until then nothing, since Tests has the check, and a
  leverless layout or the keyboard the Opposite directions card beside the drawing (Cards.svelte).
-->
<script lang="ts">
  import { tick } from 'svelte';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import KeyboardMode from '../KeyboardMode.svelte';
  import { getScreen } from '../screen/screen-state.svelte';
  import { openDialog } from '../dialogs/dialogs';
  import SocdResults from '../SocdResults.svelte';
  import Identity from './Identity.svelte';
  import SendDetails from './SendDetails.svelte';

  let { controller, heading }: { controller: Controller; heading: string } = $props();

  const screen = getScreen();
  const controllers = getControllers();
  const info = $derived(controller.info);

  /** Whether anything is known of what the pad does with opposite directions held together: a
   * check's result, or both reported while it was used; and whether a check was ever run. */
  const opposite = $derived.by(() => {
    void controller.version;
    const { socd } = controller;
    return {
      known: (['horizontal', 'vertical'] as const).some(
        (pair) => socd.pairs[pair].outcome !== undefined || socd.pairs[pair].together > 0
      ),
      checked: socd.started
    };
  });
  /** Whether the keyboard's test area is elsewhere: in the SOCD check's dialog, beside its steps,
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
  // The pad's name on the stage opens the tab at what the pad is, at its top; the Buttons card's
  // mark, at what it says of the pad's buttons, which takes focus so it is read out.
  $effect(() => {
    const part = screen.part;
    if (part === undefined) return;
    void tick().then(() => {
      if (part === 'identity') {
        document.getElementById('details-tab')?.scrollTo({ top: 0 });
      } else {
        // The one shown: in the panel, or on a phone in its section.
        const said = [...document.querySelectorAll<HTMLElement>('[data-buttons-said]')].find(
          (element) => element.offsetParent !== null
        );
        said?.scrollIntoView({ block: 'nearest' });
        said?.focus({ preventScroll: true });
      }
      screen.part = undefined;
    });
  });
</script>

<Identity {controller} {heading} />

{#if info.keyboard && !info.recording}
  <KeyboardMode area={!areaElsewhere} />
{/if}

<SendDetails {controller} />

{#if opposite.known}
  <section aria-labelledby="socd-title" data-socd-results>
    <h3 id="socd-title">{m.socd_title()}</h3>
    <SocdResults {controller} />
    <p>
      <button type="button" aria-haspopup="dialog" onclick={() => openDialog('socd', info.id)}>
        {opposite.checked ? m.socd_check_again() : m.socd_check()}
      </button>
    </p>
  </section>
{/if}

<style>
  @layer components {
    section {
      display: grid;
      gap: 8px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    p {
      margin: 0;
      font-size: 13px;
    }
  }
</style>
