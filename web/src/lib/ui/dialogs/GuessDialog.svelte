<!--
  The four presses a guess at a generic pad's buttons asks for (docs/plan.md, Model matching),
  opened from the stage's notice for a pad whose buttons are only numbered. It first says what will
  happen, and Start begins; then it asks for one button at a time, the pad's drawing ringing it,
  with how far along it is, Skip for a button the pad does not have, and Stop; and at its end it
  says the guess now names the pad's buttons. Closing it ends the presses under way, and what was
  pressed by then is kept. The notice that opened it has gone by then, so focus left with nothing
  goes to the controllers' heading rather than the page's start.
-->
<script lang="ts">
  import { tick, untrack } from 'svelte';
  import type { DeviceId } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import type { CheckStep } from '$lib/model/pad-check';
  import { m } from '$lib/paraglide/messages.js';
  import { ringOf, stepKey, stepName, viewOf } from '../check';
  import { LABEL_MARK } from '../control-glyph';
  import { planPresses, settlePresses, skipPress, startPresses, stopPresses } from '../guess';
  import { CONTROLLERS_HEADING, focusHeading } from '../headings';
  import LabelledMessage from '../LabelledMessage.svelte';
  import LivePad from '../LivePad.svelte';
  import { getScreen } from '../screen/screen-state.svelte';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device
  }: { open: boolean; onclose: () => void; device: DeviceId | undefined } = $props();

  const controllers = getControllers();
  const screen = getScreen();

  const controller = $derived(controllers.devices.find((c) => c.info.id === device));
  const drawn = $derived(controller && screen.drawn(controller.info));
  const now = $derived.by(() => {
    if (!controller) return undefined;
    void controller.version;
    return viewOf(controller.presses);
  });
  /** The presses the pad would be asked for now, or none, which the dialog says before Start. */
  const planned = $derived(controller && drawn ? planPresses(controller, drawn) : undefined);
  /** Whether Start was pressed since the dialog last opened. */
  let started = $state(false);
  /** The pad asked, kept as the dialog closes, when its history entry, and with it which pad the
   * dialog is about, is already gone. */
  let asking: Controller | undefined;
  const running = $derived(started && now !== undefined && !now.over);
  const over = $derived(started && now?.over === true);

  // Closing the dialog ends the presses under way, and the next opening starts from the start.
  $effect(() => {
    if (open) return;
    untrack(() => {
      if (asking?.presses && !asking.presses.over) stopPresses(asking);
      if (asking) {
        void tick().then(() => {
          if (document.activeElement === document.body) focusHeading(CONTROLLERS_HEADING);
        });
      }
      asking = undefined;
      started = false;
    });
  });

  // Their end, however it came: every press made or skipped, or Stop.
  $effect(() => {
    void now;
    const pad = controller;
    if (!pad) return;
    untrack(() => settlePresses(pad));
  });

  function start(): void {
    if (!controller || !drawn || !startPresses(controller, drawn)) return;
    asking = controller;
    started = true;
  }

  /** The button a step asks for, as LabelledMessage draws it. */
  const labelled = (step: CheckStep) =>
    drawn ? [{ id: ringOf(step), text: stepName(step, drawn) }] : [];
</script>

<Dialog {open} {onclose} name="guess" title={m.guess_title()} wide>
  {#if !controller || !drawn}
    <p>{m.check_gone()}</p>
  {:else if !started}
    {#if planned?.steps.length === 0}
      <p class="note">{m.guess_nothing()}</p>
    {:else}
      <p>{m.guess_intro()}</p>
      <p>{m.guess_intro_wrong()}</p>
    {/if}
  {:else if running && now?.asked}
    {@const asked = now.asked}
    {@const passed = now.done + now.skipped.length}
    <div class="progress">
      <p data-progress>
        {m.check_progress({ step: String(passed + 1), total: String(now.total) })}
      </p>
      <div class="bar" aria-hidden="true">
        <span style:inline-size="{(passed / now.total) * 100}%"></span>
      </div>
    </div>
    <div class="drawing">
      <LivePad
        {controller}
        layout={drawn.layout}
        labels={drawn.labels}
        printed={drawn.printed}
        skin={drawn.skin}
        asked={ringOf(asked)}
      />
    </div>
    <p class="asked" role="status" data-asked={stepKey(asked)}>
      <LabelledMessage
        message={m.check_press({ control: LABEL_MARK })}
        controls={labelled(asked)}
        labels={drawn.labels}
      />
    </p>
    <p class="note">{m.guess_skip_about()}</p>
  {:else if over && now}
    <p role="status" data-guess-over>
      {now.done > 0 ? m.guess_named() : m.guess_none()}
    </p>
    {#if now.done > 0}
      <p>{m.guess_intro_wrong()}</p>
    {/if}
  {/if}

  {#snippet foot(close)}
    {#if controller && !started}
      <button type="button" class="primary" disabled={!planned?.steps.length} onclick={start}>
        {m.check_begin()}
      </button>
      <button type="button" onclick={close}>{m.check_cancel()}</button>
    {:else if controller && running}
      <button type="button" onclick={() => skipPress(controller)}>{m.check_skip()}</button>
      <button type="button" onclick={() => stopPresses(controller)}>{m.check_stop()}</button>
    {:else}
      <button type="button" onclick={close}>{m.check_done()}</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    .note,
    [data-progress] {
      color: var(--text-muted);
    }

    .progress {
      display: grid;
      gap: 6px;
    }

    .bar {
      block-size: 6px;
      border-radius: 3px;
      background: var(--accent-soft);
      overflow: hidden;
    }

    .bar span {
      display: block;
      block-size: 100%;
      background: var(--accent);
      transition: inline-size 0.2s ease-out;
    }

    .drawing {
      inline-size: min(100%, 420px);
      margin-inline: auto;
    }

    .asked {
      font-size: 18px;
      font-weight: 650;
      text-align: center;
      max-inline-size: none;
    }

    @media (forced-colors: active) {
      .bar {
        border: 1px solid CanvasText;
      }

      .bar span {
        background: Highlight;
      }
    }
  }
</style>
