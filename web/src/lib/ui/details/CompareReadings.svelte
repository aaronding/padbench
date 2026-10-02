<!--
  Compare, in the Debug tab of a pad read through both the Gamepad API and WebHID (docs/plan.md,
  Comparison view): the button that draws the Gamepad API's reading beside the WebHID reading on
  the stage, and what the two show apart: the controls only one reports, the sticks' resolution,
  the polling rate WebHID counts and the Gamepad API cannot, how much later the Gamepad API saw
  each press both saw, and, once WebHID switches a Bluetooth Sony pad to its full report, whether
  the Gamepad API keeps following it, which Chrome may not for a report it cannot parse.
-->
<script lang="ts">
  import type { Controller } from '$lib/input/controllers.svelte';
  import type { LabelSet } from '$lib/model/controls';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { controlLabel } from '../names';
  import LabelledMessage from '../LabelledMessage.svelte';
  import { LABEL_MARK } from '../control-glyph';
  import { getScreen } from '../screen/screen-state.svelte';

  let { controller, twin, labels }: { controller: Controller; twin: Controller; labels: LabelSet } =
    $props();

  const screen = getScreen();
  const ms = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 });
  const whole = new Intl.NumberFormat(getLocale());

  const hid = $derived(controller.info.source === 'webhid' ? controller : twin);
  const polled = $derived(controller.info.source === 'webhid' ? twin : controller);

  const ids = (c: Controller) => [...c.info.buttons, ...c.info.axes].map((control) => control.id);
  const onlyHid = $derived(ids(hid).filter((id) => !ids(polled).includes(id)));
  const onlyPolled = $derived(ids(polled).filter((id) => !ids(hid).includes(id)));
  const named = (c: Controller, list: string[]) =>
    list.map((id) => ({
      id,
      text: controlLabel(c.info, id, { labels, printed: screen.recognise(c.info).printed })
    }));
  const marks = (list: string[]) => list.map(() => LABEL_MARK).join(', ');

  /** Steps from centre to one end of the left stick's x, as WebHID reads it. */
  const steps = $derived.by(() => {
    const axis = hid.info.axes.find((a) => a.id === 'leftx');
    return axis ? Math.round(axis.max - axis.center) : undefined;
  });

  const delay = $derived.by(() => {
    const delays = hid.delays;
    if (delays.length === 0) return undefined;
    const sorted = [...delays].sort((a, b) => a - b);
    return {
      median: sorted[Math.floor(sorted.length / 2)] / 1000,
      last: delays[delays.length - 1] / 1000,
      count: delays.length
    };
  });
</script>

<section class="compare" data-compare>
  <h3>{m.compare_heading()}</h3>
  <p>{m.compare_lead()}</p>
  <div>
    <button
      type="button"
      aria-pressed={screen.compare}
      onclick={() => (screen.compare = !screen.compare)}
    >
      {m.compare()}
    </button>
  </div>
  <ul>
    {#if onlyHid.length > 0}
      <li>
        <LabelledMessage
          message={m.compare_only_hid({ controls: marks(onlyHid) })}
          controls={named(hid, onlyHid)}
          {labels}
        />
      </li>
    {/if}
    {#if onlyPolled.length > 0}
      <li>
        <LabelledMessage
          message={m.compare_only_polled({ controls: marks(onlyPolled) })}
          controls={named(polled, onlyPolled)}
          {labels}
        />
      </li>
    {/if}
    {#if onlyHid.length === 0 && onlyPolled.length === 0}
      <li>{m.compare_same_controls()}</li>
    {/if}
    {#if steps !== undefined}
      <li>{m.compare_resolution({ steps: String(steps) })}</li>
    {/if}
    <li>
      {m.compare_rate({
        rate: hid.rate ? `${Math.round(hid.rate.hz)} Hz` : m.compare_rate_counting()
      })}
    </li>
    <li data-delay>
      {#if delay}
        {m.compare_delay({
          median: ms.format(delay.median),
          last: ms.format(delay.last),
          count: String(delay.count)
        })}
      {:else}
        {m.compare_delay_none()}
      {/if}
    </li>
    {#if hid.following}
      {@const { followed, missed } = hid.following}
      <li data-following>
        {#if followed + missed === 0}
          {m.compare_following_waiting()}
        {:else if followed > 0}
          {m.compare_following({
            seen: whole.format(followed + missed),
            followed: whole.format(followed)
          })}
        {:else}
          {m.compare_following_lost({ seen: whole.format(missed) })}
        {/if}
      </li>
    {/if}
  </ul>
</section>

<style>
  @layer components {
    section {
      display: grid;
      gap: 8px;
      font-size: 13px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    p {
      margin: 0;
    }

    ul {
      display: grid;
      gap: 4px;
      margin: 0;
      padding-inline-start: 1.2em;
    }

    button[aria-pressed='true'] {
      border-color: var(--accent);
      background: var(--accent-soft);
      font-weight: 700;
    }
  }
</style>
