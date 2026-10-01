<!--
  The Buttons tab (docs/plan.md, Details panel): every control the device has, in the screen's
  order and the label set it is drawn with, how often it was pressed ("Not seen" until it is), and
  how often it chattered, where the source reads often enough to see a bounce; through the Gamepad
  API that column is left out rather than filled with zeros that mean nothing; and each button's
  shortest press, with no verdict, since turbo and fast play make short presses on purpose. An
  analog trigger has none, since its press is how fast it is pulled; one that is a button, as the
  keyboard's and a fight stick's are, is timed like the rest. It is also the screen reader's view
  of the drawing: a held control says "pressed" in words after its name, and its row is filled
  and bold, not only coloured. The columns are fixed, so a row turning bold never moves the
  others. Under it, for a pad that can press opposite directions together, the SOCD check.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { deviceLabel, shownControls } from '$lib/model/labels';
  import { countsChatter } from '$lib/model/stats';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import ControlLabel from '../ControlLabel.svelte';
  import OppositeDirections from './OppositeDirections.svelte';
  import { getScreen } from '../screen/screen-state.svelte';

  let { controller, labels, name }: { controller: Controller; labels: LabelSet; name: string } =
    $props();

  const screen = getScreen();
  /** The family whose words the pad prints, for its buttons' names. */
  const printed = $derived(screen.recognise(controller.info).printed);

  const whole = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });
  const tenths = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 });
  const seconds = new Intl.NumberFormat(getLocale(), {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
  });

  const info = $derived(controller.info);
  const rows = $derived(shownControls(info));
  /** Whether the source reads often enough for chatter, and to time a press finer than a frame:
   * through the Gamepad API it is read once a frame and timed by the browser's own clock, to the
   * whole millisecond. */
  const chatters = $derived(countsChatter(info.capabilities.buttonChanges));
  /** The counts, which move on with each press and with a release that makes a shortest press. */
  const counts = $derived.by(() => {
    void controller.version;
    const { presses, bounces, shortest } = controller.stats;
    return { presses: new Map(presses), bounces: new Map(bounces), shortest: new Map(shortest) };
  });
  /** A shortest press in milliseconds, or from a second up in seconds, so it fits its column. */
  const shortestOf = (us: number | undefined) =>
    us === undefined
      ? '—'
      : us >= 1_000_000
        ? m.buttons_shortest_seconds({ s: seconds.format(us / 1_000_000) })
        : m.buttons_shortest_value({ ms: (chatters ? tenths : whole).format(us / 1000) });
  /** Whether the triggers are buttons, timed like the rest: the keyboard's keys, and the layouts
   * whose triggers are buttons. */
  const digital = $derived(
    info.keyboard === true ||
      ['fight-pad', 'arcade', 'leverless', 'leverless-keys'].includes(screen.drawn(info).layout)
  );
  /** Whether the pad has a trigger that is pulled, which the note says has no shortest press. */
  const analog = $derived(!digital && rows.some(({ kind }) => kind !== 'button'));

  /** Whether the SOCD check shows: for a pad whose directions are buttons pressed apart, as a
   * leverless board's and a keyboard's are, and for any other once it reported a pair together or
   * the check was started for it. A lever or a rocker d-pad cannot press both. */
  const opposite = $derived.by(() => {
    void controller.version;
    if (!controller.hasDpad) return false;
    const { layout } = screen.drawn(info);
    const { socd } = controller;
    return (
      layout === 'leverless' ||
      layout === 'leverless-keys' ||
      info.keyboard === true ||
      socd.started ||
      socd.pairs.horizontal.together + socd.pairs.vertical.together > 0
    );
  });

  function reset(): void {
    controller.stats.resetCounts();
    controller.version++;
  }
</script>

<div class="fits">
  <table class="buttons">
    <caption class="visually-hidden">{m.controller_buttons({ name })}</caption>
    <colgroup>
      <col />
      <col class="count presses" />
      {#if chatters}
        <col class="count" />
      {/if}
      <col class="count shortest" />
    </colgroup>
    <thead>
      <tr>
        <th scope="col">{m.buttons_control()}</th>
        <th scope="col" class="end">{m.buttons_presses()}</th>
        {#if chatters}
          <th scope="col" class="end">{m.buttons_chatter()}</th>
        {/if}
        <th scope="col" class="end">{m.buttons_shortest()}</th>
      </tr>
    </thead>
    <tbody>
      {#each rows as { kind, index, control } (control.id)}
        {@const text = deviceLabel(control, { labels, printed })}
        {@const pressed =
          kind === 'button' ? controller.pressed[index] : controller.triggers[index]}
        {@const presses = counts.presses.get(control.id) ?? 0}
        {@const bounces = counts.bounces.get(control.id) ?? 0}
        <tr data-control={control.id} data-pressed={pressed}>
          <th scope="row">
            <span class="control">
              <span class="name">
                <span class="label"><ControlLabel id={control.id} {text} {labels} /></span>
                {#if control.raw && control.raw !== text}
                  <span class="raw">{control.raw}</span>
                {/if}
              </span>
              {#if pressed}
                <span class="pressed">{m.button_pressed()}</span>
              {/if}
            </span>
          </th>
          <td class="end num">
            {#if presses > 0 || pressed}
              {whole.format(presses)}
            {:else}
              <span class="muted">{m.buttons_not_seen()}</span>
            {/if}
          </td>
          {#if chatters}
            <td class="end num" class:chatter={bounces > 0}>{whole.format(bounces)}</td>
          {/if}
          <td class="end num" data-shortest>
            {kind === 'button' || digital ? shortestOf(counts.shortest.get(control.id)) : ''}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>
<p class="note">
  {m.buttons_shortest_note()}
  {#if analog}{m.buttons_shortest_triggers()}{/if}
  {#if !chatters}{m.buttons_shortest_frames()}{/if}
</p>
<div class="actions">
  <button type="button" onclick={reset}>{m.buttons_reset()}</button>
</div>
{#if opposite}
  <OppositeDirections {controller} />
{/if}

<style>
  @layer components {
    /* Sized by the panel it is in, which is narrow beside a stage at the middle widths. */
    .fits {
      container-type: inline-size;
    }

    /* Fixed columns, so a row turning bold or a cell saying "pressed" never moves the others. */
    table {
      inline-size: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: 13px;
    }

    col.count {
      inline-size: 5.75em;
    }

    /* Wide enough for "888.9 ms" in bold; from a second up it is in seconds, so it never wraps. */
    col.shortest {
      inline-size: 6.25em;
    }

    .num {
      white-space: nowrap;
    }

    th,
    td {
      padding-block: 5px;
      padding-inline: 6px;
      border-block-end: 1px solid var(--border-subtle);
      text-align: start;
      font-variant-numeric: tabular-nums;
    }

    thead th {
      padding-block: 4px;
      border-block-end-color: var(--border);
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    /* The name, cut short if it must be, and "pressed" at the row's end while it is held. */
    .control {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
    }

    .name {
      flex: 1;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .raw {
      margin-inline-start: 0.3em;
      font-family: ui-monospace, monospace;
      font-size: 0.8em;
      font-weight: 400;
      color: var(--text-muted);
    }

    .end {
      text-align: end;
    }

    tr[data-pressed='true'] :is(th, td) {
      background: var(--accent-soft);
      font-weight: 700;
    }

    .pressed {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--accent-text);
    }

    .muted {
      color: var(--text-muted);
    }

    .note {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }

    .chatter {
      color: var(--bad);
      font-weight: 700;
    }

    .actions {
      display: flex;
      gap: 8px;
    }

    /* In a narrow panel the counts close up, so the controls' names keep room beside three
       columns of figures. */
    @container (max-width: 21rem) {
      table {
        font-size: 12px;
      }

      col.count {
        inline-size: 4.75em;
      }

      col.presses {
        inline-size: 5.25em;
      }

      col.shortest {
        inline-size: 5.75em;
      }

      th,
      td {
        padding-inline: 3px;
        white-space: nowrap;
      }

      thead th {
        font-size: 10px;
        letter-spacing: 0.02em;
      }
    }

    @media (forced-colors: active) {
      tr[data-pressed='true'] :is(th, td) {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
      }
    }
  }
</style>
