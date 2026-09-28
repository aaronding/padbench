<!--
  The stage (docs/plan.md, The stage): the chosen controller's drawing, as large as the stage
  allows, or every controller's at once; with no controller, what to do, and where the browser
  has WebHID a way to add one in advanced mode. Notices sit at its foot, one at a time; for now
  there is the one that says the app's engine is capturing keys. The stick circles, the trigger
  meters, the connection and battery, and the tiles join it next.
-->
<script lang="ts">
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { m } from '$lib/paraglide/messages.js';
  import AdvancedOffer from '../AdvancedOffer.svelte';
  import { CONTROLLERS_HEADING } from '../headings';
  import KeyboardCapture from '../KeyboardCapture.svelte';
  import LivePad from '../LivePad.svelte';
  import { nameOf } from '../names';
  import { viewBoxOf } from '../pad/layouts';
  import { getScreen } from './screen-state.svelte';

  const controllers = getControllers();
  const screen = getScreen();

  const devices = $derived(controllers.devices);
  const chosen = $derived(devices.find((c) => c.info.id === screen.chosen));

  // The sources that read pads, which the keyboard does not until keyboard mode is on.
  const statuses = $derived(
    Object.entries(controllers.sources).filter(([kind]) => kind !== 'keyboard')
  );
  /** Whether no source can read controllers here at all. */
  const unavailable = $derived(
    statuses.length > 0 && statuses.every(([, status]) => status === 'unavailable')
  );
  /** Whether any source is reading, or about to: a source that has not said yet counts. */
  const reading = $derived(
    statuses.length === 0 ||
      statuses.some(([, s]) => s === 'starting' || s === 'live' || s === 'restarting')
  );

  const decoded = (c: Controller) => c.info.buttons.length > 0 || c.info.axes.length > 0;

  /** A drawing's width over its height, so it can be as large as the stage allows. */
  function aspect(c: Controller): number {
    const [, , w, h] = viewBoxOf(screen.drawn(c.info).layout);
    return w / h;
  }

  /** Columns for every controller at once: about as many as rows. */
  const columns = $derived(Math.max(1, Math.ceil(Math.sqrt(devices.length))));
</script>

<main class="stage" id="stage" data-section={screen.section} aria-labelledby={CONTROLLERS_HEADING}>
  <!-- Takes focus from script only, when the control a keyboard user was on goes away. -->
  <h2 id={CONTROLLERS_HEADING} class="visually-hidden" tabindex="-1">{m.controllers_heading()}</h2>

  {#if screen.all && devices.length > 0}
    <div class="all" style:--columns={columns}>
      {#each devices as controller (controller.info.id)}
        {@const drawn = screen.drawn(controller.info)}
        <figure>
          <figcaption>
            <button type="button" onclick={() => screen.choose(controller.info.id)}>
              {devices.indexOf(controller) + 1}
              {nameOf(controller, controllers)}
            </button>
          </figcaption>
          {#if decoded(controller)}
            <LivePad {controller} layout={drawn.layout} labels={drawn.labels} />
          {/if}
        </figure>
      {/each}
    </div>
  {:else if chosen}
    <div class="drawing">
      {#if decoded(chosen)}
        {@const drawn = screen.drawn(chosen.info)}
        <div class="frame" style:--aspect={aspect(chosen)}>
          <LivePad controller={chosen} layout={drawn.layout} labels={drawn.labels} />
        </div>
      {:else}
        <p class="message">{m.not_decoded()}</p>
      {/if}
    </div>
  {:else}
    <div class="empty">
      {#if unavailable}
        <p class="message">{m.status_unavailable()}</p>
      {:else if reading}
        <p class="message">{m.connect_prompt()}</p>
      {/if}
      {#if controllers.sources.webhid === 'live'}
        <AdvancedOffer />
      {/if}
    </div>
  {/if}

  <div class="notices">
    <KeyboardCapture />
  </div>
</main>

<style>
  @layer components {
    .stage {
      grid-area: stage;
      position: relative;
      display: grid;
      grid-template-rows: minmax(0, 1fr);
      min-block-size: 0;
      padding-block: 12px 14px;
      padding-inline: 16px;
      background-color: var(--bg);
      background-image: radial-gradient(
        color-mix(in oklab, var(--text) 9%, transparent) 1px,
        transparent 1.3px
      );
      background-size: 18px 18px;
    }

    /* The drawing's cell is a size container, so the drawing takes the largest box of its shape
       that fits, and never more than 62.5rem across. Where the page scrolls instead, it has no
       height of its own, so only its width counts. */
    .drawing {
      display: grid;
      place-items: center;
      min-block-size: 0;
      container-type: inline-size;
    }

    .frame {
      inline-size: min(100cqi, 62.5rem);
    }

    .all {
      display: grid;
      grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
      align-content: center;
      gap: 12px;
      min-block-size: 0;
      overflow: auto;
    }

    figure {
      display: grid;
      justify-items: center;
      gap: 6px;
      margin: 0;
    }

    figcaption button {
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      padding-block: 4px;
      padding-inline: 10px;
      color: var(--text);
    }

    figcaption button:hover {
      background: var(--accent-soft);
    }

    .empty {
      display: grid;
      place-content: center;
      justify-items: center;
      gap: 12px;
      text-align: center;
    }

    .message {
      margin: 0;
      font-size: 16px;
      font-weight: 600;
    }

    /* Notices sit over the foot of the stage, so nothing moves when one appears. */
    .notices {
      position: absolute;
      inset-inline: 16px;
      inset-block-end: 14px;
      z-index: 3;
      display: grid;
      justify-items: center;
      pointer-events: none;
    }

    .notices > :global(*) {
      pointer-events: auto;
    }

    /* On a phone the drawing is made smaller above the details. */
    @media (max-width: 44.99em) {
      .stage {
        padding-block: 8px;
        padding-inline: 10px;
        background-size: 14px 14px;
      }

      .stage[data-section='details'] {
        block-size: min(40dvh, calc((100vw - 20px) * 0.7));
      }
    }

    @media (min-height: 28em) {
      .drawing {
        container-type: size;
      }

      .frame {
        inline-size: min(100cqi, calc(100cqb * var(--aspect)), 62.5rem);
      }
    }
  }
</style>
