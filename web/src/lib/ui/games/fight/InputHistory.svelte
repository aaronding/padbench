<!--
  The fighting-game test's input history (docs/plan.md, The fighting-game test), as fighting games
  draw it: one row per input, newest at the top, with how many frames it was held, as games count
  them, at least 1 and never past 99, the newest counting up while it is held; the direction as it
  was pushed, N for neutral; the punches and kicks held, each coloured by strength, bright on the
  input that pressed it and faint while it is only held; and the command it performed. It shows as
  many rows as `rows` allows.
-->
<script lang="ts">
  import { FRAME_US, ROLES, commandOf, type HistoryEntry, type Role } from '$lib/model/motions';
  import { m } from '$lib/paraglide/messages.js';
  import { arrow, ROLE_NAMES } from '../../motion-names';

  let { history }: { history: readonly HistoryEntry[] } = $props();

  const id = $props.id();

  /** The roles in the order the history draws them. */
  const ROLE_ORDER: Role[] = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];
  const STRENGTH = { L: 'light', M: 'medium', H: 'heavy' } as const;

  /** Page time now, in microseconds, on the sources' clock, so the newest row counts up. */
  let now = $state(0);
  $effect(() => {
    let frame = requestAnimationFrame(function tick(ms) {
      now = Math.round(ms * 1000);
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  });

  /** The history, newest first, each with the frames it was held. */
  const rows = $derived.by(() =>
    history
      .map((entry, i) => {
        const end = history[i + 1]?.t ?? Math.max(now, entry.t);
        const frames = Math.min(99, Math.max(1, Math.round((end - entry.t) / FRAME_US)));
        return { entry, frames, live: i === history.length - 1 };
      })
      .reverse()
  );

  /** The punches and kicks an input held, in their order, each bright if pressed on it. */
  function chips(entry: HistoryEntry): { role: Role; fresh: boolean }[] {
    const fresh = new Set(entry.pressed.flatMap((control) => ROLES[control] ?? []));
    const held = new Set(entry.held.flatMap((control) => ROLES[control] ?? []));
    return ROLE_ORDER.filter((role) => held.has(role)).map((role) => ({
      role,
      fresh: fresh.has(role)
    }));
  }
</script>

<section class="history-panel cut" aria-labelledby="{id}-heading" data-history>
  <h3 id="{id}-heading">{m.fight_history()}</h3>
  {#if rows.length === 0}
    <p class="note">{m.fight_history_empty()}</p>
  {:else}
    <ol class="history">
      {#each rows as { entry, frames, live } (entry.t)}
        <li class:live data-direction={entry.d}>
          <span class="frames num" title={m.fight_frames_title()}>{frames}</span>
          <span class="dir">
            {#if entry.d === 5}
              <em>{m.fight_neutral()}</em>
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
            <bdi class="found" dir="ltr">{commandOf(entry.found)}</bdi>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}
</section>

<style>
  @layer components {
    h3 {
      margin: 0;
      font-size: 13px;
    }

    .note {
      margin: 0;
      font-size: 13px;
      color: var(--text-muted);
    }

    /* As fighting games draw it: frames, direction, buttons, newest at the top. */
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
      max-block-size: calc(var(--rows, 12) * 24px + (var(--rows, 12) - 1) * 2px);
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

    .btn:not(.fresh) {
      opacity: 0.4;
    }

    .found {
      font-weight: 800;
      letter-spacing: 0.04em;
      color: var(--accent-text);
    }

    @media (forced-colors: active) {
      .btn {
        forced-color-adjust: none;
        border: 1px solid CanvasText;
      }
    }
  }
</style>
