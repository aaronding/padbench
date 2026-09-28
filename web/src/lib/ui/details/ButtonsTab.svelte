<!--
  The Buttons tab (docs/plan.md, Details panel): every control the device has, in the screen's
  order and the label set it is drawn with, whether it has been seen, how often it was pressed,
  and how often it chattered. It is also the screen reader's view of the drawing: a held control
  says "pressed" in words, and its row is filled and bold, not only coloured. The columns are
  fixed, so a row turning bold never moves the others.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { deviceLabel, shownControls } from '$lib/model/labels';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';

  let { controller, labels, name }: { controller: Controller; labels: LabelSet; name: string } =
    $props();

  const whole = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });

  const info = $derived(controller.info);
  const rows = $derived(shownControls(info));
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
    <col class="seen" />
    <col class="count" />
    <col class="count" />
  </colgroup>
  <thead>
    <tr>
      <th scope="col">{m.buttons_control()}</th>
      <th scope="col">{m.buttons_seen()}</th>
      <th scope="col" class="end">{m.buttons_presses()}</th>
      <th scope="col" class="end">{m.buttons_chatter()}</th>
    </tr>
  </thead>
  <tbody>
    {#each rows as { kind, index, control } (control.id)}
      {@const text = deviceLabel(control, info, labels)}
      {@const pressed = kind === 'button' ? controller.pressed[index] : controller.triggers[index]}
      {@const presses = counts.presses.get(control.id) ?? 0}
      {@const bounces = counts.bounces.get(control.id) ?? 0}
      <tr data-control={control.id} data-pressed={pressed}>
        <th scope="row" class="control">
          <bdi class="label">{text}</bdi>
          {#if control.raw && control.raw !== text}
            <span class="raw">{control.raw}</span>
          {/if}
        </th>
        <td>
          {#if pressed}
            <span class="pressed">{m.button_pressed()}</span>
          {:else if presses > 0}
            {m.buttons_seen_yes()}
          {:else}
            <span class="muted">{m.buttons_seen_no()}</span>
          {/if}
        </td>
        <td class="end num">{whole.format(presses)}</td>
        <td class="end num" class:chatter={bounces > 0}>{whole.format(bounces)}</td>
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

    col.seen {
      inline-size: 6.5em;
    }

    col.count {
      inline-size: 5.6em;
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

    .control {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-weight: 600;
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
