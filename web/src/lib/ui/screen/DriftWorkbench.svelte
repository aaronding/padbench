<!--
  Live workbench for /stick-drift-test:
  - Shared top banner + controller sub-bar matching / and /polling-rate-test (ControllerTabs or
    single-pad label, SourceSwitch, Reset).
  - Left 50% card: Copy summary + centering status in header; dual zoomed center reticles (0..0.25
    radius) flanking the bottom-aligned live controller drawing (real LivePad when connected,
    XboxSeriesPreview in standby) with legend footer; and a unified Dead Zone panel directly below
    combining Recommended dead zone, Apply recommended & game presets, the interactive draggable
    0..0.30 Offset per release histogram, and live false-move verdict counts.
  - Right 50% (2×2 grid of 4 cards, matching /):
    1–2. Left stick & Right stick result cards (Drift, Direction, Rest jitter, raw → post-dead-zone
         coordinates, a fixed-height smart viewport that auto-swaps between a 5× center scatter
         microscope at rest and a ±1.0 Live X/Y sine wave while rotating with Auto/Zoom/Wave pins,
         and a compact 1-line diagnosis strip with a ? tooltip).
    3.   Each release: last-40 per-release bar history with hover tooltips.
    4.   Snapback: opposite spring-rebound overshoot meters and verdict.
-->
<script lang="ts">
  import { onMount, untrack } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { STICKS_DRIFT } from '$lib/help/entries';
  import { normalizeAxis } from '$lib/input/contract';
  import { getControllers } from '$lib/input/controllers.svelte';
  import { webUsb } from '$lib/input/hid/webusb-types';
  import {
    DEFAULT_DEADZONE_PCT,
    DRIFT_BAR_SCALE,
    DRIFT_HISTORY_SLOTS,
    DRIFT_RETICLE_SCALE,
    DRIFT_THRESHOLD,
    MAX_DEADZONE_PCT,
    applyRadialDeadZone,
    barPercent,
    bucketReleases,
    combineReleases,
    countFalseMoves,
    directionOf,
    formatDriftSummary,
    projectReticle,
    readReleaseHistory,
    recommendedDeadZonePct,
    type DirectionKey
  } from '$lib/model/drift';
  import {
    COMPASS_DIRS,
    SNAPBACK_HIGH,
    SNAPBACK_WARN,
    StickDiagnostics,
    sectorArcPath,
    type PairedRelease,
    type SectorStats,
    type StickDiagnosis
  } from '$lib/model/drift-diagnostics';
  import { driftHigh, type Rest } from '$lib/model/rest';
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale, localizeHref } from '$lib/paraglide/runtime';
  import Icon from '../Icon.svelte';
  import { getLaterAccess } from '../later-context';
  import { nameOf, tabNames } from '../names';
  import PadFrame from '../pad/PadFrame.svelte';
  import XboxSeriesPreview from '../pad/XboxSeriesPreview.svelte';
  import { hasWebHid } from '../pad-source';
  import { getPadWrites } from '../pad-writes.svelte';
  import UsbReach from '../UsbReach.svelte';
  import { usbReach } from '../usb-reach';
  import ControllerTabs from './ControllerTabs.svelte';
  import { getScreen } from './screen-state.svelte';
  import SourceSwitch from './SourceSwitch.svelte';
  import { intoHelp } from './window';

  type Side = 'left' | 'right';

  interface StickView {
    present: boolean;
    approximate: boolean;
    x: number;
    y: number;
    offset: number;
    moved: boolean;
    drift: number | undefined;
    wander: number | undefined;
    radius: number | undefined;
    high: boolean;
    releaseCount: number;
    recommendedPct: number | undefined;
    direction: DirectionKey;
    releases: readonly Rest[];
    sectors: readonly SectorStats[];
    testedDirs: number;
    maxSnapback: number;
    latestSnapback: number;
    diagnosis: StickDiagnosis;
    paired: readonly PairedRelease[];
  }

  interface WaveView {
    xPath: string;
    yPath: string;
    peakToPeak: number;
  }

  const EMPTY_SECTORS: readonly SectorStats[] = COMPASS_DIRS.map((dir) => ({
    dir,
    count: 0,
    maxOffset: 0,
    lastOffset: 0,
    maxSnapback: 0
  }));

  const EMPTY_DIAG: StickDiagnosis = {
    kind: 'need_more',
    testedDirs: 0,
    totalDirs: 8,
    releases: 0,
    maxSnapback: 0
  };

  const EMPTY_STICK: StickView = {
    present: false,
    approximate: false,
    x: 0,
    y: 0,
    offset: 0,
    moved: false,
    drift: undefined,
    wander: undefined,
    radius: undefined,
    high: false,
    releaseCount: 0,
    recommendedPct: undefined,
    direction: 'centered',
    releases: [],
    sectors: EMPTY_SECTORS,
    testedDirs: 0,
    maxSnapback: 0,
    latestSnapback: 0,
    diagnosis: EMPTY_DIAG,
    paired: []
  };

  const EMPTY_WAVE: WaveView = { xPath: '', yPath: '', peakToPeak: 0 };

  const SECTOR_ARCS = COMPASS_DIRS.map((dir, i) => ({
    dir,
    d: sectorArcPath(i, 100, 100, 93, 6)
  }));

  const GAME_PRESETS = [
    { id: 'apex', label: () => 'Apex', dz: 3 },
    { id: 'cod', label: () => 'CoD', dz: 5 },
    { id: 'fortnite', label: () => 'Fortnite', dz: 8 },
    { id: 'default', label: m.drift_preset_default, dz: 10 }
  ] as const;

  const SNAPBACK_SCALE = 0.5;
  const SNAPBACK_TICKS = [
    { label: '0%', pos: 0, edge: 'start' as const },
    { label: '15%', pos: barPercent(SNAPBACK_WARN, SNAPBACK_SCALE), edge: 'mid' as const },
    { label: '25%', pos: barPercent(SNAPBACK_HIGH, SNAPBACK_SCALE), edge: 'mid' as const },
    { label: '50%', pos: 100, edge: 'end' as const }
  ] as const;

  const controllers = getControllers();
  const screen = getScreen();
  const writes = getPadWrites();
  const later = getLaterAccess();

  const devices = $derived(screen.shownOf(controllers));
  const controller = $derived(devices.find((c) => c.info.id === screen.chosen) ?? devices[0]);
  const parts = $derived(later.parts());

  let hid = $state(false);
  onMount(() => {
    hid = hasWebHid();
  });

  // Load real controller drawings once a pad connects.
  $effect(() => {
    if (controller) void later.load();
  });

  const drawn = $derived(controller ? screen.drawn(controller.info) : undefined);
  const decoded = $derived(
    controller !== undefined &&
      (controller.info.buttons.length > 0 || controller.info.axes.length > 0)
  );
  const canSwitchSource = $derived(
    controller !== undefined &&
      controller.info.source !== 'engine' &&
      controller.info.recording === undefined &&
      (controller.info.source === 'webhid' ||
        (hid &&
          (controllers.linkOf(controller) !== undefined || controller.info.source === 'gamepad')))
  );

  // Interactive per-stick dead-zone values (%).
  let leftDz = $state(DEFAULT_DEADZONE_PCT);
  let rightDz = $state(DEFAULT_DEADZONE_PCT);

  // Live snapshot for both sticks, refreshed on animation frames while a controller is connected.
  let leftStick = $state<StickView>(EMPTY_STICK);
  let rightStick = $state<StickView>(EMPTY_STICK);

  type ViewMode = 'auto' | 'zoom' | 'wave';
  const WAVE_HOLD_MS = 1800;

  // Per-stick smart viewport mode: 'auto' shows 5× center zoom at rest and switches to ±1.0 Live
  // X/Y sine wave while rotating (+ WAVE_HOLD_MS hold after release), or can be pinned manually.
  let leftViewMode = $state<ViewMode>('auto');
  let rightViewMode = $state<ViewMode>('auto');
  let leftWaveActive = $state(false);
  let rightWaveActive = $state(false);
  let leftWave = $state<WaveView>(EMPTY_WAVE);
  let rightWave = $state<WaveView>(EMPTY_WAVE);

  let diagResetEpoch = $state(0);

  // Hover state for per-release history bar tooltip.
  let hoveredBar = $state<{ side: Side; index: number } | null>(null);
  let copied = $state(false);
  let copyTimer: ReturnType<typeof setTimeout> | undefined;

  const SCALE_TICKS = ['0', '0.05', '0.10', '0.15', '0.20', '0.25', '0.30'] as const;
  const HISTORY_INDICES = Array.from({ length: DRIFT_HISTORY_SLOTS }, (_, i) => i);
  const RETICLE_CENTER = 100;
  const RETICLE_RADIUS = 84;
  const THRESHOLD_R = (DRIFT_THRESHOLD / DRIFT_RETICLE_SCALE) * RETICLE_RADIUS;
  const THRESHOLD_PCT = barPercent(DRIFT_THRESHOLD, DRIFT_BAR_SCALE);

  const percent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 1,
    signDisplay: 'negative'
  });
  const wholePercent = new Intl.NumberFormat(getLocale(), {
    style: 'percent',
    maximumFractionDigits: 0
  });
  const integer = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 0 });
  const decimal = new Intl.NumberFormat(getLocale(), {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3
  });
  const signedDecimal = new Intl.NumberFormat(getLocale(), {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
    signDisplay: 'exceptZero'
  });

  const DIR_LABELS: Record<DirectionKey, () => string> = {
    centered: m.drift_ui_centered,
    n: m.drift_ui_dir_n,
    ne: m.drift_ui_dir_ne,
    e: m.drift_ui_dir_e,
    se: m.drift_ui_dir_se,
    s: m.drift_ui_dir_s,
    sw: m.drift_ui_dir_sw,
    w: m.drift_ui_dir_w,
    nw: m.drift_ui_dir_nw
  };

  function hasStick(side: Side): boolean {
    if (!controller) return false;
    return (
      controller.info.axes.some((a) => a.id === `${side}x`) &&
      controller.info.axes.some((a) => a.id === `${side}y`)
    );
  }

  function isAssumed(side: Side): boolean {
    if (!controller) return false;
    return controller.info.axes.some(
      (a) => a.assumed === true && (a.id === `${side}x` || a.id === `${side}y`)
    );
  }

  const hasAnyStick = $derived(hasStick('left') || hasStick('right'));

  const reach = $derived(
    controller ? usbReach(writes.setup(controller.info.id), webUsb() !== undefined) : undefined
  );

  const estimateNote = $derived.by(() => {
    if (!controller) return undefined;
    const anyApprox =
      (hasStick('left') && isAssumed('left')) || (hasStick('right') && isAssumed('right'));
    if (!anyApprox) return undefined;
    if (controller.info.recording !== undefined) return m.sticks_estimate_recording();
    if (controller.info.source === 'gamepad') return m.sticks_estimate_browser();
    if (reach === 'allow') return m.sticks_estimate_usb_allow();
    if (reach === 'again') return m.sticks_estimate_usb_failed();
    return m.sticks_estimate_unread();
  });

  // Live animation loop + high-rate WebHID/engine report tap for diagnostics, snapback & waveform.
  $effect(() => {
    const pad = controller;
    void diagResetEpoch;
    if (!pad) {
      leftStick = EMPTY_STICK;
      rightStick = EMPTY_STICK;
      leftWave = EMPTY_WAVE;
      rightWave = EMPTY_WAVE;
      leftWaveActive = false;
      rightWaveActive = false;
      return;
    }

    const leftXIdx = pad.info.axes.findIndex((a) => a.id === 'leftx');
    const leftYIdx = pad.info.axes.findIndex((a) => a.id === 'lefty');
    const rightXIdx = pad.info.axes.findIndex((a) => a.id === 'rightx');
    const rightYIdx = pad.info.axes.findIndex((a) => a.id === 'righty');

    const leftApprox = isAssumed('left');
    const rightApprox = isAssumed('right');

    const leftDiag = new StickDiagnostics();
    const rightDiag = new StickDiagnostics();

    // Tap raw high-frequency reports on WebHID & full-stream engine so fast 10–30 ms snapback
    // rebounds are captured between display frames.
    if (pad.info.capabilities.reportRate === 'reports') {
      pad.onReport = (tMicros, _id, _data, _pressed, axes = pad.axes) => {
        if (leftXIdx >= 0 && leftYIdx >= 0) {
          leftDiag.sample(
            normalizeAxis(pad.info.axes[leftXIdx], axes[leftXIdx] ?? 0),
            normalizeAxis(pad.info.axes[leftYIdx], axes[leftYIdx] ?? 0),
            tMicros
          );
        }
        if (rightXIdx >= 0 && rightYIdx >= 0) {
          rightDiag.sample(
            normalizeAxis(pad.info.axes[rightXIdx], axes[rightXIdx] ?? 0),
            normalizeAxis(pad.info.axes[rightYIdx], axes[rightYIdx] ?? 0),
            tMicros
          );
        }
      };
    }

    let leftHistVer = -1;
    let rightHistVer = -1;
    let leftCompleted: Rest[] = [];
    let rightCompleted: Rest[] = [];

    let lastWaveDrawMs = 0;

    function readSide(
      side: Side,
      xIdx: number,
      yIdx: number,
      approximate: boolean,
      diag: StickDiagnostics,
      now: number
    ): StickView {
      if (xIdx < 0 || yIdx < 0) return EMPTY_STICK;
      const x = normalizeAxis(pad!.info.axes[xIdx], pad!.axes[xIdx]);
      const y = normalizeAxis(pad!.info.axes[yIdx], pad!.axes[yIdx]);
      diag.sample(x, y, now);
      const trace = side === 'left' ? pad!.stats.left : pad!.stats.right;
      const rest = trace.rest(now);
      diag.syncReleases(rest);
      const ver = trace.restTrace.historyVersion;
      if (side === 'left') {
        if (ver !== leftHistVer) {
          leftHistVer = ver;
          leftCompleted = readReleaseHistory(trace.restTrace);
        }
      } else if (ver !== rightHistVer) {
        rightHistVer = ver;
        rightCompleted = readReleaseHistory(trace.restTrace);
      }
      const completed = side === 'left' ? leftCompleted : rightCompleted;
      const releases = combineReleases(completed, rest);
      const offset = Math.hypot(x, y);
      const moved = trace.moved(x, y, now);
      // Derive Drift, Direction, and Rest jitter from the same governing release (`rest.settled`)
      // so all three readings always describe the exact same measurement.
      const dirX = rest ? rest.settled.x : x;
      const dirY = rest ? rest.settled.y : y;
      const dirOffset = rest ? rest.settled.offset : offset;
      const diagnosis = diag.diagnosis(rest);
      return {
        present: true,
        approximate,
        x,
        y,
        offset,
        moved,
        drift: rest?.drift,
        wander: rest?.settled.wander,
        radius: rest?.radius,
        high: Boolean(rest && !approximate && driftHigh(rest)),
        releaseCount: rest?.releases ?? 0,
        recommendedPct: recommendedDeadZonePct(rest),
        direction: directionOf(dirX, dirY, dirOffset),
        releases,
        sectors: diag.sectors.map((s) => ({ ...s })),
        testedDirs: diagnosis.testedDirs,
        maxSnapback: diag.maxSnapback,
        latestSnapback: diag.latestSnapback,
        diagnosis,
        paired: diag.paired.slice()
      };
    }

    function sameStick(a: StickView, b: StickView): boolean {
      if (
        a.present !== b.present ||
        a.approximate !== b.approximate ||
        a.moved !== b.moved ||
        a.high !== b.high ||
        a.releaseCount !== b.releaseCount ||
        a.recommendedPct !== b.recommendedPct ||
        a.direction !== b.direction ||
        a.releases.length !== b.releases.length ||
        a.testedDirs !== b.testedDirs ||
        Math.abs(a.maxSnapback - b.maxSnapback) > 1e-4 ||
        Math.abs(a.latestSnapback - b.latestSnapback) > 1e-4 ||
        a.diagnosis.kind !== b.diagnosis.kind ||
        a.diagnosis.worstDir !== b.diagnosis.worstDir ||
        Math.abs(a.x - b.x) > 1e-4 ||
        Math.abs(a.y - b.y) > 1e-4 ||
        a.drift !== b.drift ||
        a.wander !== b.wander
      ) {
        return false;
      }
      if (a.releases.length > 0) {
        const al = a.releases[a.releases.length - 1];
        const bl = b.releases[b.releases.length - 1];
        if (
          Math.abs(al.x - bl.x) > 1e-4 ||
          Math.abs(al.y - bl.y) > 1e-4 ||
          Math.abs(al.offset - bl.offset) > 1e-4
        ) {
          return false;
        }
      }
      return true;
    }

    let leftWaveHoldUntil = 0;
    let rightWaveHoldUntil = 0;
    let frame = 0;
    const tick = () => {
      const nowMs = performance.now();
      const now = nowMs * 1000;

      const nextLeft = readSide('left', leftXIdx, leftYIdx, leftApprox, leftDiag, now);
      const nextRight = readSide('right', rightXIdx, rightYIdx, rightApprox, rightDiag, now);
      if (!sameStick(leftStick, nextLeft)) leftStick = nextLeft;
      if (!sameStick(rightStick, nextRight)) rightStick = nextRight;

      // Auto-swap each stick's smart viewport to Live X/Y while moving, holding briefly after stop.
      if (nextLeft.moved) leftWaveHoldUntil = nowMs + WAVE_HOLD_MS;
      if (nextRight.moved) rightWaveHoldUntil = nowMs + WAVE_HOLD_MS;
      const nextLeftWaveOn = nextLeft.present && (nextLeft.moved || nowMs < leftWaveHoldUntil);
      const nextRightWaveOn = nextRight.present && (nextRight.moved || nowMs < rightWaveHoldUntil);
      if (nextLeftWaveOn !== leftWaveActive) leftWaveActive = nextLeftWaveOn;
      if (nextRightWaveOn !== rightWaveActive) rightWaveActive = nextRightWaveOn;

      // Refresh Live X/Y sine-wave oscilloscope traces (~30 Hz) at 240×92 to match center zoom.
      if (nowMs - lastWaveDrawMs >= 33) {
        lastWaveDrawMs = nowMs;
        const lw = nextLeft.present ? leftDiag.wavePaths(240, 92, 1) : EMPTY_WAVE;
        const rw = nextRight.present ? rightDiag.wavePaths(240, 92, 1) : EMPTY_WAVE;
        if (lw.xPath !== leftWave.xPath || lw.yPath !== leftWave.yPath) leftWave = lw;
        if (rw.xPath !== rightWave.xPath || rw.yPath !== rightWave.yPath) rightWave = rw;
      }

      frame = requestAnimationFrame(tick);
    };
    untrack(tick);

    return () => {
      cancelAnimationFrame(frame);
      if (pad.onReport) pad.onReport = undefined;
    };
  });

  // Derived analytics for both sticks & dead-zone guide.
  const leftOut = $derived(applyRadialDeadZone(leftStick.x, leftStick.y, leftDz));
  const rightOut = $derived(applyRadialDeadZone(rightStick.x, rightStick.y, rightDz));

  const leftFalse = $derived(countFalseMoves(leftStick.releases, leftDz));
  const rightFalse = $derived(countFalseMoves(rightStick.releases, rightDz));
  const totalReleases = $derived(leftStick.releases.length + rightStick.releases.length);

  // A stick is outside its dead zone when any recorded release exceeds it, its measured resting
  // drift exceeds it (including an untouched stick on connection), or it is currently resting past it.
  const leftOutsideDz = $derived(
    leftStick.present &&
      (leftFalse.count > 0 ||
        (leftStick.drift !== undefined && leftStick.drift > leftDz / 100 + 1e-9) ||
        (!leftStick.moved && !leftOut.inside))
  );
  const rightOutsideDz = $derived(
    rightStick.present &&
      (rightFalse.count > 0 ||
        (rightStick.drift !== undefined && rightStick.drift > rightDz / 100 + 1e-9) ||
        (!rightStick.moved && !rightOut.inside))
  );

  const recommendedShared = $derived.by(() => {
    const vals = [leftStick.recommendedPct, rightStick.recommendedPct].filter(
      (v): v is number => v !== undefined
    );
    return vals.length > 0 ? Math.max(...vals) : undefined;
  });

  const overallStatus = $derived.by((): 'standby' | 'ok' | 'warn' | 'high' => {
    if (!controller || (!leftStick.present && !rightStick.present)) return 'standby';
    if (leftStick.high || rightStick.high) return 'high';
    if (leftOutsideDz || rightOutsideDz) return 'warn';
    if (leftStick.drift === undefined && rightStick.drift === undefined) return 'standby';
    return 'ok';
  });

  const overallStatusText = $derived.by(() => {
    if (overallStatus === 'high') return m.drift_ui_dz_status_high();
    if (overallStatus === 'warn') return m.drift_ui_dz_status_warn();
    if (overallStatus === 'ok') return m.drift_ui_dz_status_ok();
    return m.wb_standby();
  });

  function formatDiagnosis(d: StickDiagnosis): {
    kind: StickDiagnosis['kind'];
    tone: 'info' | 'ok' | 'warn' | 'high';
    title: string;
    body: string;
  } {
    if (d.kind === 'need_more') {
      return {
        kind: d.kind,
        tone: 'info',
        title: m.drift_diag_need_more_t({ done: integer.format(d.testedDirs) }),
        body: m.drift_diag_need_more_b()
      };
    }
    if (d.kind === 'healthy') {
      return {
        kind: d.kind,
        tone: 'ok',
        title: m.drift_diag_healthy_t(),
        body: m.drift_diag_healthy_b()
      };
    }
    if (d.kind === 'calibration') {
      const dir = DIR_LABELS[d.offsetDir ?? 'centered']();
      return {
        kind: d.kind,
        tone: 'warn',
        title: m.drift_diag_calibration_t({ dir }),
        body: m.drift_diag_calibration_b()
      };
    }
    if (d.kind === 'spring') {
      return {
        kind: d.kind,
        tone: 'warn',
        title: m.drift_diag_spring_t(),
        body: m.drift_diag_spring_b()
      };
    }
    if (d.kind === 'snag') {
      const dir = DIR_LABELS[d.worstDir ?? 'n']();
      return {
        kind: d.kind,
        tone: 'high',
        title: m.drift_diag_snag_t({ dir }),
        body: m.drift_diag_snag_b({ dir })
      };
    }
    return {
      kind: d.kind,
      tone: 'high',
      title: m.drift_diag_wear_t(),
      body: m.drift_diag_wear_b()
    };
  }

  function stickStatus(
    stick: StickView,
    out: { inside: boolean }
  ): { tone: 'standby' | 'ok' | 'move' | 'warn' | 'high'; text: string } {
    if (!controller) return { tone: 'standby', text: m.wb_standby() };
    if (!stick.present) return { tone: 'standby', text: m.drift_ui_not_present() };
    if (stick.moved) return { tone: 'move', text: m.drift_ui_moving() };
    if (stick.high) return { tone: 'high', text: m.drift_ui_rest_high() };
    if (!out.inside) return { tone: 'warn', text: m.drift_ui_rest_out_dz() };
    return { tone: 'ok', text: m.drift_ui_rest_in_dz() };
  }

  const leftStatus = $derived(stickStatus(leftStick, leftOut));
  const rightStatus = $derived(stickStatus(rightStick, rightOut));

  function dzRadius(pct: number): number {
    return Math.min(RETICLE_RADIUS, (pct / (DRIFT_RETICLE_SCALE * 100)) * RETICLE_RADIUS);
  }

  function dotTone(offset: number, dzPct: number): 'ok' | 'warn' | 'bad' {
    if (offset > DRIFT_THRESHOLD + 1e-9) return 'bad';
    if (offset > dzPct / 100 + 1e-9) return 'warn';
    return 'ok';
  }

  function formatDriftValue(stick: StickView): string {
    if (!stick.present || stick.drift === undefined) return '—';
    const text = percent.format(stick.drift);
    return stick.approximate ? m.stick_estimate({ value: text }) : text;
  }

  function formatWanderValue(stick: StickView): string {
    if (!stick.present || stick.wander === undefined) return '—';
    return `±${decimal.format(stick.wander)}`;
  }

  function formatSnapbackValue(stick: StickView): string {
    if (!stick.present || (stick.releaseCount === 0 && stick.maxSnapback === 0)) return '—';
    return percent.format(stick.maxSnapback);
  }

  function formatCoord(value: number): string {
    return Math.abs(value) < 0.0005 ? '0.000' : signedDecimal.format(value);
  }

  function applyPreset(dz: number): void {
    leftDz = dz;
    rightDz = dz;
  }

  function resetAll(): void {
    controller?.stats.resetTraces();
    diagResetEpoch++;
    leftDz = DEFAULT_DEADZONE_PCT;
    rightDz = DEFAULT_DEADZONE_PCT;
    leftViewMode = 'auto';
    rightViewMode = 'auto';
    hoveredBar = null;
  }

  function zoomScaleOf(stick: StickView): number {
    let maxPt = Math.max(stick.drift ?? 0, stick.moved ? 0 : stick.offset, 0.01);
    for (const rel of stick.releases) {
      if (rel.offset > maxPt) maxPt = rel.offset;
    }
    return maxPt > 0.044 ? 0.1 : 0.05;
  }

  function applyRecommended(): void {
    if (leftStick.recommendedPct !== undefined) leftDz = leftStick.recommendedPct;
    if (rightStick.recommendedPct !== undefined) rightDz = rightStick.recommendedPct;
  }

  async function copySummary(): Promise<void> {
    if (!controller) return;
    const sourceLabel =
      controller.info.source === 'webhid'
        ? 'WebHID'
        : controller.info.source === 'engine'
          ? m.polling_ui_src_engine()
          : m.polling_ui_src_api();
    const stickSummary = (
      label: string,
      stick: StickView,
      dzPct: number,
      falseMoves: { count: number; total: number }
    ) => ({
      label,
      present: stick.present,
      driftText: formatDriftValue(stick),
      directionText: stick.present ? DIR_LABELS[stick.direction]() : '—',
      wanderText: formatWanderValue(stick),
      snapbackText: formatSnapbackValue(stick),
      releasesText: integer.format(stick.releaseCount),
      recommendedText:
        stick.recommendedPct === undefined ? '—' : wholePercent.format(stick.recommendedPct / 100),
      deadZoneText: wholePercent.format(dzPct / 100),
      falseHitsText: integer.format(falseMoves.count),
      falseTotalText: integer.format(falseMoves.total)
    });
    const text = formatDriftSummary(
      {
        controllerName: nameOf(controller, controllers),
        sourceLabel,
        recommendedSharedText:
          recommendedShared === undefined
            ? undefined
            : wholePercent.format(recommendedShared / 100),
        left: stickSummary(m.drift_ui_left_stick(), leftStick, leftDz, leftFalse),
        right: stickSummary(m.drift_ui_right_stick(), rightStick, rightDz, rightFalse)
      },
      {
        header: m.drift_summary_header,
        recommended: m.drift_summary_rec,
        stick: m.drift_summary_stick
      }
    );
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
      clearTimeout(copyTimer);
      copyTimer = setTimeout(() => (copied = false), 1600);
    } catch {
      // Clipboard may be unavailable outside user-granted secure contexts.
    }
  }

  const hoveredTip = $derived.by(() => {
    if (!hoveredBar) return undefined;
    const stick = hoveredBar.side === 'left' ? leftStick : rightStick;
    const item = stick.releases[hoveredBar.index];
    if (!item) return undefined;
    const sideLabel = hoveredBar.side === 'left' ? m.drift_ui_side_l() : m.drift_ui_side_r();
    const dir = DIR_LABELS[directionOf(item.x, item.y, item.offset)]();
    const offsetStr = `${decimal.format(item.offset)} (${percent.format(item.offset)})`;
    const pairIdx = stick.paired.length - (stick.releases.length - hoveredBar.index);
    const paired = pairIdx >= 0 ? stick.paired[pairIdx] : undefined;
    if (paired) {
      return m.drift_ui_bar_tip_full({
        side: sideLabel,
        num: String(hoveredBar.index + 1),
        from: DIR_LABELS[paired.pushDir](),
        offset: offsetStr,
        dir
      });
    }
    return m.drift_ui_bar_tip({
      side: sideLabel,
      num: String(hoveredBar.index + 1),
      offset: offsetStr,
      dir
    });
  });

  const href = (path: string) => resolve(localizeHref(path) as Pathname);
  const canApplyRecommended = $derived(
    (leftStick.recommendedPct !== undefined && leftStick.recommendedPct !== leftDz) ||
      (rightStick.recommendedPct !== undefined && rightStick.recommendedPct !== rightDz)
  );

  const snapHasData = $derived(
    leftStick.releaseCount > 0 ||
      rightStick.releaseCount > 0 ||
      leftStick.maxSnapback > 0 ||
      rightStick.maxSnapback > 0
  );
  const leftSnapPassesDz = $derived(
    leftStick.present && leftStick.maxSnapback > leftDz / 100 + 1e-9
  );
  const rightSnapPassesDz = $derived(
    rightStick.present && rightStick.maxSnapback > rightDz / 100 + 1e-9
  );
  const peakSnapback = $derived(Math.max(leftStick.maxSnapback, rightStick.maxSnapback));
  const snapbackStatus = $derived.by((): 'standby' | 'ok' | 'warn' | 'high' => {
    if (!controller || !snapHasData) return 'standby';
    if (peakSnapback >= SNAPBACK_HIGH) return 'high';
    if (peakSnapback >= SNAPBACK_WARN || leftSnapPassesDz || rightSnapPassesDz) return 'warn';
    return 'ok';
  });
  const snapbackStatusText = $derived.by(() => {
    if (snapbackStatus === 'high') return m.drift_snap_high();
    if (snapbackStatus === 'warn') return m.drift_snap_warn();
    if (snapbackStatus === 'ok') return m.drift_snap_ok();
    return m.wb_standby();
  });
  const snapbackVerdict = $derived.by(() => {
    if (!controller || !snapHasData) return m.drift_snap_hint();
    if (leftSnapPassesDz || rightSnapPassesDz) return m.drift_snap_verdict_warn();
    if (peakSnapback >= SNAPBACK_WARN) return m.drift_snap_verdict_masked();
    return m.drift_snap_verdict_ok();
  });

  const stickRows = $derived([
    {
      side: 'left' as Side,
      sideShort: m.drift_ui_side_l(),
      title: m.drift_ui_left_stick(),
      stick: leftStick,
      wave: leftWave,
      out: leftOut,
      status: leftStatus,
      diag: formatDiagnosis(leftStick.diagnosis),
      dz: leftDz,
      setDz: (v: number) => (leftDz = v),
      viewMode: leftViewMode,
      setViewMode: (v: ViewMode) => (leftViewMode = v),
      activePane: (leftViewMode === 'auto' ? (leftWaveActive ? 'wave' : 'zoom') : leftViewMode) as
        'zoom' | 'wave'
    },
    {
      side: 'right' as Side,
      sideShort: m.drift_ui_side_r(),
      title: m.drift_ui_right_stick(),
      stick: rightStick,
      wave: rightWave,
      out: rightOut,
      status: rightStatus,
      diag: formatDiagnosis(rightStick.diagnosis),
      dz: rightDz,
      setDz: (v: number) => (rightDz = v),
      viewMode: rightViewMode,
      setViewMode: (v: ViewMode) => (rightViewMode = v),
      activePane: (rightViewMode === 'auto'
        ? rightWaveActive
          ? 'wave'
          : 'zoom'
        : rightViewMode) as 'zoom' | 'wave'
    }
  ]);
</script>

{#snippet reticle(side: Side, stick: StickView, dz: number)}
  {@const live = projectReticle(stick.x, stick.y, RETICLE_CENTER, RETICLE_RADIUS)}
  {@const driftR =
    stick.drift !== undefined
      ? Math.min(RETICLE_RADIUS, (stick.drift / DRIFT_RETICLE_SCALE) * RETICLE_RADIUS)
      : undefined}
  <div class="reticle-wrap" data-reticle={side}>
    <svg class="reticle" viewBox="0 0 200 200" aria-hidden="true">
      <!-- 8-direction compass test coverage ring -->
      {#each SECTOR_ARCS as arc, i (arc.dir)}
        {@const sec = stick.sectors[i]}
        {@const tested = sec.count > 0}
        {@const tone = tested ? dotTone(sec.maxOffset, dz) : undefined}
        <path
          d={arc.d}
          class="sector-arc"
          class:tested
          class:ok={tone === 'ok'}
          class:warn={tone === 'warn'}
          class:bad={tone === 'bad'}
          data-sector={arc.dir}
        />
      {/each}
      <circle cx="100" cy="100" r={RETICLE_RADIUS} class="ring-outer" />
      <circle cx="100" cy="100" r={RETICLE_RADIUS * 0.8} class="ring-inner" />
      <circle cx="100" cy="100" r={THRESHOLD_R} class="ring-thresh" />
      <circle cx="100" cy="100" r={RETICLE_RADIUS * 0.2} class="ring-fine" />
      <line x1="100" y1="16" x2="100" y2="184" class="axis-line" />
      <line x1="16" y1="100" x2="184" y2="100" class="axis-line" />
      <circle cx="100" cy="100" r={dzRadius(dz)} class="dz-fill" />
      {#if driftR !== undefined && driftR > 0.5}
        <circle cx="100" cy="100" r={driftR} class="drift-ring" class:high={stick.high} />
      {/if}
      {#each stick.releases as rel, i (i)}
        {@const pt = projectReticle(rel.x, rel.y, RETICLE_CENTER, RETICLE_RADIUS)}
        {@const tone = dotTone(rel.offset, dz)}
        <circle
          cx={pt.cx}
          cy={pt.cy}
          r="2.8"
          class="rel-dot"
          class:warn={tone === 'warn'}
          class:bad={tone === 'bad'}
        />
      {/each}
      {#if stick.present}
        <line
          x1="100"
          y1="100"
          x2={live.cx}
          y2={live.cy}
          class="live-ray"
          class:clamped={live.clamped}
        />
        <circle cx={live.cx} cy={live.cy} r={live.clamped ? 4.4 : 4} class="center-ring" />
        <circle
          cx={live.cx}
          cy={live.cy}
          r="1.9"
          class="center-dot"
          class:high={stick.high && !stick.moved}
        />
      {:else}
        <circle cx="100" cy="100" r="4" class="center-ring standby" />
        <circle cx="100" cy="100" r="1.9" class="center-dot standby" />
      {/if}
      <text x="150" y="38" class="ring-text">0.25</text>
      <text x="163" y="96" class="ring-text">0.20</text>
      <text x="103" y={100 - THRESHOLD_R - 3} class="ring-text thresh-text">0.10</text>
    </svg>
    <span class="offset-tag" data-offset={side}>
      {stick.present ? decimal.format(stick.offset) : '—'}
    </span>
    <span class="dir-tag" class:done={stick.testedDirs === 8} data-dirs={side}>
      {stick.testedDirs}/8
    </span>
  </div>
{/snippet}

{#snippet centerZoom(side: Side, stick: StickView, dz: number)}
  {@const scale = zoomScaleOf(stick)}
  {@const cx0 = 120}
  {@const cy0 = 46}
  {@const rad = 39}
  {@const dzR = (dz / (scale * 100)) * rad}
  {@const driftR =
    stick.drift !== undefined ? Math.min(rad, (stick.drift / scale) * rad) : undefined}
  {@const rLive = stick.offset}
  {@const liveScaleF = rLive > scale ? scale / rLive : 1}
  {@const liveX = cx0 + ((stick.x * liveScaleF) / scale) * rad}
  {@const liveY = cy0 + ((stick.y * liveScaleF) / scale) * rad}
  <div class="pane-wrap" data-zoom={side} data-zoom-scale={scale.toFixed(2)}>
    <svg class="zoom-svg" viewBox="0 0 240 92" aria-hidden="true">
      <defs>
        <clipPath id="zoom-clip-{side}">
          <rect x="0" y="0" width="240" height="92" />
        </clipPath>
      </defs>
      <g clip-path="url(#zoom-clip-{side})">
        <line x1="0" y1={cy0} x2="240" y2={cy0} class="axis-line" />
        <line x1={cx0} y1="0" x2={cx0} y2="92" class="axis-line" />
        {#if dzR <= 130}
          <circle cx={cx0} cy={cy0} r={dzR} class="zoom-dz" />
        {/if}
        <circle cx={cx0} cy={cy0} r={rad} class="ring-inner" />
        <circle cx={cx0} cy={cy0} r={rad * 0.5} class="zoom-half-ring" />
        {#if driftR !== undefined && driftR > 0.5}
          <circle cx={cx0} cy={cy0} r={driftR} class="drift-ring" class:high={stick.high} />
        {/if}
        {#each stick.releases as rel, i (i)}
          {@const relScaleF = rel.offset > scale ? scale / rel.offset : 1}
          {@const rx = cx0 + ((rel.x * relScaleF) / scale) * rad}
          {@const ry = cy0 + ((rel.y * relScaleF) / scale) * rad}
          {@const tone = dotTone(rel.offset, dz)}
          <circle
            cx={rx}
            cy={ry}
            r="3.2"
            class="rel-dot"
            class:warn={tone === 'warn'}
            class:bad={tone === 'bad'}
          />
        {/each}
        {#if stick.present}
          <line
            x1={cx0}
            y1={cy0}
            x2={liveX}
            y2={liveY}
            class="live-ray"
            class:clamped={rLive > scale}
          />
          <circle cx={liveX} cy={liveY} r="4.2" class="center-ring" />
          <circle
            cx={liveX}
            cy={liveY}
            r="1.9"
            class="center-dot"
            class:high={stick.high && !stick.moved}
          />
        {:else}
          <circle cx={cx0} cy={cy0} r="4" class="center-ring standby" />
          <circle cx={cx0} cy={cy0} r="1.9" class="center-dot standby" />
        {/if}
        <text x="6" y="13" class="zoom-label">±{scale.toFixed(2)}</text>
        <text x={cx0 + rad + 5} y={cy0 + 3} class="zoom-label">{Math.round(scale * 100)}%</text>
        <text x="6" y="86" class="zoom-label">
          {stick.releases.length > 0
            ? m.drift_ui_releases_count({ count: integer.format(stick.releases.length) })
            : m.drift_ui_zoom_scatter()}
        </text>
      </g>
    </svg>
  </div>
{/snippet}

{#snippet waveTrace(
  side: Side,
  wave: { xPath: string; yPath: string; peakToPeak: number },
  stick: StickView,
  dz: number
)}
  {@const dzHalf = Math.min(42, (dz / 100) * 42)}
  <div class="pane-wrap" data-wave={side}>
    <svg class="wave-svg" viewBox="0 0 240 92" preserveAspectRatio="none" aria-hidden="true">
      <rect x="0" y={46 - dzHalf} width="240" height={dzHalf * 2} class="wave-dz-band" />
      <line x1="0" y1="46" x2="240" y2="46" class="wave-zero" />
      <line x1="0" y1="25" x2="240" y2="25" class="wave-guide" />
      <line x1="0" y1="67" x2="240" y2="67" class="wave-guide" />
      {#if wave.xPath}
        <polyline points={wave.xPath} class="wave-line-x" />
      {/if}
      {#if wave.yPath}
        <polyline points={wave.yPath} class="wave-line-y" />
      {/if}
    </svg>
    <span class="pane-tag top-start">±1.0</span>
    <span class="pane-tag top-end wave-legend">
      <span class="wl-txt-x">{m.stick_x()}</span>
      <span class="wl-txt-y">{m.stick_y()}</span>
    </span>
    {#if stick.present && !stick.moved}
      <span class="pane-tag bot-start">
        {m.drift_ui_wave_p2p({ value: decimal.format(wave.peakToPeak) })}
      </span>
    {/if}
  </div>
{/snippet}

<section class="tool-wb" aria-labelledby="drift-h1" data-tool-page="drift">
  <div class="banner">
    <h1 id="drift-h1">{m.drift_h1()}</h1>
  </div>

  <!-- Shared controller bar matching / and /polling-rate-test -->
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
            class:on={controller.pressed.some(Boolean) ||
              controller.triggers.some(Boolean) ||
              leftStick.moved ||
              rightStick.moved}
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
        disabled={!controller &&
          leftDz === DEFAULT_DEADZONE_PCT &&
          rightDz === DEFAULT_DEADZONE_PCT}
        onclick={resetAll}
      >
        {m.drift_ui_reset()}
      </button>
    </div>
  </div>

  <!-- Single-row 50% / 50% split matching / (1 main card left, 2×2 4 cards right) -->
  <div class="split-grid" data-empty-pad={controller ? undefined : ''}>
    <!-- LEFT 50%: Reticles + Pad + Unified Dead Zone (Recommended + Presets + Offset per Release + False Moves) -->
    <article class="card cut cut-double main-card">
      <div class="card-head">
        <div class="head-title">
          <span class="head-icon" aria-hidden="true"><Icon name="crosshair" /></span>
          <h2>{m.drift_ui_title()}</h2>
          <a
            class="help-q"
            href={href(STICKS_DRIFT)}
            target="_blank"
            rel="noopener"
            onclick={intoHelp}
            aria-label={m.drift_guide_link()}
          >
            <Icon name="help" />
          </a>
        </div>
        <div class="head-actions">
          <button type="button" class="action-btn" disabled={!controller} onclick={copySummary}>
            <Icon name="copy" />
            <span>{copied ? m.drift_ui_copied() : m.drift_ui_copy_summary()}</span>
          </button>
          <span
            class="ok-pill"
            class:ok={overallStatus === 'ok'}
            class:warn={overallStatus === 'warn'}
            class:high={overallStatus === 'high'}
            data-dz-status={overallStatus}
          >
            <span class="ok-dot"></span>
            {overallStatusText}
          </span>
        </div>
      </div>

      {#if controller && !hasAnyStick}
        <p class="no-sticks" role="status">{m.drift_no_sticks()}</p>
      {/if}

      <!-- Grid-paper dual-reticle stage with bottom-aligned controller drawing between circles -->
      <div class="visual-stage">
        {@render reticle('left', leftStick, leftDz)}

        <div class="center-pad" aria-hidden="true">
          <div class="pad-mini">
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
            {:else}
              <PadFrame layout="pad" skin="xbox-series"><XboxSeriesPreview /></PadFrame>
            {/if}
          </div>
        </div>

        {@render reticle('right', rightStick, rightDz)}

        <div class="stage-footer">
          <div class="legend-items">
            <span><i class="leg-ring"></i>{m.drift_ui_legend_releases()}</span>
            <span><i class="leg-dot"></i>{m.drift_ui_legend_rest()}</span>
            <span><i class="leg-max"></i>{m.stick_drift()}</span>
            <span><i class="leg-thresh"></i>{m.drift_ui_legend_threshold()}</span>
          </div>
        </div>
      </div>

      <!-- Unified Dead Zone + Draggable Offset per Release block directly beneath the reticles -->
      <div class="dz-panel" role="region" aria-label={m.drift_ui_dz_title()}>
        <div class="dz-top">
          <div class="rec-inline" title={m.drift_ui_dz_single_hint()}>
            <span class="rec-label">{m.drift_ui_dz_recommended()}</span>
            <span class="rec-big" data-recommended-dz>
              {recommendedShared !== undefined ? `${recommendedShared}%` : '—%'}
            </span>
            <span class="rec-pair">
              {m.drift_ui_side_l()}
              <strong>
                {leftStick.recommendedPct !== undefined ? `${leftStick.recommendedPct}%` : '—%'}
              </strong>
              ·
              {m.drift_ui_side_r()}
              <strong>
                {rightStick.recommendedPct !== undefined ? `${rightStick.recommendedPct}%` : '—%'}
              </strong>
            </span>
          </div>

          <div class="preset-bar" data-presets>
            <button
              type="button"
              class="action-btn"
              disabled={!canApplyRecommended}
              onclick={applyRecommended}
            >
              {m.drift_ui_apply_rec()}
            </button>
            <div class="preset-chips">
              {#each GAME_PRESETS as preset (preset.id)}
                <button
                  type="button"
                  class="preset-chip"
                  class:active={leftDz === preset.dz && rightDz === preset.dz}
                  data-preset={preset.id}
                  onclick={() => applyPreset(preset.dz)}
                >
                  {preset.label()} <strong>{preset.dz}%</strong>
                </button>
              {/each}
            </div>
          </div>
        </div>

        <div class="strip-section">
          <div class="strip-head">
            <span>{m.drift_ui_dz_per_release()}</span>
            <span>{m.drift_ui_dz_drag_hint()}</span>
          </div>

          <div class="strip-chart">
            {#each stickRows as row (row.side)}
              {@const dzPos = barPercent(row.dz / 100, DRIFT_BAR_SCALE)}
              {@const recPct = row.stick.recommendedPct}
              {@const buckets = bucketReleases(row.stick.releases)}
              {@const maxBinCount = Math.max(4, ...buckets.map((b) => b.count))}
              <div class="strip-row" data-strip-row={row.side}>
                <span class="row-side">{row.sideShort}</span>
                <div class="strip-track">
                  <span class="safe-band" style:inline-size="{dzPos}%"></span>
                  <span class="thresh-line" style:inset-inline-start="{THRESHOLD_PCT}%"></span>
                  {#if recPct !== undefined}
                    <span
                      class="rec-line"
                      style:inset-inline-start="{barPercent(recPct / 100, DRIFT_BAR_SCALE)}%"
                      data-rec-marker={row.side}
                    >
                      {#if Math.abs(recPct - row.dz) >= 4}
                        <span class="rec-pill">{recPct}%</span>
                      {/if}
                    </span>
                  {/if}
                  {#each buckets as b (b.bin)}
                    {@const tone = dotTone(b.maxOffset, row.dz)}
                    {@const hPct = Math.max(16, Math.min(60, (b.count / maxBinCount) * 60))}
                    <span
                      class="strip-bar"
                      class:warn={tone === 'warn'}
                      class:bad={tone === 'bad'}
                      style:inset-inline-start="{(b.bin / MAX_DEADZONE_PCT) * 100}%"
                      style:inline-size="calc({100 / MAX_DEADZONE_PCT}% - 1px)"
                      style:block-size="{hPct}%"
                      data-strip-bin={b.bin}
                    >
                      {#if b.count >= 2}
                        <span class="strip-count">{b.count}</span>
                      {/if}
                    </span>
                  {/each}
                  <span class="dz-line" style:inset-inline-start="{dzPos}%">
                    <span class="dz-pill">{row.dz}%</span>
                    <span class="dz-grip" aria-hidden="true"></span>
                  </span>
                  <input
                    type="range"
                    class="strip-range"
                    min="0"
                    max={MAX_DEADZONE_PCT}
                    step="1"
                    value={row.dz}
                    aria-label="{row.title} {m.drift_ui_deadzone()}"
                    oninput={(e) => row.setDz(Number(e.currentTarget.value))}
                  />
                </div>
              </div>
            {/each}
            <div class="scale-row">
              {#each SCALE_TICKS as tick (tick)}
                <span class:warn-tick={tick === '0.10'}>
                  {tick === '0.10' ? m.drift_ui_dz_threshold_label() : tick}
                </span>
              {/each}
            </div>
          </div>
        </div>

        <div class="verdict-line" class:warn={leftOutsideDz || rightOutsideDz} data-false-moves>
          <span class="verdict-icon" aria-hidden="true">i</span>
          <span>
            {m.drift_ui_dz_false_moves({
              left: String(leftDz),
              leftHits: String(leftFalse.count),
              leftTotal: String(leftFalse.total),
              right: String(rightDz),
              rightHits: String(rightFalse.count),
              rightTotal: String(rightFalse.total)
            })}
          </span>
        </div>
      </div>

      {#if estimateNote && controller}
        <p class="estimate-note">
          <span aria-hidden="true">{m.sticks_estimate_mark()}</span>
          <span>{estimateNote}</span>
          {#if reach}<UsbReach device={controller.info.id} {reach} />{/if}
        </p>
      {/if}
    </article>

    <!-- RIGHT 50%: 2×2 Grid of 4 Cards (Left stick | Right stick over Each release | Snapback) -->
    <div class="right-grid">
      {#each stickRows as row (row.side)}
        <article class="card cut stick-card" data-stick-col={row.side}>
          <div class="stick-head">
            <div class="head-title">
              <span class="side-badge" aria-hidden="true">{row.sideShort}</span>
              <h2>{row.title}</h2>
            </div>
            <span
              class="rest-badge"
              class:ok={row.status.tone === 'ok'}
              class:move={row.status.tone === 'move'}
              class:warn={row.status.tone === 'warn'}
              class:high={row.status.tone === 'high'}
            >
              <span class="rest-dot"></span>
              {row.status.text}
            </span>
          </div>

          <dl class="metric-row">
            <div>
              <dt>{m.stick_drift()}</dt>
              <dd
                class="num"
                class:accent-val={row.stick.drift !== undefined && !row.stick.high}
                class:bad-val={row.stick.high}
                data-drift-value={row.side}
              >
                {formatDriftValue(row.stick)}
              </dd>
            </div>
            <div>
              <dt>{m.drift_ui_direction()}</dt>
              <dd data-drift-dir={row.side}>
                {row.stick.present ? DIR_LABELS[row.stick.direction]() : '—'}
              </dd>
            </div>
            <div>
              <dt>{m.drift_ui_rest_jitter()}</dt>
              <dd class="num" data-drift-jitter={row.side}>
                {formatWanderValue(row.stick)}
              </dd>
            </div>
          </dl>

          <div class="coord-line" data-coords={row.side}>
            <span class="coord-pair coord-raw">
              <span class="coord-num">{formatCoord(row.stick.x)}</span>,<span class="coord-num"
                >{formatCoord(-row.stick.y)}</span
              >
            </span>
            <span class="coord-arrow" aria-hidden="true">→</span>
            <span class="coord-pair coord-out" class:leaking={row.stick.present && !row.out.inside}>
              <span class="coord-num">{formatCoord(row.out.x)}</span>,<span class="coord-num"
                >{formatCoord(-row.out.y)}</span
              >
            </span>
            <span class="coord-dz" title={m.drift_ui_deadzone()}>{row.dz}%</span>
          </div>

          <!-- Fixed-height Smart Viewport: 5× Center zoom at rest ↔ Live X/Y sine wave while rotating -->
          <div class="smart-box" data-smart-pane={row.side} data-active-pane={row.activePane}>
            <div class="smart-bar">
              <span class="smart-label">
                {row.activePane === 'wave' ? m.drift_ui_tab_wave() : m.drift_ui_center_zoom()}
              </span>
              <div class="scale-toggle" role="group" aria-label={row.title}>
                <button
                  type="button"
                  class:active={row.viewMode === 'auto'}
                  aria-pressed={row.viewMode === 'auto'}
                  data-view-mode="auto"
                  onclick={() => row.setViewMode('auto')}
                >
                  {m.drift_ui_view_auto()}
                </button>
                <button
                  type="button"
                  class:active={row.viewMode === 'zoom'}
                  aria-pressed={row.viewMode === 'zoom'}
                  data-view-mode="zoom"
                  onclick={() => row.setViewMode('zoom')}
                >
                  {m.drift_ui_view_zoom()}
                </button>
                <button
                  type="button"
                  class:active={row.viewMode === 'wave'}
                  aria-pressed={row.viewMode === 'wave'}
                  data-view-mode="wave"
                  onclick={() => row.setViewMode('wave')}
                >
                  {m.drift_ui_view_wave()}
                </button>
              </div>
            </div>

            {#if row.activePane === 'wave'}
              {@render waveTrace(row.side, row.wave, row.stick, row.dz)}
            {:else}
              {@render centerZoom(row.side, row.stick, row.dz)}
            {/if}
          </div>

          <!-- Compact 1-line diagnosis strip with ? hover/focus tooltip -->
          {#if controller && row.stick.present}
            <div
              class="stick-diag"
              class:ok={row.diag.tone === 'ok'}
              class:warn={row.diag.tone === 'warn'}
              class:high={row.diag.tone === 'high'}
              data-diagnosis={row.side}
              data-diagnosis-kind={row.diag.kind}
              role="status"
            >
              <span class="diag-dot" aria-hidden="true"></span>
              <strong class="diag-title">{row.diag.title}</strong>
              <span class="diag-tip-wrap">
                <button
                  type="button"
                  class="diag-q"
                  aria-label={m.drift_ui_diag_details()}
                  title={row.diag.body}
                >
                  ?
                </button>
                <span class="diag-pop" role="tooltip">{row.diag.body}</span>
              </span>
            </div>
          {/if}
        </article>
      {/each}

      <!-- Bottom-left card: Per-Release Sparkline History (Last 40 releases) -->
      <article class="card cut history-card">
        <div class="card-head">
          <div class="head-title">
            <span class="head-icon" aria-hidden="true"><Icon name="bars" /></span>
            <div>
              <h2>{m.drift_ui_history_title()}</h2>
              <p class="sub-note">{m.drift_ui_history_sub()}</p>
            </div>
          </div>
          <span class="count-pill" data-release-count>
            {m.drift_ui_releases_count({ count: String(totalReleases) })}
          </span>
        </div>

        <div class="history-rows" onpointerleave={() => (hoveredBar = null)} role="presentation">
          {#if hoveredTip}
            <div class="float-tip hist-tip" role="status">{hoveredTip}</div>
          {/if}
          {#each [{ side: 'left' as Side, label: m.drift_ui_side_l(), dz: leftDz, releases: leftStick.releases }, { side: 'right' as Side, label: m.drift_ui_side_r(), dz: rightDz, releases: rightStick.releases }] as row (row.side)}
            {@const threshBottom = (DRIFT_THRESHOLD / DRIFT_RETICLE_SCALE) * 100}
            {@const dzBottom = Math.min(100, (row.dz / (DRIFT_RETICLE_SCALE * 100)) * 100)}
            <div class="hist-row">
              <span class="row-side">{row.label}</span>
              <div class="hist-track">
                <span class="hist-thresh" style:inset-block-end="{threshBottom}%"></span>
                <span class="hist-dz" style:inset-block-end="{dzBottom}%"></span>
                <div class="hist-bars">
                  {#each HISTORY_INDICES as idx (idx)}
                    {@const item = row.releases[idx]}
                    {#if item}
                      {@const tone = dotTone(item.offset, row.dz)}
                      {@const pct = Math.max(
                        8,
                        Math.min(100, (item.offset / DRIFT_RETICLE_SCALE) * 100)
                      )}
                      <span
                        role="presentation"
                        class="hist-slot filled"
                        class:warn={tone === 'warn'}
                        class:bad={tone === 'bad'}
                        class:hovered={hoveredBar?.side === row.side && hoveredBar?.index === idx}
                        style:block-size="{pct}%"
                        onpointerenter={() => (hoveredBar = { side: row.side, index: idx })}
                      ></span>
                    {:else}
                      <span class="hist-slot"></span>
                    {/if}
                  {/each}
                </div>
              </div>
            </div>
          {/each}
        </div>
      </article>

      <!-- Bottom-right card: Dedicated Snapback / Rebound Overshoot -->
      <article class="card cut snapback-card" data-snapback-card>
        <div class="card-head">
          <div class="head-title">
            <span class="head-icon" aria-hidden="true"><Icon name="opposite" /></span>
            <div>
              <h2>{m.drift_ui_snapback()}</h2>
              <p class="sub-note">{m.drift_snap_sub()}</p>
            </div>
          </div>
          <span
            class="ok-pill"
            class:ok={snapbackStatus === 'ok'}
            class:warn={snapbackStatus === 'warn'}
            class:high={snapbackStatus === 'high'}
            data-snapback-status={snapbackStatus}
          >
            <span class="ok-dot"></span>
            {snapbackStatusText}
          </span>
        </div>

        <div class="snap-meters" title={m.drift_ui_snapback_note()}>
          {#each [{ side: 'left' as Side, label: m.drift_ui_side_l(), stick: leftStick, dz: leftDz }, { side: 'right' as Side, label: m.drift_ui_side_r(), stick: rightStick, dz: rightDz }] as row (row.side)}
            {@const peakPct = barPercent(row.stick.maxSnapback, SNAPBACK_SCALE)}
            {@const latestPct = barPercent(row.stick.latestSnapback, SNAPBACK_SCALE)}
            {@const dzPct = barPercent(row.dz / 100, SNAPBACK_SCALE)}
            {@const tone =
              row.stick.maxSnapback >= SNAPBACK_HIGH
                ? 'bad'
                : row.stick.maxSnapback >= SNAPBACK_WARN ||
                    row.stick.maxSnapback > row.dz / 100 + 1e-9
                  ? 'warn'
                  : 'ok'}
            <div class="snap-row">
              <span class="row-side">{row.label}</span>
              <div class="snap-track">
                <span class="safe-band" style:inline-size="{dzPct}%"></span>
                <span
                  class="snap-mark warn"
                  style:inset-inline-start="{barPercent(SNAPBACK_WARN, SNAPBACK_SCALE)}%"
                ></span>
                <span
                  class="snap-mark bad"
                  style:inset-inline-start="{barPercent(SNAPBACK_HIGH, SNAPBACK_SCALE)}%"
                ></span>
                {#if row.stick.maxSnapback > 0}
                  <span
                    class="snap-fill"
                    class:warn={tone === 'warn'}
                    class:bad={tone === 'bad'}
                    style:inline-size="{peakPct}%"
                  ></span>
                {/if}
                {#if row.stick.latestSnapback > 0}
                  <span class="snap-latest-dot" style:inset-inline-start="{latestPct}%"></span>
                {/if}
              </div>
              <div class="snap-nums">
                <span class="snap-peak">
                  <small>{m.drift_snap_peak()}</small>
                  <strong
                    class="num"
                    class:warn-val={tone === 'warn'}
                    class:bad-val={tone === 'bad'}
                    data-drift-snapback={row.side}
                  >
                    {formatSnapbackValue(row.stick)}
                  </strong>
                </span>
                <small class="snap-last">
                  {m.drift_snap_latest()}
                  {row.stick.releaseCount > 0 || row.stick.latestSnapback > 0
                    ? percent.format(row.stick.latestSnapback)
                    : '—'}
                </small>
              </div>
            </div>
          {/each}
          <div class="snap-scale">
            {#each SNAPBACK_TICKS as tick (tick.label)}
              <span
                class="snap-tick"
                class:mid={tick.edge === 'mid'}
                class:end={tick.edge === 'end'}
                style:inset-inline-start="{tick.pos}%"
              >
                {tick.label}
              </span>
            {/each}
          </div>
        </div>

        <div class="verdict-line" class:warn={leftSnapPassesDz || rightSnapPassesDz}>
          <span class="verdict-icon" aria-hidden="true">i</span>
          <span>{snapbackVerdict}</span>
        </div>

        {#if controller && controller.info.source === 'gamepad'}
          <p class="snap-api-note">{m.drift_snap_api_note()}</p>
        {/if}
      </article>
    </div>
  </div>
</section>

<style>
  @layer components {
    .tool-wb {
      display: grid;
      gap: 14px;
      inline-size: 100%;
      max-inline-size: 84rem;
      margin-inline: auto;
      padding-block: 8px 4px;
      padding-inline: 20px;
    }

    @media (max-width: 44.99em) {
      .tool-wb {
        padding-inline: 14px;
      }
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
      font-size: clamp(22px, 2.4vw, 30px);
      font-weight: 700;
      line-height: 1.15;
      letter-spacing: -0.02em;
      color: var(--text);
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

    .lamp {
      inline-size: 7px;
      block-size: 7px;
      background: var(--accent);
      box-shadow: 0 0 6px var(--accent);
      transform: rotate(45deg);
      flex: none;
    }

    .wait-status {
      font-family: var(--font-mono);
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text);
    }

    .wait-hint {
      color: var(--text-muted);
    }

    .reset-btn {
      padding: 5px 12px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text);
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }

    .reset-btn:hover:not(:disabled) {
      border-color: var(--accent);
      color: var(--accent-text);
    }

    .reset-btn:disabled {
      opacity: 0.5;
      cursor: default;
    }

    /* Single-row 50% / 50% layout matching / (1 main card left, 2×2 4 cards right) */
    .split-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 14px;
      align-items: stretch;
    }

    .right-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-template-rows: auto 1fr;
      gap: 14px;
      align-items: stretch;
      min-inline-size: 0;
    }

    @media (max-width: 64em) {
      .split-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    @media (max-width: 48em) {
      .right-grid {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto;
      }
    }

    .card {
      --c: 12px;
      --notch-extra: 0.75px;
      --cut-fill: var(--surface);
      --cut-line: var(--border-subtle);
      --cut-notch: var(--accent);
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 15px 16px;
      min-inline-size: 0;
    }

    .card-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 10px;
    }

    .head-title {
      display: flex;
      align-items: center;
      gap: 8px;
      min-inline-size: 0;
    }

    .head-actions {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .head-icon {
      display: grid;
      place-items: center;
      inline-size: 24px;
      block-size: 24px;
      border: 1px solid var(--border-subtle);
      background: var(--accent-soft);
      color: var(--accent-text);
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
      font-size: 14px;
      font-weight: 700;
      color: var(--text);
    }

    .sub-note {
      margin: 2px 0 0;
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .count-pill,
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
      white-space: nowrap;
    }

    .ok-pill.ok {
      border-color: var(--good);
      background: color-mix(in oklab, var(--good) 12%, transparent);
      color: var(--good);
    }

    .ok-pill.warn {
      border-color: var(--warn);
      background: color-mix(in oklab, var(--warn) 14%, transparent);
      color: var(--warn);
    }

    .ok-pill.high {
      border-color: var(--bad);
      background: color-mix(in oklab, var(--bad) 14%, transparent);
      color: var(--bad);
    }

    .ok-dot,
    .rest-dot {
      inline-size: 6px;
      block-size: 6px;
      border-radius: 50%;
      background: currentColor;
      flex: none;
    }

    .no-sticks {
      margin: 0;
      padding: 10px 12px;
      border: 1px solid var(--warn);
      background: color-mix(in oklab, var(--warn) 10%, transparent);
      color: var(--text);
      font-size: 12.5px;
    }

    /* Grid-paper dual-reticle workbench */
    .visual-stage {
      flex: 1 1 auto;
      display: grid;
      grid-template-columns: minmax(0, 1.25fr) minmax(108px, 0.72fr) minmax(0, 1.25fr);
      align-content: center;
      align-items: end;
      gap: 10px;
      padding: 16px 16px 10px;
      border: 1px solid var(--border-subtle);
      background-color: var(--surface-raised);
      background-image:
        linear-gradient(
          to right,
          color-mix(in oklab, var(--border) 22%, transparent) 1px,
          transparent 1px
        ),
        linear-gradient(
          to bottom,
          color-mix(in oklab, var(--border) 22%, transparent) 1px,
          transparent 1px
        );
      background-size: 18px 18px;
      user-select: none;
    }

    .stage-footer {
      grid-column: 1 / -1;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 6px 12px;
      padding-block-start: 8px;
      border-block-start: 1px dashed var(--border-subtle);
      font-size: 11px;
      color: var(--text-muted);
    }

    .reticle-wrap {
      position: relative;
      display: grid;
      place-items: center;
      inline-size: 100%;
      max-inline-size: 260px;
      margin-inline: auto;
    }

    .reticle {
      inline-size: 100%;
      block-size: auto;
      display: block;
    }

    .ring-outer {
      fill: color-mix(in oklab, var(--surface) 78%, transparent);
      stroke: var(--border);
      stroke-width: 1.2;
    }

    .ring-inner,
    .ring-fine {
      fill: none;
      stroke: var(--border-subtle);
      stroke-width: 1;
    }

    .ring-thresh {
      fill: none;
      stroke: var(--warn);
      stroke-width: 1.25;
      stroke-dasharray: 3.5 3;
      opacity: 0.85;
    }

    .axis-line {
      stroke: var(--border-subtle);
      stroke-width: 1;
    }

    .dz-fill {
      fill: color-mix(in oklab, var(--accent) 16%, transparent);
      stroke: var(--accent);
      stroke-width: 1.3;
    }

    .drift-ring {
      fill: none;
      stroke: var(--extra);
      stroke-width: 1.4;
      stroke-dasharray: 2 2;
    }

    .drift-ring.high {
      stroke: var(--bad);
    }

    .rel-dot {
      fill: color-mix(in oklab, var(--accent) 28%, transparent);
      stroke: var(--accent-text);
      stroke-width: 1.1;
    }

    .rel-dot.warn {
      fill: color-mix(in oklab, var(--warn) 35%, transparent);
      stroke: var(--warn);
    }

    .rel-dot.bad {
      fill: color-mix(in oklab, var(--bad) 38%, transparent);
      stroke: var(--bad);
    }

    .live-ray {
      stroke: var(--accent);
      stroke-width: 1.4;
      opacity: 0.7;
    }

    .live-ray.clamped {
      stroke-dasharray: 3 2;
    }

    .center-ring {
      fill: var(--surface);
      stroke: var(--accent);
      stroke-width: 1.8;
    }

    .center-ring.standby {
      stroke: var(--border);
    }

    .center-dot {
      fill: var(--accent);
    }

    .center-dot.high {
      fill: var(--bad);
    }

    .center-dot.standby {
      fill: var(--text-muted);
    }

    .ring-text {
      font-family: var(--font-mono);
      font-size: 9px;
      fill: var(--text-muted);
    }

    .thresh-text {
      fill: var(--warn);
      font-weight: 700;
    }

    .offset-tag {
      position: absolute;
      inset-block-start: 6px;
      inset-inline-start: 6px;
      padding: 2px 6px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
      color: var(--text);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .center-pad {
      display: flex;
      align-items: center;
      justify-content: center;
      align-self: end;
      min-inline-size: 0;
      padding-block-end: 4px;
    }

    .pad-mini {
      position: relative;
      flex: 0 1 146px;
      inline-size: 100%;
      container-type: inline-size;
    }

    @media (max-width: 48em) {
      .visual-stage {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 10px;
      }

      .center-pad {
        grid-column: 1 / -1;
        order: -1;
        align-self: center;
        padding-block: 0 8px;
        border-block-end: 1px dashed var(--border-subtle);
      }

      .pad-mini {
        flex: 0 1 164px;
      }
    }

    /* Right-side Left stick & Right stick result cards */
    .stick-card {
      --cut-notch: var(--extra);
      gap: 10px;
    }

    .side-badge {
      display: grid;
      place-items: center;
      inline-size: 20px;
      block-size: 20px;
      border: 1px solid var(--border-subtle);
      background: var(--accent-soft);
      color: var(--accent-text);
      font-family: var(--font-mono);
      font-size: 11px;
      font-weight: 700;
      flex: none;
    }

    .stick-head {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-block-size: 24px;
      min-inline-size: 0;
    }

    .stick-head h2 {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .rest-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-inline-size: 0;
      max-inline-size: 100%;
      padding: 2px 7px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 10.5px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .rest-badge.ok {
      border-color: var(--good);
      color: var(--good);
    }

    .rest-badge.move {
      border-color: var(--accent);
      color: var(--accent-text);
    }

    .rest-badge.warn {
      border-color: var(--warn);
      color: var(--warn);
    }

    .rest-badge.high {
      border-color: var(--bad);
      color: var(--bad);
    }

    .metric-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, auto));
      justify-content: space-between;
      gap: 6px 10px;
      margin: 0;
    }

    .metric-row dt {
      font-size: 10.5px;
      color: var(--text-muted);
      margin-block-end: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .metric-row dd {
      margin: 0;
      font-size: 15px;
      font-weight: 700;
      color: var(--text);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .metric-row dd.num {
      font-family: var(--font-mono);
    }

    .metric-row dd.accent-val {
      color: var(--accent-text);
    }

    .metric-row dd.bad-val {
      color: var(--bad);
    }

    .coord-line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
      font-family: var(--font-mono);
      font-size: 11px;
      font-variant-numeric: tabular-nums;
      color: var(--text-muted);
    }

    .coord-pair {
      display: inline-flex;
      align-items: baseline;
      white-space: nowrap;
    }

    /* Reserve room for +/- signs at rest so moving the stick never shifts the row. */
    .coord-num {
      display: inline-block;
      inline-size: 6ch;
      text-align: end;
    }

    .coord-out {
      font-weight: 700;
      color: var(--good);
    }

    .coord-out.leaking {
      color: var(--warn);
    }

    .coord-dz {
      margin-inline-start: auto;
      padding: 0 5px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--accent-text);
      font-size: 10.5px;
      font-weight: 700;
    }

    .estimate-note {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin: 0;
      padding: 8px 10px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      font-size: 12px;
      color: var(--text-muted);
    }

    .legend-items {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 12px;
    }

    .legend-items span {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    .leg-ring,
    .leg-dot,
    .leg-max,
    .leg-thresh {
      display: inline-block;
      inline-size: 9px;
      block-size: 9px;
      border-radius: 50%;
    }

    .leg-ring {
      border: 1.5px solid var(--accent-text);
      background: color-mix(in oklab, var(--accent) 22%, transparent);
    }

    .leg-dot {
      background: var(--accent);
    }

    .leg-max {
      border: 1.5px dashed var(--extra);
    }

    .leg-thresh {
      border: 1.5px dashed var(--warn);
    }

    /* Unified Dead Zone + Offset per Release panel beneath the reticles */
    .dz-panel {
      display: grid;
      gap: 10px;
      padding: 12px 14px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .dz-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 12px;
      padding-block-end: 10px;
      border-block-end: 1px solid var(--border-subtle);
    }

    .rec-inline {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 6px 8px;
    }

    .rec-label {
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .rec-big {
      font-family: var(--font-mono);
      font-size: 24px;
      font-weight: 700;
      line-height: 1;
      color: var(--accent-text);
      font-variant-numeric: tabular-nums;
    }

    .rec-pair {
      display: inline-flex;
      align-items: baseline;
      gap: 5px;
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }

    .rec-pair strong {
      color: var(--text);
    }

    .action-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 5px 10px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      color: var(--text);
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 600;
      cursor: pointer;
    }

    .action-btn :global(.icon) {
      inline-size: 13px;
      block-size: 13px;
    }

    .action-btn:hover:not(:disabled) {
      border-color: var(--accent);
      color: var(--accent-text);
    }

    .action-btn:disabled {
      opacity: 0.45;
      cursor: default;
    }

    .strip-section {
      display: grid;
      gap: 8px;
    }

    .strip-head {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .strip-chart {
      display: grid;
      gap: 16px;
      padding-block: 16px 2px;
    }

    .strip-row {
      display: grid;
      grid-template-columns: 22px minmax(0, 1fr);
      align-items: center;
      gap: 8px;
    }

    .row-side {
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-muted);
      text-align: center;
    }

    .strip-track {
      position: relative;
      block-size: 46px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
    }

    .strip-track:has(.strip-range:focus-visible) {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }

    .safe-band {
      position: absolute;
      inset-block: 0;
      inset-inline-start: 0;
      background: color-mix(in oklab, var(--accent) 14%, transparent);
      pointer-events: none;
    }

    .thresh-line {
      position: absolute;
      inset-block: 0;
      inline-size: 0;
      border-inline-start: 1.5px dashed var(--warn);
      pointer-events: none;
    }

    .rec-line {
      position: absolute;
      inset-block: 0;
      inline-size: 0;
      border-inline-start: 1.5px dashed var(--text-muted);
      opacity: 0.85;
      z-index: 2;
      pointer-events: none;
    }

    .rec-pill {
      position: absolute;
      inset-block-start: -12px;
      inset-inline-start: 0;
      transform: translateX(-50%);
      padding: 0 4px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 9.5px;
      font-weight: 600;
      line-height: 1.35;
      white-space: nowrap;
    }

    .strip-bar {
      position: absolute;
      inset-block-end: 0;
      background: color-mix(in oklab, var(--accent) 72%, transparent);
      z-index: 2;
      pointer-events: none;
    }

    .strip-bar.warn {
      background: color-mix(in oklab, var(--warn) 82%, transparent);
    }

    .strip-bar.bad {
      background: color-mix(in oklab, var(--bad) 85%, transparent);
    }

    .strip-count {
      position: absolute;
      inset-block-end: calc(100% + 1px);
      inset-inline-start: 50%;
      transform: translateX(-50%);
      font-family: var(--font-mono);
      font-size: 9px;
      font-weight: 700;
      line-height: 1;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .dz-line {
      position: absolute;
      inset-block: 0;
      inline-size: 2px;
      background: var(--accent);
      transform: translateX(-50%);
      z-index: 3;
      pointer-events: none;
    }

    .dz-pill {
      position: absolute;
      inset-block-start: -12px;
      inset-inline-start: 50%;
      transform: translateX(-50%);
      padding: 0 4px;
      background: var(--accent);
      color: var(--on-accent);
      font-family: var(--font-mono);
      font-size: 9.5px;
      font-weight: 700;
      line-height: 1.4;
      white-space: nowrap;
    }

    .dz-grip {
      position: absolute;
      inset-block-end: 0;
      inset-inline-start: 50%;
      inline-size: 9px;
      block-size: 9px;
      background: var(--accent);
      border: 1.5px solid var(--surface);
      transform: translate(-50%, 50%) rotate(45deg);
      transition: transform 0.1s ease;
    }

    .strip-track:hover .dz-grip,
    .strip-track:has(.strip-range:active) .dz-grip {
      transform: translate(-50%, 50%) rotate(45deg) scale(1.2);
    }

    .strip-range {
      position: absolute;
      inset-block: -12px -8px;
      inset-inline: 0;
      inline-size: 100%;
      block-size: calc(100% + 20px);
      margin: 0;
      opacity: 0;
      cursor: ew-resize;
      z-index: 5;
      appearance: none;
    }

    .strip-range::-webkit-slider-thumb {
      appearance: none;
      inline-size: 2px;
      block-size: 100%;
    }

    .strip-range::-moz-range-thumb {
      inline-size: 2px;
      block-size: 100%;
      border: 0;
    }

    .scale-row {
      display: flex;
      justify-content: space-between;
      padding-inline-start: 30px;
      font-family: var(--font-mono);
      font-size: 10px;
      color: var(--text-muted);
    }

    .warn-tick {
      color: var(--warn);
      font-weight: 700;
    }

    .verdict-line {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 9px 11px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      font-size: 12px;
      line-height: 1.45;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }

    .verdict-line.warn {
      border-color: var(--warn);
      background: color-mix(in oklab, var(--warn) 10%, transparent);
      color: var(--text);
    }

    .dz-panel .verdict-line:not(.warn) {
      background: var(--surface);
    }

    .verdict-icon {
      display: grid;
      place-items: center;
      flex: none;
      inline-size: 16px;
      block-size: 16px;
      margin-block-start: 1px;
      border: 1px solid currentColor;
      border-radius: 50%;
      font-family: var(--font-mono);
      font-size: 10px;
      font-weight: 700;
    }

    /* Per-release 40-slot sparkline history */
    .history-rows {
      position: relative;
      display: grid;
      gap: 10px;
      margin-block: auto;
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

    .hist-tip {
      inset-block-start: -8px;
      inset-inline-start: 50%;
      transform: translate(-50%, -100%);
    }

    .hist-row {
      display: grid;
      grid-template-columns: 22px minmax(0, 1fr);
      align-items: center;
      gap: 8px;
    }

    .hist-track {
      position: relative;
      block-size: 44px;
      padding: 4px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      overflow: hidden;
    }

    .hist-thresh {
      position: absolute;
      inset-inline: 0;
      border-block-start: 1px dashed var(--warn);
      opacity: 0.7;
      pointer-events: none;
    }

    .hist-dz {
      position: absolute;
      inset-inline: 0;
      border-block-start: 1px solid var(--accent);
      opacity: 0.55;
      pointer-events: none;
    }

    .hist-bars {
      position: relative;
      z-index: 1;
      display: grid;
      grid-template-columns: repeat(40, minmax(0, 1fr));
      align-items: end;
      gap: 2px;
      block-size: 100%;
    }

    .hist-slot {
      block-size: 3px;
      background: color-mix(in oklab, var(--border) 35%, transparent);
    }

    .hist-slot.filled {
      background: var(--accent);
      cursor: crosshair;
    }

    .hist-slot.filled.warn {
      background: var(--warn);
    }

    .hist-slot.filled.bad {
      background: var(--bad);
    }

    .hist-slot.filled.hovered {
      outline: 1px solid var(--text);
      outline-offset: 1px;
    }

    /* 8-direction compass test coverage arcs & counter */
    .sector-arc {
      fill: none;
      stroke: color-mix(in oklab, var(--border) 42%, transparent);
      stroke-width: 3;
      stroke-linecap: round;
    }

    .sector-arc.tested.ok {
      stroke: var(--good);
    }

    .sector-arc.tested.warn {
      stroke: var(--warn);
    }

    .sector-arc.tested.bad {
      stroke: var(--bad);
    }

    .dir-tag {
      position: absolute;
      inset-block-start: 6px;
      inset-inline-end: 6px;
      padding: 2px 6px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 10.5px;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }

    .dir-tag.done {
      border-color: var(--good);
      color: var(--good);
    }

    /* Compact 1-line diagnosis strip with ? hover/focus tooltip */
    .stick-diag {
      display: flex;
      align-items: center;
      gap: 7px;
      margin-block-start: auto;
      padding: 6px 8px;
      border: 1px solid var(--border-subtle);
      border-inline-start: 3px solid var(--accent);
      background: var(--surface-raised);
      font-size: 11.5px;
      line-height: 1.3;
      min-inline-size: 0;
    }

    .stick-diag.ok {
      border-inline-start-color: var(--good);
    }

    .stick-diag.warn {
      border-inline-start-color: var(--warn);
    }

    .stick-diag.high {
      border-inline-start-color: var(--bad);
    }

    .diag-dot {
      inline-size: 6px;
      block-size: 6px;
      border-radius: 50%;
      background: var(--accent);
      flex: none;
    }

    .stick-diag.ok .diag-dot {
      background: var(--good);
    }

    .stick-diag.warn .diag-dot {
      background: var(--warn);
    }

    .stick-diag.high .diag-dot {
      background: var(--bad);
    }

    .diag-title {
      flex: 1 1 auto;
      min-inline-size: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      color: var(--text);
    }

    .diag-tip-wrap {
      position: relative;
      flex: none;
    }

    .diag-q {
      display: grid;
      place-items: center;
      inline-size: 17px;
      block-size: 17px;
      padding: 0;
      border: 1px solid var(--border-subtle);
      border-radius: 50%;
      background: var(--surface);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 10px;
      font-weight: 700;
      line-height: 1;
      cursor: help;
    }

    .diag-q:hover,
    .diag-q:focus-visible {
      border-color: var(--accent);
      color: var(--accent-text);
    }

    .diag-pop {
      position: absolute;
      inset-block-end: calc(100% + 6px);
      inset-inline-end: 0;
      inline-size: min(240px, 70vw);
      padding: 8px 10px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
      box-shadow: 0 6px 18px var(--shadow);
      font-size: 11.5px;
      line-height: 1.45;
      opacity: 0;
      pointer-events: none;
      transform: translateY(3px);
      transition:
        opacity 0.12s ease,
        transform 0.12s ease;
      z-index: 20;
    }

    .diag-tip-wrap:hover .diag-pop,
    .diag-tip-wrap:focus-within .diag-pop {
      opacity: 1;
      pointer-events: auto;
      transform: translateY(0);
    }

    /* Quick game dead-zone presets & Apply recommended */
    .preset-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
    }

    .preset-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }

    .preset-chip {
      padding: 3px 7px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 11px;
      cursor: pointer;
    }

    .preset-chip strong {
      color: var(--text);
    }

    .preset-chip:hover {
      border-color: var(--accent);
      color: var(--text);
    }

    .preset-chip.active {
      border-color: var(--accent);
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    .preset-chip.active strong {
      color: var(--accent-text);
    }

    .scale-toggle {
      display: inline-flex;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .scale-toggle button {
      padding: 1px 6px;
      border: 0;
      background: transparent;
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 10px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
    }

    .scale-toggle button.active {
      background: var(--accent-soft);
      color: var(--accent-text);
    }

    /* Fixed-height per-stick Smart Viewport: 5× Center zoom at rest ↔ Live X/Y wave while moving */
    .smart-box {
      display: grid;
      gap: 5px;
      min-inline-size: 0;
    }

    .smart-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }

    .smart-label {
      font-family: var(--font-mono);
      font-size: 10.5px;
      color: var(--text-muted);
      white-space: nowrap;
    }

    .pane-wrap {
      position: relative;
      min-inline-size: 0;
    }

    .zoom-svg,
    .wave-svg {
      display: block;
      inline-size: 100%;
      block-size: 92px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .zoom-dz {
      fill: color-mix(in oklab, var(--accent) 11%, transparent);
      stroke: color-mix(in oklab, var(--accent) 55%, transparent);
      stroke-width: 1;
    }

    .zoom-half-ring {
      fill: none;
      stroke: var(--border-subtle);
      stroke-width: 0.9;
      stroke-dasharray: 2 2.5;
    }

    .zoom-label {
      font-family: var(--font-mono);
      font-size: 9.5px;
      fill: var(--text-muted);
    }

    .wave-dz-band {
      fill: color-mix(in oklab, var(--accent) 13%, transparent);
    }

    .wave-zero {
      stroke: var(--border-subtle);
      stroke-width: 1;
    }

    .wave-guide {
      stroke: color-mix(in oklab, var(--border) 55%, transparent);
      stroke-width: 0.8;
      stroke-dasharray: 2 3;
    }

    .wave-line-x,
    .wave-line-y {
      fill: none;
      stroke-width: 1.6;
      stroke-linejoin: round;
      vector-effect: non-scaling-stroke;
    }

    .wave-line-x {
      stroke: var(--accent);
    }

    .wave-line-y {
      stroke: var(--extra);
    }

    .pane-tag {
      position: absolute;
      padding: 0 4px;
      background: color-mix(in oklab, var(--surface) 84%, transparent);
      font-family: var(--font-mono);
      font-size: 9.5px;
      font-variant-numeric: tabular-nums;
      line-height: 1.4;
      color: var(--text-muted);
      white-space: nowrap;
      pointer-events: none;
    }

    .pane-tag.top-start {
      inset-block-start: 4px;
      inset-inline-start: 5px;
    }

    .pane-tag.top-end {
      inset-block-start: 4px;
      inset-inline-end: 5px;
    }

    .pane-tag.bot-start {
      inset-block-end: 4px;
      inset-inline-start: 5px;
    }

    .wave-legend {
      display: inline-flex;
      gap: 6px;
      font-weight: 700;
    }

    .wl-txt-x {
      color: var(--accent-text);
    }

    .wl-txt-y {
      color: var(--extra-text);
    }

    /* Dedicated Snapback / Rebound Overshoot Card */
    .snap-meters {
      display: grid;
      gap: 10px;
      margin-block: auto;
      padding: 12px 12px 10px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .snap-row {
      display: grid;
      grid-template-columns: 22px minmax(0, 1fr) 84px;
      align-items: center;
      gap: 8px;
    }

    .snap-track {
      position: relative;
      block-size: 22px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
    }

    .snap-mark {
      position: absolute;
      inset-block: 0;
      inline-size: 0;
      z-index: 1;
      pointer-events: none;
    }

    .snap-mark.warn {
      border-inline-start: 1.5px dashed var(--warn);
      opacity: 0.75;
    }

    .snap-mark.bad {
      border-inline-start: 1.5px dashed var(--bad);
      opacity: 0.75;
    }

    .snap-fill {
      position: absolute;
      inset-block: 4px;
      inset-inline-start: 0;
      background: color-mix(in oklab, var(--accent) 55%, transparent);
      border-inline-end: 2px solid var(--accent);
      z-index: 2;
    }

    .snap-fill.warn {
      background: color-mix(in oklab, var(--warn) 38%, transparent);
      border-inline-end-color: var(--warn);
    }

    .snap-fill.bad {
      background: color-mix(in oklab, var(--bad) 42%, transparent);
      border-inline-end-color: var(--bad);
    }

    .snap-latest-dot {
      position: absolute;
      inset-block-start: 50%;
      inline-size: 7px;
      block-size: 7px;
      border-radius: 50%;
      background: var(--text);
      border: 1.5px solid var(--surface);
      transform: translate(-50%, -50%);
      z-index: 3;
    }

    .snap-nums {
      display: grid;
      justify-items: end;
      gap: 1px;
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
      white-space: nowrap;
    }

    .snap-peak {
      display: inline-flex;
      align-items: baseline;
      gap: 4px;
    }

    .snap-peak small {
      font-size: 10px;
      color: var(--text-muted);
    }

    .snap-peak strong {
      font-size: 12.5px;
      font-weight: 700;
      color: var(--text);
    }

    .snap-peak strong.warn-val {
      color: var(--warn);
    }

    .snap-peak strong.bad-val {
      color: var(--bad);
    }

    .snap-last {
      font-size: 10px;
      color: var(--text-muted);
    }

    .snap-scale {
      position: relative;
      block-size: 14px;
      margin-inline-start: 30px;
      margin-inline-end: 92px;
      font-family: var(--font-mono);
      font-size: 10px;
      color: var(--text-muted);
    }

    .snap-tick {
      position: absolute;
      inset-block-start: 0;
      line-height: 1.4;
      white-space: nowrap;
    }

    .snap-tick.mid {
      transform: translateX(-50%);
    }

    .snap-tick.end {
      transform: translateX(-100%);
    }

    .snap-api-note {
      margin: 0;
      font-size: 11.5px;
      line-height: 1.45;
      color: var(--text-muted);
    }
  }
</style>
