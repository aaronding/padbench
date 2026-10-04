<!--
  The motion test (docs/plan.md, The motion test), which Tests in the pad tools opens for one pad,
  laid out as sf6-input-check laid out its viewer. On the left, what to do, any command, such as
  623P, which buttons are punches and kicks on this pad, and the twelve motions, each marked
  Performed once it comes out; screen readers hear each one performed from the dialog's own live
  region. On the right, the input history fighting games draw: one row per input, newest at the
  top, with how many frames it was held, the direction as it was pushed, the punches and kicks
  held, those pressed on that input bright, and the command it performed. The newest row's frames
  count up while it is held. It watches the pad only while open, and its foot holds the way the
  player faces, which turns the motions' arrows and swaps left and right. On the keyboard read as
  a controller in a browser, the test area is here, since keys are read only inside it.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { DeviceId, DeviceInfo, SourceKind } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { modelName } from '$lib/model/models';
  import {
    FRAME_US,
    MOTIONS,
    MotionInput,
    ROLES,
    type HistoryEntry,
    type Role
  } from '$lib/model/motions';
  import { m } from '$lib/paraglide/messages.js';
  import ControlLabel from '../ControlLabel.svelte';
  import KeyboardArea from '../KeyboardArea.svelte';
  import { MOTION_NAMES, ROLE_NAMES, arrow, motionArrows } from '../motion-names';
  import { controlLabel, nameOf } from '../names';
  import { getScreen } from '../screen/screen-state.svelte';
  import Dialog from './Dialog.svelte';

  let {
    open,
    onclose,
    device
  }: { open: boolean; onclose: () => void; device: DeviceId | undefined } = $props();

  const controllers = getControllers();
  const screen = getScreen();
  const test = controllers.motionTest;
  test.use(MotionInput);

  const SOURCE_NAMES: Record<SourceKind, () => string> = {
    gamepad: m.source_name_gamepad,
    webhid: m.source_name_webhid,
    keyboard: m.source_name_keyboard,
    engine: m.source_name_engine
  };

  /** Whether the keyboard is read in the dialog's test area: in a browser, and not where it plays
   * from a recording, from which nothing is read. */
  const readsKeys = (info: DeviceInfo) =>
    info.source === 'keyboard' && info.recording === undefined;

  /** The roles in the order the history draws them. */
  const ROLE_ORDER: Role[] = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];
  const STRENGTH = { L: 'light', M: 'medium', H: 'heavy' } as const;

  /** The buttons that punch and kick, light to heavy. */
  const LEGEND = [
    { kind: 'P', name: m.motion_test_punch, controls: ['west', 'north', 'right_shoulder'] },
    { kind: 'K', name: m.motion_test_kick, controls: ['south', 'east', 'right_trigger'] }
  ] as const;

  /** The pad the test was opened for, while it is connected. */
  const pad = $derived(controllers.devices.find((c) => c.info.id === device));
  /** Its name, as the stage's heading gives it: its model's once one is recognised. */
  const padName = $derived.by(() => {
    if (!pad) return '';
    const known = screen.recognise(pad.info);
    return known.model ? modelName(known.model) : nameOf(pad, controllers);
  });
  /** How the pad's controls are labelled, for the legend. */
  const labelling = $derived.by(() => {
    if (!pad) return undefined;
    return { labels: screen.drawn(pad.info).labels, printed: screen.recognise(pad.info).printed };
  });

  // The test watches the pad only while the dialog is open.
  $effect(() => {
    if (!open || device === undefined) return;
    untrack(() => test.start(device));
    return () => untrack(() => test.stop());
  });

  /** Page time now, in microseconds, on the sources' clock, so the newest row counts up. */
  let now = $state(0);
  $effect(() => {
    if (!open) return;
    let frame = requestAnimationFrame(function tick(ms) {
      now = Math.round(ms * 1000);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  });

  /** The history, newest first, each with the frames it was held, as games count them: at least
   * 1, and never past 99. */
  const rows = $derived.by(() => {
    const history = test.history;
    return history
      .map((entry, i) => {
        const end = history[i + 1]?.t ?? Math.max(now, entry.t);
        const frames = Math.min(99, Math.max(1, Math.round((end - entry.t) / FRAME_US)));
        return { entry, frames, live: i === history.length - 1 };
      })
      .reverse();
  });

  /** The punches and kicks an input held, in their order, each bright if pressed on it. */
  function chips(entry: HistoryEntry): { role: Role; fresh: boolean }[] {
    const fresh = new Set(entry.pressed.flatMap((control) => ROLES[control] ?? []));
    const held = new Set(entry.held.flatMap((control) => ROLES[control] ?? []));
    return ROLE_ORDER.filter((role) => held.has(role)).map((role) => ({
      role,
      fresh: fresh.has(role)
    }));
  }

  /** Notation read aloud, character by character, as it is read. */
  const spoken = (notation: string) => notation.split('').join(' ');
</script>

<Dialog {open} {onclose} name="motion-test" title={m.motion_test_title()} wider>
  <div class="columns">
    <div class="commands">
      <p class="lead">{m.motion_test_lead()}</p>
      {#if pad && labelling}
        <dl class="legend">
          {#each LEGEND as row (row.kind)}
            {@const controls = row.controls.filter(
              (id) =>
                pad.info.buttons.some((b) => b.id === id) || pad.info.axes.some((a) => a.id === id)
            )}
            <div>
              <dt>
                <span class="btn {row.kind === 'P' ? 'punch' : 'kick'}">{row.kind}</span
                >{row.name()}
              </dt>
              <dd>
                {#each controls as id (id)}
                  <span class="key"
                    ><ControlLabel
                      {id}
                      text={controlLabel(pad.info, id, labelling)}
                      labels={labelling.labels}
                    /></span
                  >
                {/each}
              </dd>
            </div>
          {/each}
        </dl>
        <p class="note">{m.motion_test_buttons_note()}</p>
        <p class="note" data-reading={pad.info.source}>
          {readsKeys(pad.info)
            ? m.motion_test_reading_keyboard()
            : m.motion_test_reading({ name: padName, source: SOURCE_NAMES[pad.info.source]() })}
          {test.facingLeft ? m.motion_test_facing_left_lead() : m.motion_test_facing_right_lead()}
        </p>
        {#if readsKeys(pad.info)}
          <KeyboardArea />
        {/if}
      {:else}
        <p class="note gone">{m.motion_test_gone()}</p>
      {/if}

      <section class="motions" aria-labelledby="motion-test-commands">
        <h3 id="motion-test-commands">
          {m.motion_test_commands()}
          <span class="count num">{m.motion_test_count({ count: String(test.count) })}</span>
        </h3>
        <ul class="list">
          {#each MOTIONS as motion (motion)}
            {@const record = test.found[motion]}
            <li data-motion={motion} data-performed={record !== undefined}>
              <bdi class="digits" dir="ltr">{motion}</bdi>
              <span class="arrows" dir="ltr" aria-hidden="true">
                {motionArrows(motion, test.facingLeft)}
              </span>
              <span class="motion-name">{MOTION_NAMES[motion]()}</span>
              {#if record}
                <span class="status performed">
                  <strong>{m.motion_test_performed()}</strong>
                  <span class="detail num"
                    >{m.motion_test_find({
                      command: record.last.motion + record.last.attack,
                      frames: String(record.last.frames)
                    })}</span
                  >
                </span>
              {:else}
                <span class="status">{m.motion_test_not_yet()}</span>
              {/if}
            </li>
          {/each}
        </ul>
      </section>

      {#if pad?.info.source === 'gamepad'}
        <p class="note polled">{m.motion_test_gamepad_note()}</p>
      {/if}

      <div class="visually-hidden" role="status">
        {#if test.latest}
          {@const find = test.latest}
          {#key find.id}
            <p>
              {m.motion_test_announce({
                command: spoken(find.motion + find.attack),
                name: MOTION_NAMES[find.motion](),
                frames: String(find.frames)
              })}
            </p>
          {/key}
        {/if}
      </div>
    </div>

    <section class="history-panel cut" aria-labelledby="motion-test-history">
      <h3 id="motion-test-history">{m.motion_test_history()}</h3>
      {#if rows.length === 0}
        <p class="note">{m.motion_test_history_empty()}</p>
      {:else}
        <ol class="history">
          {#each rows as { entry, frames, live } (entry.t)}
            <li class:live data-direction={entry.d}>
              <span class="frames num" title={m.motion_test_frames_title()}>{frames}</span>
              <span class="dir">
                {#if entry.d === 5}
                  <em>{m.motion_test_neutral()}</em>
                {:else}
                  {arrow(entry.d, false)}
                {/if}
              </span>
              <span class="btns">
                {#each chips(entry) as { role, fresh } (role)}
                  <span
                    class="btn {STRENGTH[role[0] as 'L' | 'M' | 'H']} {role[1] === 'P'
                      ? 'punch'
                      : 'kick'}"
                    class:fresh
                    title={ROLE_NAMES[role]()}>{role[1]}</span
                  >
                {/each}
              </span>
              {#if entry.found}
                <bdi class="found" dir="ltr">{entry.found.motion}{entry.found.attack}</bdi>
              {/if}
            </li>
          {/each}
        </ol>
      {/if}
    </section>
  </div>

  {#snippet foot()}
    <div class="segments" role="group" aria-label={m.motion_test_facing()}>
      <button type="button" aria-pressed={!test.facingLeft} onclick={() => test.face(false)}>
        <span class="bold-width" data-text={m.motion_test_facing_right()}>
          {m.motion_test_facing_right()}
        </span>
      </button>
      <button type="button" aria-pressed={test.facingLeft} onclick={() => test.face(true)}>
        <span class="bold-width" data-text={m.motion_test_facing_left()}>
          {m.motion_test_facing_left()}
        </span>
      </button>
    </div>
  {/snippet}
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    h3 {
      display: flex;
      align-items: baseline;
      gap: 10px;
      margin: 0;
      font-size: 13px;
    }

    .note {
      font-size: 13px;
      color: var(--text-muted);
    }

    .gone {
      color: var(--warn);
    }

    /* What to do and the commands on the left, the history on the right; one under the other where
       there is no room for both. */
    .columns {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(15rem, 19rem);
      gap: 16px;
      align-items: start;
    }

    .commands {
      display: grid;
      gap: 10px;
      min-inline-size: 0;
    }

    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 18px;
      margin: 0;
      font-size: 13px;
    }

    .legend > div {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .legend dt {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 650;
    }

    .legend dd {
      display: flex;
      gap: 4px;
      margin: 0;
    }

    .key {
      display: inline-flex;
      align-items: center;
      min-inline-size: 24px;
      justify-content: center;
      padding-inline: 5px;
      border: 1px solid var(--border);
      font-weight: 650;
    }

    .count {
      font-weight: 400;
      color: var(--text-muted);
    }

    .list {
      display: grid;
      grid-template-columns: auto auto minmax(0, 1fr) auto;
      gap: 5px 12px;
      align-items: baseline;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 13px;
    }

    .list li {
      display: contents;
    }

    .digits {
      font-weight: 800;
      letter-spacing: 0.05em;
      font-variant-numeric: tabular-nums;
    }

    li[data-performed='false'] .digits {
      color: var(--text-muted);
    }

    .arrows {
      letter-spacing: 0.06em;
      white-space: nowrap;
      color: var(--text-muted);
    }

    .status {
      color: var(--text-muted);
      text-align: end;
      white-space: nowrap;
    }

    .status.performed {
      display: inline-flex;
      gap: 8px;
    }

    .status.performed strong {
      color: var(--good);
    }

    /* The history, as fighting games draw it: frames, direction, buttons, newest at the top. */
    .history-panel {
      --c: 10px;
      --cut-fill: var(--surface);
      display: grid;
      gap: 8px;
      align-content: start;
      padding: 12px;
    }

    .history {
      display: grid;
      gap: 2px;
      /* Whole rows only, 24 pixels each with 2 between. */
      max-block-size: calc(18 * 24px + 17 * 2px);
      margin: 0;
      padding: 0;
      overflow: hidden;
      list-style: none;
    }

    .history li {
      display: grid;
      grid-template-columns: 2.2em 1.6em minmax(0, 1fr) auto;
      align-items: center;
      gap: 8px;
      min-block-size: 24px;
      padding-inline: 6px;
      font-size: 13px;
    }

    .history li.live {
      background: var(--accent-soft);
    }

    .frames {
      text-align: end;
      font-weight: 650;
      color: var(--text-muted);
    }

    .dir {
      font-size: 17px;
      line-height: 1;
      text-align: center;
    }

    .dir em {
      font-size: 12px;
      font-style: normal;
      font-weight: 650;
      color: var(--text-muted);
    }

    .btns {
      display: flex;
      flex-wrap: wrap;
      gap: 3px;
    }

    /* A punch or a kick: its letter, coloured by strength as the games colour it, light blue,
       medium yellow, heavy red, and faint where it was only still held. */
    .btn {
      display: inline-grid;
      place-items: center;
      inline-size: 18px;
      block-size: 18px;
      border-radius: 50%;
      font-size: 11px;
      font-weight: 800;
      color: #111;
      background: var(--text-muted);
    }

    .btn.light {
      background: #4aa3ff;
    }

    .btn.medium {
      background: #ffd23f;
    }

    .btn.heavy {
      background: #ff5a5a;
    }

    .history .btn:not(.fresh) {
      opacity: 0.4;
    }

    .found {
      font-weight: 800;
      letter-spacing: 0.04em;
      color: var(--accent-text);
    }

    /* On a phone, one column, with the history straight after what to do, so it is in view while
       the player plays, and the commands under it by their notation, name and whether performed. */
    @media (max-width: 44.99em) {
      .columns {
        grid-template-columns: minmax(0, 1fr);
      }

      .commands {
        display: contents;
      }

      .history-panel {
        order: 1;
      }

      .motions {
        order: 2;
      }

      .polled {
        order: 3;
      }

      .history {
        max-block-size: calc(8 * 24px + 7 * 2px);
      }

      .list {
        grid-template-columns: auto minmax(0, 1fr) auto;
      }

      .arrows,
      .detail {
        display: none;
      }
    }

    @media (forced-colors: active) {
      .btn {
        forced-color-adjust: none;
        border: 1px solid CanvasText;
      }
    }
  }
</style>
