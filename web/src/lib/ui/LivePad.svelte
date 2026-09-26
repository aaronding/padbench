<!--
  The controller drawing, driven by one controller's input: presses light its buttons, triggers
  fill with their pull and light past the press point, and sticks move, their gate ring lit while
  off centre. For now every pad is drawn as a pad, with the label set its vendor gives
  (model/labels.ts); the layout picker and layout detection come later (docs/plan.md, milestones 5
  and 6).

  The drawing is built once and never rebuilt: a loop on each animation frame writes classes and
  custom properties straight onto its parts, only when they change, as the drawing asks (see
  PadDrawing.svelte). Input stays outside Svelte's reactivity, and the list of buttons beside the
  drawing stays the accessible view of the same state.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { normalizeAxis, type DeviceInfo } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { labelSetOf } from '$lib/model/labels';
  import { isTrigger } from '$lib/model/triggers';
  import PadDrawing from './pad/PadDrawing.svelte';

  let { controller }: { controller: Controller } = $props();

  let root: HTMLDivElement;

  /** How far from centre, of the stick's travel, before its gate ring lights: enough that a
   * stick resting slightly off centre, as worn ones do, does not look moved. */
  const MOVED = 0.1;

  interface Parts {
    info: DeviceInfo;
    /** Each button the drawing has, by its index in the device's buttons. */
    buttons: { index: number; el: Element; lit: boolean }[];
    /** Each trigger the drawing has, by its index in the device's axes. */
    triggers: { index: number; el: HTMLElement; lit: boolean; value: number }[];
    /** Each stick the drawing has, by the indices of its two axes. */
    sticks: { x: number; y: number; el: HTMLElement; atX: number; atY: number; moved: boolean }[];
  }

  /** Finds the drawing's parts for a device's controls; controls the drawing has no part for
   * (numbered buttons, paddles) are shown only in the list beside it. */
  function partsFor(info: DeviceInfo): Parts {
    const find = (selector: string) => root.querySelector<HTMLElement>(selector);
    const parts: Parts = { info, buttons: [], triggers: [], sticks: [] };
    info.buttons.forEach((button, index) => {
      const el = find(`[data-control="${button.id}"]`);
      if (el) parts.buttons.push({ index, el, lit: false });
    });
    info.axes.forEach((axis, index) => {
      if (!isTrigger(axis)) return;
      const el = find(`[data-control="${axis.id}"]`);
      if (el) parts.triggers.push({ index, el, lit: false, value: -1 });
    });
    for (const side of ['left', 'right'] as const) {
      const x = info.axes.findIndex((axis) => axis.id === `${side}x`);
      const y = info.axes.findIndex((axis) => axis.id === `${side}y`);
      const el = find(`[data-stick="${side}"]`);
      if (x >= 0 && y >= 0 && el) parts.sticks.push({ x, y, el, atX: NaN, atY: NaN, moved: false });
    }
    return parts;
  }

  onMount(() => {
    let parts: Parts | undefined;
    let frame = requestAnimationFrame(function draw() {
      frame = requestAnimationFrame(draw);
      const { info, pressed, triggers, axes } = controller;
      // A new description (a `changed` with other controls) means other parts.
      if (parts?.info !== info) {
        for (const el of root.querySelectorAll('.pressed, .moved')) {
          el.classList.remove('pressed', 'moved');
        }
        parts = partsFor(info);
      }
      for (const part of parts.buttons) {
        const lit = pressed[part.index] === true;
        if (lit === part.lit) continue;
        part.lit = lit;
        part.el.classList.toggle('pressed', lit);
      }
      for (const part of parts.triggers) {
        const lit = triggers[part.index] === true;
        if (lit !== part.lit) {
          part.lit = lit;
          part.el.classList.toggle('pressed', lit);
        }
        // Drawn from 0 to 1 even when a worn trigger reads past its range.
        const travel = Math.min(
          1,
          Math.max(0, normalizeAxis(info.axes[part.index], axes[part.index]))
        );
        if (travel === part.value) continue;
        part.value = travel;
        part.el.style.setProperty('--value', String(travel));
      }
      for (const part of parts.sticks) {
        const x = normalizeAxis(info.axes[part.x], axes[part.x]);
        const y = normalizeAxis(info.axes[part.y], axes[part.y]);
        // In thousandths, so a resting stick's noise neither rewrites the style nor allocates.
        const atX = Math.round(x * 1000);
        const atY = Math.round(y * 1000);
        if (atX !== part.atX || atY !== part.atY) {
          part.atX = atX;
          part.atY = atY;
          part.el.style.setProperty('--x', String(atX / 1000));
          part.el.style.setProperty('--y', String(atY / 1000));
        }
        const moved = Math.hypot(x, y) > MOVED;
        if (moved === part.moved) continue;
        part.moved = moved;
        part.el.classList.toggle('moved', moved);
      }
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<div class="live-pad" bind:this={root}>
  <PadDrawing layout="pad" labels={labelSetOf(controller.info)} />
</div>

<style>
  @layer components {
    .live-pad {
      max-inline-size: 32rem;
      margin-block-end: 0.75rem;
    }
  }
</style>
