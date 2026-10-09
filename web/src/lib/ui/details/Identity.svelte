<!--
  What the pad is, at the top of the Controller tab (docs/plan.md, Details panel), as recognising it
  and its source say: its model, or failing one its maker, where its ids are its own, and its
  family; what a copied id presents it as, and in which mode; its name; its ids, with whose they are
  (models.ts, idsName); then the source reading it, "Read through": WebHID, with Forget, the Gamepad
  API, with Use WebHID where WebHID could read it, or the engine; or for a recording, which source
  it was recorded through and from which file. Under the source, a known issue that holds for the
  source here, as where WebHID cannot list the pad (known-issues.ts), and "Switch to its full
  report" for a Bluetooth Sony pad WebHID reads in its reduced report. Then, marked with a warning
  sign, what is to know of its buttons, which the Buttons card's mark opens the tab at: the
  controls the Gamepad API leaves out, by name, why, which in Safari is that it passes on no more
  than 17 buttons, by USB and Bluetooth alike, with a link to Help's Safari article, and where
  WebHID reads them, since nothing is drawn as dead, which would look like a broken pad; and a
  known issue with its buttons, where one holds here. Then its connection; its report rate, where
  its source counts one, or an XInput pad's state changes a second; its battery, what its player
  lights show, where the pad says, the colours it stores, where it stores them, and its sticks'
  calibration, where their axes say whose range they are measured against: read from the pad, or
  none read, which leaves the Sticks card's figures estimates, or read for one stick alone; what
  padbench can play or set on it, Vibrate, Light and Triggers, as the pad has them
  (pad-features.ts), each with what it is on this pad, and
  "through WebHID" where only WebHID reaches it, which the source's Use WebHID reaches, leaving out
  what nothing reaches and everything for a recording, which takes nothing; under them, a known
  issue that says why one is left out, where one holds, and a link to
  Help's table of which tests and tools work where, so what is left out can be looked up, in a new
  tab on the website and in Help's own window in the app; and "Which pad is this?" where that is not
  settled. Its spec sheet joins it with spec sheets. Its rows read as a table, each label muted and
  smaller than its value, which is heavier.

  Forget and Use WebHID take themselves away, with the reading they are for, so each moves focus to
  a heading that stays rather than to the page's start (see chooseWebHid). Use WebHID's picker
  opens only from a click, so the link asks for it before anything else.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import type { Bus, DeviceInfo, Rgb, SourceKind } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getGamepad } from '$lib/input/gamepad';
  import { getWebHid } from '$lib/input/webhid';
  import { SAFARI_LIMITS, WHERE_TOOLS_WORK } from '$lib/help/entries';
  import { stickCalibration, type StickCalibration } from '$lib/model/axes';
  import { deviceLabel } from '$lib/model/labels';
  import { modelName } from '$lib/model/models';
  import { decodedBuses, unreported, webHidReadsOn } from '$lib/model/unreported';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { hasLevel, levelText } from '../battery';
  import Icon from '../Icon.svelte';
  import IssueNote from '../IssueNote.svelte';
  import { issuesOf, placeHere } from '../known-issues';
  import { openDialog } from '../dialogs/dialogs';
  import { CONTROLLERS_HEADING, focusHeading, headingId } from '../headings';
  import { lightsText } from '../lights';
  import { chooseWebHid, webHidDecodes, webHidOffered } from '../pad-source';
  import { familyName } from '../names';
  import {
    listedFeatures,
    settablesOf,
    type Feature,
    type FeaturePad,
    type Reach
  } from '../pad-features';
  import { getPadWrites } from '../pad-writes.svelte';
  import { presentsAs } from '../pad/sony';
  import { presentsAsSwitch } from '../screen/nintendo';
  import { getScreen } from '../screen/screen-state.svelte';
  import { intoHelp } from '../screen/window';
  import { presentsAsXbox } from '../screen/xbox';
  import { webHidRumbles } from '../vibrate';
  import WhichPad from '../WhichPad.svelte';

  let { controller, heading }: { controller: Controller; heading: string } = $props();

  /** Where Help says which tests and tools work where. */
  const whereHref = resolve(localizeHref(WHERE_TOOLS_WORK) as Pathname);
  const safariHref = resolve(localizeHref(SAFARI_LIMITS) as Pathname);

  const busText: Record<Bus, () => string> = {
    usb: m.bus_usb,
    bluetooth: m.bus_bluetooth,
    dongle: m.bus_dongle,
    unknown: m.device_connection_unknown
  };

  const sourceName: Record<SourceKind, () => string> = {
    gamepad: m.source_name_gamepad,
    webhid: m.source_name_webhid,
    keyboard: m.source_name_keyboard,
    engine: m.source_name_engine
  };

  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 0
  });
  const rateFormat = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });
  const hex = (n: number) => n.toString(16).padStart(4, '0');

  const featureName: Record<Feature, () => string> = {
    vibrate: m.vibrate,
    light: m.toolbar_light,
    triggers: m.toolbar_triggers
  };

  const calibrationText: Record<StickCalibration, () => string> = {
    read: m.device_calibration_read,
    unread: m.device_calibration_unread,
    partly: m.device_calibration_partly
  };

  const screen = getScreen();
  const controllers = getControllers();
  const rumblers = { gamepad: getGamepad(), webhid: getWebHid(), engine: getEngine() };
  const writes = getPadWrites();
  const id = $props.id();

  const info = $derived(controller.info);
  const known = $derived(screen.recognise(info));
  /** Whether a known issue holds here for the source reading the pad, as where WebHID cannot list
   * it, which the line under the source says. */
  const sourceIssue = $derived(issuesOf(info, known, 'source').length > 0);
  /** Whether a known issue holds here for the pad's buttons, which their row says. */
  const buttonsIssue = $derived(issuesOf(info, known, 'buttons').length > 0);
  /** Whether Safari reads the pad, and so its Gamepad API passes on no more than 17 buttons: the
   * 17 its engine binds from Apple's Game Controller framework, whatever the connection. */
  const safari = $derived(info.source === 'gamepad' && placeHere() === 'safari');
  /** The mode a multi-mode pad presents in, from its record, when it has more than one. */
  const mode = $derived(known.model && known.identity?.mode);
  const battery = $derived.by(() => {
    const max = info.battery?.max;
    const state = controller.battery;
    if (!max || !state) return m.device_battery_unread();
    if (state.status === 'error') return m.device_battery_fault();
    if (!hasLevel(state)) return m.device_battery_unknown();
    const level = levelText(state, max, percent);
    return state.status === 'charging' ? m.pad_battery_charging({ level }) : level;
  });
  /** What its source counts, once a second: every report, which is the pad's true rate, or, for
   * an XInput pad in the app, state changes, all XInput can count, since its packet number moves
   * only when the pad's state does. */
  const changes = $derived(info.capabilities.reportRate === 'state_changes');
  const rate = $derived.by(() => {
    const rate = controller.rate;
    if (!rate) return m.device_rate_counting();
    const hz = rateFormat.format(rate.hz);
    return rate.kind === 'state_changes'
      ? m.device_state_changes_value({ hz })
      : m.device_report_rate_value({ hz });
  });

  /** Whether Use WebHID shows beside the Gamepad API, where WebHID could read the pad. */
  const offered = $derived(webHidOffered(info, controllers, screen));

  /** Whether WebHID reads the pad in a reduced report it can switch out of, and how a switch
   * under way or the latest one went, which the line under the source says. */
  const switchable = $derived(writes.support(info, 'full') === 'after_switch');
  const switchText = $derived.by(() => {
    if (writes.switching === info.id) return m.switch_switching();
    return writes.switched(info.id)?.full === false ? m.switch_not_taken() : '';
  });

  /** Switching changes what a running game sees, so the warning asks first, and switches. */
  function switchToFull(): void {
    if (writes.switching === info.id) return;
    writes.askSwitch(info);
    openDialog('switch', info.id);
  }

  /** Forgets the pad in WebHID, after which the Gamepad API reads it again where the browser
   * lists it. */
  function forget(): void {
    // Read before anything changes: once another controller is chosen, this component is handed
    // that one. The same pad through the Gamepad API is chosen, where the browser lists it;
    // otherwise the controllers' heading takes the focus.
    const twin = controllers.linkOf(controller);
    rumblers.webhid.forget(info.id);
    if (twin) {
      const same = twin.info.id;
      screen.choose(same);
      tick().then(() => focusHeading(headingId(same)));
    } else {
      focusHeading(CONTROLLERS_HEADING);
    }
  }

  /**
   * The pad's buttons the Gamepad API leaves out, such as a DualSense's Mute, by name, as a list
   * in the page's language; and where WebHID reads them instead: on every connection padbench
   * decodes the pad on, on some of them, or on none, since a report may not carry them.
   */
  const note = $derived.by(() => {
    if (info.source === 'webhid') return undefined;
    const ids = unreported(info, (known.model ?? known.presenting)?.extras);
    if (ids.length === 0) return undefined;
    const locale = getLocale();
    const controls = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
      ids.map((id) => deviceLabel({ id }, screen.drawn(info)))
    );
    const readable = webHidReadsOn(info, ids);
    const everywhere = decodedBuses(info).every((bus) => readable.includes(bus));
    const buses = new Intl.ListFormat(locale, { type: 'disjunction' }).format(
      readable.filter((bus) => bus !== 'unknown').map((bus) => busText[bus]())
    );
    return { controls, readable: readable.length > 0, everywhere, buses };
  });

  /** What its player lights show, as the pad says, where its source reads them. */
  const lights = $derived(
    info.playerLights && lightsText(controller.playerLights, info.playerLights.count, getLocale())
  );
  /** The colours the pad stores of itself, as a Switch Pro Controller does, in hexadecimal: its
   * body's and buttons', and its grips' where it stores them too. A genuine pad stores them, which
   * a copy may not. */
  const colours = $derived.by(() => {
    const stored = info.colours;
    if (!stored) return undefined;
    const hex = (rgb: Rgb) => `#${rgb.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
    const [body, buttons] = [hex(stored.body), hex(stored.buttons)];
    return stored.grips
      ? m.colours_four({ body, buttons, left: hex(stored.grips[0]), right: hex(stored.grips[1]) })
      : m.colours_two({ body, buttons });
  });
  /** Whose range its sticks are measured against, where their axes say: the pad's own
   * calibration, read from it, or a range assumed in its place, which the Sticks card marks as
   * estimates. */
  const calibration = $derived(stickCalibration(info.axes));
  /** The pad whose features it has, as it presents. */
  const pad = $derived.by((): FeaturePad | undefined => {
    const listsTriggers = info.source === 'gamepad' && rumblers.gamepad.listsTriggerRumble(info.id);
    return (
      presentsAs(info, known) ??
      presentsAsSwitch(info, known) ??
      (presentsAsXbox(info, known, listsTriggers) ? 'xbox' : undefined)
    );
  });
  /** Whether the source reading a pad writes any of what a feature needs. */
  const writesAny = (of: DeviceInfo, feature: Feature) =>
    settablesOf(feature, pad).some((what) => writes.support(of, what) !== 'none');
  /** How padbench reaches each of the pad's features: through its source, as the pad tools play
   * and set them, or through WebHID, where the Gamepad API reads the pad and WebHID would reach
   * it; and on an Xbox pad WebHID reads through the device Windows makes for it, Vibrate through
   * the pad's Gamepad API reading, which Vibrate chooses (PadTools.svelte). Asked again after each
   * rumble, as the pad tools ask, since a pad the browser refused loses its rumble. */
  const reach = (feature: Feature): Reach | undefined => {
    void screen.rumbles;
    if (writesAny(info, feature)) return 'here';
    if (feature === 'vibrate' && pad === 'xbox' && info.source === 'webhid') {
      const twin = controllers.linkOf(controller);
      return twin?.info.source === 'gamepad' && writesAny(twin.info, feature) ? 'here' : undefined;
    }
    const webhid =
      feature === 'vibrate'
        ? webHidRumbles(info, controllers, screen)
        : webHidDecodes(info, controllers, screen);
    return webhid ? 'webhid' : undefined;
  };
  /** The features listed, none for a recording, which takes nothing, nor for the keyboard. */
  const features = $derived(
    info.keyboard || info.recording !== undefined ? [] : listedFeatures(pad, reach)
  );
  /** What each feature is on the pad. */
  const featureText = (feature: Feature): string => {
    if (feature === 'triggers') return m.device_has_adaptive();
    if (feature === 'light') {
      if (pad === 'dualsense') return m.device_has_light_bar_players();
      if (pad === 'switch-pro') return m.device_has_switch_lights();
      if (pad === 'switch-2-pro') return m.device_has_player_lights();
      return m.device_has_light_bar();
    }
    switch (pad) {
      case 'dualsense':
        return m.device_has_voice_coils();
      case 'dualshock-4':
        return m.device_has_motors();
      case 'switch-pro':
      case 'switch-2-pro':
        return m.device_has_actuators();
      case 'xbox':
        return m.device_has_xbox_motors();
      default:
        return m.device_has_vibrate();
    }
  };
</script>

<!-- First in the tab, so its heading is for screen readers alone. -->
<section>
  <h3 class="visually-hidden">{m.device_identity()}</h3>
  <dl>
    {#if known.model}
      <dt>{m.device_model()}</dt>
      <dd data-model={known.model.id}>{modelName(known.model)}</dd>
    {:else if !info.keyboard}
      <!-- A copied id's vendor says whose ids they are, which Presents as says, not who made it. -->
      {#if known.maker && !known.listed?.copied}
        <dt>{m.device_maker()}</dt>
        <dd>{known.maker}</dd>
      {/if}
      {#if known.family}
        <dt>{m.device_family()}</dt>
        <dd>{familyName[known.family]()}</dd>
      {/if}
    {/if}
    {#if known.presentsAs}
      <dt>{m.device_presents_as()}</dt>
      <dd data-presents-as>{known.presentsAs}</dd>
    {/if}
    {#if mode}
      <dt>{m.device_mode()}</dt>
      <dd>{familyName[mode]()}</dd>
    {/if}
    <dt>{m.device_name()}</dt>
    <dd>{info.name ?? '—'}</dd>
    <dt>{m.device_ids()}</dt>
    <dd data-ids>
      {#if info.vendor !== undefined && info.product !== undefined}
        <span class="num">{hex(info.vendor)}:{hex(info.product)}</span>
        {#if known.idsName}
          <span class="whose">{m.device_ids_whose({ name: known.idsName })}</span>
        {/if}
      {:else}
        —
      {/if}
    </dd>
    {#if info.recording !== undefined}
      <dt>{m.device_source()}</dt>
      <dd data-source={info.source}>
        {m.via_recording({ source: sourceName[info.source](), file: info.recording })}
      </dd>
    {:else if !info.keyboard}
      <dt>{m.device_source()}</dt>
      <dd data-source={info.source}>
        <span>{sourceName[info.source]()}</span>
        {#if info.source === 'webhid'}
          <button type="button" class="link" aria-describedby={heading} onclick={forget}
            >{m.source_forget()}</button
          >
        {:else if offered}
          <button
            type="button"
            class="link"
            aria-describedby={heading}
            onclick={() => chooseWebHid({ webhid: rumblers.webhid, screen, controllers }, info)}
            >{m.tile_use_webhid()}</button
          >
        {/if}
      </dd>
      {#if sourceIssue}
        <dd class="under" data-source-issue>
          <IssueNote {controller} affects="source" />
        </dd>
      {/if}
    {/if}
    {#if switchable}
      <dd class="under" data-switch>
        <p id="{id}-offer">{m.switch_offer()}</p>
        <button
          type="button"
          aria-describedby="{heading} {id}-offer {id}-switch"
          onclick={switchToFull}
        >
          {m.switch_to_full()}
        </button>
        <!-- Said aloud as it changes, and shown. -->
        <span id="{id}-switch" role="status">{switchText}</span>
      </dd>
    {/if}
    {#if note || buttonsIssue}
      <!-- What is to know of its buttons, marked, which the Buttons card's mark opens. -->
      <dt class="flagged"><Icon name="alert" />{m.tile_buttons()}</dt>
      <dd class="flagged" data-buttons-said tabindex="-1">
        {#if note}
          <p data-unreported>
            {safari
              ? m.unreported_safari({ controls: note.controls })
              : m.unreported({ controls: note.controls })}
            {#if note.readable && controllers.sources.webhid === 'live'}
              {note.everywhere
                ? m.unreported_webhid()
                : m.unreported_webhid_on({ buses: note.buses })}
            {:else if note.readable}
              {note.everywhere
                ? m.unreported_elsewhere()
                : m.unreported_elsewhere_on({ buses: note.buses })}
            {/if}
            {#if safari}
              <a href={safariHref} target="_blank" rel="noopener" onclick={intoHelp}
                >{m.unreported_safari_help()}</a
              >
            {/if}
          </p>
        {/if}
        <IssueNote {controller} affects="buttons" />
      </dd>
    {/if}
    <dt>{m.device_connection()}</dt>
    <dd>{busText[info.bus === 'unknown' ? (known.bus ?? 'unknown') : info.bus]()}</dd>
    {#if info.capabilities.reportRate !== 'none'}
      <dt>{changes ? m.device_state_changes() : m.device_report_rate()}</dt>
      <dd class="num" data-rate>{rate}</dd>
    {/if}
    <dt>{m.details_battery()}</dt>
    <dd>{battery}</dd>
    {#if lights}
      <dt>{m.device_player_lights()}</dt>
      <dd data-player-lights>{lights}</dd>
    {/if}
    {#if colours}
      <dt>{m.device_colours()}</dt>
      <dd class="num" data-colours>{colours}</dd>
    {/if}
    {#if calibration}
      <dt>{m.device_calibration()}</dt>
      <dd data-calibration={calibration}>{calibrationText[calibration]()}</dd>
    {/if}
    {#each features as { feature, reach } (feature)}
      <dt>{featureName[feature]()}</dt>
      <dd data-feature={feature} data-reach={reach}>
        {reach === 'webhid'
          ? m.device_through_webhid({ what: featureText(feature) })
          : featureText(feature)}
      </dd>
    {/each}
  </dl>
  <!-- What nothing here reaches is left out, so where it would work is a link away, after a known
       issue that says why, where one holds. Nothing can be sent to a recording, which is no
       question of where. -->
  {#if !info.keyboard && info.recording === undefined}
    <IssueNote {controller} affects="features" />
    <p>
      <a href={whereHref} target="_blank" rel="noopener" onclick={intoHelp} data-what-works-where
        >{m.device_what_works_where()}</a
      >
    </p>
  {/if}
  {#if !info.keyboard}
    <!-- Asking again is one pad's; another chosen starts afresh. -->
    {#key info.id}
      <WhichPad {controller} />
    {/key}
  {/if}
</section>

<style>
  @layer components {
    section {
      display: grid;
      gap: 8px;
    }

    dl {
      display: grid;
      grid-template-columns: minmax(6rem, auto) 1fr;
      column-gap: 12px;
      margin: 0;
      font-size: 13px;
      line-height: 18px;
    }

    /* Each row over a faint line, its label muted and smaller, its value in the text's colour and
       heavier, so the two read apart at a glance. */
    dt,
    dd {
      padding-block: 5px;
      border-block-start: 1px solid var(--border-faint);
    }

    dt:first-child,
    dt:first-child + dd {
      padding-block-start: 0;
      border-block-start: 0;
    }

    dt {
      color: var(--text-muted);
      font-size: 12px;
    }

    dd {
      margin: 0;
      font-weight: 600;
      overflow-wrap: anywhere;
    }

    /* Whose the ids are, after them. */
    .whose {
      color: var(--text-muted);
      font-weight: normal;
    }

    /* What the source says of the pad, under the source in its column, in the source's row. */
    .under {
      grid-column: 2;
      padding-block-start: 0;
      border-block-start: 0;
      font-weight: normal;
    }

    /* What is to know of its buttons: its label after a warning sign in the warning colour, and
       what it says in the text's own weight, a paragraph each. */
    dt.flagged {
      display: flex;
      align-items: start;
      gap: 4px;
    }

    dt.flagged :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
      margin-block-start: 2px;
      color: var(--warn);
    }

    dd.flagged {
      display: grid;
      gap: 6px;
      font-weight: normal;
    }

    dd.flagged p {
      margin: 0;
    }

    dd.flagged a {
      color: var(--accent-text);
    }

    [data-switch] {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
    }

    [data-switch] p {
      flex-basis: 100%;
    }

    /* Forget and Use WebHID, after the source's name on its line, which they leave a line high: as
       tall as a finger needs, over the row's padding, so the source's name stays level with its
       label. */
    .link {
      --cut-control: 0px;
      min-block-size: 24px;
      margin-block: -3px;
      margin-inline-start: 0.6em;
      padding: 0;
      border: 0;
      background: none;
      color: var(--accent-text);
      font-size: inherit;
      font-weight: 700;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .link:hover {
      background: none;
      text-decoration-thickness: 2px;
    }

    p {
      margin: 0;
    }
  }
</style>
