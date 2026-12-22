<!--
  The raw report view: the latest report of each report id a device sent, byte by byte, as a
  source that sees reports (WebHID) passes them on. Bytes are numbered from 0 after the report
  id, as the raw names of the controls number them ([7].5 is bit 5 of byte 7), and each shows in
  hexadecimal. A byte that changed in the last half second is marked, so pressing a button shows
  where it lives. Each id has a table of its own, so a device that interleaves several ids shows
  each steadily. The guided capture sits below the tables, so its steps can be watched in them,
  from the first report on; it stays when a new description of the pad clears them, as naming a
  generic pad's controls from the capture's own labels does.

  Reports come up to thousands of times a second, so they never pass through Svelte: while the
  view is open, a frame loop writes the latest reports straight into the cells, touching only the
  bytes that changed, and allocating nothing for them. Closed, it does nothing.
-->
<script module lang="ts">
  /** Every byte's text, made once. */
  const HEX = Array.from({ length: 256 }, (_, n) => n.toString(16).padStart(2, '0'));
</script>

<script lang="ts">
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, getTextDirection } from '$lib/paraglide/runtime';
  import ReportCapture from './ReportCapture.svelte';

  let { controller }: { controller: Controller } = $props();

  const controllers = getControllers();

  /** A byte stays marked this long after it changes, in milliseconds. */
  const MARKED_MS = 500;
  const ROW = 16;

  // The tables run left to right, as bytes do, but their captions read in the page's direction.
  const textDir = getTextDirection(getLocale());
  const count = new Intl.NumberFormat(getLocale());

  let open = $state(false);

  /** Each report id's length, which shapes its table; both change rarely. */
  interface Shape {
    id: number;
    length: number;
    /** Each row's first byte, and the index of every byte in it. */
    rows: { start: number; bytes: number[] }[];
  }
  let shapes: Shape[] = $state([]);
  /** Whether a report has come, from when the guided capture can start. */
  let reported = $state(false);

  /** Each id's cells, each byte as last written, and when each last changed, on the page's
   * clock. Not reactive: the frame loop reads and writes them. */
  interface Table {
    cells: (HTMLElement | null)[];
    written: Int16Array;
    changedAt: Float64Array;
  }
  // eslint-disable-next-line svelte/prefer-svelte-reactivity
  const tables = new Map<number, Table>();

  function shapeOf(id: number, length: number): Shape {
    const rows = Array.from({ length: Math.ceil(length / ROW) }, (_, row) => {
      const start = row * ROW;
      return {
        start,
        bytes: Array.from({ length: Math.min(ROW, length - start) }, (_, i) => start + i)
      };
    });
    return { id, length, rows };
  }

  /** Whether the latest reports have the shapes the tables were built for. */
  function sameShapes(): boolean {
    const latest = controller.reports;
    if (latest.size !== shapes.length) return false;
    for (const shape of shapes) {
      if (latest.get(shape.id)?.data.byteLength !== shape.length) return false;
    }
    return true;
  }

  $effect(() => {
    if (!open) return;
    let frame = requestAnimationFrame(function draw(now) {
      frame = requestAnimationFrame(draw);
      const latest = controller.reports;
      if (!sameShapes()) {
        // Another id, or another length: the tables are rebuilt, and every byte written anew.
        shapes = [...latest.values()]
          .map((report) => shapeOf(report.id, report.data.byteLength))
          .sort((a, b) => a.id - b.id);
        if (shapes.length > 0) reported = true;
        tables.clear();
        for (const { id, length } of shapes) {
          tables.set(id, {
            cells: [],
            written: new Int16Array(length).fill(-1),
            changedAt: new Float64Array(length).fill(-Infinity)
          });
        }
        return;
      }
      for (const report of latest.values()) {
        const table = tables.get(report.id);
        if (!table) continue;
        const { cells, written, changedAt } = table;
        const { data } = report;
        for (let i = 0; i < written.length; i++) {
          const cell = cells[i];
          if (!cell) continue;
          const byte = data.getUint8(i);
          if (byte !== written[i]) {
            // The first write of a byte is not a change.
            if (written[i] >= 0) changedAt[i] = now;
            written[i] = byte;
            // Rewriting the text node, rather than textContent, keeps the cell's one child.
            if (cell.firstChild) cell.firstChild.nodeValue = HEX[byte];
            else cell.textContent = HEX[byte];
          }
          const marked = now - changedAt[i] < MARKED_MS;
          if (marked !== cell.classList.contains('changed')) {
            cell.classList.toggle('changed', marked);
          }
        }
      }
    });
    return () => cancelAnimationFrame(frame);
  });
</script>

<details class="raw-reports" bind:open>
  <summary>{m.raw_reports()}</summary>
  {#if shapes.length === 0}
    <p>{m.raw_report_none()}</p>
  {:else}
    <p>{m.raw_reports_intro()}</p>
    {#each shapes as shape (shape.id)}
      {@const table = tables.get(shape.id)}
      <!-- Bytes run left to right in every language. -->
      <table dir="ltr" data-report={shape.id}>
        <caption dir={textDir}>
          {m.raw_report_caption({
            id: `0x${HEX[shape.id]}`,
            bytes: count.format(shape.length),
            count: shape.length
          })}
        </caption>
        <tbody>
          {#each shape.rows as { start, bytes } (start)}
            <tr>
              <th scope="row">{start}</th>
              {#each bytes as byte (byte)}
                {#if table}
                  <td bind:this={table.cells[byte]}></td>
                {/if}
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    {/each}
  {/if}
  <!-- Nobody holds a pad played from a recording to follow the capture's steps; gated behind
       debugging details so regular users only see the live hex tables. -->
  {#if controllers.details && reported && !controller.info.recording}
    <ReportCapture {controller} />
  {/if}
</details>

<style>
  @layer components {
    .raw-reports p {
      margin-block: 0.5rem 0;
    }

    .raw-reports table {
      border-collapse: collapse;
      font-family: var(--font-mono);
      font-size: 0.85em;
      margin-block-start: 0.5rem;
    }

    .raw-reports caption {
      caption-side: top;
      text-align: start;
      font-family: var(--font-sans);
      padding-block-end: 0.3rem;
    }

    .raw-reports th {
      font-weight: normal;
      opacity: 0.7;
      text-align: end;
      padding-inline-end: 0.75em;
    }

    .raw-reports td {
      padding-inline: 0.25em;
      font-variant-numeric: tabular-nums;
    }

    /* Changed is outlined as well as filled, so it does not rely on colour. */
    .raw-reports td:global(.changed) {
      background: CanvasText;
      color: Canvas;
      outline: 1px solid CanvasText;
    }

    @media (forced-colors: active) {
      .raw-reports td:global(.changed) {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
        outline-color: Highlight;
      }
    }
  }
</style>
