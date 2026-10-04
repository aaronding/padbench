<!--
  What the pad is, at the top of the Controller tab (docs/plan.md, Details panel), as recognising it
  and its source say: its model, or failing one its maker, where its ids are its own, and its
  family; what a copied id presents it as, and in which mode; its name, ids, connection, battery,
  what its player lights show, where the pad says, the colours it stores, where it stores them, and
  for a recording, which source it was recorded through and from which file, since the pad's tools
  say which source reads a live pad; where Vibrate
  cannot run, so the pad tools leave it out, why, and why there is no light test yet, unless it
  plays from a recording, which takes nothing; and "Which pad is this?" where that is not settled.
  Its spec sheet joins it with spec sheets.
-->
<script lang="ts">
  import type { Bus, Rgb, SourceKind } from '$lib/input/contract';
  import {
    getControllers,
    isXboxOnWindows,
    isXInput,
    type Controller
  } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getGamepad } from '$lib/input/gamepad';
  import { getWebHid } from '$lib/input/webhid';
  import { modelName } from '$lib/model/models';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { hasLevel, levelText } from '../battery';
  import { lightsText } from '../lights';
  import { webHidDecodes } from '../pad-source';
  import { familyName } from '../names';
  import { presentsAs } from '../pad/sony';
  import { presentsAsSwitch } from '../screen/nintendo';
  import { getScreen } from '../screen/screen-state.svelte';
  import { noRumble, type NoRumble } from '../vibrate';
  import WhichPad from '../WhichPad.svelte';

  let { controller }: { controller: Controller } = $props();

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
  const hex = (n: number) => n.toString(16).padStart(4, '0');

  const noRumbleText: Record<NoRumble, () => string> = {
    webhid: m.device_vibrate_webhid,
    browser: m.device_vibrate_browser,
    later: m.device_vibrate_later
  };

  const screen = getScreen();
  const controllers = getControllers();
  const rumblers = { gamepad: getGamepad(), webhid: getWebHid(), engine: getEngine() };

  const info = $derived(controller.info);
  const known = $derived(screen.recognise(info));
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
  /** Why Vibrate is not in the pad tools, asked again after each rumble, as they ask. On the
   * PlayStation stage it is there where WebHID could rumble the pad, choosing WebHID on it as
   * Light does, so then there is nothing to say. */
  const vibrate = $derived.by(() => {
    void screen.rumbles;
    const why = noRumble(info, rumblers, controllers, screen);
    if (why === 'webhid' && presentsAs(info, known)) return undefined;
    return why && noRumbleText[why]();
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
  /** Why there is no light test: it comes with the writes that set a pad's lights, which the
   * Gamepad API has none of, and WebHID only through a decoder of the pad's own. An Xbox pad
   * read through XInput, or through the device Windows makes for it, has none at all, since
   * Windows runs its light. A pad on the PlayStation or Nintendo stage has Light in its pad tools
   * instead, which chooses WebHID on a pad the Gamepad API reads (PadTools.svelte). */
  const light = $derived(
    presentsAs(info, known) || presentsAsSwitch(info, known)
      ? undefined
      : isXInput(info) || isXboxOnWindows(info)
        ? m.device_light_xbox()
        : info.source !== 'gamepad'
          ? m.device_light_later()
          : webHidDecodes(info, controllers, screen)
            ? m.device_light_webhid()
            : m.device_light_browser()
  );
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
    <dd class="num">
      {info.vendor !== undefined && info.product !== undefined
        ? `${hex(info.vendor)}:${hex(info.product)}`
        : '—'}
    </dd>
    <dt>{m.device_connection()}</dt>
    <dd>{busText[info.bus === 'unknown' ? (known.bus ?? 'unknown') : info.bus]()}</dd>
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
    {#if info.recording !== undefined}
      <dt>{m.device_source()}</dt>
      <dd data-source={info.source}>
        {m.via_recording({ source: sourceName[info.source](), file: info.recording })}
      </dd>
    {/if}
    <!-- Nothing can be sent to a recording, which is no reason of the pad's. -->
    {#if !info.keyboard && info.recording === undefined}
      {#if vibrate}
        <dt>{m.vibrate()}</dt>
        <dd data-no-vibrate>{vibrate}</dd>
      {/if}
      {#if light}
        <dt>{m.device_light()}</dt>
        <dd data-no-light>{light}</dd>
      {/if}
    {/if}
  </dl>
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
      grid-template-columns: minmax(7rem, auto) 1fr;
      gap: 5px 12px;
      margin: 0;
      font-size: 13px;
    }

    dt {
      color: var(--text-muted);
    }

    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
  }
</style>
