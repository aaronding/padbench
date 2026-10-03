<!--
  The SOCD check's block in the Controller tab (docs/plan.md, Details panel): what the pad does
  with left and right, and with up and down, held together, from a guided check or from both
  reported while the pad was used; the check itself, a step at a time; and what the results cannot
  tell, in words. Shown for leverless layouts and the keyboard, and for any pad once it reported a
  pair together or the check was started for it (ControllerTab.svelte). A check runs only while
  the block shows. A screen reader hears each step, why a press did not count, and the results,
  from one live region that is always there; the one button keeps focus as it turns from Check to
  Stop checking and back. In a browser the keyboard's test area is in the block while the check
  runs, so it is played where it is read, and focus in it goes to the button when it ends.
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { STEPS, type Pair } from '$lib/model/socd';
  import { m } from '$lib/paraglide/messages.js';
  import KeyboardArea from '../KeyboardArea.svelte';
  import { getScreen } from '../screen/screen-state.svelte';
  import { outcomeText, readingText, resultText, stepText } from '../socd-text';

  let { controller }: { controller: Controller } = $props();

  const screen = getScreen();
  /** The phone's layout, where the details are a section in place of the overview. */
  const phone = new MediaQuery('max-width: 44.99em');
  /** Whether the details panel, and so the block, is on screen: the top bar's button hides it,
   * as All does, and on a phone the overview takes its place. */
  const onScreen = $derived(phone.current ? screen.section !== 'overview' : screen.panelShown);

  const pairs: { pair: Pair; name: () => string }[] = [
    { pair: 'horizontal', name: m.socd_horizontal },
    { pair: 'vertical', name: m.socd_vertical }
  ];

  /** Whether the keyboard is read in this block's test area: in a browser, not in the app, and
   * not where it plays from a recording, from which nothing is read. */
  const keys = $derived(
    controller.info.source === 'keyboard' && controller.info.recording === undefined
  );
  let area: KeyboardArea | undefined = $state();
  let heading: HTMLElement | undefined = $state();
  let button: HTMLButtonElement | undefined = $state();

  /** What the block shows, afresh whenever the check or the pad's presses move on. */
  const shown = $derived.by(() => {
    void controller.version;
    const check = controller.socd;
    const kinds = pairs.map(({ pair }) => check.shown(pair)?.kind);
    const step = check.step;
    const retry = check.retry;
    const current = step === undefined ? undefined : STEPS[step];
    const words = current && {
      first: readingText(current.first),
      second: readingText(current.second)
    };
    return {
      running: step !== undefined,
      done: check.done,
      misses: check.misses,
      results: pairs.map(({ pair, name }) => ({
        pair,
        name: name(),
        text: outcomeText(check, pair)
      })),
      outcomes: {
        horizontal: resultText(check.pairs.horizontal.outcome),
        vertical: resultText(check.pairs.vertical.outcome)
      },
      neutral: pairs.some(
        ({ pair }, i) => kinds[i] === 'neutral' && check.pairs[pair].together === 0
      ),
      // Any result but both reported and neutral turns on the order the directions were held.
      order: kinds.some((kind) => kind !== undefined && kind !== 'both' && kind !== 'neutral'),
      checked: pairs.some(({ pair }) => check.pairs[pair].outcome !== undefined),
      step:
        step === undefined
          ? ''
          : m.socd_step({ step: String(step + 1), steps: String(STEPS.length) }),
      instruction: step === undefined ? '' : stepText(step),
      retry:
        !retry || !words
          ? ''
          : retry.kind === 'alone'
            ? m.socd_retry_alone(words)
            : retry.kind === 'still'
              ? m.socd_retry_still(words)
              : m.socd_retry_held({ ...words, reading: readingText(retry.reading) })
    };
  });

  /** Whether the live region is held empty for a moment, so what comes next is a change a
   * screen reader says: the first step, when the block opens with the check running, and the
   * same reason a marker did not count, when it is given again. A region added already holding
   * its words is not said. */
  let paused = $state(untrack(() => controller.socd.step !== undefined));
  let unpause: ReturnType<typeof setTimeout> | undefined;
  function pause(): void {
    paused = true;
    clearTimeout(unpause);
    unpause = setTimeout(() => (paused = false), 150);
  }
  /** What the live region says: the step and why a press did not count while the check runs,
   * then its results, and nothing once it is stopped. Both reported in play is left out, since
   * it would be said at every dash. */
  const said = $derived(
    paused
      ? ''
      : shown.running
        ? [shown.step, shown.instruction, shown.retry].filter(Boolean).join(' ')
        : shown.done
          ? m.socd_done(shown.outcomes)
          : ''
  );

  let misses = 0;
  $effect(() => {
    const now = shown.misses;
    if (now > misses) untrack(pause);
    misses = now;
  });

  // A check left running unseen would read the next presses as its steps: it stops when its
  // block goes, or is hidden with the panel.
  $effect(() => {
    const pad = controller;
    return () => {
      if (pad.socd.step !== undefined) pad.cancelSocd();
    };
  });
  $effect(() => {
    if (!onScreen && untrack(() => controller.socd.step !== undefined)) controller.cancelSocd();
  });

  // The test area goes with the steps: focus in it, when the check ends, goes to the button, by
  // the results, before the area is taken away.
  $effect.pre(() => {
    if (shown.running) return;
    if (untrack(() => area?.focused())) void tick().then(() => button?.focus());
  });

  // A check started from the line that stood for this block opens it running: focus goes where it
  // is played, and the first step is said once the live region is there.
  onMount(() => {
    if (controller.socd.step !== undefined) {
      pause();
      if (keys) area?.focus();
      else heading?.focus();
    }
    return () => clearTimeout(unpause);
  });

  async function toggle(): Promise<void> {
    if (shown.running) {
      controller.cancelSocd();
      return;
    }
    controller.checkSocd();
    if (!keys) return;
    await tick();
    area?.focus();
  }
</script>

<section class="socd" id="socd" aria-labelledby="socd-title">
  <h3 id="socd-title" tabindex="-1" bind:this={heading}>{m.socd_title()}</h3>
  <p class="note">{m.socd_lead()}</p>
  {#if keys && shown.running}
    <KeyboardArea bind:this={area} />
  {/if}
  <p class="visually-hidden" aria-live="polite">{said}</p>
  {#if shown.running}
    <div class="steps">
      <p class="step">{shown.step}</p>
      <p class="instruction" data-socd-step>{shown.instruction}</p>
      {#if shown.retry}
        <p class="retry" data-socd-retry>{shown.retry}</p>
      {/if}
    </div>
  {:else}
    <dl>
      {#each shown.results as result (result.pair)}
        <dt>{result.name}</dt>
        <dd data-socd={result.pair}>{result.text}</dd>
      {/each}
    </dl>
    {#if shown.neutral}
      <p class="note">{m.socd_neutral_note()}</p>
    {/if}
    {#if shown.order}
      <p class="note">{m.socd_order_note()}</p>
    {/if}
  {/if}
  <p>
    <button type="button" onclick={toggle} bind:this={button}>
      {shown.running ? m.socd_cancel() : shown.checked ? m.socd_check_again() : m.socd_check()}
    </button>
  </p>
</section>

<style>
  @layer components {
    .socd {
      display: grid;
      gap: 8px;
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
    }

    .note {
      font-size: 12px;
      color: var(--text-muted);
    }

    dl {
      display: grid;
      grid-template-columns: minmax(7rem, auto) 1fr;
      gap: 5px 12px;
      margin: 0;
      font-size: 13px;
    }

    dt {
      color: var(--text-muted);
    }

    dd {
      margin: 0;
      font-weight: 600;
    }

    .steps {
      display: grid;
      gap: 4px;
      padding-block: 8px;
      padding-inline: 10px;
      border-inline-start: 3px solid var(--accent);
      background: var(--accent-soft);
      font-size: 13px;
    }

    .step {
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--accent-text);
    }

    .instruction {
      font-weight: 600;
    }

    .retry {
      color: var(--warn);
    }
  }
</style>
