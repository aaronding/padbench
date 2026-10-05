<!--
  What the pad is, at the top of the Controller tab (docs/plan.md, Details panel), as recognising it
  and its source say: its model, or failing one its maker, where its ids are its own, and its
  family; what a copied id presents it as, and in which mode; its name, ids, connection, battery,
  what its player lights show, where the pad says, the colours it stores, where it stores them, and
  for a recording, which source it was recorded through and from which file, since the pad's tools
  say which source reads a live pad; what padbench can play or set on it, Vibrate, Light and
  Triggers, as the pad has them (pad-features.ts), each with what it is on this pad, and "through
  WebHID", with Use WebHID, where only WebHID reaches it, leaving out what nothing reaches and
  everything for a recording, which takes nothing; under them, a link to Help's table of which tests
  and tools work where, so what is left out can be looked up, in a new tab on the website and in the
  window in the app; and "Which pad is this?" where that is not settled. Its spec sheet joins it
  with spec sheets.
-->
<script lang="ts">
  import type { Bus, DeviceInfo, Rgb, SourceKind } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getGamepad } from '$lib/input/gamepad';
  import { getWebHid } from '$lib/input/webhid';
  import { WHERE_TOOLS_WORK } from '$lib/help/entries';
  import { modelName } from '$lib/model/models';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { hasLevel, levelText } from '../battery';
  import { lightsText } from '../lights';
  import { chooseWebHid, webHidDecodes } from '../pad-source';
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
  import { inApp } from '../screen/window';
  import { presentsAsXbox } from '../screen/xbox';
  import { webHidRumbles } from '../vibrate';
  import WhichPad from '../WhichPad.svelte';

  let { controller }: { controller: Controller } = $props();

  /** Where Help says which tests and tools work where, and whether it opens in a new tab, as on
   * the website, or in the window, as in the app. */
  const whereHref = resolve(localizeHref(WHERE_TOOLS_WORK) as Pathname);
  const app = inApp();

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

  const featureName: Record<Feature, () => string> = {
    vibrate: m.vibrate,
    light: m.toolbar_light,
    triggers: m.toolbar_triggers
  };

  const screen = getScreen();
  const controllers = getControllers();
  const rumblers = { gamepad: getGamepad(), webhid: getWebHid(), engine: getEngine() };
  const writes = getPadWrites();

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
      return m.device_has_light_bar();
    }
    switch (pad) {
      case 'dualsense':
        return m.device_has_voice_coils();
      case 'dualshock-4':
        return m.device_has_motors();
      case 'switch-pro':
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
    {#each features as { feature, reach } (feature)}
      <dt>{featureName[feature]()}</dt>
      <dd data-feature={feature} data-reach={reach}>
        {reach === 'webhid'
          ? m.device_through_webhid({ what: featureText(feature) })
          : featureText(feature)}
      </dd>
    {/each}
  </dl>
  {#if features.some((f) => f.reach === 'webhid')}
    <p>
      <button
        type="button"
        data-features-webhid
        onclick={() => chooseWebHid({ webhid: rumblers.webhid, screen, controllers }, info)}
        >{m.tile_use_webhid()}</button
      >
    </p>
  {/if}
  <!-- What nothing here reaches is left out, so where it would work is a link away. Nothing can be
       sent to a recording, which is no question of where. -->
  {#if !info.keyboard && info.recording === undefined}
    <p>
      <a
        href={whereHref}
        target={app ? undefined : '_blank'}
        rel={app ? undefined : 'noopener'}
        data-what-works-where>{m.device_what_works_where()}</a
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

    p {
      margin: 0;
    }
  }
</style>
