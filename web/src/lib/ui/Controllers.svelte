<!--
  The connected controllers, their buttons and triggers as pressed or not, and their axes as the
  device reports them, from whichever sources the layout started. It reads the shared Controllers
  state, so the same component shows a pad read through the Gamepad API or WebHID in a browser
  and through the engine in the app, with its controls in the same order; when several sources
  run, each pad says which one it came through. Advanced mode's picker buttons, and what a source
  measures beyond the controls (a pad's rate and raw reports), are in AdvancedOffer.svelte and
  AdvancedMode.svelte.
-->
<script lang="ts">
  import { SOURCE_KINDS, type SourceKind, type SourceStatus } from '$lib/input/contract';
  import {
    getControllers,
    type Announcement,
    type Controller
  } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import LivePad from './LivePad.svelte';
  import { deviceLabel, shownControls } from '$lib/model/labels';
  import AdvancedMode from './AdvancedMode.svelte';
  import AdvancedOffer from './AdvancedOffer.svelte';
  import Axes from './Axes.svelte';
  import ExtrasReadout from './ExtrasReadout.svelte';
  import KeyboardMode from './KeyboardMode.svelte';
  import { CONTROLLERS_HEADING, headingId } from './headings';
  import { m } from '$lib/paraglide/messages.js';

  const controllers = getControllers();
  const engine = getEngine();

  /** Asks the engine for a pad's full stream or its thinned one. The box changes at once; the
   * pad's next device line, the engine's answer, sets it again, as does every attach, which puts
   * the pad back on its thinned stream. The engine refuses only a pad that is gone. */
  function askStream(event: Event & { currentTarget: HTMLInputElement }, controller: Controller) {
    engine.stream(controller.info.id, event.currentTarget.checked ? 'full' : 'thinned');
  }

  const statusText: Record<SourceStatus, () => string> = {
    starting: m.status_starting,
    live: m.status_live,
    restarting: m.status_restarting,
    failed: m.status_failed,
    incompatible: m.status_incompatible,
    unavailable: m.status_unavailable
  };

  /** A controller's name as shown, with its number when another connected pad shares it. A pad
   * with no name is at least called XInput when the browser says it read it that way, and the
   * keyboard, which has none, is called the keyboard. */
  function title(
    name: string | undefined,
    xinput: boolean,
    number: number,
    numbered: boolean,
    keyboard = false
  ): string {
    if (keyboard) return m.keyboard_name();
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
        const { name, xinput, number, source, keyboard } = announcement;
        const shown = title(name, xinput, number, number > 1, keyboard);
        if (source === 'webhid') {
          return announcement.kind === 'connected'
            ? m.controller_connected_advanced({ name: shown })
            : m.controller_disconnected_advanced({ name: shown });
        }
        return announcement.kind === 'connected'
          ? m.controller_connected({ name: shown })
          : m.controller_disconnected({ name: shown });
      }
    }
  }

  const sourceText: Record<SourceKind, () => string> = {
    gamepad: m.source_gamepad,
    webhid: m.source_webhid,
    keyboard: m.source_keyboard,
    engine: m.source_engine
  };

  // The keyboard source says what it is doing in its own panel, and reads nothing until keyboard
  // mode is on, so it is not listed with the sources that read pads.
  const statuses = $derived(
    SOURCE_KINDS.flatMap((kind) => {
      if (kind === 'keyboard') return [];
      const status = controllers.sources[kind];
      return status ? [{ kind, status }] : [];
    })
  );

  const viaText: Record<SourceKind, () => string> = {
    gamepad: m.via_gamepad,
    webhid: m.via_webhid,
    keyboard: m.via_keyboard,
    engine: m.via_engine
  };

  /** A source's name, to tell one pad's cards apart when two sources read it. */
  const sourceName: Record<SourceKind, () => string> = {
    gamepad: m.source_name_gamepad,
    webhid: m.source_name_webhid,
    keyboard: m.source_name_keyboard,
    engine: m.source_name_engine
  };

  /** Whether more than one source reads here, so each controller says which it came through. */
  const several = $derived(statuses.filter(({ status }) => status !== 'unavailable').length > 1);

  /** Whether any source is reading, or about to: a source that has not said yet counts. */
  const reading = $derived(
    statuses.length === 0 ||
      statuses.some(
        ({ status }) => status === 'starting' || status === 'live' || status === 'restarting'
      )
  );
</script>

<section class="controllers" aria-labelledby={CONTROLLERS_HEADING}>
  <!-- Headings take focus from script only, when the control a keyboard user was on goes away. -->
  <h2 id={CONTROLLERS_HEADING} tabindex="-1">{m.controllers_heading()}</h2>

  <!-- A line per source that runs here. A source that cannot is left out, unless none can. -->
  {#each statuses as { kind, status } (kind)}
    {#if status !== 'unavailable'}
      <p class="source" data-source={kind}>{sourceText[kind]()} {statusText[status]()}</p>
    {/if}
  {/each}
  {#if statuses.length > 0 && statuses.every(({ status }) => status === 'unavailable')}
    <p class="source">{m.status_unavailable()}</p>
  {/if}
  {#if controllers.sources.webhid === 'live'}
    <AdvancedOffer />
  {/if}
  <KeyboardMode />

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
      controllers.numbered(controller),
      controller.info.keyboard
    )}
    {@const reported = controller.info.reported}
    {@const hid = controller.info.hid}
    {@const heading = headingId(controller.info.id)}
    <!-- With several sources, one pad has a card from each, under the same name: the name its
         controls are announced by says which source the card is. -->
    {@const label = several
      ? m.controller_through({ name, source: sourceName[controller.info.source]() })
      : name}
    {@const decoded = controller.info.buttons.length > 0 || controller.info.axes.length > 0}
    <article class="controller">
      <h3 id={heading} tabindex="-1" aria-label={several ? label : undefined}>{name}</h3>
      {#if several}
        <p class="via">{viaText[controller.info.source]()}</p>
      {/if}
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
            {#if hid}
              <dt>{m.details_product()}</dt>
              <dd><code>{JSON.stringify(hid.productName)}</code></dd>
              <dt>{m.details_collections()}</dt>
              <dd><code>{JSON.stringify(hid.collections)}</code></dd>
            {/if}
            <dt>{m.details_key()}</dt>
            <dd><code>{controller.info.key}</code></dd>
            <!-- What thinning keeps, and the box that turns it off, to compare the rows and the
                 work it saves. -->
            {#if controller.info.stream}
              <dt>{m.details_samples()}</dt>
              <dd data-samples>
                {controller.samples === undefined
                  ? m.details_samples_counting()
                  : m.details_samples_value({ count: String(controller.samples) })}
              </dd>
            {/if}
            <!-- Touch, motion and battery, to check on hardware until their panels come. -->
            <ExtrasReadout {controller} />
          </dl>
          {#if controller.info.stream}
            <label class="stream">
              <input
                type="checkbox"
                checked={controller.info.stream === 'full'}
                onchange={(event) => askStream(event, controller)}
              />
              {m.details_full_stream()}
            </label>
          {/if}
        </details>
      {/if}
      <AdvancedMode {controller} describedBy={heading} />
      <!-- A device with no decoded controls, read through WebHID, shows only its raw reports. -->
      {#if decoded}
        <LivePad {controller} />
        <!-- A controller's left is on the left in every language. -->
        <ul class="buttons" dir="ltr" aria-label={m.controller_buttons({ name: label })}>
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
      {/if}
      {#if controller.info.axes.length > 0}
        <Axes {controller} name={label} />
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

    .via {
      margin-block: -0.5rem 0.5rem;
      font-size: 0.9em;
      opacity: 0.8;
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

    .stream {
      display: flex;
      gap: 0.4rem;
      align-items: center;
      margin-block-start: 0.4rem;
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
