<!--
  The shoot 'em up test (docs/plan.md, The shoot 'em up test), which Games in the pad tools opens
  for one pad: a plane to fly between the bullets enemy planes fire as they fly, on a field that
  never scrolls, with the d-pad or either stick, whichever moved last, harder the longer it goes
  unhit and starting over when it touches one. Beside it, what the d-pad and the sticks report:
  which steers, the d-pad's diagonals, and each stick's angles and dead zone. No score, and nothing
  flashes; where the system asks for less motion, the enemies come slower and less often. On the
  keyboard read as a controller in a browser, the test area is here, since keys are read only
  inside it. It watches the pad only while open.
  At its top, beside what it is, a card names the pad and the source reading it, and through the
  Gamepad API, what that source can miss, with Use WebHID where WebHID would read the pad; the
  test follows the pad there, starting over, as the stage does.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { DeviceId, DeviceInfo } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { hasDpad, hasLeftStick, hasRightStick } from '$lib/input/dodge-test.svelte';
  import { NumberPace, percentFormat } from '$lib/model/axes';
  import { DIAGONALS, DodgeGame, DodgeReadings, type Steering } from '$lib/model/dodge';
  import { ANGLE_SECTORS } from '$lib/model/stick-readings';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { DodgeView } from '../games/dodge/view';
  import Field from '../games/Field.svelte';
  import { eachFrame, reducedMotion } from '../games/frames';
  import Reading from '../games/Reading.svelte';
  import GameLayout from '../games/GameLayout.svelte';
  import GameTop from '../games/GameTop.svelte';
  import { chosenReading, sourceNote } from '../games/source-note';
  import KeyboardArea from '../KeyboardArea.svelte';
  import { arrow } from '../motion-names';
  import type { WebHidOffer } from '../pad-source';
  import { getScreen } from '../screen/screen-state.svelte';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device,
    toWebHid
  }: {
    open: boolean;
    onclose: () => void;
    device: DeviceId | undefined;
    /** Where WebHID would read a pad the Gamepad API reads, and Use WebHID: the screen's. */
    toWebHid: WebHidOffer;
  } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const test = controllers.dodgeTest;
  test.use(DodgeReadings, DodgeGame);
  const percent = percentFormat(getLocale());

  /** Whether the keyboard is read in the dialog's test area: in a browser, and not where it plays
   * from a recording, from which nothing is read. */
  const readsKeys = (info: DeviceInfo) =>
    info.source === 'keyboard' && info.recording === undefined;

  const STEERING_NAMES: Record<Steering, () => string> = {
    dpad: m.dodge_steering_dpad,
    left: m.dodge_steering_left,
    right: m.dodge_steering_right
  };

  /** The pad the test was opened for, while it is connected, through the source the screen reads
   * it by. */
  const pad = $derived(chosenReading(controllers, screen, device));
  /** The reading the test watches. */
  const watched = $derived(pad?.info.id);
  /** What the card at the top says of the pad and the source reading it. */
  const note = $derived(pad && sourceNote(pad, { controllers, screen }, toWebHid));
  const dpad = $derived(pad !== undefined && hasDpad(pad.info));
  const left = $derived(pad !== undefined && hasLeftStick(pad.info));
  const right = $derived(pad !== undefined && hasRightStick(pad.info));

  // The test watches the pad only while the dialog is open.
  $effect(() => {
    if (!open || watched === undefined) return;
    const reading = watched;
    untrack(() => test.start(reading));
    return () => untrack(() => test.stop());
  });

  function readings() {
    const r = test.readings!;
    return {
      steering: r.steering,
      diagonals: DIAGONALS.filter((d) => r.diagonals.has(d)),
      left: { angles: r.left.angles, smallest: r.left.smallest, deadZone: r.left.deadZone },
      right: { angles: r.right.angles, smallest: r.right.smallest, deadZone: r.right.deadZone }
    };
  }

  /** Where the plane is, in field units, as the page's tests read it. */
  const at = ({ x, y }: { x: number; y: number }) => `${x.toFixed(1)} ${y.toFixed(1)}`;

  let shown = $state.raw(readings());
  let plane = $state(at(test.game!.plane));
  let started = $state(test.game!.started);

  /** What draws the game on the field's canvas, while the field has made one. */
  let view: DodgeView | undefined;

  /** Draws the game on the field's canvas until the field goes; throws where the browser gives
   * no 2D canvas, which the field says. */
  function run(canvas: HTMLCanvasElement): () => void {
    const made = new DodgeView(canvas);
    view = made;
    return () => {
      made.dispose();
      if (view === made) view = undefined;
    };
  }

  // While the dialog is open, each frame steps the game by the time since the last and draws it,
  // and ten times a second shows the readings, which go on where the game cannot be drawn. Nothing
  // of it goes through the page but the readings and whether the game began.
  $effect(() => {
    if (!open) return;
    const pace = new NumberPace();
    const calm = reducedMotion();
    return eachFrame((dt, ms) => {
      const game = test.game!;
      const { x, y } = test.readings!.push();
      game.step(x, y, dt, calm);
      view?.draw(game);
      started = game.started;
      if (!pace.due(ms)) return;
      shown = readings();
      plane = at(game.plane);
    });
  });

  /** A reading of each stick the pad has. */
  function perStick(of: (stick: (typeof shown)['left']) => string): string {
    if (left && right) return m.dodge_both({ left: of(shown.left), right: of(shown.right) });
    return left
      ? m.dodge_left_only({ value: of(shown.left) })
      : m.dodge_right_only({ value: of(shown.right) });
  }

  const angles = (stick: (typeof shown)['left']) =>
    m.dodge_of({ count: String(stick.angles), of: String(ANGLE_SECTORS) });
  const deadZone = (stick: (typeof shown)['left']) =>
    stick.smallest === undefined
      ? '–'
      : stick.deadZone === 0
        ? m.dodge_none()
        : percent.format(stick.deadZone ?? 0);
  const missing = $derived(DIAGONALS.filter((d) => !shown.diagonals.includes(d)));
</script>

<Dialog {open} {onclose} name="dodge-test" title={m.dodge_title()} wider>
  <GameTop lead={m.dodge_lead()} {note} onchoose={() => pad && toWebHid.choose(pad.info)} />
  {#if pad}
    {#if readsKeys(pad.info)}
      <KeyboardArea />
    {/if}
    <GameLayout>
      {#snippet field()}
        <Field {run} unable={m.dodge_no_canvas()} data-plane={plane}>
          {#if !started}
            <p class="begin" aria-hidden="true">{m.dodge_begin()}</p>
          {/if}
        </Field>
      {/snippet}
      {#snippet readings()}
        <Reading
          name="steering"
          label={m.dodge_steering()}
          value={shown.steering ? STEERING_NAMES[shown.steering]() : m.dodge_not_yet()}
        />
        {#if dpad}
          <Reading
            name="diagonals"
            label={m.dodge_diagonals()}
            value={m.dodge_of({
              count: String(shown.diagonals.length),
              of: String(DIAGONALS.length)
            })}
            about={missing.length > 0
              ? m.dodge_diagonals_missing({
                  directions: missing.map((d) => arrow(d, false)).join(' ')
                })
              : m.dodge_diagonals_all()}
          />
        {/if}
        {#if left || right}
          <Reading
            name="angles"
            label={m.dodge_angles()}
            value={perStick(angles)}
            about={m.dodge_angles_about()}
          />
          <Reading
            name="dead-zone"
            label={m.dodge_dead_zone()}
            value={shown.left.smallest === undefined && shown.right.smallest === undefined
              ? m.dodge_not_yet()
              : perStick(deadZone)}
            about={m.dodge_dead_zone_about()}
          />
        {/if}
      {/snippet}
    </GameLayout>
  {:else}
    <p class="note gone">{m.dodge_gone()}</p>
  {/if}
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    .note {
      font-size: 13px;
      color: var(--text-muted);
    }

    .gone {
      color: var(--warn);
    }

    /* Over the sea, in the middle, sized with the field, as its words were drawn on it. */
    .begin {
      position: absolute;
      inset: 0;
      display: grid;
      place-items: center;
      margin: 0;
      max-inline-size: none;
      font-size: 3.75cqi;
      font-weight: 650;
      color: #fff;
      text-shadow:
        0 0 0.25em rgb(4 24 43 / 0.9),
        0 0.05em 0.1em rgb(4 24 43 / 0.9);
      pointer-events: none;
    }
  }
</style>
