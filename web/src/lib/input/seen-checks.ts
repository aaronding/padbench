// Automatic upload of Check every control results and guided capture maps on padbench.com alone
// (docs/plan.md, Sending a pad's details and Privacy). Loaded only with the check dialog, Controller
// tab, and guided capture (never on the first paint), and invoked only when the page is running on
// padbench.com (where controllers.report is set by the root layout).

import { deviceKey, type DeviceInfo } from './contract';
import { hasNumbered, type ControlMap } from './control-map';
import { numberingOf } from './gamepad';
import type { Declared, Named } from './seen';
import type { Numbering } from '$lib/model/models';
import type { CheckStep, PadCheck } from '$lib/model/pad-check';

const NAME_LIMIT = 128;
const MAPPING_LIMIT = 16;
const DETAILS_LIMIT = 30_000;

/** What is posted to POST /api/checks (worker/src/checks.ts). */
export interface CheckReport {
  source: 'gamepad' | 'webhid' | 'keyboard';
  ids: string | null;
  name: string | null;
  xinput: boolean;
  mapping: string | null;
  buttons: number;
  axes: number;
  named: Exclude<Named, 'headset'>;
  kind: 'check' | 'map' | 'capture';
  done: number;
  total: number;
  skipped: string[];
  absent: string[];
  map?: Pick<ControlMap, 'map' | 'repeats'>;
  numbering?: Numbering | null;
  details: string | null;
}

function deviceBase(
  info: DeviceInfo,
  declared: Declared = info
):
  | Pick<
      CheckReport,
      'source' | 'ids' | 'name' | 'xinput' | 'mapping' | 'buttons' | 'axes' | 'named'
    >
  | undefined {
  const { source, vendor, product } = info;
  if (source !== 'gamepad' && source !== 'webhid' && source !== 'keyboard') return undefined;
  if (info.recording !== undefined) return undefined;
  const { reported } = info;
  const named: Exclude<Named, 'headset'> =
    info.named !== undefined ? info.named : hasNumbered(info) ? 'none' : 'source';
  return {
    source,
    ids: vendor !== undefined && product !== undefined ? deviceKey(vendor, product) : null,
    name: info.name?.slice(0, NAME_LIMIT) ?? null,
    xinput: reported?.xinput === true,
    mapping: reported?.mapping.slice(0, MAPPING_LIMIT) ?? null,
    buttons: reported?.buttons ?? declared.buttons.length,
    axes: reported?.axes ?? declared.axes.length,
    named
  };
}

function mapPayload(
  info: DeviceInfo,
  map: ControlMap,
  agent: string
): Required<Pick<CheckReport, 'map' | 'numbering'>> {
  const numbering = info.source === 'webhid' ? 'hid' : (numberingOf(info, agent) ?? null);
  return {
    map: { map: map.map, ...(map.repeats && { repeats: [...map.repeats] }) },
    numbering
  };
}

/** Builds a report for a finished or stopped Check every control run, or undefined for sources
 * that never send (engine or played-back recordings). */
export function checkReportOf(
  info: DeviceInfo,
  check: PadCheck,
  options: {
    declared?: Declared;
    map?: ControlMap;
    details?: string | null;
    stepKey: (step: CheckStep) => string;
    agent?: string;
  }
): CheckReport | undefined {
  const base = deviceBase(info, options.declared);
  if (!base) return undefined;
  const agent = options.agent ?? navigator.userAgent;
  const hasMap =
    check.mapping && options.map !== undefined && Object.keys(options.map.map).length > 0;
  const details =
    options.details === undefined || options.details === null
      ? null
      : options.details.slice(0, DETAILS_LIMIT);
  return {
    ...base,
    ...(hasMap ? { named: 'capture' as const, ...mapPayload(info, options.map!, agent) } : {}),
    kind: check.mapping ? 'map' : 'check',
    done: check.done,
    total: check.steps.length,
    skipped: check.skipped.map(options.stepKey),
    absent: check.absent.map(options.stepKey),
    details
  };
}

/** Builds a report for a guided capture that named an unnamed pad. */
export function captureReportOf(
  info: DeviceInfo,
  map: ControlMap,
  options: { declared?: Declared; agent?: string } = {}
): CheckReport | undefined {
  if (Object.keys(map.map).length === 0) return undefined;
  const base = deviceBase(info, options.declared);
  if (!base) return undefined;
  const agent = options.agent ?? navigator.userAgent;
  return {
    ...base,
    named: 'capture',
    kind: 'capture',
    done: 0,
    total: 0,
    skipped: [],
    absent: [],
    ...mapPayload(info, map, agent),
    details: null
  };
}

/** Posts a check result to padbench.com and resolves to whether the server accepted it (2xx). */
export function sendCheck(report: CheckReport, fetchFn: typeof fetch = fetch): Promise<boolean> {
  return fetchFn('/api/checks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(report),
    keepalive: true
  }).then(
    (response) => response.ok,
    () => false
  );
}
