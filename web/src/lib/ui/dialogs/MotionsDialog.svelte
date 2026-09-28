<!--
  Motions (docs/plan.md, Hidden things), which the status bar's "Motions n/12" opens: the twelve
  motions, the found ones by their notation and name with how often, the last and the best frame
  count, and the rest as question marks, so what is left stays a surprise. The player can face
  left, which swaps left and right, turn off the note that names each find on the drawing, and
  clear what was found.
-->
<script lang="ts">
  import { getControllers } from '$lib/input/controllers.svelte';
  import { MOTIONS } from '$lib/model/motions';
  import { m } from '$lib/paraglide/messages.js';
  import { MOTION_NAMES } from '../motion-names';
  import Dialog from './Dialog.svelte';

  let { open, onclose }: { open: boolean; onclose: () => void } = $props();

  const controllers = getControllers();
  const motions = controllers.motions;
  /** Whether the Gamepad API reads any controller here, where a quick motion can be missed. */
  const polled = $derived(controllers.devices.some((c) => c.info.source === 'gamepad'));
</script>

<Dialog {open} {onclose} name="motions" title={m.motions_title({ count: String(motions.count) })}>
  <p class="note">
    {m.motions_lead()}
    {motions.facingLeft ? m.motions_facing_left_lead() : m.motions_facing_right_lead()}
  </p>
  <ul class="list">
    {#each MOTIONS as motion (motion)}
      {@const record = motions.found[motion]}
      <li data-motion={motion} data-found={record !== undefined}>
        {#if record}
          <bdi class="digits" dir="ltr">{motion}</bdi>
          <span>{MOTION_NAMES[motion]()}</span>
          <span class="record num">
            {m.motions_record({
              count: String(record.count),
              last: String(record.last),
              best: String(record.best)
            })}
          </span>
        {:else}
          <bdi class="digits unfound" dir="ltr">{motion.replace(/[0-9]/g, '?')}</bdi>
          <span class="muted">{m.motions_not_found()}</span>
          <span></span>
        {/if}
      </li>
    {/each}
  </ul>
  {#if polled}
    <p class="note">{m.motions_gamepad_note()}</p>
  {/if}
  <label class="check">
    <input
      type="checkbox"
      checked={motions.show}
      onchange={(event) => motions.showNotes(event.currentTarget.checked)}
    />
    {m.motions_show_note()}
  </label>
  {#snippet foot()}
    <div class="segments" role="group" aria-label={m.motions_facing()}>
      <button type="button" aria-pressed={!motions.facingLeft} onclick={() => motions.face(false)}>
        <span class="bold-width" data-text={m.motions_facing_right()}>
          {m.motions_facing_right()}
        </span>
      </button>
      <button type="button" aria-pressed={motions.facingLeft} onclick={() => motions.face(true)}>
        <span class="bold-width" data-text={m.motions_facing_left()}>
          {m.motions_facing_left()}
        </span>
      </button>
    </div>
    <button type="button" onclick={() => motions.clear()}>{m.motions_clear()}</button>
  {/snippet}
</Dialog>

<style>
  @layer components {
    p {
      margin: 0;
      max-inline-size: 62ch;
    }

    .note {
      font-size: 13px;
      color: var(--text-muted);
    }

    .check {
      display: flex;
      gap: 8px;
      align-items: center;
      font-size: 13px;
    }

    .check input {
      accent-color: var(--accent);
    }

    .list {
      display: grid;
      grid-template-columns: auto 1fr auto;
      gap: 6px 14px;
      align-items: baseline;
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: 13px;
    }

    li {
      display: contents;
    }

    .digits {
      font-weight: 800;
      letter-spacing: 0.05em;
      font-variant-numeric: tabular-nums;
    }

    .unfound {
      color: var(--text-muted);
      letter-spacing: 0.3em;
    }

    .muted {
      color: var(--text-muted);
    }

    .record {
      color: var(--text-muted);
      text-align: end;
    }
  }
</style>
