<!--
  The connected controllers, their buttons and triggers as pressed or not, and their axes as the
  device reports them, from whichever source the layout started. It reads the shared Controllers
  state and knows nothing about sources, so the same component shows a pad read through the
  Gamepad API in a browser and through the engine in the app, with its controls in the same order.
-->
<script lang="ts">
  import type { SourceStatus } from '$lib/input/contract';
  import { getControllers, type Announcement } from '$lib/input/controllers.svelte';
  import LivePad from './LivePad.svelte';
  import { deviceLabel, shownControls } from '$lib/model/labels';
  import Axes from './Axes.svelte';
  import { m } from '$lib/paraglide/messages.js';

  const controllers = getControllers();

  const statusText: Record<SourceStatus, () => string> = {
    starting: m.status_starting,
    live: m.status_live,
    restarting: m.status_restarting,
    failed: m.status_failed,
    incompatible: m.status_incompatible,
    unavailable: m.status_unavailable
  };

  /** A controller's name as shown, with its number when another connected pad shares it. A pad
   * with no name is at least called XInput when the browser says it read it that way. */
  function title(
    name: string | undefined,
    xinput: boolean,
    number: number,
    numbered: boolean
  ): string {
    const shown = name ?? (xinput ? m.xinput_controller() : m.unnamed_controller());
    return numbered ? m.controller_numbered({ name: shown, number: String(number) }) : shown;
  }

  // Only connects, disconnects and the details toggling are announced; announcing every press
  // would drown the reader. Each is its own element, so one that reads like the last is still
  // announced.
  function announce(announcement: Announcement): string {
    switch (announcement.kind) {
      case 'details_shown':
        return m.details_shown();
      case 'details_hidden':
        return m.details_hidden();
      case 'connected':
      case 'disconnected': {
        const { name, xinput, number } = announcement;
        const shown = title(name, xinput, number, number > 1);
        return announcement.kind === 'connected'
          ? m.controller_connected({ name: shown })
          : m.controller_disconnected({ name: shown });
      }
    }
  }

  const reading = $derived(
    controllers.sourceStatus === undefined ||
      controllers.sourceStatus === 'starting' ||
      controllers.sourceStatus === 'live' ||
      controllers.sourceStatus === 'restarting'
  );
</script>

<section class="controllers" aria-labelledby="controllers-heading">
  <h2 id="controllers-heading">{m.controllers_heading()}</h2>

  {#if controllers.source && controllers.sourceStatus}
    <p class="source">
      {#if controllers.sourceStatus !== 'unavailable'}
        {controllers.source === 'engine' ? m.source_engine() : m.source_gamepad()}
      {/if}
      {statusText[controllers.sourceStatus]()}
    </p>
  {/if}

  <div class="visually-hidden" aria-live="polite">
    {#each controllers.announcements as announcement (announcement.id)}
      <p>{announce(announcement)}</p>
    {/each}
  </div>

  {#each controllers.devices as controller (controller.info.id)}
    {@const name = title(
      controller.info.name,
      controller.info.reported?.xinput === true,
      controller.number,
      controllers.numbered(controller)
    )}
    {@const reported = controller.info.reported}
    <article class="controller">
      <h3>{name}</h3>
      <!-- What the source reported, verbatim, so a tester can copy it into a report. Hidden until
           a pad presses A B X Y Y B A, since only people reporting a problem need it. -->
      {#if controllers.details}
        <details class="reported" open>
          <summary>{m.device_details()}</summary>
          <dl>
            {#if reported}
              <dt>{m.details_id()}</dt>
              <dd><code>{JSON.stringify(reported.id)}</code></dd>
              <dt>{m.details_mapping()}</dt>
              <dd><code>{JSON.stringify(reported.mapping)}</code></dd>
              <dt>{m.details_counts()}</dt>
              <dd>
                {m.details_counts_value({
                  buttons: String(reported.buttons),
                  axes: String(reported.axes)
                })}
              </dd>
            {/if}
            <dt>{m.details_key()}</dt>
            <dd><code>{controller.info.key}</code></dd>
          </dl>
        </details>
      {/if}
      <LivePad {controller} />
      <!-- A controller's left is on the left in every language. -->
      <ul class="buttons" dir="ltr" aria-label={m.controller_buttons({ name })}>
        {#each shownControls(controller.info) as { kind, index, control } (control.id)}
          {@const label = deviceLabel(control, controller.info)}
          {@const pressed =
            kind === 'button' ? controller.pressed[index] : controller.triggers[index]}
          <li class="button" data-control={control.id} data-pressed={pressed}>
            <span class="label">{label}</span>
            {#if control.raw && control.raw !== label}
              <span class="raw">{control.raw}</span>
            {/if}
            {#if pressed}
              <span class="visually-hidden">{m.button_pressed()}</span>
            {/if}
          </li>
        {/each}
      </ul>
      {#if controller.info.axes.length > 0}
        <Axes {controller} {name} />
      {/if}
    </article>
  {:else}
    {#if reading}
      <p class="prompt">{m.connect_prompt()}</p>
    {/if}
  {/each}
</section>

<style>
  @layer components {
    .controllers {
      font-family: system-ui, sans-serif;
    }

    .buttons {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      list-style: none;
      margin: 0;
      padding: 0;
    }

    .button {
      display: inline-flex;
      align-items: baseline;
      gap: 0.3em;
      min-inline-size: 2.5rem;
      padding-block: 0.3rem;
      padding-inline: 0.6rem;
      border: 2px solid currentColor;
      border-radius: 0.4rem;
    }

    /* Pressed is a filled button, not only another colour, and says so to screen readers. */
    .button[data-pressed='true'] {
      background: CanvasText;
      color: Canvas;
      border-color: CanvasText;
    }

    .label {
      font-weight: 600;
    }

    .raw {
      font-family: ui-monospace, monospace;
      font-size: 0.75em;
      opacity: 0.75;
    }

    .reported {
      margin-block-end: 0.75rem;
      font-size: 0.85em;
    }

    .reported dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 0.2rem 0.75rem;
      margin-block: 0.4rem 0;
    }

    .reported dd {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .visually-hidden {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    @media (forced-colors: active) {
      .button[data-pressed='true'] {
        forced-color-adjust: none;
        background: Highlight;
        color: HighlightText;
        border-color: Highlight;
      }
    }
  }
</style>
