<!--
  Live workbench for /stick-drift-test:
  - Shared top banner + controller sub-bar matching / and /polling-rate-test (ControllerTabs or
    single-pad label, SourceSwitch, Reset).
  - Left main card: dual zoomed center reticles (0..0.25 radius, matching RestTrace's STILL_WITHIN)
    flanking the live controller drawing (real LivePad when connected, XboxSeriesPreview in standby),
    plotting every recorded spring-back release dot, live stick position, drift radius, 0.10 high-
    drift threshold ring, and dynamic dead-zone circle; plus per-stick metrics (Drift, Direction,
    Rest jitter), interactive 0–30% dead-zone sliders, and live raw → post-dead-zone coordinates.
  - Right column:
    1. Theme-following Dead Zone Guide card with recommended dead zone (derived from RestTrace's
       drift + 3× typical wander), L/R breakdown, Apply recommended & Copy summary buttons,
       0..0.30 per-release strip chart with threshold and dead-zone markers, and live false-move
       verdict counts.
    2. Last-40 Per-Release history bar chart for L and R to expose intermittent drift, with hover
       tooltips per release.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { resolve } from '$app/paths';
  import type { Pathname } from '$app/types';
  import { NOT_DETECTED, STICKS_DRIFT } from '$lib/help/entries';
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
    combineReleases,
    countFalseMoves,
    directionOf,
    formatDriftSummary,
    projectReticle,
    readReleaseHistory,
    recommendedDeadZonePct,
    type DirectionKey
  } from '$lib/model/drift';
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
  }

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
    releases: []
  };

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

  // Interactive per-stick dead-zone simulator sliders (%).
  let leftDz = $state(DEFAULT_DEADZONE_PCT);
  let rightDz = $state(DEFAULT_DEADZONE_PCT);

  // Live snapshot for both sticks, refreshed on animation frames while a controller is connected.
  let leftStick = $state<StickView>(EMPTY_STICK);
  let rightStick = $state<StickView>(EMPTY_STICK);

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

  // Live animation loop reading current axes and RestTrace measurements.
  $effect(() => {
    const pad = controller;
    if (!pad) {
      leftStick = EMPTY_STICK;
      rightStick = EMPTY_STICK;
      return;
    }

    const leftXIdx = pad.info.axes.findIndex((a) => a.id === 'leftx');
    const leftYIdx = pad.info.axes.findIndex((a) => a.id === 'lefty');
    const rightXIdx = pad.info.axes.findIndex((a) => a.id === 'rightx');
    const rightYIdx = pad.info.axes.findIndex((a) => a.id === 'righty');

    const leftApprox = isAssumed('left');
    const rightApprox = isAssumed('right');

    let leftHistVer = -1;
    let rightHistVer = -1;
    let leftCompleted: Rest[] = [];
    let rightCompleted: Rest[] = [];

    function readSide(
      side: Side,
      xIdx: number,
      yIdx: number,
      approximate: boolean,
      now: number
    ): StickView {
      if (xIdx < 0 || yIdx < 0) return EMPTY_STICK;
      const x = normalizeAxis(pad!.info.axes[xIdx], pad!.axes[xIdx]);
      const y = normalizeAxis(pad!.info.axes[yIdx], pad!.axes[yIdx]);
      const trace = side === 'left' ? pad!.stats.left : pad!.stats.right;
      const rest = trace.rest(now);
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
        releases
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

    let frame = 0;
    const tick = () => {
      const now = performance.now() * 1000;
      const nextLeft = readSide('left', leftXIdx, leftYIdx, leftApprox, now);
      const nextRight = readSide('right', rightXIdx, rightYIdx, rightApprox, now);
      if (!sameStick(leftStick, nextLeft)) leftStick = nextLeft;
      if (!sameStick(rightStick, nextRight)) rightStick = nextRight;
      frame = requestAnimationFrame(tick);
    };
    tick();

    return () => cancelAnimationFrame(frame);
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

  function formatCoord(value: number): string {
    return Math.abs(value) < 0.0005 ? '0.000' : signedDecimal.format(value);
  }

  function resetAll(): void {
    controller?.stats.resetTraces();
    leftDz = DEFAULT_DEADZONE_PCT;
    rightDz = DEFAULT_DEADZONE_PCT;
    hoveredBar = null;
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
    return m.drift_ui_bar_tip({
      side: sideLabel,
      num: String(hoveredBar.index + 1),
      offset: `${decimal.format(item.offset)} (${percent.format(item.offset)})`,
      dir
    });
  });

  const href = (path: string) => resolve(localizeHref(path) as Pathname);
  const canApplyRecommended = $derived(
    (leftStick.recommendedPct !== undefined && leftStick.recommendedPct !== leftDz) ||
      (rightStick.recommendedPct !== undefined && rightStick.recommendedPct !== rightDz)
  );

  const stickRows = $derived([
    {
      side: 'left' as Side,
      sideShort: m.drift_ui_side_l(),
      title: m.drift_ui_left_stick(),
      stick: leftStick,
      out: leftOut,
      status: leftStatus,
      dz: leftDz,
      setDz: (v: number) => (leftDz = v)
    },
    {
      side: 'right' as Side,
      sideShort: m.drift_ui_side_r(),
      title: m.drift_ui_right_stick(),
      stick: rightStick,
      out: rightOut,
      status: rightStatus,
      dz: rightDz,
      setDz: (v: number) => (rightDz = v)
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
      <circle cx="100" cy="100" r={RETICLE_RADIUS} class="ring-outer" />
      <circle cx="100" cy="100" r={RETICLE_RADIUS * 0.8} class="ring-inner" />
      <circle cx="100" cy="100" r={THRESHOLD_R} class="ring-thresh" />
      <circle cx="100" cy="100" r={RETICLE_RADIUS * 0.2} class="ring-fine" />
      <line x1="100" y1="12" x2="100" y2="188" class="axis-line" />
      <line x1="12" y1="100" x2="188" y2="100" class="axis-line" />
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
          r="3.2"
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
        <circle cx={live.cx} cy={live.cy} r={live.clamped ? 5.5 : 5} class="center-ring" />
        <circle
          cx={live.cx}
          cy={live.cy}
          r="2.6"
          class="center-dot"
          class:high={stick.high && !stick.moved}
        />
      {:else}
        <circle cx="100" cy="100" r="5" class="center-ring standby" />
        <circle cx="100" cy="100" r="2.4" class="center-dot standby" />
      {/if}
      <text x="160" y="30" class="ring-text">0.25</text>
      <text x="168" y="96" class="ring-text">0.20</text>
      <text x="103" y={100 - THRESHOLD_R - 3} class="ring-text thresh-text">0.10</text>
    </svg>
    <span class="offset-tag" data-offset={side}>
      {stick.present ? decimal.format(stick.offset) : '—'}
    </span>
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

  <div class="drift-grid" data-empty-pad={controller ? undefined : ''}>
    <!-- LEFT MAIN CARD: Dual Zoomed Reticles + Live Controller + Per-Stick Metrics & Sliders -->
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
        <span class="status-pill" class:live={controller !== undefined}>
          {controller ? m.drift_ui_connected() : m.drift_ui_waiting()}
        </span>
      </div>

      {#if controller && !hasAnyStick}
        <p class="no-sticks" role="status">{m.drift_no_sticks()}</p>
      {/if}

      <!-- Zoomed 0..0.25 center reticles flanking the controller diagram -->
      <div class="visual-stage">
        {@render reticle('left', leftStick, leftDz)}

        <div class="center-pad" aria-hidden="true">
          <span class="leader"></span>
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
          <span class="leader"></span>
        </div>

        {@render reticle('right', rightStick, rightDz)}
      </div>

      <!-- Dual Stick Metrics & Dead-Zone Simulator Sliders -->
      <div class="sticks-split">
        {#each stickRows as row (row.side)}
          <div class="stick-col" data-stick-col={row.side}>
            <div class="stick-head">
              <h3>{row.title}</h3>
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

            <label class="dz-control">
              <span class="dz-label">{m.drift_ui_deadzone()}</span>
              <input
                type="range"
                min="0"
                max={MAX_DEADZONE_PCT}
                step="1"
                value={row.dz}
                aria-label="{row.title} {m.drift_ui_deadzone()}"
                oninput={(e) => row.setDz(Number(e.currentTarget.value))}
              />
              <span class="dz-val">
                <strong>{row.dz}%</strong>
                <small>{(row.dz / 100).toFixed(2)}</small>
              </span>
            </label>

            <div class="coord-line" data-coords={row.side}>
              <span class="coord-raw">
                {formatCoord(row.stick.x)}, {formatCoord(-row.stick.y)}
              </span>
              <span class="coord-arrow" aria-hidden="true">→</span>
              <span class="coord-out" class:leaking={row.stick.present && !row.out.inside}>
                {formatCoord(row.out.x)}, {formatCoord(-row.out.y)}
              </span>
            </div>
          </div>
        {/each}
      </div>

      {#if estimateNote && controller}
        <p class="estimate-note">
          <span aria-hidden="true">{m.sticks_estimate_mark()}</span>
          <span>{estimateNote}</span>
          {#if reach}<UsbReach device={controller.info.id} {reach} />{/if}
        </p>
      {/if}

      <div class="legend-bar">
        <div class="legend-items">
          <span><i class="leg-ring"></i>{m.drift_ui_legend_releases()}</span>
          <span><i class="leg-dot"></i>{m.drift_ui_legend_rest()}</span>
          <span><i class="leg-max"></i>{m.stick_drift()}</span>
          <span><i class="leg-thresh"></i>{m.drift_ui_legend_threshold()}</span>
        </div>
        <a
          class="missing"
          href={href(NOT_DETECTED)}
          target="_blank"
          rel="noopener"
          onclick={intoHelp}
        >
          {m.landing_missing()}
        </a>
      </div>
    </article>

    <!-- RIGHT COLUMN: Dead-Zone Recommendation Instrument + 40-Release History -->
    <div class="right-col">
      <article class="card cut result-card">
        <div class="card-head">
          <div class="head-title">
            <span class="head-icon" aria-hidden="true"><Icon name="crosshair" /></span>
            <h2>{m.drift_ui_dz_title()}</h2>
          </div>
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

        <div class="rec-hero">
          <div class="rec-main">
            <span class="rec-label">{m.drift_ui_dz_recommended()}</span>
            <span class="rec-big" data-recommended-dz>
              {recommendedShared !== undefined ? `${recommendedShared}%` : '—%'}
            </span>
          </div>
          <div class="rec-sides">
            <div class="rec-pair">
              <span>
                {m.drift_ui_side_l()}
                <strong>
                  {leftStick.recommendedPct !== undefined ? `${leftStick.recommendedPct}%` : '—%'}
                </strong>
              </span>
              <span>
                {m.drift_ui_side_r()}
                <strong>
                  {rightStick.recommendedPct !== undefined ? `${rightStick.recommendedPct}%` : '—%'}
                </strong>
              </span>
            </div>
            <span class="rec-hint">{m.drift_ui_dz_single_hint()}</span>
          </div>
        </div>

        <div class="rec-actions">
          <button
            type="button"
            class="action-btn"
            disabled={!canApplyRecommended}
            onclick={applyRecommended}
          >
            {m.drift_ui_apply_rec()}
          </button>
          <button
            type="button"
            class="action-btn copy-btn"
            disabled={!controller}
            onclick={copySummary}
          >
            <Icon name="copy" />
            <span>{copied ? m.drift_ui_copied() : m.drift_ui_copy_summary()}</span>
          </button>
        </div>

        <div class="strip-section">
          <div class="strip-head">
            <span>{m.drift_ui_dz_per_release()}</span>
            <span>{m.drift_ui_dz_one_dot()}</span>
          </div>

          <div class="strip-chart">
            {#each [{ label: m.drift_ui_side_l(), dz: leftDz, releases: leftStick.releases }, { label: m.drift_ui_side_r(), dz: rightDz, releases: rightStick.releases }] as row (row.label)}
              {@const dzPos = barPercent(row.dz / 100, DRIFT_BAR_SCALE)}
              <div class="strip-row">
                <span class="row-side">{row.label}</span>
                <div class="strip-track">
                  <span class="safe-band" style:inline-size="{dzPos}%"></span>
                  <span class="thresh-line" style:inset-inline-start="{THRESHOLD_PCT}%"></span>
                  {#each row.releases as rel, i (i)}
                    {@const tone = dotTone(rel.offset, row.dz)}
                    <span
                      class="strip-dot"
                      class:warn={tone === 'warn'}
                      class:bad={tone === 'bad'}
                      style:inset-inline-start="{barPercent(rel.offset, DRIFT_BAR_SCALE)}%"
                    ></span>
                  {/each}
                  <span class="dz-line" style:inset-inline-start="{dzPos}%">
                    <span class="dz-pill">{row.dz}%</span>
                  </span>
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
      </article>

      <!-- Per-Release Sparkline History Card (Last 40 releases) -->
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

    .drift-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.48fr) minmax(0, 1fr);
      gap: 14px;
      align-items: stretch;
    }

    .right-col {
      display: grid;
      gap: 14px;
      align-content: start;
    }

    @media (max-width: 64em) {
      .drift-grid {
        grid-template-columns: minmax(0, 1fr);
      }

      .right-col {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: stretch;
      }
    }

    @media (max-width: 48em) {
      .right-col {
        grid-template-columns: minmax(0, 1fr);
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
      gap: 14px;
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
      font-size: 14.5px;
      font-weight: 700;
      color: var(--text);
    }

    h3 {
      margin: 0;
      font-size: 13.5px;
      font-weight: 700;
      color: var(--text);
    }

    .sub-note {
      margin: 2px 0 0;
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .status-pill,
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

    .status-pill.live,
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

    /* Grid-paper dual-reticle stage */
    .visual-stage {
      flex: 1 1 auto;
      display: grid;
      grid-template-columns: minmax(0, 1.2fr) minmax(110px, 0.72fr) minmax(0, 1.2fr);
      align-items: center;
      gap: 10px;
      padding: 18px 16px;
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

    .reticle-wrap {
      position: relative;
      display: grid;
      place-items: center;
      inline-size: 100%;
      max-inline-size: 252px;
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
      align-self: end;
      gap: 6px;
      min-inline-size: 0;
      padding-block-end: 8px;
    }

    .leader {
      flex: 1 1 8px;
      block-size: 1px;
      border-block-start: 1px dashed var(--border);
      min-inline-size: 6px;
    }

    .pad-mini {
      position: relative;
      flex: 0 1 136px;
      inline-size: 100%;
      container-type: inline-size;
    }

    @media (max-width: 48em) {
      .visual-stage {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 12px 10px;
      }

      .center-pad {
        grid-column: 1 / -1;
        order: 3;
        align-self: center;
        justify-content: center;
        padding-block: 10px 0;
        border-block-start: 1px dashed var(--border-subtle);
      }

      .leader {
        display: none;
      }

      .pad-mini {
        flex: 0 1 180px;
      }
    }

    /* Per-stick metrics & dead-zone sliders */
    .sticks-split {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      padding-block-start: 2px;
    }

    @media (max-width: 44em) {
      .sticks-split {
        grid-template-columns: minmax(0, 1fr);
      }
    }

    .stick-col {
      display: grid;
      gap: 10px;
      padding: 12px 14px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
      min-inline-size: 0;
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

    .stick-head h3 {
      flex: none;
      white-space: nowrap;
    }

    .rest-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      min-inline-size: 0;
      max-inline-size: 100%;
      padding: 2px 7px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
      color: var(--text-muted);
      font-family: var(--font-mono);
      font-size: 11px;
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
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 8px;
      margin: 0;
    }

    .metric-row dt {
      font-size: 11px;
      color: var(--text-muted);
      margin-block-end: 2px;
      white-space: nowrap;
    }

    .metric-row dd {
      margin: 0;
      font-size: 16px;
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

    .dz-control {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 10px;
      font-size: 12px;
      color: var(--text-muted);
    }

    .dz-control input[type='range'] {
      inline-size: 100%;
      accent-color: var(--accent);
      cursor: pointer;
    }

    .dz-val {
      display: inline-flex;
      align-items: baseline;
      gap: 5px;
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
      color: var(--text);
      min-inline-size: 62px;
      justify-content: flex-end;
    }

    .dz-val strong {
      color: var(--accent-text);
      font-size: 12.5px;
    }

    .dz-val small {
      color: var(--text-muted);
      font-size: 11px;
    }

    .coord-line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      font-family: var(--font-mono);
      font-size: 11.5px;
      font-variant-numeric: tabular-nums;
      color: var(--text-muted);
    }

    .coord-out {
      font-weight: 700;
      color: var(--good);
    }

    .coord-out.leaking {
      color: var(--warn);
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

    .legend-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px 14px;
      padding-block-start: 8px;
      border-block-start: 1px solid var(--border-faint);
      font-size: 11.5px;
      color: var(--text-muted);
    }

    .legend-items {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 14px;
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

    .missing {
      font-family: var(--font-mono);
      font-size: 12px;
      font-weight: 600;
      color: var(--accent-text);
      text-decoration: none;
    }

    .missing:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    /* Right column: Dead zone guide instrument card */
    .result-card {
      --cut-notch: var(--extra);
    }

    .rec-hero {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 10px 16px;
      padding: 12px 14px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
    }

    .rec-main {
      display: flex;
      align-items: baseline;
      gap: 10px;
    }

    .rec-label {
      font-size: 12px;
      color: var(--text-muted);
    }

    .rec-big {
      font-family: var(--font-mono);
      font-size: 32px;
      font-weight: 700;
      line-height: 1;
      color: var(--accent-text);
      font-variant-numeric: tabular-nums;
    }

    .rec-sides {
      display: grid;
      gap: 2px;
      text-align: end;
    }

    .rec-pair {
      display: flex;
      justify-content: flex-end;
      gap: 12px;
      font-family: var(--font-mono);
      font-size: 12.5px;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }

    .rec-pair strong {
      color: var(--text);
    }

    .rec-hint {
      font-size: 11px;
      color: var(--text-muted);
    }

    .rec-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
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

    .copy-btn {
      margin-inline-start: auto;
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
      gap: 12px;
      padding: 14px 12px 10px;
      border: 1px solid var(--border-subtle);
      background: var(--surface-raised);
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
      block-size: 28px;
      border: 1px solid var(--border-subtle);
      background: var(--surface);
    }

    .safe-band {
      position: absolute;
      inset-block: 0;
      inset-inline-start: 0;
      background: color-mix(in oklab, var(--accent) 14%, transparent);
    }

    .thresh-line {
      position: absolute;
      inset-block: 0;
      inline-size: 0;
      border-inline-start: 1.5px dashed var(--warn);
    }

    .strip-dot {
      position: absolute;
      inset-block-start: 50%;
      inline-size: 7px;
      block-size: 7px;
      border-radius: 50%;
      background: var(--accent);
      border: 1px solid var(--surface);
      transform: translate(-50%, -50%);
      z-index: 2;
    }

    .strip-dot.warn {
      background: var(--warn);
    }

    .strip-dot.bad {
      background: var(--bad);
    }

    .dz-line {
      position: absolute;
      inset-block: 0;
      inline-size: 2px;
      background: var(--accent);
      transform: translateX(-50%);
      z-index: 3;
    }

    .dz-pill {
      position: absolute;
      inset-block-start: -11px;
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
  }
</style>
