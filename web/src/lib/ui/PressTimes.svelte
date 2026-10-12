<!--
  How long each control's latest presses were held, by it on the stage's drawing (docs/plan.md, The
  stage): its latest three, each from a press to its release, both seen, stacked beside the control
  with the newest nearest it and bold, each fading out over a second and a half from when it was let
  go. A stack stands above its control, and a down direction's below it, the way it points, or where
  that would cover more of the drawing's other parts or the toggles on it, on another side of it
  (press-times.ts), found once for each drawing from where the drawing draws them. A trigger the
  stage draws a meter beside has none, since its press is only how fast it is pulled, and a control
  the drawing has no part for, such as a numbered button, has none here. Hidden from screen readers,
  to whom the Buttons card says each control's latest press. The drawing never mirrors, so neither
  do these.
-->
<script lang="ts">
  import type { Attachment } from 'svelte/attachments';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { countsChatter } from '$lib/model/stats';
  import {
    PRESS_TIME_SHOWN_MS,
    pressTimeFormat,
    stackSide,
    STACK_PX,
    type StackSide
  } from './press-times';
  import { getScreen } from './screen/screen-state.svelte';
  import { stageMeters } from './stage-meters';

  let { controller }: { controller: Controller } = $props();

  const screen = getScreen();
  const format = pressTimeFormat();

  const info = $derived(controller.info);
  /** Whether the source times a press finer than a frame. */
  const fine = $derived(countsChatter(info.capabilities.buttonChanges));
  /** The triggers with a meter beside them, whose presses are not timed. */
  const metered = $derived(new Set<string>(stageMeters(controller, screen).map(({ id }) => id)));
  /** Each control's presses let go too recently to have faded, oldest first, as they stack. */
  const shown = $derived.by(() => {
    void controller.version;
    const now = performance.now();
    return [...controller.stats.timed]
      .filter(([id]) => !metered.has(id))
      .map(([id, kept]) => ({
        id,
        presses: kept.filter(({ at }) => now - at < PRESS_TIME_SHOWN_MS).reverse()
      }))
      .filter(({ presses }) => presses.length > 0);
  });

  let layer: HTMLDivElement;
  /** Where a control's stack stands: the side of it, and the middle of that side of the control,
   * as a share of this layer's width and height, which the drawing fills. */
  type Place = { side: StackSide; x: number; y: number };
  /** Each control's place, found once for each drawing, or null where it has no part for the
   * control. */
  const places = $derived.by(() => {
    void screen.drawn(info);
    return new Map<string, Place | null>();
  });

  function place(id: string): Place | null {
    const known = places.get(id);
    if (known !== undefined) return known;
    const bounds = layer?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return null;
    const parts = [
      ...(layer.parentElement?.querySelectorAll(
        '[data-control], [data-meter], [data-on-drawing]'
      ) ?? [])
    ];
    const part = parts.find((el) => el.getAttribute('data-control') === id);
    let found: Place | null = null;
    if (part) {
      const box = part.getBoundingClientRect();
      const others = parts.filter((el) => el !== part).map((el) => el.getBoundingClientRect());
      // A down direction's stand below it, the way it points, where that covers no more.
      const side = stackSide(box, others, bounds, id === 'dpad_down' ? 'below' : undefined);
      const x =
        side === 'left' ? box.left : side === 'right' ? box.right : (box.left + box.right) / 2;
      const y =
        side === 'above' ? box.top : side === 'below' ? box.bottom : (box.top + box.bottom) / 2;
      found = {
        side,
        x: ((x - bounds.left) / bounds.width) * 100,
        y: ((y - bounds.top) / bounds.height) * 100
      };
    }
    places.set(id, found);
    return found;
  }

  /** Starts a press time's fading from when its press was let go, `at` by the page's clock, so one
   * drawn again, as the stage is laid out anew, fades on from where it was. Set once, since a
   * fade's delay changed as it runs would move it on. */
  function fadeFrom(at: number): Attachment<HTMLElement> {
    return (el) => {
      if (!el.style.animationDelay) el.style.animationDelay = `${at - performance.now()}ms`;
    };
  }
</script>

<div
  class="press-times"
  bind:this={layer}
  style:--shown="{PRESS_TIME_SHOWN_MS}ms"
  style:--gap="{STACK_PX.gap}px"
  aria-hidden="true"
>
  {#each shown as { id, presses } (id)}
    {@const at = place(id)}
    {#if at}
      <div
        class="stack {at.side}"
        style:inset-inline-start="{at.x}%"
        style:inset-block-start="{at.y}%"
        data-press-times={id}
      >
        {#each presses as press (press.n)}
          <span class="time num" {@attach fadeFrom(press.at)}>{format(press.us, fine)}</span>
        {/each}
      </div>
    {/if}
  {/each}
</div>

<style>
  @layer components {
    /* Laid out on its own, so a time put up or taken down lays out nothing else. Not clipped:
       a stack can stand past the drawing's edge. */
    .press-times {
      position: absolute;
      inset: 0;
      pointer-events: none;
      direction: ltr;
      contain: size layout;
    }

    /* Oldest first in the markup: above its control the newest is at the stack's foot, nearest
       the control; below it or at its side, at the stack's head. */
    .stack {
      position: absolute;
      display: flex;
      flex-direction: column-reverse;
      gap: 1px;
    }

    .stack.above {
      flex-direction: column;
      align-items: center;
      transform: translate(-50%, calc(-100% - var(--gap)));
    }

    .stack.below {
      align-items: center;
      transform: translate(-50%, var(--gap));
    }

    .stack.left {
      align-items: end;
      transform: translate(calc(-100% - var(--gap)), -50%);
    }

    .stack.right {
      align-items: start;
      transform: translate(var(--gap), -50%);
    }

    .time {
      padding-inline: 4px;
      border: 1px solid var(--border-subtle);
      border-radius: 3px;
      background: var(--surface);
      color: var(--text-muted);
      font-size: 10.5px;
      font-weight: 600;
      line-height: 13px;
      white-space: nowrap;
      animation: fade var(--shown) ease-in forwards;
    }

    .time:last-child {
      color: var(--text);
      font-weight: 750;
    }

    @keyframes fade {
      to {
        opacity: 0;
      }
    }
  }
</style>
