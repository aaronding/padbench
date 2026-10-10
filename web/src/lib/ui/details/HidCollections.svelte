<!--
  A HID pad's collections, in its Raw tab's list of what the source reported (docs/plan.md,
  Details panel): each top-level collection's usage, named where it is a controller's or its
  maker's own, then the input reports it declares, each as the raw report view captions it, and
  its items folded away under their count, since a pad can declare dozens. They unfold into a
  table, a row an item: the report it is in, its fields' size in bits and their count, its usages,
  its logical range, and the flags that set it apart from a plain value, constant, array, relative
  or with a null state. A usage is written as HID's tables write it, its page and its id in
  hexadecimal, `0001:0005`; a list on one page writes the page once, `0001:0030, 0031`, and a
  range writes it before the first, `0009:0001–0010`. A usage never breaks across lines, and the
  table scrolls sideways where the panel is still narrower than it, so the rest of the list stays
  put.
  It renders a term and its description for the tab's list.
-->
<script lang="ts">
  import type { HidDescription, HidItem } from '$lib/input/contract';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';

  let { collections }: { collections: HidDescription['collections'] } = $props();

  const whole = new Intl.NumberFormat(getLocale(), { useGrouping: false });
  const count = new Intl.NumberFormat(getLocale());
  const flagList = new Intl.ListFormat(getLocale(), { type: 'unit', style: 'short' });

  const hex = (n: number, digits: number) => n.toString(16).padStart(digits, '0');
  const reportId = (id: number) => `0x${hex(id, 2)}`;
  /** An extended usage's page, its high 16 bits, and its id on the page, its low ones. */
  const pageOf = (usage: number) => usage >>> 16;
  const idOf = (usage: number) => usage & 0xffff;
  const usageText = (usage: number) => `${hex(pageOf(usage), 4)}:${hex(idOf(usage), 4)}`;

  /** The first page HID leaves to makers, from which every page is their own. */
  const VENDOR_PAGES = 0xff00;
  /** The controllers' usages on the Generic Desktop page, as generic.ts reads them. */
  const CONTROLLERS: Record<number, () => string> = {
    0x04: m.details_usage_joystick,
    0x05: m.details_usage_gamepad,
    0x08: m.details_usage_multi_axis
  };

  /** A collection's usage, with its name where it has one here. */
  function collectionUsage({ usagePage, usage }: { usagePage: number; usage: number }): string {
    const text = `${hex(usagePage, 4)}:${hex(usage, 4)}`;
    const name =
      usagePage >= VENDOR_PAGES ? m.details_usage_vendor : usagePage === 1 && CONTROLLERS[usage];
    return name
      ? m.details_collection_usage_named({ usage: text, name: name() })
      : m.details_collection_usage({ usage: text });
  }

  /** An item's usages, each to be kept whole on its line, its page written once for each run of
   * usages on it, or a dash for an item with none, as padding has. */
  function usagesOf(item: HidItem): string[] {
    const { usageMinimum: min, usageMaximum: max } = item;
    if (min !== undefined && max !== undefined) {
      const last = pageOf(min) === pageOf(max) ? hex(idOf(max), 4) : usageText(max);
      return [`${usageText(min)}–${last}`];
    }
    const usages = item.usages ?? [];
    if (usages.length === 0) return ['—'];
    return usages.map((usage, i) =>
      i > 0 && pageOf(usages[i - 1]) === pageOf(usage) ? hex(idOf(usage), 4) : usageText(usage)
    );
  }

  /** What sets an item apart from a plain variable, absolute value with no null state. */
  function flagsOf(item: HidItem): string {
    const flags: string[] = [];
    if (item.isConstant) flags.push(m.details_item_constant());
    if (item.isArray) flags.push(m.details_item_array());
    if (!item.isAbsolute) flags.push(m.details_item_relative());
    if (item.hasNull) flags.push(m.details_item_null());
    return flagList.format(flags);
  }
</script>

<dt>{m.details_collections()}</dt>
<dd class="collections" data-collections>
  {#each collections as collection, i (i)}
    <div class="collection">
      <p>{collectionUsage(collection)}</p>
      {#if collection.inputReports.length > 0}
        <ul>
          {#each collection.inputReports as [id, bytes], j (j)}
            <li>
              {m.raw_report_caption({ id: reportId(id), bytes: count.format(bytes), count: bytes })}
            </li>
          {/each}
        </ul>
      {/if}
      {#if collection.items && collection.items.length > 0}
        {@const items = collection.items}
        <details>
          <summary>
            {m.details_items({ items: count.format(items.length), count: items.length })}
          </summary>
          <div class="scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">{m.details_item_report()}</th>
                  <th scope="col" class="num">{m.details_item_size()}</th>
                  <th scope="col" class="num">{m.details_item_count()}</th>
                  <th scope="col">{m.details_item_usages()}</th>
                  <th scope="col" class="num">{m.details_item_minimum()}</th>
                  <th scope="col" class="num">{m.details_item_maximum()}</th>
                  <th scope="col">{m.details_item_flags()}</th>
                </tr>
              </thead>
              <tbody>
                {#each items as item, k (k)}
                  <tr>
                    <td>{reportId(item.reportId)}</td>
                    <td class="num">{whole.format(item.reportSize)}</td>
                    <td class="num">{whole.format(item.reportCount)}</td>
                    <!-- Usages run left to right in every language, as their lists do. -->
                    <td class="usages" dir="ltr">
                      {#each usagesOf(item) as usage, u (u)}{u > 0 ? ', ' : ''}<span>{usage}</span
                        >{/each}
                    </td>
                    <td class="num">{whole.format(item.logicalMinimum)}</td>
                    <td class="num">{whole.format(item.logicalMaximum)}</td>
                    <td class="flags">{flagsOf(item)}</td>
                  </tr>
                {/each}
              </tbody>
            </table>
          </div>
        </details>
      {/if}
    </div>
  {:else}
    {m.details_collections_none()}
  {/each}
</dd>

<style>
  @layer components {
    /* Narrower than its table, where the panel is: the table scrolls in it rather than widening
       the list. */
    .collections {
      display: grid;
      gap: 10px;
      min-inline-size: 0;
    }

    .collection {
      display: grid;
      gap: 2px;
      justify-items: start;
    }

    .collection p,
    .collection ul {
      margin: 0;
    }

    .collection ul {
      padding: 0;
      list-style: none;
    }

    details {
      justify-self: stretch;
      margin-block-start: 2px;
    }

    summary {
      inline-size: fit-content;
      font-size: 12px;
      font-weight: 600;
      color: var(--accent-text);
      cursor: pointer;
    }

    .scroll {
      margin-block-start: 6px;
      overflow-x: auto;
    }

    /* Usages wrap only between them, never inside one, and flags between their words. */
    table {
      border-collapse: collapse;
      font-family: var(--font-mono);
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      overflow-wrap: normal;
    }

    th,
    td {
      padding-block: 2px;
      padding-inline: 0 1.1em;
      vertical-align: top;
      white-space: nowrap;
      text-align: start;
    }

    th {
      font-weight: 600;
      color: var(--text-muted);
      border-block-end: 1px solid var(--border-subtle);
    }

    .num {
      text-align: end;
    }

    .usages,
    .flags {
      white-space: normal;
    }

    .usages span {
      white-space: nowrap;
    }
  }
</style>
