<!--
  The Device tab (docs/plan.md, Details panel): what the pad is, as recognising it and its source
  say (its model, or failing one its maker, where its ids are its own, and its family; what a
  copied id presents it as, and in which mode; its name, connection, ids, battery, and which
  source reads it), with "Which pad is this?" where that is not settled; for the keyboard, its
  test area and key mapping; what it does with opposite directions held together, for any pad
  with a d-pad, with the way to the SOCD check, since a board that presents as an Xbox pad looks
  like one until it is checked; and what advanced mode and its source measure: the rate, the raw
  reports, the guided capture, and the way in or out of advanced mode. Where Vibrate cannot run, so
  the pad tools leave it out, it says why, and why there is no light test yet. Its spec sheet and
  the light test itself join it with their features.
-->
<script lang="ts">
  import type { Bus, SourceKind } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getGamepad } from '$lib/input/gamepad';
  import { getWebHid } from '$lib/input/webhid';
  import { modelName } from '$lib/model/models';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import { advancedOffered } from '../advanced';
  import AdvancedMode from '../AdvancedMode.svelte';
  import KeyboardMode from '../KeyboardMode.svelte';
  import { familyName } from '../names';
  import { outcomeText } from '../socd-text';
  import { getScreen } from '../screen/screen-state.svelte';
  import { noRumble, type NoRumble } from '../vibrate';
  import WhichPad from '../WhichPad.svelte';

  let { controller, heading }: { controller: Controller; heading: string } = $props();

  const busText: Record<Bus, () => string> = {
    usb: m.bus_usb,
    bluetooth: m.bus_bluetooth,
    dongle: m.bus_dongle,
    unknown: m.device_connection_unknown
  };

  const viaText: Record<SourceKind, () => string> = {
    gamepad: m.via_gamepad,
    webhid: m.via_webhid,
    keyboard: m.via_keyboard,
    engine: m.via_engine
  };

  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 0
  });
  const hex = (n: number) => n.toString(16).padStart(4, '0');

  const noRumbleText: Record<NoRumble, () => string> = {
    advanced: m.device_vibrate_advanced,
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
    const level = percent.format(Math.min(1, state.level / max));
    return state.status === 'charging' ? m.pad_battery_charging({ level }) : level;
  });
  /** What it does with opposite directions held together, as far as is known. */
  const socd = $derived.by(() => {
    void controller.version;
    return m.socd_device_value({
      horizontal: outcomeText(controller.socd, 'horizontal'),
      vertical: outcomeText(controller.socd, 'vertical')
    });
  });

  /** Why Vibrate is not in the pad tools, asked again after each rumble, as they ask. */
  const vibrate = $derived.by(() => {
    void screen.rumbles;
    const why = noRumble(info, rumblers, controllers);
    return why && noRumbleText[why]();
  });
  /** Why there is no light test: it comes with the writes that set a pad's lights, which the
   * Gamepad API has none of. */
  const light = $derived(
    info.source !== 'gamepad'
      ? m.device_light_later()
      : advancedOffered(info, controllers)
        ? m.device_light_advanced()
        : m.device_light_browser()
  );

  function checkSocd(): void {
    controller.checkSocd();
    screen.open('buttons');
  }
</script>

<section>
  <h3>{m.device_identity()}</h3>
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
    <dt>{m.device_connection()}</dt>
    <dd>{busText[info.bus === 'unknown' ? (known.bus ?? 'unknown') : info.bus]()}</dd>
    <dt>{m.device_ids()}</dt>
    <dd class="num">
      {info.vendor !== undefined && info.product !== undefined
        ? `${hex(info.vendor)}:${hex(info.product)}`
        : '—'}
    </dd>
    <dt>{m.details_battery()}</dt>
    <dd>{battery}</dd>
    <dt>{m.device_source()}</dt>
    <dd>{viaText[info.source]()}</dd>
    {#if !info.keyboard}
      {#if vibrate}
        <dt>{m.vibrate()}</dt>
        <dd data-no-vibrate>{vibrate}</dd>
      {/if}
      <dt>{m.device_light()}</dt>
      <dd data-no-light>{light}</dd>
    {/if}
  </dl>
  {#if !info.keyboard}
    <!-- Asking again is one pad's; another chosen starts afresh. -->
    {#key info.id}
      <WhichPad {controller} />
    {/key}
  {/if}
</section>

{#if info.keyboard}
  <KeyboardMode />
{/if}

{#if controller.hasDpad}
  <section>
    <h3>{m.socd_device()}</h3>
    <p data-socd-summary>{socd}</p>
    <p><button type="button" onclick={checkSocd}>{m.socd_device_check()}</button></p>
  </section>
{/if}

<AdvancedMode {controller} describedBy={heading} />

<style>
  @layer components {
    section {
      display: grid;
      gap: 8px;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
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
      font-size: 13px;
    }
  }
</style>
