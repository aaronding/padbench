<!--
  The fighting-game test's commands, its readings (docs/plan.md, The fighting-game test): the
  fourteen commands, each shown first as players know it, by its arrows, turned for the side the
  fighter is on, and its motion's common name with the button it is known by, then its notation,
  smaller, and the name of the move it does; once performed, marked Performed, with the latest
  command and its frames. The heading counts how many are. Given a height, as beside the view, the
  heading stays and the list scrolls by itself, from the keyboard too.
-->
<script lang="ts">
  import type { MotionRecord } from '$lib/input/fighting-test.svelte';
  import { MOTIONS, commandOf, type Motion } from '$lib/model/motions';
  import { m } from '$lib/paraglide/messages.js';
  import { motionArrows } from '../../motion-names';
  import { commandName, commandNotation, moveFor, MOVE_NAMES } from './commands';

  let {
    found,
    count,
    facingLeft
  }: {
    found: Partial<Record<Motion, MotionRecord>>;
    count: number;
    facingLeft: boolean;
  } = $props();

  const id = $props.id();
</script>

<section class="commands" aria-labelledby="{id}-heading" data-commands>
  <h3 id="{id}-heading">
    {m.fight_commands()}
    <span class="count num"
      >{m.fight_count({ count: String(count), total: String(MOTIONS.length) })}</span
    >
  </h3>
  <!-- It scrolls by itself, so it takes focus, for the keyboard to scroll it. -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <ul class="list" tabindex="0">
    {#each MOTIONS as motion (motion)}
      {@const record = found[motion]}
      <li data-motion={motion} data-performed={record !== undefined}>
        <span class="command">
          <span class="arrows" dir="ltr" aria-hidden="true">{motionArrows(motion, facingLeft)}</span
          >
          <span class="name">{commandName(motion)}</span>
          <bdi class="digits" dir="ltr">{commandNotation(motion)}</bdi>
        </span>
        <span class="move">{MOVE_NAMES[moveFor(motion)]()}</span>
        {#if record}
          <span class="status performed">
            <strong>{m.fight_performed()}</strong>
            <span class="detail num"
              >{m.fight_find({
                command: commandOf(record.last),
                frames: String(record.last.frames)
              })}</span
            >
          </span>
        {:else}
          <span class="status">{m.fight_not_yet()}</span>
        {/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  @layer components {
    .commands {
      display: grid;
      grid-template-rows: auto minmax(0, 1fr);
      gap: 8px;
      block-size: 100%;
    }

    h3 {
      display: flex;
      align-items: baseline;
      gap: 10px;
      margin: 0;
      font-size: 13px;
    }

    .count {
      font-weight: 400;
      color: var(--text-muted);
    }

    .list {
      display: grid;
      align-content: start;
      gap: 6px;
      margin: 0;
      padding: 0;
      padding-inline-end: 6px;
      overflow-y: auto;
      overscroll-behavior: contain;
      list-style: none;
      font-size: 13px;
    }

    /* Each command on a line as players know it, and under it the move it does and whether it
       was performed. */
    .list li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 0 10px;
      padding-block-end: 6px;
      border-block-end: 1px solid var(--border-subtle);
    }

    .command {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 8px;
      grid-column: 1 / -1;
    }

    .arrows {
      letter-spacing: 0.06em;
      white-space: nowrap;
      color: var(--text-muted);
    }

    .name {
      font-weight: 650;
    }

    li[data-performed='false'] .name {
      color: var(--text-muted);
    }

    .digits {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.05em;
      font-variant-numeric: tabular-nums;
      color: var(--text-muted);
    }

    .move {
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

    /* On a phone, the arrows and the latest frames give way to the names. */
    @media (max-width: 44.99em) {
      .arrows,
      .detail {
        display: none;
      }
    }
  }
</style>
