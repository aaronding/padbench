<!--
  The SOCD check, in its dialog (SocdDialog.svelte; docs/plan.md, Details panel): what the pad does
  with left and right, and with up and down, held together, checked a step at a time from the moment
  the dialog opens, then the results, as the Opposite directions card and the Controller tab show
  them (SocdResults.svelte), with Check again. A check runs only while the dialog is open: it stops
  as the dialog closes and this goes. A screen reader hears each step, why a press did not count,
  and the results, from one live region that is always there; the one button keeps focus as it turns
  from Stop checking to Check again and back. In a browser the keyboard's test area is here while
  the check runs, so it is played where it is read, and focus in it goes to the button when it ends.
-->
<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { STEPS } from '$lib/model/socd';
  import { m } from '$lib/paraglide/messages.js';
  import KeyboardArea from './KeyboardArea.svelte';
  import SocdResults from './SocdResults.svelte';
  import { readingText, resultText, stepText } from './socd-text';

  let { controller }: { controller: Controller } = $props();

  /** Whether the keyboard is read in this check's test area: in a browser, not in the app, and
   * not where it plays from a recording, from which nothing is read. */
  const keys = $derived(
    controller.info.source === 'keyboard' && controller.info.recording === undefined
  );
  let area: KeyboardArea | undefined = $state();
  let button: HTMLButtonElement | undefined = $state();

  /** What the check shows, afresh whenever it or the pad's presses move on. */
  const shown = $derived.by(() => {
    void controller.version;
    const check = controller.socd;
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
      outcomes: {
        horizontal: resultText(check.pairs.horizontal.outcome),
        vertical: resultText(check.pairs.vertical.outcome)
      },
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
   * screen reader says: the first step, as the check starts with the dialog, and the same reason
   * a marker did not count, when it is given again. A region added already holding its words is
   * not said. */
  let paused = $state(true);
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

  // A check left running unseen would read the next presses as its steps: it stops when this
  // goes, as the dialog closes.
  $effect(() => {
    const pad = controller;
    return () => {
      if (pad.socd.step !== undefined) pad.cancelSocd();
    };
  });

  // The test area goes with the steps: focus in it, when the check ends, goes to the button, by
  // the results, before the area is taken away.
  $effect.pre(() => {
    if (shown.running) return;
    if (untrack(() => area?.focused())) void tick().then(() => button?.focus());
  });

  // The check starts as the dialog opens, and its first step is said once the live region is
  // there; the keyboard's presses are read from its test area, which takes focus.
  onMount(() => {
    if (controller.socd.step === undefined) controller.checkSocd();
    pause();
    if (keys) void tick().then(() => area?.focus());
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

<div class="socd" id="socd">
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
    <SocdResults {controller} />
  {/if}
  <p>
    <button type="button" onclick={toggle} bind:this={button}>
      {shown.running ? m.socd_cancel() : m.socd_check_again()}
    </button>
  </p>
</div>

<style>
  @layer components {
    .socd {
      display: grid;
      gap: 8px;
    }

    p {
      margin: 0;
    }

    .note {
      font-size: 12px;
      color: var(--text-muted);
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
