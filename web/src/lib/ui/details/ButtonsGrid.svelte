<!--
  The Controller tab's buttons (docs/plan.md, Details panel): every control the device has, in the
  screen's order and the label set it is drawn with, as a small card in a grid as wide as the panel:
  how often it was pressed ("—" until it is, "Not seen" to a screen reader), and under that its
  shortest press, with no verdict, since turbo and fast play make short presses on purpose. An
  analog trigger has none, since its press is how fast it is pulled; one that only clicks, as the
  keyboard's, a Switch pad's and a fight stick's do, is timed like the rest. Chatter is rare, so it has no column:
  where the source reads often enough to see a bounce, a control that chattered is ringed in the
  bad colour with its bounces in words, and a line under the grid names those controls and opens
  the Timing tab at its list; through the Gamepad API nothing is said of it. Where each control
  sits in the pad's report shows only with the debugging details. It is also the screen reader's
  view of the drawing: a list that gives each control's name and figures in words, and a held one
  says "pressed" in place of its shortest press, its card filled, bold and ringed, not only
  coloured. The cards never change size with a press, so a held one never moves the others.
-->
<script lang="ts">
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { deviceLabel, shownControls } from '$lib/model/labels';
  import { countsChatter } from '$lib/model/stats';
  import { triggerClicks } from '$lib/model/triggers';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import ControlLabel from '../ControlLabel.svelte';
  import { LABEL_MARK } from '../control-glyph';
  import LabelledMessage from '../LabelledMessage.svelte';
  import { getScreen } from '../screen/screen-state.svelte';

  let { controller, labels, name }: { controller: Controller; labels: LabelSet; name: string } =
    $props();

  const controllers = getControllers();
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
  /** A shortest press in milliseconds, or from a second up in seconds, so it fits its card. */
  const shortestOf = (us: number | undefined) =>
    us === undefined
      ? '—'
      : us >= 1_000_000
        ? m.buttons_shortest_seconds({ s: seconds.format(us / 1_000_000) })
        : m.buttons_shortest_value({ ms: (chatters ? tenths : whole).format(us / 1000) });
  /** Whether a trigger, by its axis's index, only clicks, and so is timed like the buttons. */
  const clicks = $derived.by(() => {
    const context = { layout: screen.drawn(info).layout, family: screen.recognise(info).family };
    return (index: number) => triggerClicks(info, index, context);
  });
  /** Whether the pad has a trigger that is pulled, which the note says has no shortest press. */
  const analog = $derived(rows.some(({ kind, index }) => kind !== 'button' && !clicks(index)));
  /** The controls that chattered, by their labels, for the line under the grid. */
  const chattered = $derived(
    chatters
      ? rows
          .filter(({ control }) => (counts.bounces.get(control.id) ?? 0) > 0)
          .map(({ control }) => ({
            id: control.id,
            text: deviceLabel(control, { labels, printed })
          }))
      : []
  );

  function reset(): void {
    controller.stats.resetCounts();
    controller.version++;
  }
</script>

<div class="fits">
  <ul class="buttons" aria-label={m.controller_buttons({ name })}>
    {#each rows as { kind, index, control } (control.id)}
      {@const text = deviceLabel(control, { labels, printed })}
      {@const pressed = kind === 'button' ? controller.pressed[index] : controller.triggers[index]}
      {@const presses = counts.presses.get(control.id) ?? 0}
      {@const bounces = chatters ? (counts.bounces.get(control.id) ?? 0) : 0}
      {@const timed = kind === 'button' || clicks(index)}
      <li data-control={control.id} data-pressed={pressed} class:chattered={bounces > 0}>
        <span class="name" title={text}><ControlLabel id={control.id} {text} {labels} /></span>
        <span class="presses num">
          <span class="visually-hidden">{m.buttons_presses()}:</span>
          <span data-presses
            >{#if presses > 0 || pressed}{whole.format(presses)}{:else}<span
                class="unseen"
                aria-hidden="true">—</span
              ><span class="visually-hidden">{m.buttons_not_seen()}</span>{/if}</span
          >
        </span>
        {#if controllers.details && control.raw && control.raw !== text}
          <span class="raw">{control.raw}</span>
        {/if}
        {#if pressed}
          <span class="pressed">{m.button_pressed()}</span>
        {:else}
          <span class="shortest num">
            {#if timed && presses > 0}<span class="visually-hidden">{m.buttons_shortest()}:</span
              >{/if}
            <span data-shortest
              >{timed && presses > 0 ? shortestOf(counts.shortest.get(control.id)) : ''}</span
            >
          </span>
        {/if}
        {#if bounces > 0}
          <span class="bounces">{m.buttons_bounces({ count: bounces })}</span>
        {/if}
      </li>
    {/each}
  </ul>
</div>
{#if chattered.length > 0}
  <p class="chatter" data-chatter>
    <span
      ><LabelledMessage
        message={m.buttons_chatter({ controls: chattered.map(() => LABEL_MARK).join(' · ') })}
        controls={chattered}
        {labels}
      /></span
    >
    <button type="button" class="link" onclick={() => screen.open('timing', 'chatter')}
      >{m.buttons_chatter_open()}</button
    >
  </p>
{/if}
<p class="note">
  {m.buttons_shortest_note()}
  {#if analog}{m.buttons_shortest_triggers()}{/if}
  {#if !chatters}{m.buttons_shortest_frames()}{/if}
</p>
<div class="actions">
  <button type="button" onclick={reset}>{m.buttons_reset()}</button>
</div>

<style>
  @layer components {
    /* Sized by the panel it is in, which is narrow beside a stage at the middle widths. */
    .fits {
      container-type: inline-size;
    }

    /* As many cards to a row as fit, each at least wide enough for a label and "888.9 ms". */
    .buttons {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(5.25rem, 1fr));
      gap: 4px;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
    }

    /* The label and the presses on one line, the shortest press under the presses, and under
       those, where the control sits in its report, with the debugging details, and its bounces. */
    li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas:
        'name presses'
        'second second'
        'raw raw'
        'bounces bounces';
      align-items: baseline;
      column-gap: 4px;
      min-inline-size: 0;
      padding-block: 4px 3px;
      padding-inline: 6px 5px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
    }

    /* A label in words, such as Touchpad, a size down, so it fits beside its count. */
    .name {
      grid-area: name;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 12px;
      font-weight: 600;
    }

    .name :global(svg) {
      inline-size: 14px;
      block-size: 14px;
    }

    /* A label in words runs inline, so one too long for its card ends in an ellipsis, its whole
       name in the card's tooltip. */
    .name :global(.control-label:not(:has(svg))) {
      display: inline;
    }

    .presses {
      grid-area: presses;
      justify-self: end;
      font-size: 14px;
      font-weight: 700;
    }

    /* Not seen yet: a dash, quieter and narrower than a count. */
    .unseen {
      font-size: 12px;
      font-weight: 400;
      color: var(--text-muted);
    }

    .raw {
      grid-area: raw;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-family: ui-monospace, monospace;
      font-size: 10px;
      color: var(--text-muted);
    }

    /* One line high whatever it holds, so a press, which says "pressed" here, never resizes the
       card. */
    .shortest,
    .pressed {
      grid-area: second;
      min-block-size: 1lh;
      font-size: 11px;
      line-height: 1.4;
      text-align: end;
      white-space: nowrap;
    }

    .shortest {
      color: var(--text-muted);
    }

    .pressed {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--accent-text);
    }

    li[data-pressed='true'] {
      border-color: var(--accent);
      box-shadow: inset 0 0 0 1px var(--accent);
      background: var(--accent-soft);
    }

    li[data-pressed='true'] .name {
      font-weight: 750;
    }

    /* A control that chattered, which is rare: ringed in the bad colour, its bounces in words. */
    li.chattered {
      border-color: var(--bad);
      box-shadow: inset 0 0 0 1px var(--bad);
    }

    .bounces {
      grid-area: bounces;
      font-size: 11px;
      font-weight: 700;
      color: var(--bad);
    }

    .chatter {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 8px;
      margin: 0;
      font-size: 13px;
      font-weight: 600;
      color: var(--bad);
    }

    .link {
      --cut-control: 0px;
      min-block-size: 24px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font-size: 13px;
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .link:hover {
      background: none;
      text-decoration-thickness: 2px;
    }

    .note {
      margin: 0;
      font-size: 12px;
      color: var(--text-muted);
    }

    .actions {
      display: flex;
      gap: 8px;
    }

    /* In a narrow panel the cards close up, so four still fit to a row where they can. */
    @container (max-width: 21rem) {
      .buttons {
        grid-template-columns: repeat(auto-fill, minmax(4.75rem, 1fr));
        font-size: 12px;
      }

      li {
        padding-inline: 5px 4px;
      }
    }

    @media (forced-colors: active) {
      li[data-pressed='true'] {
        forced-color-adjust: none;
        border-color: Highlight;
        background: Highlight;
        color: HighlightText;
      }

      li[data-pressed='true'] .pressed {
        color: HighlightText;
      }

      li.chattered {
        border-width: 2px;
      }
    }
  }
</style>
