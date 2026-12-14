<!--
  The controller drawing, driven by one controller's input: presses light its buttons, triggers fill
  with their pull and light past the press point, and sticks move, their gate ring lit while off
  centre past their drift. On an arcade stick the lever moves with the d-pad, and on it and a fight
  pad the direction reads in numpad notation. On a touchpad, each finger shows where it is, trailing
  where it just was, from a source that reads touch. The layout and the label set come from the
  screen: the player's choice for this device, or until then what recognising it proposes
  (model/models.ts).

  The drawing is built once for a layout and never rebuilt: a loop on each animation frame writes
  classes, custom properties and the numpad digit straight onto its parts, only when they change,
  as the drawing asks (see PadDrawing.svelte). Input stays outside Svelte's reactivity, and the
  list of buttons beside the drawing stays the accessible view of the same state.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { normalizeAxis, type DeviceInfo, type TouchInfo } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import type { Family } from '$lib/model/models';
  import { numpad } from '$lib/model/notation';
  import { isTrigger } from '$lib/model/triggers';
  import { extrasOf, listsTouchpad } from './drawn';
  import type { Layout } from './pad/layouts';
  import PadDrawing from './pad/PadDrawing.svelte';
  import type { Skin } from './pad/skins';
  import { getScreen } from './screen/screen-state.svelte';
  import type { Motor, TriggerMotor } from './vibrate';

  let {
    controller,
    layout = 'pad',
    labels,
    printed,
    skin,
    lights,
    lens = false,
    motors,
    asked
  }: {
    controller: Controller;
    layout?: Layout;
    labels: LabelSet;
    /** The family whose words the pad prints, which its back buttons and C carry (see deviceLabel
     * in model/labels.ts). */
    printed?: Family;
    skin?: Skin;
    /** The lights a pad drawn as itself shows: the light bar and player lights padbench set on a
     * Sony pad; a Switch Pro Controller's player lights as it reports them, lit and flashing, and
     * its Home ring's brightness, from 0 to 15, as padbench last set it, which is unknown until
     * then. */
    lights?: {
      light?: readonly [number, number, number];
      players?: number;
      flashing?: number;
      home?: number;
    };
    /** Whether the light test is counting the player lights, which it then shows magnified. */
    lens?: boolean;
    /** The motors the vibration test is playing, or `still` between its steps, which the drawing
     * shows in its grips while it plays; or the motor test's, an Xbox pad's trigger motors
     * among them. */
    motors?: Motor | TriggerMotor | 'still';
    /** The control the drawing rings, by its id: the one the check of every control asks for, or
     * a stick to roll round, as `stick:left` or `stick:right` (see docs/plan.md, Sending a pad's
     * details); or on the stage, one a tile in the Buttons card was chosen for, for a moment. */
    asked?: string;
  } = $props();

  let root: HTMLDivElement;

  const screen = getScreen();

  /** The device's back buttons or paddles, and C, which a pad or a fight pad draws, and the
   * touchpad's button a board draws, where the device or its record has one. */
  const extras = $derived(
    extrasOf(controller.info, listsTouchpad(screen.recognise(controller.info)))
  );

  /** The d-pad's four buttons, by their indices in the device's buttons, where it has them. */
  interface Directions {
    up: number;
    down: number;
    left: number;
    right: number;
  }

  interface Parts {
    info: DeviceInfo;
    /** Each button the drawing has, by its index in the device's buttons. */
    buttons: { index: number; el: Element; lit: boolean }[];
    /** Each trigger the drawing has, by its index in the device's axes, with the fill its pull
     * moves, where it has one. */
    triggers: {
      index: number;
      el: HTMLElement;
      fill: HTMLElement | null;
      lit: boolean;
      value: number;
    }[];
    /** Each stick the drawing has, by the indices of its two axes, with the knob that moves. */
    sticks: {
      side: 'left' | 'right';
      x: number;
      y: number;
      el: HTMLElement;
      knob: HTMLElement | null;
      atX: number;
      atY: number;
      moved: boolean;
    }[];
    /** The d-pad, where the device has one and the drawing has a lever or a numpad readout. */
    dpad: Directions | undefined;
    /** The arcade stick's lever, which moves with the d-pad, and its knob. */
    lever:
      | { el: HTMLElement; knob: HTMLElement | null; x: number; y: number; moved: boolean }
      | undefined;
    /** Where the direction reads in numpad notation. */
    readouts: { el: Element; digit: number }[];
    /** Each touch surface's fingers, where the drawing has the surface and the device reads
     * touch: a touchpad's, or each trackpad's in turn. */
    touch: Touch[];
    /** Each touch sensor the drawing has, by its bit among those the device declares. */
    sensors: { bit: number; el: Element; lit: boolean }[];
  }

  /** A finger drawn on the touchpad: the contact it follows, where it is on the surface and so on
   * the drawing, and where it has just been. */
  interface Finger {
    el: SVGGElement;
    tip: SVGCircleElement;
    trail: SVGPolylineElement;
    id: number;
    at: { across: number; down: number; x: number; y: number } | undefined;
    path: { x: number; y: number; at: number }[];
  }

  /** A touch surface's box in the drawing, how far it narrows towards the bottom, how much lower
   * its top edge's ends are than its middle, the radius of its top corners and its bottom ones,
   * between which its sides run straight, its drawn shape's outline, the surface's range, the
   * first of the declared contacts it tracks, and its fingers. */
  interface Touch {
    x: number;
    y: number;
    width: number;
    height: number;
    narrow: number;
    crown: number;
    radius: number;
    foot: number;
    outline: DOMPoint[] | undefined;
    rangeX: number;
    rangeY: number;
    first: number;
    fingers: Finger[];
  }

  /** How long a finger's trail lasts, in milliseconds. */
  const TRAIL_MS = 150;
  /** How many points along the touchpad's drawn shape stand for its outline. */
  const OUTLINE_POINTS = 240;

  /** The drawing's touch surfaces, as many as the device declares, each the group of fingers in
   * the drawing's order and the shape of the control its data-fingers names, its touchpad's
   * unless it names another, as a trackpad's click. */
  function touchOf(info: DeviceInfo): Touch[] {
    if (!info.touch) return [];
    // The contacts are shared evenly between the surfaces, in order (TouchInfo).
    const surfaces = info.touch.surfaces ?? 1;
    const contacts = info.touch.contacts / surfaces;
    const groups = [...root.querySelectorAll<SVGGElement>('[data-fingers]')].slice(0, surfaces);
    return groups.map((group, k) => touchIn(group, info.touch!, k * contacts, contacts));
  }

  /** The surface `group` draws, whose fingers follow its `contacts` from `first`, a finger each. */
  function touchIn(group: SVGGElement, info: TouchInfo, first: number, contacts: number): Touch {
    const n = (name: string) => Number(group.dataset[name]);
    const control = group.dataset.fingers || 'touchpad';
    return {
      x: n('x'),
      y: n('y'),
      width: n('width'),
      height: n('height'),
      narrow: n('narrow'),
      crown: n('crown') || 0,
      radius: n('radius') || 0,
      foot: n('foot') || 0,
      outline: outlineOf(
        root.querySelector<SVGGeometryElement>(`[data-control="${control}"] .cap`)
      ),
      rangeX: Math.max(1, info.width - 1),
      rangeY: Math.max(1, info.height - 1),
      first,
      fingers: [...group.querySelectorAll<SVGGElement>('[data-finger]')]
        .slice(0, contacts)
        .map((el) => ({
          el,
          tip: el.querySelector('circle')!,
          trail: el.querySelector('polyline')!,
          id: -1,
          at: undefined,
          path: []
        }))
    };
  }

  /** The drawn shape's outline, as points along it, taken once as the drawing is set up. A point
   * is tested against it in script: the shape's own test would have the browser bring the page's
   * styles up to date in the middle of a frame, as often as a finger moves. */
  function outlineOf(shape: SVGGeometryElement | null): DOMPoint[] | undefined {
    if (!shape?.getTotalLength) return undefined;
    const length = shape.getTotalLength();
    return Array.from({ length: OUTLINE_POINTS }, (_, i) =>
      shape.getPointAtLength((i / OUTLINE_POINTS) * length)
    );
  }

  /** Whether a point is inside an outline: whether a line from it to the right crosses the
   * outline's edges an odd number of times. */
  function inside(outline: DOMPoint[], x: number, y: number): boolean {
    let crossed = false;
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [a, b] = [outline[i], outline[j]];
      if (a.y > y !== b.y > y && x < a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y)) {
        crossed = !crossed;
      }
    }
    return crossed;
  }

  /** Where a contact is drawn on the touchpad, from how far across and down the surface it is
   * (0 to 1). Where its top edge follows the body's, the edge falls from its middle to its ends;
   * the pad narrows towards the bottom, along its sides' straight run between its corners, and so
   * does the surface drawn; and a contact the corners' curves or cuts leave outside is drawn on
   * the pad, as near its place as it can be on the way to the pad's middle. */
  function place(touch: Touch, across: number, down: number): [x: number, y: number] {
    const bottom = touch.y + touch.height;
    const top = touch.y + touch.crown * (2 * across - 1) ** 2;
    const y = top + down * (bottom - top);
    const [from, to] = [touch.y + touch.crown + touch.radius, bottom - touch.foot];
    const inset = touch.narrow * Math.min(1, Math.max(0, (y - from) / (to - from)));
    const x = touch.x + inset + across * (touch.width - 2 * inset);
    const outline = touch.outline;
    if (!outline || inside(outline, x, y)) return [x, y];
    // Halving the way in from the pad's middle, which is on it, to the contact, which is not.
    const [cx, cy] = [touch.x + touch.width / 2, touch.y + touch.height / 2];
    let [inner, outer] = [0, 1];
    for (let step = 0; step < 12; step++) {
      const half = (inner + outer) / 2;
      if (inside(outline, cx + (x - cx) * half, cy + (y - cy) * half)) inner = half;
      else outer = half;
    }
    return [cx + (x - cx) * inner, cy + (y - cy) * inner];
  }

  /** Moves a surface's fingers to its contacts down now, `[id, x, y]` each among all the
   * declared contacts', and trims their trails. */
  function drawFingers(touch: Touch, contacts: readonly number[] | undefined, now: number): void {
    touch.fingers.forEach((finger, f) => {
      const i = touch.first + f;
      const id = contacts?.[i * 3] ?? -1;
      if (id < 0) {
        if (finger.id >= 0) {
          finger.id = -1;
          finger.path = [];
          finger.el.setAttribute('visibility', 'hidden');
        }
        return;
      }
      // A new finger starts a new trail.
      if (id !== finger.id) {
        finger.id = id;
        finger.path = [];
        finger.el.setAttribute('visibility', 'visible');
      }
      const across = Math.min(1, Math.max(0, contacts![i * 3 + 1] / touch.rangeX));
      const down = Math.min(1, Math.max(0, contacts![i * 3 + 2] / touch.rangeY));
      // Placed anew only once it moves on the surface.
      if (finger.at?.across !== across || finger.at.down !== down) {
        const [x, y] = place(touch, across, down);
        finger.at = { across, down, x, y };
      }
      const { x, y } = finger.at;
      const last = finger.path.at(-1);
      if (!last || last.x !== x || last.y !== y) finger.path.push({ x, y, at: now });
      while (finger.path.length > 1 && now - finger.path[0].at > TRAIL_MS) finger.path.shift();
      finger.tip.setAttribute('cx', String(x));
      finger.tip.setAttribute('cy', String(y));
      finger.trail.setAttribute('points', finger.path.map((p) => `${p.x},${p.y}`).join(' '));
    });
  }

  /** The d-pad's buttons, if the device has all four. */
  function directionsOf(info: DeviceInfo): Directions | undefined {
    const find = (id: string) => info.buttons.findIndex((button) => button.id === id);
    const [up, down, left, right] = ['dpad_up', 'dpad_down', 'dpad_left', 'dpad_right'].map(find);
    return up >= 0 && down >= 0 && left >= 0 && right >= 0 ? { up, down, left, right } : undefined;
  }

  /** Finds the drawing's parts for a device's controls; controls the drawing has no part for
   * (numbered buttons) are shown only in the list beside it. */
  function partsFor(info: DeviceInfo): Parts {
    const find = (selector: string) => root.querySelector<HTMLElement>(selector);
    const lever = find('[data-stick="dpad"]');
    const parts: Parts = {
      info,
      buttons: [],
      triggers: [],
      sticks: [],
      dpad: directionsOf(info),
      lever: lever
        ? { el: lever, knob: lever.querySelector('.knob'), x: 0, y: 0, moved: false }
        : undefined,
      readouts: [...root.querySelectorAll('[data-readout="numpad"]')].map((el) => ({
        el,
        digit: 5
      })),
      touch: touchOf(info),
      sensors: []
    };
    info.capsense?.sensors.forEach((sensor, bit) => {
      for (const el of root.querySelectorAll(`[data-capsense="${sensor}"]`)) {
        parts.sensors.push({ bit, el, lit: false });
      }
    });
    info.buttons.forEach((button, index) => {
      const el = find(`[data-control="${button.id}"]`);
      if (el) parts.buttons.push({ index, el, lit: false });
    });
    info.axes.forEach((axis, index) => {
      if (!isTrigger(axis)) return;
      const el = find(`[data-control="${axis.id}"]`);
      if (!el) return;
      parts.triggers.push({ index, el, fill: el.querySelector('.rise'), lit: false, value: -1 });
    });
    for (const side of ['left', 'right'] as const) {
      const x = info.axes.findIndex((axis) => axis.id === `${side}x`);
      const y = info.axes.findIndex((axis) => axis.id === `${side}y`);
      const el = find(`[data-stick="${side}"]`);
      if (x >= 0 && y >= 0 && el) {
        const knob = el.querySelector<HTMLElement>('.knob');
        parts.sticks.push({ side, x, y, el, knob, atX: NaN, atY: NaN, moved: false });
      }
    }
    return parts;
  }

  /** The parts found, until the device's description or the drawing changes. */
  let parts: Parts | undefined;

  // Another layout, label set, skin or set of extra buttons is another drawing, whose parts are
  // found anew; this runs once the new drawing is in place.
  $effect(() => {
    void layout;
    void labels;
    void skin;
    void extras;
    parts = undefined;
  });

  onMount(() => {
    let frame = requestAnimationFrame(function draw(now) {
      frame = requestAnimationFrame(draw);
      const { info, pressed, triggers, axes } = controller;
      // A new description (a `changed` with other controls) means other parts.
      if (parts?.info !== info) {
        for (const el of root.querySelectorAll('.pressed, .moved, .touched')) {
          el.classList.remove('pressed', 'moved', 'touched');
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
        part.fill?.style.setProperty('--value', String(travel));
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
          part.knob?.style.setProperty('--x', String(atX / 1000));
          part.knob?.style.setProperty('--y', String(atY / 1000));
        }
        const trace = part.side === 'left' ? controller.stats.left : controller.stats.right;
        const moved = trace.moved(x, y, now * 1000);
        if (moved === part.moved) continue;
        part.moved = moved;
        part.el.classList.toggle('moved', moved);
      }
      for (const touch of parts.touch) drawFingers(touch, controller.touch, now);
      const touched = controller.capsenseShown ?? 0;
      for (const sensor of parts.sensors) {
        const lit = (touched & (1 << sensor.bit)) !== 0;
        if (lit === sensor.lit) continue;
        sensor.lit = lit;
        sensor.el.classList.toggle('touched', lit);
      }
      const dpad = parts.dpad;
      if (!dpad) return;
      const up = pressed[dpad.up] === true;
      const down = pressed[dpad.down] === true;
      const left = pressed[dpad.left] === true;
      const right = pressed[dpad.right] === true;
      // The lever leans the way the d-pad reports; left and right held together cancel, as they
      // do in the readout, while the bars around the gate show both.
      const lever = parts.lever;
      if (lever) {
        const x = Number(right) - Number(left);
        const y = Number(down) - Number(up);
        if (x !== lever.x || y !== lever.y) {
          lever.x = x;
          lever.y = y;
          lever.knob?.style.setProperty('--x', String(x));
          lever.knob?.style.setProperty('--y', String(y));
        }
        const moved = x !== 0 || y !== 0;
        if (moved !== lever.moved) {
          lever.moved = moved;
          lever.el.classList.toggle('moved', moved);
        }
      }
      const digit = numpad(up, down, left, right);
      for (const readout of parts.readouts) {
        if (readout.digit === digit) continue;
        readout.digit = digit;
        readout.el.textContent = String(digit);
      }
    });
    return () => cancelAnimationFrame(frame);
  });

  // The control asked for, ringed until another is, on the drawing as it is built for the layout.
  $effect(() => {
    void layout;
    void skin;
    void labels;
    if (asked === undefined) return;
    const selector = asked.startsWith('stick:')
      ? `[data-stick="${asked.slice('stick:'.length)}"]`
      : `[data-control="${asked}"]`;
    const el = root.querySelector(selector);
    el?.classList.add('asked');
    return () => el?.classList.remove('asked');
  });
</script>

<div class="live-pad" bind:this={root}>
  <PadDrawing {layout} {labels} {printed} {extras} {skin} {lights} {lens} {motors} />
</div>

<style>
  @layer components {
    .live-pad {
      inline-size: 100%;
    }
  }
</style>
