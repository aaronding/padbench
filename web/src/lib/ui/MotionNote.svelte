<!--
  The motion check's note on the drawing (docs/plan.md, Hidden things): a motion just found, with
  the attack that followed it, its common name and how many frames it took ("623 + ✕ · Dragon
  punch · 7 frames"), for three seconds. It scans in at the drawing's lower edge, between the
  grips, or on a board in its empty upper corner. A pad read through both the Gamepad API and
  WebHID finds its motions through its WebHID reading, so its Gamepad API reading's drawing names
  those. The Motions list can turn it off; screen readers hear of finds from the announcer instead,
  so it is hidden from them.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import { getControllers } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import { MOTION_NAMES } from './motion-names';
  import { controlLabel } from './names';
  import ControlLabel from './ControlLabel.svelte';
  import { getScreen } from './screen/screen-state.svelte';

  let {
    controller,
    labels,
    board = false
  }: { controller: Controller; labels: LabelSet; board?: boolean } = $props();

  const screen = getScreen();
  /** The family whose words the pad prints, for the attack button's name. */
  const printed = $derived(screen.recognise(controller.info).printed);

  const controllers = getControllers();
  const motions = controllers.motions;

  /** How long the note stays, and how long it takes to go, in milliseconds. */
  const SHOWN_MS = 3000;
  const LEAVING_MS = 260;

  let shown: typeof motions.latest = $state.raw();
  let leaving = $state(false);

  /** The latest find shown, so turning the note back on does not show it again. */
  let last = -1;

  $effect(() => {
    const find = motions.latest;
    if (!motions.show) {
      shown = undefined;
      return;
    }
    if (!find || find.id <= last) return;
    const twin = controllers.twinOf(controller);
    if (find.device !== controller.info.id && find.device !== twin?.info.id) return;
    last = find.id;
    shown = find;
    leaving = false;
    const out = setTimeout(() => (leaving = true), SHOWN_MS);
    const gone = setTimeout(() => (shown = undefined), SHOWN_MS + LEAVING_MS);
    return () => {
      clearTimeout(out);
      clearTimeout(gone);
    };
  });
</script>

{#if shown}
  {#key shown.id}
    <div class="note cut" class:board class:leaving aria-hidden="true" data-motion={shown.motion}>
      <bdi class="motion" dir="ltr">{shown.motion}</bdi>
      <span
        >+ <ControlLabel
          id={shown.control}
          text={controlLabel(controller.info, shown.control, { labels, printed })}
          {labels}
        /></span
      >
      <span class="sep">·</span>
      <span>{MOTION_NAMES[shown.motion]()}</span>
      <span class="sep">·</span>
      <span class="num">{m.motion_frames({ count: String(shown.frames) })}</span>
    </div>
  {/key}
{/if}

<style>
  @layer components {
    .note {
      --c: 7px;
      --cut-fill: var(--surface-raised);
      --cut-line: var(--accent);
      position: absolute;
      inset-block-end: 3%;
      inset-inline-start: 50%;
      translate: -50% 0;
      z-index: 2;
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      align-items: baseline;
      gap: 8px;
      max-inline-size: 80%;
      padding-block: 6px;
      padding-inline: 12px;
      font-size: 13px;
      white-space: nowrap;
      pointer-events: none;
      filter: drop-shadow(0 0 10px color-mix(in oklab, var(--accent), transparent 55%));
      animation: find-in 420ms cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }

    :global([dir='rtl']) .note {
      translate: 50% 0;
    }

    .note.board {
      inset-block: 4% auto;
      inset-inline: auto 4%;
      translate: none;
    }

    .note.leaving {
      animation: find-out 260ms ease-in both;
    }

    .motion {
      font-size: 16px;
      font-weight: 800;
      letter-spacing: 0.04em;
      color: var(--accent-text);
    }

    .sep {
      color: var(--text-muted);
    }

    @keyframes find-in {
      0% {
        opacity: 0;
        clip-path: inset(0 50% 0 50%);
      }

      45% {
        opacity: 1;
        clip-path: inset(0 0 0 0);
      }

      60% {
        transform: translateX(2px);
      }

      70% {
        transform: translateX(-2px);
      }

      100% {
        transform: none;
        clip-path: inset(0 0 0 0);
      }
    }

    @keyframes find-out {
      to {
        opacity: 0;
        clip-path: inset(50% 0 50% 0);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .note,
      .note.leaving {
        animation: none;
      }
    }
  }
</style>
