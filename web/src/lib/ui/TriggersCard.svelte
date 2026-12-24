<!--
  The Triggers card in the 2×2 workbench diagnostics grid (docs/plan.md, The cards):
  - For analog triggers (`meteredTriggers`), renders twin left/right precision vertical travel wells
    driven at 60fps outside Svelte reactivity via `meter()` (meters.ts), showing live 0–100% pull,
    release/press threshold lines, peak hold mark, and a live telemetry table (Peak, Min, State)
    with Reset.
  - For click-only digital triggers (Switch Pro ZL/ZR, arcade sticks, leverless boards, keyboard),
    renders digital switch indicators with live Pressed/At-rest state and latest hold duration.
-->
<script lang="ts">
  import { TRIGGER_PRESS, TRIGGER_RELEASE, normalizeAxis } from '$lib/input/contract';
  import type { Controller } from '$lib/input/controllers.svelte';
  import { EXPLAINED } from '$lib/help/explain';
  import { NumberPace } from '$lib/model/axes';
  import { deviceLabel } from '$lib/model/labels';
  import { TRIGGER_BINS, countsChatter } from '$lib/model/stats';
  import {
    vibrates,
    zoneStrengths,
    type TriggerEffect,
    type TriggerEffectKind
  } from '$lib/model/trigger-effects';
  import { TRIGGERS, meteredTriggers, type TriggerId } from '$lib/model/triggers';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, getTextDirection } from '$lib/paraglide/runtime';
  import ControlLabel from './ControlLabel.svelte';
  import Explain from './Explain.svelte';
  import { meter } from './meters';
  import { getPadWrites } from './pad-writes.svelte';
  import { pressTimeFormat } from './press-times';
  import { playstationStage } from './screen/playstation';
  import { getScreen } from './screen/screen-state.svelte';

  let { controller }: { controller: Controller } = $props();

  const screen = getScreen();
  const writes = getPadWrites();
  const id = $props.id();
  const direction = getTextDirection(getLocale());
  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 0
  });
  const detailPercent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 1
  });
  const BINS_TOP_DOWN = Array.from({ length: TRIGGER_BINS }, (_, i) => TRIGGER_BINS - 1 - i);
  const pressTime = pressTimeFormat();

  const info = $derived(controller.info);
  const drawn = $derived(screen.drawn(info));
  const known = $derived(screen.recognise(info));
  const playstation = $derived(playstationStage(controller, screen));
  const effects = $derived<Partial<Record<'left' | 'right', TriggerEffect>>>(
    playstation === 'dualsense' ? writes.of(info.id) : {}
  );

  const EFFECT_NAMES: Record<Exclude<TriggerEffectKind, 'off'>, () => string> = {
    feedback: m.effect_feedback,
    weapon: m.effect_weapon,
    vibration: m.effect_vibration,
    slope: m.effect_slope,
    'multi-feedback': m.effect_multi_feedback,
    'multi-vibration': m.effect_multi_vibration,
    bow: m.effect_bow,
    galloping: m.effect_galloping,
    machine: m.effect_machine
  };

  const allTriggers = $derived(
    TRIGGERS.flatMap((trigId) => {
      const index = info.axes.findIndex((axis) => axis.id === trigId);
      if (index < 0) return [];
      const axis = info.axes[index];
      return [
        {
          id: trigId,
          index,
          text: deviceLabel(axis, { labels: drawn.labels, printed: known.printed })
        }
      ];
    })
  );

  const analogSet = $derived(
    new Set(
      meteredTriggers(info, {
        layout: drawn.layout,
        family: known.family
      }).map((t) => t.id)
    )
  );
  const isAnalog = $derived(analogSet.size > 0);
  const chatters = $derived(countsChatter(info.capabilities.buttonChanges));

  const digitalStats = $derived.by(() => {
    void controller.version;
    const { timed, bounces } = controller.stats;
    return {
      latest: new Map([...timed].map(([cid, kept]) => [cid, kept[0]?.us])),
      bounces: new Map(bounces)
    };
  });

  // Update step-coverage ticks at 60fps whenever binsVersion advances, and Peak / Min / State
  // figures at 10 Hz outside Svelte reactivity, matching SticksCard.
  let analogEl = $state<HTMLElement>();
  $effect(() => {
    const dev = controller;
    const box = analogEl;
    const items = allTriggers.filter((t) => analogSet.has(t.id));
    if (!box || items.length === 0) return;

    const pace = new NumberPace();
    const ladderEls = {
      left: Array.from(
        box.querySelectorAll<HTMLElement>('[data-trig-ladder="left"] > i[data-bin]')
      ),
      right: Array.from(
        box.querySelectorAll<HTMLElement>('[data-trig-ladder="right"] > i[data-bin]')
      )
    };
    const lastBinsVersion = { left: -1, right: -1 };
    let raf = 0;
    const writeCell = (el: Element | null, value: string) => {
      if (el && el.textContent !== value) el.textContent = value;
    };

    const syncLadder = (side: 'left' | 'right') => {
      const trace = side === 'left' ? dev.stats.leftTrigger : dev.stats.rightTrigger;
      if (trace.binsVersion === lastBinsVersion[side]) return;
      lastBinsVersion[side] = trace.binsVersion;
      for (const el of ladderEls[side]) {
        const bin = Number(el.dataset.bin);
        el.classList.toggle('lit', trace.bins[bin] === 1);
      }
    };

    const update = (now: number, force = false) => {
      for (const trig of items) {
        const side = trig.id === 'left_trigger' ? 'left' : 'right';
        syncLadder(side);
      }
      if (force || pace.due(now)) {
        for (const trig of items) {
          const side = trig.id === 'left_trigger' ? 'left' : 'right';
          const axis = dev.info.axes[trig.index];
          if (!axis) continue;
          const trace = side === 'left' ? dev.stats.leftTrigger : dev.stats.rightTrigger;
          const current = Math.min(1, Math.max(0, normalizeAxis(axis, dev.axes[trig.index])));
          const rawHigh = dev.stats.high[trig.index];
          const rawLow = dev.stats.low[trig.index];
          const peakText =
            trace.pulled && rawHigh !== undefined
              ? detailPercent.format(Math.min(1, Math.max(0, rawHigh)))
              : current > 0.005
                ? detailPercent.format(current)
                : '—';
          const minVal = rawLow === undefined ? current : Math.min(1, Math.max(0, rawLow));
          const pressed = dev.triggers[trig.index] === true;
          writeCell(box.querySelector(`[data-trig-fig="peak"][data-side="${side}"]`), peakText);
          writeCell(
            box.querySelector(`[data-trig-fig="rest"][data-side="${side}"]`),
            detailPercent.format(minVal)
          );
          writeCell(
            box.querySelector(`[data-trig-fig="state"][data-side="${side}"]`),
            pressed ? m.triggers_pressed() : m.triggers_released()
          );
        }
      }
      raf = requestAnimationFrame(update);
    };

    update(performance.now(), true);
    return () => cancelAnimationFrame(raf);
  });

  function trigOf(side: 'left' | 'right') {
    const wanted: TriggerId = side === 'left' ? 'left_trigger' : 'right_trigger';
    return allTriggers.find((t) => t.id === wanted);
  }

  const effectBadge = $derived.by(() => {
    const l = effects.left;
    const r = effects.right;
    const lOn = l !== undefined && l.kind !== 'off' ? l.kind : undefined;
    const rOn = r !== undefined && r.kind !== 'off' ? r.kind : undefined;
    if (!lOn && !rOn) return undefined;
    const lText = trigOf('left')?.text ?? 'L2';
    const rText = trigOf('right')?.text ?? 'R2';
    if (lOn && rOn) {
      return lOn === rOn ? EFFECT_NAMES[lOn]() : `${lText} · ${rText}`;
    }
    return lOn ? `${lText} ${EFFECT_NAMES[lOn]()}` : `${rText} ${EFFECT_NAMES[rOn!]()}`;
  });

  function jumpToAdaptive(): void {
    const card = document.querySelector<HTMLElement>('[data-trigger-card]');
    card?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    card?.querySelector<HTMLElement>('select, button')?.focus({ preventScroll: true });
  }
</script>

<section class="triggers-card cut" aria-labelledby="{id}-title" data-tile="triggers">
  <div class="head">
    <h3 id="{id}-title">{m.tile_triggers()}</h3>
    <Explain explanation={EXPLAINED.triggerTravel} />
    {#if effectBadge}
      <button
        type="button"
        class="effect-pill"
        title={m.toolbar_triggers()}
        data-active-effect
        onclick={jumpToAdaptive}
      >
        {effectBadge}
      </button>
    {/if}
    {#if isAnalog}
      <button
        type="button"
        class="link reset"
        class:after-pill={effectBadge !== undefined}
        onclick={() => controller.resetTriggers()}
      >
        {m.sticks_reset()}
      </button>
    {/if}
  </div>

  {#if allTriggers.length === 0}
    <p class="empty-note">{m.triggers_none()}</p>
  {:else if isAnalog}
    <div class="analog-body" bind:this={analogEl}>
      <div class="wells">
        {#each ['left', 'right'] as const as side (side)}
          {@const trig = trigOf(side)}
          {@const effect = effects[side]}
          {#if trig}
            {#if analogSet.has(trig.id)}
              <div
                class="trig-well"
                aria-hidden="true"
                style:--release={TRIGGER_RELEASE}
                style:--press={TRIGGER_PRESS}
                {@attach meter(() => controller, trig.index, percent)}
              >
                <div class="well-head" dir={direction}>
                  <span class="trig-label">
                    <ControlLabel id={trig.id} text={trig.text} labels={drawn.labels} />
                  </span>
                  <span class="value num"><span class="live-figure">0%</span></span>
                </div>
                <div class="gauge-row" class:right={side === 'right'}>
                  <div class="scale-nums">
                    <span>100</span>
                    <span>50</span>
                    <span>0</span>
                  </div>
                  <div class="step-ladder" data-trig-ladder={side}>
                    {#each BINS_TOP_DOWN as bin (bin)}
                      <i
                        class:major={bin === 0 ||
                          bin === (TRIGGER_BINS - 1) / 2 ||
                          bin === TRIGGER_BINS - 1}
                        data-bin={bin}
                      ></i>
                    {/each}
                  </div>
                  <div class="bar-track" class:right={side === 'right'}>
                    {#if effect && effect.kind !== 'off'}
                      <span class="effect" class:buzz={vibrates(effect)} data-effect={effect.kind}>
                        {#each zoneStrengths(effect) as strength, zone (zone)}
                          <i style:--strength={strength}></i>
                        {/each}
                      </span>
                      <i class="zones"></i>
                    {/if}
                    <div class="fill"></div>
                    <i class="mark release"></i>
                    <i class="mark press"></i>
                    <i class="high"></i>
                  </div>
                </div>
              </div>
            {:else}
              {@const pressed = controller.triggers[trig.index] === true}
              {@const holdUs = digitalStats.latest.get(trig.id)}
              {@const bounced = chatters && (digitalStats.bounces.get(trig.id) ?? 0) > 0}
              <div
                class="digital-pill mixed-pill"
                class:pressed
                class:bounced
                data-digital-trigger={trig.id}
              >
                <span class="trig-label">
                  <ControlLabel id={trig.id} text={trig.text} labels={drawn.labels} />
                </span>
                <span class="digital-state">
                  {pressed ? m.triggers_pressed() : m.triggers_released()}
                </span>
                <span class="digital-hold num">
                  {holdUs !== undefined ? pressTime(holdUs, chatters) : '—'}
                </span>
              </div>
            {/if}
          {/if}
        {/each}
      </div>

      <table class="figures">
        <thead class="visually-hidden">
          <tr>
            <td></td>
            {#each ['left', 'right'] as const as side (side)}
              {@const trig = trigOf(side)}
              {#if trig}
                <th scope="col" dir={direction}>{trig.text}</th>
              {/if}
            {/each}
          </tr>
        </thead>
        <tbody>
          <tr>
            {#if trigOf('left')}
              {@const leftTrig = trigOf('left')!}
              <td
                class="num left"
                dir={direction}
                data-trig-fig={analogSet.has(leftTrig.id) ? 'peak' : undefined}
                data-side={analogSet.has(leftTrig.id) ? 'left' : undefined}
              >
                —
              </td>
            {/if}
            <th scope="row" dir={direction}>{m.triggers_peak()}</th>
            {#if trigOf('right')}
              {@const rightTrig = trigOf('right')!}
              <td
                class="num right"
                dir={direction}
                data-trig-fig={analogSet.has(rightTrig.id) ? 'peak' : undefined}
                data-side={analogSet.has(rightTrig.id) ? 'right' : undefined}
              >
                —
              </td>
            {/if}
          </tr>
          <tr>
            {#if trigOf('left')}
              {@const leftTrig = trigOf('left')!}
              <td
                class="num left"
                dir={direction}
                data-trig-fig={analogSet.has(leftTrig.id) ? 'rest' : undefined}
                data-side={analogSet.has(leftTrig.id) ? 'left' : undefined}
              >
                {analogSet.has(leftTrig.id) ? '0%' : '—'}
              </td>
            {/if}
            <th scope="row" dir={direction}>{m.triggers_rest()}</th>
            {#if trigOf('right')}
              {@const rightTrig = trigOf('right')!}
              <td
                class="num right"
                dir={direction}
                data-trig-fig={analogSet.has(rightTrig.id) ? 'rest' : undefined}
                data-side={analogSet.has(rightTrig.id) ? 'right' : undefined}
              >
                {analogSet.has(rightTrig.id) ? '0%' : '—'}
              </td>
            {/if}
          </tr>
          <tr>
            {#if trigOf('left')}
              {@const leftTrig = trigOf('left')!}
              <td
                class="left state-cell"
                dir={direction}
                data-trig-fig={analogSet.has(leftTrig.id) ? 'state' : undefined}
                data-side={analogSet.has(leftTrig.id) ? 'left' : undefined}
              >
                {controller.triggers[leftTrig.index] === true
                  ? m.triggers_pressed()
                  : m.triggers_released()}
              </td>
            {/if}
            <th scope="row" dir={direction}>{m.triggers_state()}</th>
            {#if trigOf('right')}
              {@const rightTrig = trigOf('right')!}
              <td
                class="right state-cell"
                dir={direction}
                data-trig-fig={analogSet.has(rightTrig.id) ? 'state' : undefined}
                data-side={analogSet.has(rightTrig.id) ? 'right' : undefined}
              >
                {controller.triggers[rightTrig.index] === true
                  ? m.triggers_pressed()
                  : m.triggers_released()}
              </td>
            {/if}
          </tr>
        </tbody>
      </table>
    </div>
  {:else}
    <div class="digital-body">
      <div class="digital-pair">
        {#each allTriggers as trig (trig.id)}
          {@const pressed = controller.triggers[trig.index] === true}
          {@const holdUs = digitalStats.latest.get(trig.id)}
          {@const bounced = chatters && (digitalStats.bounces.get(trig.id) ?? 0) > 0}
          <div class="digital-pill" class:pressed class:bounced data-digital-trigger={trig.id}>
            <span class="trig-label">
              <ControlLabel id={trig.id} text={trig.text} labels={drawn.labels} />
            </span>
            <span class="digital-state">
              {pressed ? m.triggers_pressed() : m.triggers_released()}
            </span>
            <span class="digital-hold num">
              {holdUs !== undefined ? pressTime(holdUs, chatters) : '—'}
            </span>
          </div>
        {/each}
      </div>
      <p class="digital-note">{m.triggers_digital_note()}</p>
    </div>
  {/if}
</section>

<style>
  @layer components {
    .triggers-card {
      --c: 12px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      position: relative;
      display: grid;
      grid-template-rows: auto 1fr;
      gap: 8px;
      min-inline-size: 0;
      padding-block: 8px 10px;
      padding-inline: 12px;
    }

    .head {
      display: flex;
      align-items: center;
      gap: 2px;
      min-block-size: 24px;
      min-inline-size: 0;
    }

    h3 {
      margin: 0;
      font-size: 11px;
      font-weight: 650;
      font-family: var(--font-mono);
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: var(--text-muted);
    }

    .effect-pill {
      --cut-control: 0px;
      margin-inline-start: auto;
      min-block-size: 20px;
      max-inline-size: 9.5rem;
      padding-block: 1px;
      padding-inline: 6px;
      border: 1px solid color-mix(in oklab, var(--warn) 55%, var(--border));
      background: color-mix(in oklab, var(--warn) 14%, var(--surface));
      color: var(--text);
      font-family: var(--font-mono);
      font-size: 10px;
      font-weight: 650;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .effect-pill:hover {
      border-color: var(--warn);
      background: color-mix(in oklab, var(--warn) 24%, var(--surface));
    }

    .reset {
      margin-inline-start: auto;
    }

    .reset.after-pill {
      margin-inline-start: 4px;
    }

    .link {
      --cut-control: 0px;
      min-block-size: 24px;
      padding-block: 0;
      padding-inline: 4px;
      border: 0;
      background: none;
      color: var(--accent-text);
      font-size: 12px;
      font-weight: 600;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .link:hover {
      background: none;
      text-decoration-thickness: 2px;
    }

    .analog-body {
      display: grid;
      align-self: center;
      gap: 8px;
      direction: ltr;
    }

    .wells {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      justify-items: center;
      gap: 10px;
    }

    .trig-well {
      display: grid;
      justify-items: center;
      gap: 5px;
      min-inline-size: 0;
    }

    .well-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      inline-size: 100%;
      min-inline-size: 4.35rem;
      font-size: 11.5px;
      line-height: 1.2;
    }

    .gauge-row {
      display: flex;
      align-items: stretch;
      gap: 4px;
      direction: ltr;
    }

    .gauge-row.right {
      flex-direction: row-reverse;
    }

    .gauge-row.right .scale-nums,
    .gauge-row.right .step-ladder {
      align-items: flex-start;
    }

    .scale-nums {
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: flex-end;
      block-size: 5.75rem;
      font-family: var(--font-mono);
      font-size: 9.5px;
      line-height: 1;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
      user-select: none;
    }

    .step-ladder {
      --step-lit: light-dark(#009e73, var(--cyan));
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      align-items: flex-end;
      inline-size: 13px;
      block-size: 5.75rem;
    }

    .step-ladder > i {
      display: block;
      inline-size: 8px;
      block-size: 2px;
      border-radius: 1px;
      background: color-mix(in oklab, var(--border) 32%, var(--surface));
      transition:
        background-color 80ms,
        inline-size 80ms;
    }

    .step-ladder > i.major {
      inline-size: 10px;
      background: color-mix(in oklab, var(--border) 50%, var(--surface));
    }

    .step-ladder > i:global(.lit) {
      inline-size: 13px;
      background: var(--step-lit);
      box-shadow: 0 0 4px var(--accent-glow);
    }

    .trig-label {
      display: inline-flex;
      align-items: center;
      font-family: var(--font-mono);
      font-weight: 700;
      color: var(--text);
    }

    .value {
      --figure-width: 4ch;
      font-family: var(--font-mono);
      color: var(--text-muted);
      text-align: end;
    }

    .trig-well:global(.on) .value {
      color: var(--accent-text);
      font-weight: 700;
    }

    .bar-track {
      position: relative;
      inline-size: 2rem;
      block-size: 5.75rem;
      background: var(--bg);
      border: 1px solid var(--border);
      overflow: hidden;
    }

    .fill {
      position: absolute;
      inset: 0;
      background: color-mix(in oklab, var(--pad-lit) 62%, transparent);
      border-block-start: 2.5px solid var(--accent-text);
      transform-origin: bottom;
      transform: scaleY(0);
    }

    /* Keep active DualSense adaptive trigger resistance/vibration bands visible underneath the
       live pull fill as the finger travels through the zones. */
    .effect ~ .fill {
      background: color-mix(in oklab, var(--pad-lit) 44%, transparent);
    }

    .effect {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column-reverse;
      pointer-events: none;
    }

    .effect i {
      flex: 1;
      --band: color-mix(in oklab, var(--warn), transparent 42%);
      background: linear-gradient(
        to right,
        var(--band) 0 calc(var(--strength) * 100%),
        transparent 0
      );
    }

    .bar-track.right .effect i {
      background: linear-gradient(
        to left,
        var(--band) 0 calc(var(--strength) * 100%),
        transparent 0
      );
    }

    .effect.buzz i {
      --band: repeating-linear-gradient(45deg, var(--warn) 0 2px, transparent 2px 5px);
      background:
        linear-gradient(to right, transparent calc(var(--strength) * 100%), var(--bg) 0),
        var(--band);
    }

    .bar-track.right .effect.buzz i {
      background:
        linear-gradient(to left, transparent calc(var(--strength) * 100%), var(--bg) 0), var(--band);
    }

    .zones {
      position: absolute;
      inset: 0;
      background: repeating-linear-gradient(
        to top,
        transparent 0 calc(10% - 1px),
        color-mix(in oklab, var(--border), transparent 35%) calc(10% - 1px) 10%
      );
      pointer-events: none;
    }

    .mark {
      position: absolute;
      inset-inline: 0;
      border-block-start: 1px solid var(--border);
      pointer-events: none;
    }

    .mark.release {
      inset-block-end: calc(var(--release, 0.1) * 100%);
      border-block-start-style: dashed;
    }

    .mark.press {
      inset-block-end: calc(var(--press, 0.25) * 100%);
      border-block-start-color: color-mix(in oklab, var(--text-muted) 55%, transparent);
    }

    .high {
      position: absolute;
      inset-inline: 0;
      inset-block-end: calc(var(--high, 0) * 100%);
      block-size: 2px;
      background: var(--accent-text);
      opacity: 0.9;
      pointer-events: none;
    }

    .figures {
      inline-size: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      font-size: 12px;
      line-height: 1.35;
    }

    .figures th,
    .figures td {
      padding-block: 1px;
      padding-inline: 4px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .figures tbody th {
      font-family: var(--font-mono);
      font-size: 10px;
      font-weight: 650;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--text-muted);
      text-align: center;
    }

    .figures td.left {
      text-align: end;
      font-weight: 600;
    }

    .figures td.right {
      text-align: start;
      font-weight: 600;
    }

    .figures td.state-cell {
      font-weight: 500;
      color: var(--text-muted);
    }

    .digital-body {
      display: grid;
      align-self: center;
      gap: 8px;
    }

    .digital-pair {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      direction: ltr;
    }

    .digital-pill {
      display: grid;
      justify-items: center;
      gap: 3px;
      padding-block: 10px 8px;
      padding-inline: 8px;
      border: 1px dashed var(--border);
      background: var(--bg);
      text-align: center;
    }

    .mixed-pill {
      align-self: center;
      inline-size: 100%;
    }

    .digital-pill.pressed {
      border-style: solid;
      border-color: var(--accent);
      background: var(--accent-soft);
    }

    .digital-pill.bounced {
      border-style: solid;
      border-color: var(--bad);
    }

    .digital-state {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--text-muted);
    }

    .digital-pill.pressed .digital-state {
      color: var(--accent-text);
    }

    .digital-hold {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--text-muted);
    }

    .empty-note {
      align-self: center;
    }

    .digital-note,
    .empty-note {
      margin: 0;
      font-size: 11.5px;
      line-height: 1.35;
      color: var(--text-muted);
    }

    @media (forced-colors: active) {
      .step-ladder > i:global(.lit),
      .fill,
      .high {
        forced-color-adjust: none;
        background: Highlight;
      }
    }
  }
</style>
