<!--
  Live workbench for /polling-rate-test:
  - Top left card: controller tabs (or single-pad label), SourceSwitch (Gamepad API / WebHID), live
    controller drawing with streaming HUD beside a 16×16 (256-report) live hex packet matrix.
  - Top right result instrument card: radial 7-tier tachometer gauge (125–8000 Hz) with snapped tier
    readout and live frequency marker, 2×2 metrics (Measured, Jitter, Packet loss, Longest gap),
    copyable summary, and latched warning/verdict footer.
  - Bottom card: dynamic log-scale report interval distribution histogram (60 bins across
    0.1–100 ms, auto-windowed) with positioned Min / Median / 99% callouts and tier marker.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { POLLING_TIMING } from '$lib/help/entries';
  import { normalizeAxis, type Bus } from '$lib/input/contract';
  import { getControllers, type Controller } from '$lib/input/controllers.svelte';
  import { getEngine } from '$lib/input/engine';
  import { getGamepad } from '$lib/input/gamepad';
  import { GamepadClock } from '$lib/input/gamepad-clock';
  import { getWebHid } from '$lib/input/webhid';
  import {
    DEFAULT_HIST_WINDOW,
    HIST_BINS,
    HIST_TICKS,
    LATE_FACTOR,
    MATRIX_SLOTS,
    PollingSession,
    ROUND_DURATION_MS,
    formatByteHex,
    formatCompactCount,
    formatLoss,
    formatMs,
    histBinCenterMs,
    histBinRangeMs,
    histogramWindow,
    logPercent,
    type MatrixSlot,
    type PollingStats,
    type PollingTier
  } from '$lib/model/polling';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import Icon from '../Icon.svelte';
  import { getLaterAccess } from '../later-context';
  import { isPad } from '../pad/layouts';
  import PadFrame from '../pad/PadFrame.svelte';
  import XboxSeriesPreview from '../pad/XboxSeriesPreview.svelte';
  import { DRAWINGS } from '../pad/skins';
  import { nameOf, tabNames } from '../names';
  import { chooseWebHid, hasWebHid, pickInWebHid } from '../pad-source';
  import ControllerTabs from './ControllerTabs.svelte';
  import { getScreen } from './screen-state.svelte';
  import SourceSwitch from './SourceSwitch.svelte';
  import { intoHelp } from './window';

  const controllers = getControllers();
  const screen = getScreen();
  const webhid = getWebHid();
  const gamepad = getGamepad();
  const engine = getEngine();
  const later = getLaterAccess();

  const devices = $derived(screen.shownOf(controllers));
  const controller = $derived(devices.find((c) => c.info.id === screen.chosen) ?? devices[0]);
  const parts = $derived(later.parts());

  let hid = $state(false);
  onMount(() => {
    hid = hasWebHid();
  });

  // Load the real controller drawings (DualSense, Switch Pro, Xbox, LivePad) once a pad connects.
  $effect(() => {
    if (controller) void later.load();
  });

  // Request the engine's full stream while viewing an engine pad so every report's time arrives.
  const deviceId = $derived(controller?.info.id);
  $effect(() => {
    const id = deviceId;
    if (!id || !controller) return;
    const asked = untrack(() => {
      const { source, stream, capabilities, recording } = controller.info;
      if (
        source !== 'engine' ||
        recording !== undefined ||
        stream !== 'thinned' ||
        capabilities.reportRate !== 'reports'
      ) {
        return false;
      }
      engine.stream(id, 'full');
      return true;
    });
    return () => {
      if (asked && controllers.devices.some((c) => c.info.id === id)) engine.stream(id, 'thinned');
    };
  });

  const TIER_META = [
    { hz: 125 as PollingTier, label: '125', short: '125', ms: '8' },
    { hz: 250 as PollingTier, label: '250', short: '250', ms: '4' },
    { hz: 500 as PollingTier, label: '500', short: '500', ms: '2' },
    { hz: 1000 as PollingTier, label: '1000', short: '1K', ms: '1' },
    { hz: 2000 as PollingTier, label: '2000', short: '2K', ms: '0.5' },
    { hz: 4000 as PollingTier, label: '4000', short: '4K', ms: '0.25' },
    { hz: 8000 as PollingTier, label: '8000', short: '8K', ms: '0.125' }
  ] as const;

  const GAUGE_CX = 160;
  const GAUGE_CY = 146;
  const GAUGE_R_OUT = 104;
  const GAUGE_R_IN = 88;
  const GAUGE_R_TRACK = 78;
  const GAUGE_R_LBL = 123;
  const DEG = Math.PI / 180;

  function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
    const rad = deg * DEG;
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  }

  function sectorPath(
    cx: number,
    cy: number,
    rIn: number,
    rOut: number,
    a0: number,
    a1: number
  ): string {
    const [x0, y0] = polar(cx, cy, rOut, a0);
    const [x1, y1] = polar(cx, cy, rOut, a1);
    const [x2, y2] = polar(cx, cy, rIn, a1);
    const [x3, y3] = polar(cx, cy, rIn, a0);
    const large = a1 - a0 > 180 ? 1 : 0;
    return [
      `M ${x0.toFixed(2)} ${y0.toFixed(2)}`,
      `A ${rOut} ${rOut} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`,
      `L ${x2.toFixed(2)} ${y2.toFixed(2)}`,
      `A ${rIn} ${rIn} 0 ${large} 0 ${x3.toFixed(2)} ${y3.toFixed(2)}`,
      'Z'
    ].join(' ');
  }

  function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
    const [x0, y0] = polar(cx, cy, r, a0);
    const [x1, y1] = polar(cx, cy, r, a1);
    const large = a1 - a0 > 180 ? 1 : 0;
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }

  const GAUGE_SEGMENTS = TIER_META.map((tier, i) => {
    const a0 = -195 + i * 30 + 1.8;
    const a1 = -195 + (i + 1) * 30 - 1.8;
    const mid = -180 + i * 30;
    const [lx, ly] = polar(GAUGE_CX, GAUGE_CY, GAUGE_R_LBL, mid);
    const [tx0, ty0] = polar(GAUGE_CX, GAUGE_CY, GAUGE_R_OUT + 2, mid);
    const [tx1, ty1] = polar(GAUGE_CX, GAUGE_CY, GAUGE_R_OUT + 6, mid);
    return {
      ...tier,
      d: sectorPath(GAUGE_CX, GAUGE_CY, GAUGE_R_IN, GAUGE_R_OUT, a0, a1),
      lx,
      ly,
      tx0,
      ty0,
      tx1,
      ty1
    };
  });

  const GAUGE_TRACK_START = -193.2;
  const GAUGE_TRACK_END = 13.2;
  const GAUGE_TRACK_BG = arcPath(
    GAUGE_CX,
    GAUGE_CY,
    GAUGE_R_TRACK,
    GAUGE_TRACK_START,
    GAUGE_TRACK_END
  );
  const IDLE_SLOTS: readonly MatrixSlot[] = Array.from({ length: MATRIX_SLOTS }, () => ({
    kind: 'stalled',
    hex: '··',
    active: false,
    dtMs: null
  }));
  const IDLE_HIST: readonly number[] = Array.from({ length: HIST_BINS }, () => 0);

  // Active 10 s measurement round (locks at 10.0 s in Gamepad API; continuous in WebHID/engine).
  const session = new PollingSession();
  // Continuous live packet stream (never freezes after 10 s so the hex matrix & live Hz stay live).
  const liveStream = new PollingSession({ cap: 1024 });

  let stats: PollingStats = $state.raw(session.stats());
  let matrixSlots: readonly MatrixSlot[] = $state.raw(IDLE_SLOTS);
  let histCounts: readonly number[] = $state.raw(IDLE_HIST);
  let histWin: readonly [number, number] = $state.raw(DEFAULT_HIST_WINDOW);
  let liveHz: number | null = $state(null);
  let done = $state(false);
  let timestampFrozen = $state(false);
  let peakLoss = $state(0);
  let roundEpoch = $state(0);
  let copied = $state(false);
  let hoveredCell: number | null = $state(null);
  let hoveredBar: number | null = $state(null);
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  const fullReports = $derived(
    controller !== undefined && controller.info.capabilities.reportRate === 'reports'
  );
  const isWebHid = $derived(controller?.info.source === 'webhid');
  const isEngine = $derived(controller?.info.source === 'engine');
  const isGamepadApi = $derived(controller?.info.source === 'gamepad');
  const canSwitchSource = $derived(
    controller !== undefined &&
      controller.info.recording === undefined &&
      (controller.info.source === 'gamepad' || controller.info.source === 'webhid')
  );

  const href = (path: string) => resolve(localizeHref(path) as Pathname);
  const whole = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });
  const drawn = $derived(controller ? screen.drawn(controller.info) : undefined);
  const decoded = $derived(
    controller !== undefined &&
      (controller.info.buttons.length > 0 || controller.info.axes.length > 0)
  );

  function connectionLabel(dev: Controller): string {
    if (dev.info.source === 'gamepad') return m.polling_ui_conn_api();
    const bus: Bus = dev.info.bus;
    if (bus === 'usb') return m.polling_ui_conn_usb();
    if (bus === 'bluetooth') return m.polling_ui_conn_bt();
    if (bus === 'dongle') return m.polling_ui_conn_dongle();
    return dev.info.source === 'engine' ? m.polling_ui_conn_engine() : m.polling_ui_conn_webhid();
  }

  async function copyResults(): Promise<void> {
    const lines: string[] = ['PadBench · Polling Rate Test'];
    if (controller) {
      lines.push(`Controller: ${nameOf(controller, controllers)}`);
      const src = isWebHid ? 'WebHID' : isEngine ? 'Native' : 'Standard Gamepad API';
      const conn = connectionLabel(controller);
      lines.push(`Connection: ${conn === src ? src : `${conn} · ${src}`}`);
    }
    if (hasData && stats.hz !== null) {
      if (stats.tier !== null) {
        lines.push(
          `Tier: ${capped ? '≥250' : stats.tier} Hz (Measured: ${stats.hz.toFixed(1)} Hz)`
        );
      } else {
        lines.push(`Measured: ${stats.hz.toFixed(1)} Hz`);
      }
      const lossPart = lossKnown ? ` | Packet loss: ${formatLoss(stats.loss)}` : '';
      lines.push(
        `Jitter: ${formatMs(stats.jitter)} ms${lossPart} | Longest gap: ${formatMs(stats.max)} ms`
      );
      lines.push(
        `Intervals (${stats.n}): Min ${formatMs(stats.p01)} ms · Median ${formatMs(stats.med)} ms · 99% ${formatMs(stats.p99)} ms`
      );
      if (fullReports && stats.pauses > 0) {
        lines.push(`Stalls (>100 ms): ${stats.pauses} (up to ${formatMs(stats.maxPause)} ms)`);
      }
    }
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      copied = true;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => (copied = false), 2000);
    } catch {
      // Clipboard unavailable (non-HTTPS or blocked).
    }
  }

  function resetRound(): void {
    session.reset();
    liveStream.reset();
    stats = session.stats();
    matrixSlots = IDLE_SLOTS;
    histCounts = IDLE_HIST;
    histWin = DEFAULT_HIST_WINDOW;
    liveHz = null;
    done = false;
    timestampFrozen = false;
    peakLoss = 0;
    hoveredCell = null;
    hoveredBar = null;
    roundEpoch++;
  }

  // Reset the active round whenever the selected controller, its source, or its bus changes.
  const activeKey = $derived(
    controller
      ? `${controller.info.id}|${controller.info.source}|${controller.info.bus}|${controller.info.stream ?? ''}`
      : ''
  );
  $effect(() => {
    void activeKey;
    untrack(() => resetRound());
  });

  /** Picks a 2-char hex byte representing this report's live data (pressed button mask, active
   * trigger pull, moving stick axis, or resting HID/center byte) and whether user input is active. */
  function samplePayload(
    buttonMask: number,
    axes6: readonly [lx: number, ly: number, rx: number, ry: number, lt: number, rt: number],
    prev: { mask: number; axes: number[] } | null,
    raw?: DataView
  ): { hex: string; active: boolean } {
    if (buttonMask !== 0 || (prev !== null && buttonMask !== prev.mask)) {
      return { hex: formatByteHex(buttonMask), active: true };
    }
    const [lx, ly, rx, ry, lt, rt] = axes6;
    const prevAxes = prev?.axes;
    const dLt = prevAxes ? Math.abs(lt - prevAxes[4]) : 0;
    const dRt = prevAxes ? Math.abs(rt - prevAxes[5]) : 0;
    if (dLt > 0.015 || dRt > 0.015 || lt > 0.08 || rt > 0.08) {
      const val = dLt !== dRt ? (dLt > dRt ? lt : rt) : lt >= rt ? lt : rt;
      return { hex: formatByteHex(val * 255), active: true };
    }
    const sticks = [lx, ly, rx, ry];
    let bestIdx = 0;
    let bestDelta = 0;
    let maxMag = 0;
    let maxMagIdx = 0;
    for (let i = 0; i < 4; i++) {
      const d = prevAxes ? Math.abs(sticks[i] - prevAxes[i]) : 0;
      if (d > bestDelta) {
        bestDelta = d;
        bestIdx = i;
      }
      const mag = Math.abs(sticks[i]);
      if (mag > maxMag) {
        maxMag = mag;
        maxMagIdx = i;
      }
    }
    if (bestDelta > 0.015 || maxMag > 0.12) {
      const axisVal = bestDelta > 0.015 ? sticks[bestIdx] : sticks[maxMagIdx];
      return { hex: formatByteHex((axisVal + 1) * 127.5), active: true };
    }
    if (raw && raw.byteLength > 0) {
      const byte = raw.getUint8(raw.byteLength > 1 ? 1 : 0);
      return { hex: formatByteHex(byte), active: false };
    }
    return { hex: formatByteHex((lx + 1) * 127.5), active: false };
  }

  // 1. Full-report sources (WebHID & desktop engine): receive every report timestamp and payload.
  $effect(() => {
    const dev = controller;
    if (!dev || dev.info.capabilities.reportRate !== 'reports') return;
    const { axes: axisInfos } = dev.info;
    const find = (axisId: string) => axisInfos.findIndex((a) => a.id === axisId);
    const lxI = find('leftx');
    const lyI = find('lefty');
    const rxI = find('rightx');
    const ryI = find('righty');
    const ltI = find('left_trigger');
    const rtI = find('right_trigger');
    let prev: { mask: number; axes: number[] } | null = null;

    const readNorm = (axes: readonly number[], idx: number, oneSided = false) => {
      if (idx < 0) return 0;
      const v = normalizeAxis(axisInfos[idx], axes[idx] ?? 0);
      return oneSided ? Math.min(1, Math.max(0, v)) : Math.min(1, Math.max(-1, v));
    };

    const onVis = () => {
      if (document.hidden) {
        session.break();
        liveStream.break();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    dev.onReport = (tMicros, reportId, data, pressed = dev.pressed, axes = dev.axes) => {
      const ms = tMicros / 1000;
      let mask = 0;
      for (let i = 0; i < pressed.length; i++) {
        if (pressed[i]) mask |= 1 << (i % 8);
      }
      const axes6: [number, number, number, number, number, number] = [
        readNorm(axes, lxI),
        readNorm(axes, lyI),
        readNorm(axes, rxI),
        readNorm(axes, ryI),
        readNorm(axes, ltI, true),
        readNorm(axes, rtI, true)
      ];
      const { hex, active } = samplePayload(mask, axes6, prev, data);
      prev = { mask, axes: axes6 };
      liveStream.push(ms, reportId, hex, active);
      if (!done) session.push(ms, reportId, hex, active);
    };
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      dev.onReport = undefined;
    };
  });

  // 2. Standard Gamepad API source: high-frequency MessageChannel loop to catch ~4 ms browser
  //    polls (250 Hz) even on a 60 Hz display, using GamepadClock for Chrome/Firefox/Safari units.
  $effect(() => {
    const dev = controller;
    void roundEpoch;
    if (!dev || dev.info.source !== 'gamepad') return;

    const clock = new GamepadClock();
    const channel = new MessageChannel();
    let stopped = false;
    let running = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastRawStamp: number | null = null;
    let frozenFrames = 0;
    let prevAxes: number[] | null = null;
    let prevPayload: { mask: number; axes: number[] } | null = null;

    let frameId = 0;
    let lastChangeAt = 0;
    const sampleGamepad = () => {
      const idx = gamepad.indexOf(dev.info.id);
      const gp = idx !== undefined ? navigator.getGamepads?.()[idx] : null;
      if (!gp) return false;
      if (gp.timestamp !== lastRawStamp) {
        const hadPrev = lastRawStamp !== null;
        lastRawStamp = gp.timestamp;
        frozenFrames = 0;
        timestampFrozen = false;
        const ms = clock.at(gp.timestamp, performance.now()) / 1000;
        let mask = 0;
        for (let i = 0; i < gp.buttons.length; i++) {
          if (i === 6 || i === 7) continue;
          if (gp.buttons[i]?.pressed) mask |= 1 << (i % 8);
        }
        const axes6: [number, number, number, number, number, number] = [
          gp.axes[0] ?? 0,
          gp.axes[1] ?? 0,
          gp.axes[2] ?? 0,
          gp.axes[3] ?? 0,
          gp.buttons[6]?.value ?? 0,
          gp.buttons[7]?.value ?? 0
        ];
        const { hex, active } = samplePayload(mask, axes6, prevPayload);
        prevPayload = { mask, axes: axes6 };
        if (hadPrev) {
          liveStream.push(ms, undefined, hex, active);
          if (!done) session.push(ms, undefined, hex, active);
        }
        return true;
      }
      // Detect browsers whose Gamepad.timestamp never advances even as sticks move.
      if (!done && prevAxes) {
        let moved = false;
        for (let i = 0; i < Math.min(4, gp.axes.length); i++) {
          if (Math.abs((gp.axes[i] ?? 0) - (prevAxes[i] ?? 0)) > 0.01) {
            moved = true;
            break;
          }
        }
        if (moved) {
          frozenFrames++;
          if (frozenFrames >= 30 && session.stats().hz === null) timestampFrozen = true;
        }
      }
      prevAxes = Array.from(gp.axes.slice(0, 4));
      return false;
    };

    const tickAfterDone = () => {
      if (stopped || !running || document.hidden) return;
      sampleGamepad();
      frameId = requestAnimationFrame(tickAfterDone);
    };

    const tick = () => {
      if (stopped || !running) return;
      if (document.hidden) {
        running = false;
        session.break();
        liveStream.break();
        return;
      }
      if (done) {
        // After the 10 s round locks, drop from tight MessageChannel polling to low-CPU rAF
        // while keeping the live hex packet stream responsive to presses and stick movement.
        frameId = requestAnimationFrame(tickAfterDone);
        return;
      }
      if (sampleGamepad()) {
        lastChangeAt = performance.now();
        // Back off 1.5 ms after each change so we catch every ~4 ms poll without spinning CPU.
        timer = setTimeout(() => {
          if (!stopped && running) channel.port2.postMessage(0);
        }, 1.5);
        return;
      }
      // Avoid 100% CPU spin when the controller sits still or the browser freezes timestamps:
      // keep tight 1 ms checks right after recent movement, then drop to low-CPU rAF when idle.
      if (performance.now() - lastChangeAt < 30) {
        timer = setTimeout(() => {
          if (!stopped && running) channel.port2.postMessage(0);
        }, 1);
      } else {
        frameId = requestAnimationFrame(() => {
          if (!stopped && running) channel.port2.postMessage(0);
        });
      }
    };

    channel.port1.onmessage = tick;
    const kick = () => {
      if (stopped || running || document.hidden) return;
      running = true;
      if (done) frameId = requestAnimationFrame(tickAfterDone);
      else channel.port2.postMessage(0);
    };
    const onVis = () => {
      if (document.hidden) {
        running = false;
        clearTimeout(timer);
        cancelAnimationFrame(frameId);
        session.break();
        liveStream.break();
      } else {
        kick();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    kick();

    return () => {
      stopped = true;
      running = false;
      clearTimeout(timer);
      cancelAnimationFrame(frameId);
      channel.port1.onmessage = null;
      channel.port1.close();
      channel.port2.close();
      document.removeEventListener('visibilitychange', onVis);
    };
  });

  // 3. Throttled instrument refresh (every 120 ms): updates matrix, stats, histogram, and locks
  //    the round automatically once active time reaches 10 seconds.
  onMount(() => {
    const refresh = () => {
      const dev = controller;
      if (!dev) {
        liveHz = null;
        return;
      }
      const next = session.stats();
      stats = next;
      const valid = next.hz !== null;
      if (valid) {
        const slotStep = next.step ?? Math.max(1, next.med);
        const rawSlots = liveStream.slots(slotStep, MATRIX_SLOTS);
        // In Gamepad API mode or on sparse change-only pads, pauses between input are not drops.
        matrixSlots =
          fullReports && next.periodic
            ? rawSlots
            : rawSlots.map((s) =>
                s.kind === 'missed' ? { kind: 'stalled', hex: '··', active: false, dtMs: null } : s
              );
        histCounts = session.histogram(HIST_BINS);
        histWin = histogramWindow(next);
        liveHz = liveStream.perSec(performance.now());
        // Latch peak packet loss after initial warmup (50+ intervals) so warnings stay visible
        // in past tense instead of disappearing when newer reports dilute the rolling average.
        if (fullReports && next.periodic && next.n >= 50 && next.loss > peakLoss) {
          peakLoss = next.loss;
        }
      } else {
        matrixSlots = IDLE_SLOTS;
        histCounts = IDLE_HIST;
        histWin = DEFAULT_HIST_WINDOW;
        liveHz = null;
      }

      // Only Gamepad API uses a 10 s auto-locking round (so the player can stop spinning sticks).
      // WebHID and native engine stream continuously without freezing.
      if (!fullReports && !done && valid && next.activeMs >= ROUND_DURATION_MS) {
        done = true;
      }
    };

    const id = setInterval(refresh, 120);
    return () => {
      clearInterval(id);
      clearTimeout(copyTimer);
    };
  });

  // Derived view values
  const hasData = $derived(stats.hz !== null);
  const lossKnown = $derived(hasData && fullReports && stats.periodic);
  const isStreaming = $derived(liveHz !== null && liveHz > 0);
  const progressPct = $derived(Math.min(100, (stats.activeMs / ROUND_DURATION_MS) * 100));
  const activeSecText = $derived(Math.min(10, stats.activeMs / 1000).toFixed(1));
  const liveSecText = $derived((stats.activeMs / 1000).toFixed(1));
  const capped = $derived(isGamepadApi && hasData && (stats.tier ?? 0) >= 250);
  const hasLoss = $derived(lossKnown && stats.loss > 0.01);
  const hadLoss = $derived(lossKnown && !hasLoss && peakLoss > 0.01);
  const anyLossWarning = $derived(hasLoss || hadLoss);
  const hasStalls = $derived(fullReports && hasData && stats.pauses > 0);
  const spikeWarn = $derived(
    hasData && stats.step !== null && stats.max > Math.max(stats.step * 2.5, 4)
  );

  const activeTier = $derived(hasData && stats.tier !== null ? (capped ? 250 : stats.tier) : null);
  const activeTierMeta = $derived(
    activeTier !== null ? (TIER_META.find((t) => t.hz === activeTier) ?? null) : null
  );
  const effectiveHz = $derived(
    hasData && stats.hz !== null && stats.hz > 0
      ? capped
        ? Math.min(stats.hz, 250)
        : stats.hz
      : null
  );
  const gaugeNeedle = $derived.by(() => {
    if (effectiveHz === null) return null;
    const rawDeg = -180 + Math.log2(effectiveHz / 125) * 30;
    const deg = Math.max(GAUGE_TRACK_START, Math.min(GAUGE_TRACK_END, rawDeg));
    const [x, y] = polar(GAUGE_CX, GAUGE_CY, GAUGE_R_TRACK, deg);
    const fillD =
      deg > GAUGE_TRACK_START + 0.5
        ? arcPath(GAUGE_CX, GAUGE_CY, GAUGE_R_TRACK, GAUGE_TRACK_START, deg)
        : null;
    return { x, y, fillD };
  });

  const matrixCounts = $derived.by(() => {
    let arrived = 0;
    let missed = 0;
    for (const s of matrixSlots) {
      if (s.kind === 'arrived') arrived++;
      else if (s.kind === 'missed') missed++;
    }
    return { arrived, missed, total: arrived + missed };
  });

  const resultStatus = $derived.by(() => {
    if (!controller) return { tone: 'idle' as const, label: m.wb_standby() };
    if (timestampFrozen && !hasData)
      return { tone: 'warn' as const, label: m.polling_ui_status_frozen() };
    if (!hasData) return { tone: 'idle' as const, label: m.polling_ui_status_waiting() };
    if (fullReports) {
      if (hasLoss) return { tone: 'warn' as const, label: m.polling_ui_status_loss() };
      if (hadLoss) return { tone: 'warn' as const, label: m.polling_ui_status_loss_seen() };
      if (hasStalls) return { tone: 'warn' as const, label: m.polling_ui_status_stalls() };
      return { tone: 'ok' as const, label: m.polling_ui_status_live() };
    }
    if (!done) return { tone: 'live' as const, label: m.polling_ui_status_measuring() };
    return { tone: 'ok' as const, label: m.polling_ui_status_done() };
  });

  const verdictText = $derived.by(() => {
    if (!controller) return m.polling_ui_verdict_standby();
    if (timestampFrozen && !hasData) return m.polling_ui_verdict_frozen();
    if (!hasData) {
      return fullReports ? m.polling_ui_verdict_wait_hid() : m.polling_ui_verdict_wait_api();
    }
    if (capped) return m.polling_ui_verdict_capped();
    if (fullReports) {
      if (hasLoss) return m.polling_ui_verdict_loss({ loss: formatLoss(stats.loss) });
      if (hadLoss) return m.polling_ui_verdict_loss_seen({ loss: formatLoss(peakLoss) });
      if (hasStalls) {
        return m.polling_ui_verdict_stalls({
          pauses: String(stats.pauses),
          ms: formatMs(stats.maxPause)
        });
      }
      if (stats.tier !== null) return m.polling_ui_verdict_live_hid({ tier: String(stats.tier) });
      return m.polling_ui_verdict_wait_hid();
    }
    if (!done) return m.polling_ui_verdict_measuring();
    if (stats.tier !== null) return m.polling_ui_verdict_steady({ tier: String(stats.tier) });
    return m.polling_ui_verdict_wait_api();
  });

  const hoveredCellTip = $derived.by(() => {
    if (hoveredCell === null) return null;
    const cell = matrixSlots[hoveredCell];
    if (!cell) return null;
    const num = String(hoveredCell + 1);
    if (cell.kind === 'missed') return m.polling_ui_tip_missed({ num });
    if (cell.kind === 'stalled') return m.polling_ui_tip_stalled({ num });
    const ms = cell.dtMs !== null ? formatMs(cell.dtMs) : '—';
    return cell.active
      ? m.polling_ui_tip_input({ num, ms, hex: cell.hex })
      : m.polling_ui_tip_arrived({ num, ms, hex: cell.hex });
  });

  const hoveredBarTip = $derived.by(() => {
    if (hoveredBar === null) return null;
    const count = histCounts[hoveredBar] ?? 0;
    if (count === 0) return null;
    const [bLo, bHi] = histBinRangeMs(hoveredBar);
    const [lo, hi] = histWin;
    const center = histBinCenterMs(hoveredBar);
    const left = Math.max(8, Math.min(92, logPercent(center, lo, hi)));
    return {
      left,
      text: m.polling_ui_tip_bar({
        lo: formatMs(bLo),
        hi: formatMs(bHi),
        count: String(count)
      })
    };
  });

  // Histogram SVG & overlay geometry
  const histPeak = $derived(Math.max(1, ...histCounts));
  const histBars = $derived.by(() => {
    const [lo, hi] = histWin;
    const step = stats.step;
    return histCounts.map((count, i) => {
      const center = histBinCenterMs(i);
      const pct = logPercent(center, lo, hi);
      const visible = count > 0 && pct > -2 && pct < 102;
      const height = visible ? Math.max(2, Math.sqrt(count / histPeak) * 92) : 0;
      const late = hasData && fullReports && step !== null && center > step * LATE_FACTOR;
      return { i, height, late };
    });
  });

  // ViewBox slices the 60-bin (0.1..100 ms) SVG smoothly onto `[histLo, histHi]`.
  const histViewBox = $derived.by(() => {
    const [lo, hi] = histWin;
    const xOf = (ms: number) => (Math.log(ms / 0.1) / Math.log(1000)) * 600;
    const x0 = xOf(lo);
    const w = Math.max(1, xOf(hi) - x0);
    return `${x0.toFixed(2)} 0 ${w.toFixed(2)} 100`;
  });

  const visibleTicks = $derived.by(() => {
    const [lo, hi] = histWin;
    const step = stats.step;
    return HIST_TICKS.map((tick) => {
      const left = logPercent(tick.ms, lo, hi);
      const active = hasData && step !== null && Math.abs(tick.ms - step) < 1e-6;
      return { ...tick, left, active };
    }).filter((t) => t.left >= 0 && t.left <= 100);
  });

  const tierMarkerLeft = $derived(
    hasData && stats.step !== null ? logPercent(stats.step, histWin[0], histWin[1]) : null
  );

  const histMarkers = $derived.by(() => {
    if (!hasData) return [];
    const [lo, hi] = histWin;
    const clamp = (v: number) => Math.max(0, Math.min(100, v));
    const medPct = clamp(logPercent(stats.med, lo, hi));
    const p01Pct = clamp(logPercent(Math.max(stats.p01, lo), lo, hi));
    const p99Pct = clamp(logPercent(stats.p99, lo, hi));
    const out: { key: string; label: string; value: string; left: number; edge: '' | 'l' | 'r' }[] =
      [];
    const edgeOf = (p: number): '' | 'l' | 'r' => (p < 10 ? 'l' : p > 90 ? 'r' : '');
    if (Math.abs(p01Pct - medPct) > 12) {
      out.push({
        key: 'p01',
        label: m.polling_ui_stat_min(),
        value: `${formatMs(stats.p01)} ms`,
        left: p01Pct,
        edge: edgeOf(p01Pct)
      });
    }
    out.push({
      key: 'med',
      label: m.polling_ui_stat_median(),
      value: `${formatMs(stats.med)} ms`,
      left: medPct,
      edge: edgeOf(medPct)
    });
    if (Math.abs(p99Pct - medPct) > 12) {
      out.push({
        key: 'p99',
        label: m.polling_ui_stat_p99(),
        value: `${formatMs(stats.p99)} ms`,
        left: p99Pct,
        edge: edgeOf(p99Pct)
      });
    }
    return out;
  });
</script>

<section class="tool-wb" aria-labelledby="polling-h1" data-tool-page="polling">
  <div class="banner">
    <h1 id="polling-h1">{m.polling_h1()}</h1>
  </div>

  <!-- Shared controller tab bar controlling all three cards below (matches / workbench .sub-bar) -->
  <div class="sub-bar">
    <div class="sub-left">
      {#if devices.length > 1}
        <ControllerTabs showAll={false} />
      {:else if controller}
        {@const singleTab = tabNames(
          controllers.namedBy(controller),
          screen.recognise(controller.info)
        )}
        <div class="single-tab" title={nameOf(controller, controllers)}>
          <span class="single-place" aria-hidden="true">1</span>
          <span class="single-name">{singleTab.short}</span>
          {#if controller.info.source === 'webhid'}
            <span class="single-mark" aria-hidden="true"><Icon name="hid" /></span>
          {/if}
          {#if controller.info.recording !== undefined}
            <span class="single-mark" aria-hidden="true"><Icon name="recording" /></span>
          {/if}
          <span
            class="single-lamp"
            class:on={controller.pressed.some(Boolean) || controller.triggers.some(Boolean)}
            aria-hidden="true"
          ></span>
        </div>
      {:else}
        <div class="waiting-pill">
          <span class="lamp" aria-hidden="true"></span>
          <span class="wait-status">{m.wb_waiting()}</span>
          <span class="wait-hint">· {m.wb_waiting_hint()}</span>
        </div>
      {/if}
    </div>
    <div class="sub-right">
      {#if canSwitchSource && controller}
        <SourceSwitch info={controller.info} />
      {/if}
      <button
        type="button"
        class="reset-btn"
        class:highlight={done && !fullReports}
        disabled={!controller && !hasData}
        onclick={resetRound}
      >
        {done && !fullReports ? m.polling_ui_new_round() : m.drift_ui_reset()}
      </button>
    </div>
  </div>

  <!-- TOP ROW: Input + 256-Report Matrix (left) | Theme-Following Result Instrument (right) -->
  <div class="top-grid" data-empty-pad={controller ? undefined : ''}>
    <article class="card cut cut-double main-card">
      <div class="split-body">
        <!-- Row 1 Left: Active input source readout -->
        <div class="pane-head pad-head">
          <div class="pane-title">
            <span>{m.polling_ui_input()}</span>
            <span class="hid-badge" class:ok={fullReports}>
              ● {isWebHid
                ? 'WebHID'
                : isEngine
                  ? m.polling_ui_src_engine()
                  : controller
                    ? m.polling_ui_src_api()
                    : 'WebHID'}
            </span>
          </div>
          <span class="pane-sub">
            {controller && !fullReports
              ? m.polling_ui_api_poll_note()
              : m.polling_ui_every_report()}
          </span>
        </div>

        <!-- Row 1 Right: Matrix legend (aligned with source switcher on the left) -->
        <div class="matrix-legend matrix-head">
          <div class="leg-group">
            <span><i class="bit arrived">80</i>{m.polling_ui_leg_arrived()}</span>
            <span><i class="bit active">FF</i>{m.polling_ui_leg_input()}</span>
            <span><i class="bit missed">--</i>{m.polling_ui_leg_missed()}</span>
            <span><i class="bit stalled">··</i>{m.polling_ui_leg_stalled()}</span>
          </div>
        </div>

        <!-- Row 2 Left: Live controller drawing + live telemetry HUD (matches matrix box height) -->
        <div class="pad-grid-bg" class:streaming={isStreaming}>
          {#if controller}
            <div class="pad-hud" aria-hidden="true">
              {#if fullReports}
                <span class="live-chip" class:streaming={isStreaming}>
                  <span class="live-dot" class:on={isStreaming}></span>
                  {m.polling_ui_live_elapsed({ sec: liveSecText })}
                </span>
              {/if}
              {#if stats.reports > 0}
                <span class="reports-chip">
                  <span>{m.polling_ui_hud_reports()}</span>
                  <span class="rc-num">{whole.format(stats.reports)}</span>
                  {#if lossKnown}
                    <span class:warn-text={stats.totalMissing > 0}>
                      {m.polling_ui_hud_missed()}
                    </span>
                    <span class="rc-num" class:warn-text={stats.totalMissing > 0}>
                      {whole.format(stats.totalMissing)}
                    </span>
                  {/if}
                </span>
              {/if}
            </div>
          {/if}
          <div class="pad-wrap">
            {#if controller && parts && drawn && decoded}
              {#key `${controller.info.id}:${drawn.layout}:${drawn.skin ?? ''}:${drawn.labels}`}
                <parts.LivePad
                  {controller}
                  layout={drawn.layout}
                  labels={drawn.labels}
                  printed={drawn.printed}
                  skin={drawn.skin}
                />
              {/key}
              <parts.PadStatus
                {controller}
                board={!isPad(drawn.layout)}
                at={drawn.skin && DRAWINGS[drawn.skin].status}
              />
            {:else}
              <PadFrame layout="pad" skin="xbox-series"><XboxSeriesPreview /></PadFrame>
            {/if}
          </div>
          {#if controller}
            <div class="stream-track" class:streaming={isStreaming}>
              <span class="stream-pulse"></span>
            </div>
          {/if}
        </div>

        <!-- Row 2 Right: 16×16 live hex packet matrix -->
        <div class="matrix-wrap" onpointerleave={() => (hoveredCell = null)} role="presentation">
          {#if hoveredCellTip}
            <div class="float-tip matrix-tip" role="status">{hoveredCellTip}</div>
          {/if}
          <div class="matrix-grid">
            {#each matrixSlots as cell, idx (idx)}
              <span
                role="presentation"
                class="cell"
                class:arrived={cell.kind === 'arrived'}
                class:active={cell.kind === 'arrived' && cell.active}
                class:missed={cell.kind === 'missed'}
                class:stalled={cell.kind === 'stalled'}
                class:hovered={hoveredCell === idx}
                onpointerenter={() => (hoveredCell = idx)}
              >
                {cell.hex}
              </span>
            {/each}
          </div>
        </div>

        <!-- Row 3 Left: WebHID streaming status OR Gamepad API guidance + 10 s round bar -->
        {#if controller && fullReports && hasData && stats.tier !== null}
          <div class="pad-foot">
            <div class="stream-note">
              <span class="verdict-icon" aria-hidden="true">i</span>
              <span>{m.polling_ui_verdict_live_hid({ tier: String(stats.tier) })}</span>
            </div>
          </div>
        {:else if controller && !fullReports}
          <div class="pad-foot">
            <div class="still-note">
              <strong>{m.polling_ui_move_sticks()}</strong>
              <span>{m.polling_ui_move_sticks_body()}</span>
            </div>
            <div class="round-bar">
              <span class="round-label">{m.polling_ui_round()}</span>
              <div class="progress-track">
                <span class="progress-fill" class:done style:inline-size="{progressPct.toFixed(1)}%"
                ></span>
              </div>
              <span class="round-time">{activeSecText} / 10 s</span>
            </div>
          </div>
        {/if}

        <!-- Row 3 Right: Matrix caption matching Row 3 Left -->
        <div class="matrix-foot">
          <div class="stream-note">
            <span
              class="verdict-icon"
              class:warn={lossKnown && matrixCounts.missed > 0}
              aria-hidden="true">i</span
            >
            <span>
              {#if !hasData}
                {m.polling_ui_matrix_title()}
              {:else if lossKnown}
                {m.polling_ui_missed_in_256({
                  missed: String(matrixCounts.missed),
                  total: String(matrixCounts.total)
                })}
              {:else}
                {m.polling_ui_received_in_256({ count: String(matrixCounts.arrived) })}
              {/if}
            </span>
          </div>
        </div>
      </div>
    </article>

    <!-- TOP RIGHT RESULT INSTRUMENT CARD: follows light/dark theme -->
    <article class="card cut result-inst" data-tone={resultStatus.tone}>
      <div class="card-head">
        <div class="head-title">
          <span class="head-icon" aria-hidden="true"><Icon name="gauge" /></span>
          <h2>{m.polling_ui_result_title()}</h2>
        </div>
        <div class="head-actions">
          {#if hasData}
            <button type="button" class="mini-btn" class:done={copied} onclick={copyResults}>
              <Icon name="copy" /><span>{copied ? m.polling_ui_copied() : m.polling_ui_copy()}</span
              >
            </button>
          {/if}
          <span class="ok-pill" data-tone={resultStatus.tone}>
            <span class="ok-dot"></span>
            {resultStatus.label}
          </span>
        </div>
      </div>

      <div class="gauge-well">
        <div class="result-top">
          <span class="mono">
            {#if !hasData}
              —
            {:else if isWebHid}
              {m.polling_ui_webhid_measured()}
            {:else if isEngine}
              {m.polling_ui_engine_measured()}
            {:else}
              {m.polling_ui_api_measured()}
            {/if}
          </span>
        </div>

        <svg class="rate-gauge" viewBox="0 0 320 180" aria-hidden="true">
          <defs>
            <linearGradient id="pb-gauge-grad" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="var(--fill-start)" />
              <stop offset="100%" stop-color="var(--fill-end)" />
            </linearGradient>
            <linearGradient id="pb-gauge-text" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="var(--headline-start)" />
              <stop offset="100%" stop-color="var(--headline-end)" />
            </linearGradient>
          </defs>

          {#each GAUGE_SEGMENTS as seg (seg.hz)}
            {@const isOn = activeTier === seg.hz}
            {@const isLo =
              activeTier !== null
                ? seg.hz < activeTier
                : effectiveHz !== null && seg.hz <= effectiveHz}
            <path d={seg.d} class="g-seg" class:on={isOn} class:lo={isLo} />
            <line
              x1={seg.tx0.toFixed(1)}
              y1={seg.ty0.toFixed(1)}
              x2={seg.tx1.toFixed(1)}
              y2={seg.ty1.toFixed(1)}
              class="g-tick"
              class:on={isOn}
            />
            <text
              x={seg.lx.toFixed(1)}
              y={seg.ly.toFixed(1)}
              text-anchor="middle"
              dominant-baseline="central"
              class="g-lbl"
              class:on={isOn}
              class:lo={isLo}
            >
              {seg.short}
            </text>
          {/each}

          <path d={GAUGE_TRACK_BG} class="g-track-bg" />
          {#if gaugeNeedle}
            {#if gaugeNeedle.fillD}
              <path d={gaugeNeedle.fillD} class="g-track-fill" />
            {/if}
            <circle
              cx={gaugeNeedle.x.toFixed(1)}
              cy={gaugeNeedle.y.toFixed(1)}
              r="7"
              class="g-dot-halo"
            />
            <circle
              cx={gaugeNeedle.x.toFixed(1)}
              cy={gaugeNeedle.y.toFixed(1)}
              r="3.5"
              class="g-dot"
            />
          {/if}

          <text x={GAUGE_CX} y="128" text-anchor="middle" class="g-hero" class:idle={!hasData}>
            <tspan class="g-val"
              >{hasData && stats.hz !== null
                ? stats.tier !== null
                  ? capped
                    ? '≥250'
                    : stats.tier
                  : Math.round(stats.hz)
                : '—'}</tspan
            >
            <tspan class="g-unit" dx="3">Hz</tspan>
          </text>

          <g class="g-pill-group">
            <rect
              x="122"
              y="143"
              width="76"
              height="22"
              rx="2"
              class="g-ms-pill"
              class:on={hasData}
            />
            <text
              x={GAUGE_CX}
              y="154"
              text-anchor="middle"
              dominant-baseline="central"
              class="g-ms-txt"
              class:on={hasData}
            >
              {activeTierMeta
                ? `${activeTierMeta.ms} ms`
                : hasData
                  ? `${formatMs(stats.med)} ms`
                  : '— ms'}
            </text>
          </g>
        </svg>
      </div>

      <dl class="result-metrics">
        <div>
          <dt>{m.polling_ui_measured()}</dt>
          <dd class:dim={!hasData}>{hasData && stats.hz ? `${stats.hz.toFixed(1)} Hz` : '—'}</dd>
        </div>
        <div>
          <dt>{m.polling_ui_jitter()}</dt>
          <dd class:dim={!hasData}>{hasData ? `${formatMs(stats.jitter)} ms` : '—'}</dd>
        </div>
        <div>
          <dt>{m.polling_ui_loss()}</dt>
          <dd
            class:dim={!lossKnown}
            class:ok-val={lossKnown && !anyLossWarning}
            class:warn-val={anyLossWarning}
          >
            {lossKnown ? formatLoss(stats.loss) : '—'}
          </dd>
        </div>
        <div>
          <dt>{m.timing_longest()}</dt>
          <dd class:dim={!hasData} class:warn-val={spikeWarn}>
            {hasData ? `${formatMs(stats.max)} ms` : '—'}
          </dd>
        </div>
      </dl>

      {#if !fullReports || !hasData || anyLossWarning || hasStalls || timestampFrozen || !controller}
        <div class="result-foot">
          <div class="verdict-line">
            <span
              class="verdict-icon"
              class:warn={anyLossWarning || hasStalls || timestampFrozen}
              aria-hidden="true">i</span
            >
            <span>{verdictText}</span>
          </div>
          {#if anyLossWarning && hasStalls}
            <div class="verdict-line">
              <span class="verdict-icon warn" aria-hidden="true">i</span>
              <span>
                {m.polling_ui_verdict_stalls({
                  pauses: String(stats.pauses),
                  ms: formatMs(stats.maxPause)
                })}
              </span>
            </div>
          {/if}
          {#if controller && !fullReports}
            {#if hid}
              <button
                type="button"
                class="cta-btn"
                onclick={() => void chooseWebHid({ webhid, screen, controllers }, controller.info)}
              >
                <Icon name="hid" /><span>{m.polling_switch_webhid()}</span>
              </button>
            {:else}
              <p class="foot-note">{m.polling_no_webhid()}</p>
            {/if}
          {:else if !controller && hid}
            <button type="button" class="cta-btn" onclick={() => void pickInWebHid({ webhid })}>
              <Icon name="plus" /><span>{m.polling_webhid_cta()}</span>
            </button>
          {/if}
        </div>
      {/if}
    </article>
  </div>

  <!-- BOTTOM ROW: Full-width Interval Distribution Histogram -->
  <article class="card cut dist-card">
    <div class="card-head">
      <div class="head-title">
        <span class="head-icon" aria-hidden="true"><Icon name="bars" /></span>
        <h2>{m.polling_ui_dist_title()}</h2>
        <a
          class="help-q"
          href={href(POLLING_TIMING)}
          target="_blank"
          rel="noopener"
          onclick={intoHelp}
          aria-label={m.help_polling_rate_timing()}
          title={m.help_polling_rate_timing()}
        >
          <Icon name="help" />
        </a>
      </div>
      <span class="count-pill">
        {m.polling_ui_intervals_count({ count: formatCompactCount(stats.n) })}
      </span>
    </div>

    <div class="hist-chart">
      <div class="hist-callouts">
        {#if histMarkers.length === 0}
          <div class="callout-idle">
            <span>{m.polling_ui_stat_min()} <strong>— ms</strong></span>
            <span>{m.polling_ui_stat_median()} <strong>— ms</strong></span>
            <span>{m.polling_ui_stat_p99()} <strong>— ms</strong></span>
          </div>
        {:else}
          {#each histMarkers as marker (marker.key)}
            <div
              class="q-mark"
              class:edge-l={marker.edge === 'l'}
              class:edge-r={marker.edge === 'r'}
              style:inset-inline-start="{marker.left.toFixed(1)}%"
            >
              <span>{marker.label}</span>
              <strong>{marker.value}</strong>
            </div>
          {/each}
        {/if}
      </div>

      <div class="hist-plot" onpointerleave={() => (hoveredBar = null)} role="presentation">
        {#if hoveredBarTip}
          <div
            class="float-tip bar-tip"
            style:inset-inline-start="{hoveredBarTip.left.toFixed(1)}%"
            role="status"
          >
            {hoveredBarTip.text}
          </div>
        {/if}
        <svg class="hist-svg" viewBox={histViewBox} preserveAspectRatio="none">
          {#each histBars as bar (bar.i)}
            {#if bar.height > 0}
              <rect
                role="presentation"
                x={bar.i * 10 + 1}
                y={(100 - bar.height).toFixed(1)}
                width="8"
                height={bar.height.toFixed(1)}
                class="h-rect"
                class:late={bar.late}
                class:hovered={hoveredBar === bar.i}
                onpointerenter={() => (hoveredBar = bar.i)}
              />
            {/if}
          {/each}
        </svg>
        {#if tierMarkerLeft !== null && tierMarkerLeft >= 0 && tierMarkerLeft <= 100}
          <span class="std-line" style:inset-inline-start="{tierMarkerLeft.toFixed(1)}%"></span>
        {/if}
      </div>

      <div class="hist-ticks">
        {#each visibleTicks as tick (tick.ms)}
          <div
            class="tick"
            class:on={tick.active}
            style:inset-inline-start="{tick.left.toFixed(1)}%"
          >
            <span class="t-ms">{tick.label} ms</span>
            <span class="t-hz">{tick.hz} Hz</span>
          </div>
        {/each}
      </div>
    </div>

    <div class="dist-legend">
      <div class="leg-group">
        <span><i class="sq arrived"></i>{m.polling_ui_leg_ontime()}</span>
        <span><i class="sq missed"></i>{m.polling_ui_leg_late()}</span>
        <span><i class="sq-line"></i>{m.polling_ui_leg_tier()}</span>
      </div>
    </div>
  </article>
</section>

<style>
  @layer components {
    .tool-wb {
      display: grid;
      gap: 14px;
      inline-size: 100%;
      max-inline-size: 84rem;
      margin-inline: auto;
      padding-block: 6px 4px;
      padding-inline: 20px;
    }

    .banner {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 6px 16px;
    }

    h1 {
      margin: 0;
      font-size: clamp(22px, 2.3vw, 28px);
      font-weight: 700;
      line-height: 1.15;
      letter-spacing: -0.02em;
      color: var(--text);
    }

    .top-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.65fr) minmax(0, 1fr);
      gap: 14px;
      align-items: stretch;
    }

    @media (max-width: 64em) {
      .top-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .card {
      --c: 12px;
      --notch-extra: 0.75px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--extra);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 18px;
      min-inline-size: 0;
    }

    .card-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
    }

    .head-title {
      display: flex;
      align-items: center;
      gap: 8px;
      min-inline-size: 0;
    }

    .head-icon {
      display: grid;
      place-items: center;
      inline-size: 24px;
      block-size: 24px;
      border: 1px solid var(--border-subtle);
      background: var(--extra-soft);
      color: var(--extra-text);
      flex: none;
    }

    .head-icon :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
    }

    .help-q {
      display: inline-grid;
      place-items: center;
      inline-size: 22px;
      block-size: 22px;
      color: var(--text-muted);
      text-decoration: none;
      flex: none;
    }

    .help-q:hover {
      color: var(--accent-text);
    }

    .help-q :global(.icon) {
      inline-size: 13px;
      block-size: 13px;
    }

    h2 {
      margin: 0;
      font-size: 14.5px;
      font-weight: 700;
      color: var(--text);
    }

    .count-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 3px 9px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 600;
      white-space: nowrap;
    }

    .sub-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
      min-block-size: 46px;
      padding-block: 6px;
      padding-inline: 14px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
      min-inline-size: 0;
    }

    .sub-left {
      display: flex;
      flex: 1 1 auto;
      align-items: center;
      min-inline-size: 0;
    }

    .sub-right {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .sub-right :global(.source > button:not([aria-pressed='true'])) {
      border-color: transparent;
      background: none;
    }

    .single-tab {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-block-size: 32px;
      min-inline-size: 0;
      padding-inline: 10px;
      border-block: 2px solid transparent;
      border-block-start-color: var(--accent);
      background: linear-gradient(var(--accent-soft), transparent);
      color: var(--text);
      font-weight: 700;
    }

    .single-place {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 18px;
      block-size: 18px;
      border: 1px solid var(--border);
      font-size: 11px;
      font-weight: 700;
    }

    .single-name {
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .single-mark {
      display: inline-flex;
      flex: none;
      color: var(--extra-text);
    }

    .single-mark :global(.icon) {
      inline-size: 14px;
      block-size: 14px;
    }

    .single-lamp {
      flex: none;
      inline-size: 7px;
      block-size: 7px;
      background: var(--border-subtle);
      transform: rotate(45deg);
    }

    .single-lamp.on {
      background: var(--accent);
      box-shadow: 0 0 6px var(--accent);
    }

    .waiting-pill {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      font-size: 12px;
    }

    .wait-status {
      font-family: var(--font-mono);
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--accent-text);
    }

    .wait-hint {
      color: var(--text-muted);
    }

    .lamp {
      flex: none;
      inline-size: 8px;
      block-size: 8px;
      background: var(--accent);
      box-shadow: 0 0 6px var(--accent-glow);
    }

    @media (prefers-reduced-motion: no-preference) {
      .waiting-pill .lamp {
        animation: listen 1.2s step-end infinite;
      }
    }

    @keyframes listen {
      50% {
        opacity: 0.3;
      }
    }

    .reset-btn {
      --cut-control: 0px;
      min-block-size: 32px;
      padding-inline: 10px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text);
      font-size: 12.5px;
      font-weight: 600;
    }

    .reset-btn:hover:not(:disabled) {
      background: var(--accent-soft);
      border-color: var(--accent);
    }

    .reset-btn.highlight {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    .reset-btn:disabled {
      opacity: 0.45;
    }

    .head-actions {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .mini-btn {
      --cut-control: 0px;
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-block-size: 24px;
      padding-inline: 8px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
    }

    .mini-btn:hover {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    .mini-btn.done {
      border-color: var(--good);
      background: color-mix(in oklab, var(--good) 12%, var(--surface));
      color: var(--good);
    }

    .mini-btn :global(.icon) {
      inline-size: 12px;
      block-size: 12px;
    }

    .live-dot {
      position: relative;
      inline-size: 7px;
      block-size: 7px;
      border-radius: 50%;
      background: var(--border);
      flex: none;
    }

    .live-dot.on {
      background: var(--accent);
    }

    .live-dot.on::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: 50%;
      background: var(--accent);
      opacity: 0;
      animation: live-ping 1.6s ease-out infinite;
    }

    @keyframes live-ping {
      0% {
        transform: scale(1);
        opacity: 0.55;
      }
      70% {
        transform: scale(2.6);
        opacity: 0;
      }
      100% {
        transform: scale(2.6);
        opacity: 0;
      }
    }

    .pad-hud {
      position: absolute;
      inset-block-start: 8px;
      inset-inline: 10px;
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      justify-content: space-between;
      gap: 4px 8px;
      pointer-events: none;
      z-index: 1;
    }

    .live-chip,
    .reports-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-inline-size: 100%;
      padding: 2px 7px;
      border: 1px solid var(--border-subtle);
      background: color-mix(in oklab, var(--surface) 88%, transparent);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 10.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .live-chip.streaming {
      border-color: color-mix(in oklab, var(--accent) 42%, var(--border-subtle));
      color: var(--text);
    }

    .reports-chip {
      display: inline-grid;
      grid-template-columns: auto auto;
      align-items: baseline;
      gap: 1px 10px;
      line-height: 1.3;
      padding-block: 3px;
    }

    .rc-num {
      text-align: end;
    }

    .warn-text {
      color: var(--warn);
    }

    .stream-track {
      position: absolute;
      inset-block-end: 0;
      inset-inline: 0;
      block-size: 2.5px;
      overflow: hidden;
      background: transparent;
      pointer-events: none;
    }

    .stream-pulse {
      display: block;
      inline-size: 38%;
      block-size: 100%;
      background: linear-gradient(90deg, transparent, var(--accent), var(--extra), transparent);
      opacity: 0;
      transform: translateX(-100%);
    }

    .stream-track.streaming .stream-pulse {
      opacity: 0.9;
      animation: stream-sweep 1.25s linear infinite;
    }

    @keyframes stream-sweep {
      from {
        transform: translateX(-100%);
      }
      to {
        transform: translateX(270%);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .live-dot.on::after,
      .stream-track.streaming .stream-pulse {
        animation: none;
      }
      .stream-track.streaming .stream-pulse {
        inline-size: 100%;
        transform: none;
        opacity: 0.35;
      }
    }

    .float-tip {
      position: absolute;
      z-index: 6;
      padding: 4px 8px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      box-shadow: 0 4px 12px var(--shadow);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
      white-space: nowrap;
      pointer-events: none;
      font-variant-numeric: tabular-nums;
    }

    .matrix-tip {
      inset-block-start: -8px;
      inset-inline-start: 50%;
      transform: translate(-50%, -100%);
    }

    .bar-tip {
      inset-block-start: 4px;
      transform: translateX(-50%);
    }

    /* Aligned 2-col x 3-row grid inside top-left card so pad & 16x16 matrix match heights */
    .split-body {
      display: grid;
      flex: 1;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      grid-template-rows: auto auto auto;
      gap: 10px 24px;
      align-items: stretch;
      align-content: space-between;
    }

    .pad-head {
      grid-column: 1;
      grid-row: 1;
      min-block-size: 32px;
    }

    .matrix-head {
      grid-column: 2;
      grid-row: 1;
      min-block-size: 32px;
      align-self: center;
    }

    .pad-grid-bg {
      grid-column: 1;
      grid-row: 2;
    }

    .matrix-wrap {
      position: relative;
      grid-column: 2;
      grid-row: 2;
      display: flex;
      flex-direction: column;
    }

    .pad-foot {
      grid-column: 1;
      grid-row: 3;
      display: grid;
      align-content: start;
      gap: 8px;
      min-inline-size: 0;
    }

    .stream-note {
      display: flex;
      align-items: center;
      gap: 7px;
      font-size: 12px;
      color: var(--text-muted);
    }

    .matrix-foot {
      grid-column: 2;
      grid-row: 3;
      align-self: start;
    }

    @media (max-width: 48em) {
      .split-body {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto;
        gap: 10px;
      }

      .pad-head,
      .matrix-head,
      .pad-grid-bg,
      .matrix-wrap,
      .pad-foot,
      .matrix-foot {
        grid-column: 1;
        grid-row: auto;
      }

      .matrix-head {
        padding-block-start: 12px;
        border-block-start: 1px solid var(--border-faint);
      }
    }

    .pane-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 4px 10px;
      font-size: 12px;
      min-inline-size: 0;
    }

    .pane-title {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
      color: var(--text);
    }

    .hid-badge {
      padding: 1px 6px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 10.5px;
      font-weight: 600;
    }

    .hid-badge.ok {
      border-color: var(--good);
      background: color-mix(in oklab, var(--good) 12%, transparent);
      color: var(--good);
    }

    .pane-sub {
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .pad-grid-bg {
      position: relative;
      display: grid;
      place-items: center;
      flex: 1;
      padding: 18px 20px;
      border: 1px solid var(--border-subtle);
      background-color: var(--surface-raised);
      background-image:
        linear-gradient(
          to right,
          color-mix(in oklab, var(--border) 25%, transparent) 1px,
          transparent 1px
        ),
        linear-gradient(
          to bottom,
          color-mix(in oklab, var(--border) 25%, transparent) 1px,
          transparent 1px
        );
      background-size: 18px 18px;
      user-select: none;
    }

    .pad-wrap {
      position: relative;
      container-type: inline-size;
      inline-size: min(100%, 275px);
    }

    .still-note {
      display: grid;
      gap: 2px;
      font-size: 12px;
    }

    .still-note strong {
      color: var(--text);
    }

    .still-note span {
      color: var(--text-muted);
      font-size: 11.5px;
    }

    .round-bar {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }

    .progress-track {
      block-size: 6px;
      background: var(--surface-raised);
      border: 1px solid var(--border-subtle);
      overflow: hidden;
    }

    .progress-fill {
      display: block;
      inline-size: 0%;
      block-size: 100%;
      background: var(--extra);
      transition: inline-size 110ms linear;
    }

    .progress-fill.done {
      background: var(--good);
    }

    /* 16x16 live hex packet stream matrix */
    .matrix-grid {
      display: grid;
      grid-template-columns: repeat(16, minmax(0, 1fr));
      gap: 2px;
      padding: 6px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      direction: ltr;
      user-select: none;
    }

    .cell {
      display: grid;
      place-items: center;
      aspect-ratio: 1;
      border-radius: 2px;
      border: 1px solid transparent;
      font-family: var(--font-mono);
      font-size: clamp(7.5px, 0.62vw, 9.5px);
      font-weight: 700;
      letter-spacing: -0.04em;
      line-height: 1;
      font-variant-numeric: tabular-nums;
      background: color-mix(in oklab, var(--border) 14%, var(--surface));
      color: color-mix(in oklab, var(--text-muted) 45%, transparent);
    }

    .cell.arrived {
      background: color-mix(in oklab, var(--extra) 11%, var(--surface));
      border-color: color-mix(in oklab, var(--extra) 24%, transparent);
      color: var(--extra-text);
    }

    .cell.arrived.active {
      background: color-mix(in oklab, var(--accent-fill) 26%, var(--surface));
      border-color: color-mix(in oklab, var(--accent) 55%, transparent);
      color: var(--accent-text);
    }

    .cell.missed {
      background: color-mix(in oklab, var(--warn) 18%, var(--surface));
      border-color: color-mix(in oklab, var(--warn) 55%, transparent);
      color: var(--warn);
    }

    .cell.hovered {
      border-color: var(--text);
      outline: 1px solid var(--text);
      position: relative;
      z-index: 2;
    }

    .bit {
      display: inline-grid;
      place-items: center;
      min-inline-size: 18px;
      block-size: 14px;
      padding-inline: 2px;
      border-radius: 2px;
      border: 1px solid transparent;
      font-family: var(--font-mono);
      font-style: normal;
      font-size: 8.5px;
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1;
    }

    .bit.arrived {
      background: color-mix(in oklab, var(--extra) 11%, var(--surface));
      border-color: color-mix(in oklab, var(--extra) 30%, transparent);
      color: var(--extra-text);
    }

    .bit.active {
      background: color-mix(in oklab, var(--accent-fill) 26%, var(--surface));
      border-color: color-mix(in oklab, var(--accent) 55%, transparent);
      color: var(--accent-text);
    }

    .bit.missed {
      background: color-mix(in oklab, var(--warn) 18%, var(--surface));
      border-color: color-mix(in oklab, var(--warn) 55%, transparent);
      color: var(--warn);
    }

    .bit.stalled {
      background: color-mix(in oklab, var(--border) 14%, var(--surface));
      border-color: var(--border-subtle);
      color: var(--text-muted);
    }

    .matrix-legend,
    .dist-legend {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px 12px;
      font-size: 11px;
      color: var(--text-muted);
    }

    .leg-group {
      display: flex;
      flex-wrap: wrap;
      gap: 8px 12px;
    }

    .leg-group span {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .sq {
      display: inline-block;
      inline-size: 8px;
      block-size: 8px;
      border-radius: 2px;
    }

    .sq.arrived {
      background: var(--extra);
    }

    .sq.missed {
      background: var(--warn);
    }

    .sq-line {
      display: inline-block;
      inline-size: 0;
      block-size: 10px;
      border-inline-start: 1.5px dashed var(--text-muted);
    }

    /* Theme-following Test Result Instrument */
    .result-inst {
      container-type: inline-size;
      --cut-fill: color-mix(in oklab, var(--surface) 88%, var(--extra-soft));
      --cut-line: color-mix(in oklab, var(--extra-line) 55%, var(--border-subtle));
      --cut-notch: var(--accent);
      justify-content: flex-start;
      gap: 14px;
      color: var(--text);
    }

    .result-inst[data-tone='warn'] {
      --cut-notch: var(--warn);
    }

    .result-inst[data-tone='live'] {
      --cut-notch: var(--extra);
    }

    .result-inst .head-icon {
      border-color: color-mix(in oklab, var(--accent) 42%, var(--border-subtle));
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    .ok-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 9px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 600;
    }

    .ok-pill[data-tone='ok'] {
      border-color: color-mix(in oklab, var(--good) 45%, transparent);
      background: color-mix(in oklab, var(--good) 12%, var(--surface));
      color: var(--good);
    }

    .ok-pill[data-tone='live'] {
      border-color: color-mix(in oklab, var(--accent) 50%, transparent);
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    .ok-pill[data-tone='warn'] {
      border-color: color-mix(in oklab, var(--warn) 50%, transparent);
      background: color-mix(in oklab, var(--warn) 14%, var(--surface));
      color: var(--warn);
    }

    .ok-dot {
      inline-size: 6px;
      block-size: 6px;
      border-radius: 50%;
      background: currentColor;
    }

    .gauge-well {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      padding: 12px 14px 12px;
      border: 1px solid var(--border-faint);
      background: radial-gradient(
        circle at 50% 76%,
        color-mix(in oklab, var(--accent) 8%, var(--surface)) 0%,
        color-mix(in oklab, var(--surface) 74%, var(--surface-raised)) 74%
      );
    }

    .result-top {
      inline-size: 100%;
      display: flex;
      justify-content: flex-end;
      align-items: center;
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .rate-gauge {
      display: block;
      margin-block: auto;
      inline-size: min(100%, 350px);
      block-size: auto;
      overflow: visible;
      user-select: none;
    }

    .g-seg {
      fill: var(--surface-raised);
      stroke: var(--border-subtle);
      stroke-width: 1;
      transition:
        fill 160ms ease,
        stroke 160ms ease;
    }

    .g-seg.lo {
      fill: color-mix(in oklab, var(--extra) 22%, var(--surface));
      stroke: color-mix(in oklab, var(--extra) 46%, var(--border-subtle));
    }

    .g-seg.on {
      fill: url(#pb-gauge-grad);
      stroke: var(--accent);
      filter: drop-shadow(0 0 6px var(--accent-glow));
    }

    .g-tick {
      stroke: var(--border-subtle);
      stroke-width: 1.2;
      stroke-linecap: round;
    }

    .g-tick.on {
      stroke: var(--accent);
      stroke-width: 2;
    }

    .g-lbl {
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 500;
      fill: var(--text-muted);
    }

    .g-lbl.lo {
      fill: color-mix(in oklab, var(--text) 70%, var(--text-muted));
    }

    .g-lbl.on {
      fill: var(--text);
      font-weight: 700;
    }

    .g-track-bg {
      fill: none;
      stroke: var(--border-faint);
      stroke-width: 2.5;
      stroke-linecap: round;
    }

    .g-track-fill {
      fill: none;
      stroke: url(#pb-gauge-grad);
      stroke-width: 2.8;
      stroke-linecap: round;
    }

    .g-dot-halo {
      fill: var(--accent);
      opacity: 0.24;
    }

    .g-dot {
      fill: var(--accent);
      stroke: var(--surface);
      stroke-width: 1.5;
    }

    .g-hero {
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }

    .g-val {
      font-size: 40px;
      font-weight: 700;
      fill: url(#pb-gauge-text);
      letter-spacing: -0.02em;
    }

    .g-hero.idle .g-val {
      fill: var(--text-muted);
    }

    .g-unit {
      font-size: 15px;
      font-weight: 600;
      fill: var(--text-muted);
    }

    .g-ms-pill {
      fill: var(--surface-raised);
      stroke: var(--border-subtle);
      stroke-width: 1;
    }

    .g-ms-pill.on {
      fill: color-mix(in oklab, var(--extra) 10%, var(--surface));
      stroke: color-mix(in oklab, var(--extra) 32%, var(--border-subtle));
    }

    .g-ms-txt {
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 600;
      fill: var(--text-muted);
    }

    .g-ms-txt.on {
      fill: var(--extra-text);
    }

    .result-metrics {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      margin: 0;
    }

    .result-metrics > div {
      padding: 12px 14px;
      border: 1px solid var(--border-faint);
      background: var(--surface-raised);
      min-inline-size: 0;
    }

    .result-metrics dt {
      font-size: 12px;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .result-metrics dd {
      margin: 5px 0 0;
      font-family: var(--font-mono);
      font-size: 21px;
      font-weight: 700;
      line-height: 1.15;
      color: var(--text);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .result-metrics dd.dim {
      color: var(--text-muted);
    }

    .result-metrics dd.ok-val {
      color: var(--good);
    }

    .result-metrics dd.warn-val {
      color: var(--warn);
    }

    .result-foot {
      display: grid;
      gap: 8px;
    }

    .foot-note {
      margin: 0;
      font-size: 12px;
      line-height: 1.45;
      color: var(--text-muted);
    }

    .cta-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 7px;
      min-block-size: 36px;
      padding-inline: 14px;
      border: 1px solid var(--accent);
      background: linear-gradient(135deg, var(--fill-start), var(--fill-end));
      color: var(--on-accent);
      font-weight: 650;
      font-size: 13px;
    }

    .cta-btn:hover {
      filter: brightness(1.05);
    }

    .cta-btn :global(.icon) {
      inline-size: 15px;
      block-size: 15px;
    }

    .verdict-line {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 12px;
      color: var(--text-muted);
    }

    .verdict-icon {
      display: grid;
      place-items: center;
      inline-size: 16px;
      block-size: 16px;
      border: 1px solid var(--accent);
      border-radius: 50%;
      color: var(--accent-text);
      font-family: var(--font-mono);
      font-size: 10px;
      font-weight: 700;
      flex: none;
    }

    .verdict-icon.warn {
      border-color: var(--warn);
      color: var(--warn);
    }

    /* Bottom left: Dynamic log-scale interval distribution */
    .hist-chart {
      display: grid;
      gap: 4px;
      direction: ltr;
    }

    .hist-callouts {
      position: relative;
      min-block-size: 36px;
      font-family: var(--font-mono);
      font-size: 11px;
    }

    .callout-idle {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding-inline: 4px;
      color: var(--text-muted);
    }

    .callout-idle strong {
      display: block;
      color: var(--text);
    }

    .q-mark {
      position: absolute;
      inset-block-start: 0;
      transform: translateX(-50%);
      display: grid;
      justify-items: center;
      gap: 1px;
      white-space: nowrap;
      line-height: 1.2;
      font-variant-numeric: tabular-nums;
    }

    .q-mark.edge-l {
      transform: translateX(0);
      justify-items: start;
    }

    .q-mark.edge-r {
      transform: translateX(-100%);
      justify-items: end;
    }

    .q-mark span {
      color: var(--text-muted);
      font-size: 10.5px;
    }

    .q-mark strong {
      color: var(--text);
      font-size: 11.5px;
    }

    .hist-plot {
      position: relative;
      block-size: 116px;
      border-block-end: 1px solid var(--border-subtle);
    }

    .hist-svg {
      display: block;
      inline-size: 100%;
      block-size: 100%;
    }

    .h-rect {
      fill: var(--extra);
      opacity: 0.78;
      cursor: crosshair;
    }

    .h-rect.late {
      fill: var(--warn);
      opacity: 0.9;
    }

    .h-rect.hovered {
      opacity: 1;
      stroke: var(--text);
      stroke-width: 1;
    }

    .std-line {
      position: absolute;
      inset-block: 0;
      inline-size: 0;
      border-inline-start: 1.5px dashed var(--text-muted);
      pointer-events: none;
    }

    .hist-ticks {
      position: relative;
      block-size: 30px;
      font-family: var(--font-mono);
      font-size: 10.5px;
    }

    .tick {
      position: absolute;
      inset-block-start: 2px;
      transform: translateX(-50%);
      display: grid;
      justify-items: center;
      gap: 1px;
      white-space: nowrap;
    }

    .tick.on .t-ms,
    .tick.on .t-hz {
      color: var(--text);
      font-weight: 700;
    }

    .t-ms {
      color: var(--text);
      font-weight: 600;
    }

    .t-hz {
      color: var(--text-muted);
    }

    .mono {
      font-family: var(--font-mono);
    }
  }
</style>
