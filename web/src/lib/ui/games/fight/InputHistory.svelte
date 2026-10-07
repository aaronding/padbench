<!--
  The fighting-game test's input history (docs/plan.md, The fighting-game test), down the left side
  of the view, as Street Fighter 6's training mode draws it: one row per input, newest at the top,
  with how many frames it was held, as games count them, at least 1 and never past 99, the newest
  counting up while it is held; the direction as it was pushed, N for neutral; the punches and
  kicks held, each coloured by strength, bright on the input that pressed it and faint while it is
  only held; and the command it performed. It shows as many rows as the view has room for, the
  oldest fading out at its foot, in the view's own colours over the stage, which is its container.
  Screen readers read it as a list under its heading, which shows only to them.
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

<section class="input-history" aria-labelledby="{id}-heading" data-history>
  <h3 class="visually-hidden" id="{id}-heading">{m.fight_history()}</h3>
  {#if rows.length === 0}
    <p class="visually-hidden">{m.fight_history_empty()}</p>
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
    /* Down the view's left side, under the special's name at its top, its rows scaled with the
       view, and the oldest fading out at its foot. */
    .input-history {
      position: absolute;
      inset-block: max(15%, 2.4rem) 3%;
      inset-inline-start: 0;
      overflow: hidden;
      font-size: clamp(9px, 1.5cqi, 14px);
      mask-image: linear-gradient(to bottom, #000 80%, transparent);
    }

    .history {
      display: grid;
      justify-items: start;
      gap: 2px;
      margin: 0;
      padding: 0;
      list-style: none;
    }

    /* As fighting games draw it: frames, direction, buttons, each row on a dark strip from the
       view's edge, white on it to read over any of the stage. */
    .history li {
      display: grid;
      grid-template-columns: 2em 1.3em auto auto;
      align-items: center;
      gap: 0.45em;
      min-block-size: 1.75em;
      padding-inline: 0.5em 0.7em;
      color: var(--view-ink);
      background: var(--view-shade);
      font-weight: 650;
      text-shadow: 0 1px 2px var(--view-shade);
    }

    .history li.live {
      background: color-mix(in oklab, var(--view-shade), var(--view-ink) 20%);
    }

    .frames {
      text-align: end;
      opacity: 0.85;
    }

    .dir {
      font-size: 1.3em;
      line-height: 1;
      text-align: center;
    }

    .dir em {
      font-size: 0.7em;
      font-style: normal;
      opacity: 0.85;
    }

    .btns {
      display: flex;
      gap: 0.2em;
    }

    /* A punch or a kick: its letter, coloured by strength as the games colour it, light blue,
       medium yellow, heavy red, and faint where it was only still held. */
    .btn {
      display: inline-grid;
      place-items: center;
      inline-size: 1.35em;
      block-size: 1.35em;
      border-radius: 50%;
      font-size: 0.85em;
      font-weight: 800;
      color: #111;
      text-shadow: none;
      background: var(--view-ink);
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
      opacity: 0.45;
    }

    .found {
      font-weight: 800;
      letter-spacing: 0.04em;
      color: var(--view-mark);
    }

    @media (forced-colors: active) {
      .btn {
        forced-color-adjust: none;
        border: 1px solid CanvasText;
      }
    }
  }
</style>
