<!--
  The Buttons tab (docs/plan.md, Details panel): every control the device has, in the screen's
  order and the label set it is drawn with, how often it was pressed ("Not seen" until it is), and
  how often it chattered, where the source reads often enough to see a bounce; through the Gamepad
  API that column is left out rather than filled with zeros that mean nothing. It is also the
  screen reader's view of the drawing: a held control says "pressed" in words after its name, and
  its row is filled and bold, not only coloured. The columns are fixed, so a row turning bold
  never moves the others.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { deviceLabel, shownControls } from '$lib/model/labels';
  import { countsChatter } from '$lib/model/stats';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import ControlLabel from '../ControlLabel.svelte';
  import { getScreen } from '../screen/screen-state.svelte';

  let { controller, labels, name }: { controller: Controller; labels: LabelSet; name: string } =
    $props();

  const screen = getScreen();
  /** The family whose words the pad prints, for its buttons' names. */
  const printed = $derived(screen.recognise(controller.info).printed);

  const whole = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });

  const info = $derived(controller.info);
  const rows = $derived(shownControls(info));
  const chatters = $derived(countsChatter(info.capabilities.buttonChanges));
  /** The counts, which move on with each press. */
  const counts = $derived.by(() => {
    void controller.version;
    const { presses, bounces } = controller.stats;
    return { presses: new Map(presses), bounces: new Map(bounces) };
  });

  function reset(): void {
    controller.stats.resetCounts();
    controller.version++;
  }
</script>

<table class="buttons">
  <caption class="visually-hidden">{m.controller_buttons({ name })}</caption>
  <colgroup>
    <col />
    <col class="count" />
    {#if chatters}
      <col class="count" />
    {/if}
  </colgroup>
  <thead>
    <tr>
      <th scope="col">{m.buttons_control()}</th>
      <th scope="col" class="end">{m.buttons_presses()}</th>
      {#if chatters}
        <th scope="col" class="end">{m.buttons_chatter()}</th>
      {/if}
    </tr>
  </thead>
  <tbody>
    {#each rows as { kind, index, control } (control.id)}
      {@const text = deviceLabel(control, { labels, printed })}
      {@const pressed = kind === 'button' ? controller.pressed[index] : controller.triggers[index]}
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
      </tr>
    {/each}
  </tbody>
</table>
<div class="actions">
  <button type="button" onclick={reset}>{m.buttons_reset()}</button>
</div>

<style>
  @layer components {
    /* Fixed columns, so a row turning bold or a cell saying "pressed" never moves the others. */
    table {
      inline-size: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: 13px;
    }

    col.count {
      inline-size: 6.5em;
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

    .chatter {
      color: var(--bad);
      font-weight: 700;
    }

    .actions {
      display: flex;
      gap: 8px;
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
