// What `just seen` makes of the controllers seen (docs/plan.md, Privacy): the rows grouped into the
// devices that sent them, how many devices each system, browser, country, referrer, controller
// and source counts, what each day or week saw, and the pads the page could not name. A device is told from another by the network its address is in and by its browser
// and system, so one person reloading the page, or coming back, is one device, and so are the
// addresses an IPv6 home's device moves between. People behind one IPv4 address with the same
// browser and system count as one, and someone whose relay or VPN changes its address as several.

/** A controller seen, as `just seen` reads it. */
export type SeenRow = {
  received: string;
  source: 'gamepad' | 'webhid';
  ids: string | null;
  name: string | null;
  xinput: 0 | 1;
  /** How the page read it, each null in rows kept before they were sent (worker/src/seen.ts). */
  mapping: string | null;
  buttons: number | null;
  axes: number | null;
  named: string | null;
  /** The host of the site that led to padbench, empty where the browser named none, and null in
   * rows kept before it was sent. */
  referrer: string | null;
  ip: string | null;
  browser: string | null;
  system: string | null;
  country: string | null;
  city: string | null;
  network: string | null;
};

/** The rows one device sent, oldest first, numbered by when each device was first seen. */
export type Device = {
  number: number;
  /** The network its address is in: an IPv4 address, or an IPv6 /64. */
  address: string | null;
  /** When it was first seen, which its rows no longer say once `since` has narrowed them. */
  first: string;
  /** First known referral across all retained rows, even in a narrower date window. */
  referrer: string | null;
  rows: SeenRow[];
};

/** The network an address is in, as far as telling devices apart goes: an IPv4 address itself,
 * since a home shares one, and an IPv6 address's first four groups, its /64, which a home keeps
 * while its devices change their own addresses. */
export function networkOf(ip: string): string {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const front = head ? head.split(':') : [];
  const back = tail ? tail.split(':') : [];
  const groups =
    tail === undefined
      ? front
      : [...front, ...Array(8 - front.length - back.length).fill('0'), ...back];
  return `${groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':')}::/64`;
}

/** The rows grouped into devices, by the network their address is in and their browser and
 * system, numbered from the first seen; a row without an address is a device of its own. */
export function devicesOf(rows: readonly SeenRow[]): Device[] {
  const oldestFirst = [...rows].sort((a, b) => a.received.localeCompare(b.received));
  const byKey = new Map<string, Device>();
  const devices: Device[] = [];
  for (const row of oldestFirst) {
    const address = row.ip === null ? null : networkOf(row.ip);
    const key = address === null ? undefined : `${address} ${row.browser} ${row.system}`;
    let device = key === undefined ? undefined : byKey.get(key);
    if (!device) {
      device = {
        number: devices.length + 1,
        address,
        first: row.received,
        referrer: null,
        rows: []
      };
      devices.push(device);
      if (key !== undefined) byKey.set(key, device);
    }
    if (!device.referrer && row.referrer !== null) device.referrer = row.referrer;
    device.rows.push(row);
  }
  return devices;
}

/**
 * What tells controllers apart, learnt from all the rows: a pad's ids where it has them, and for a
 * pad whose browser gives its name but no ids, as Safari, the ids the other rows give that name,
 * where they give it only one; and what to call each kind, the first name any of its rows gives,
 * since a kind's first row may give none.
 */
export function controllersOf(rows: readonly SeenRow[]): {
  kindOf(row: SeenRow): string;
  labelOf(kind: string): string;
} {
  const idsByName = new Map<string, Set<string>>();
  for (const { ids, name } of rows) {
    if (ids !== null && name !== null)
      idsByName.set(name, (idsByName.get(name) ?? new Set()).add(ids));
  }
  const kindOf = (row: SeenRow) => {
    if (row.ids !== null) return row.ids;
    const ids = row.name === null ? undefined : idsByName.get(row.name);
    if (ids?.size === 1) return [...ids][0];
    return row.name ?? (row.xinput ? 'xinput' : 'unknown');
  };
  const names = new Map<string, string>();
  const unnamed = new Map<string, string>();
  for (const row of [...rows].sort((a, b) => a.received.localeCompare(b.received))) {
    const kind = kindOf(row);
    if (row.name !== null) {
      if (!names.has(kind)) names.set(kind, row.name);
    } else if (!unnamed.has(kind)) unnamed.set(kind, row.xinput ? 'an XInput pad' : kind);
  }
  return { kindOf, labelOf: (kind) => names.get(kind) ?? unnamed.get(kind) ?? kind };
}

/** What named the pad's controls, in words, for `named` as the page sends it: the map, or where
 * none did, that the page could only number them, with how many. `source`, where the source named
 * them itself and nothing follows, and a row kept before it was sent, which says nothing. */
export const NAMED_BY: Readonly<Record<string, string>> = {
  record: 'its record',
  ids: 'its ids',
  capture: 'a capture',
  sdl: 'SDL_GameControllerDB',
  recording: 'its recording',
  guess: 'a guess'
};

/** The site that led a device to padbench: the first its rows name, `none` where they say the
 * browser named none, and nothing where they were all kept before it was sent. */
export function referrerOf(device: Device): string | undefined {
  if (device.referrer === null) return undefined;
  return device.referrer || 'none';
}

export function readingOf(row: SeenRow): string | undefined {
  if (row.named === null || row.named === 'source') return undefined;
  if (row.named === 'none') {
    const counts = `${row.buttons ?? '?'} buttons and ${row.axes ?? '?'} axes`;
    return row.mapping === 'standard' ? `numbered, ${counts}` : `unmapped, ${counts}`;
  }
  // What the page set aside as no controller, and shows no tab for.
  if (row.named === 'headset') return 'a headset';
  return `named by ${NAMED_BY[row.named] ?? row.named}`;
}

/** How many devices count each of what `of` gives for a device, most first, a device counted
 * once for each different one it gives. */
export function tally(
  devices: readonly Device[],
  of: (device: Device) => string[]
): [string, number][] {
  const counts = new Map<string, number>();
  for (const device of devices) {
    for (const value of new Set(of(device))) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** The devices with only their rows received at `from` or later, as 2026-12-01, without those it
 * leaves none: each keeps its number and when it was first seen. */
export function since(devices: readonly Device[], from: string): Device[] {
  return devices
    .map((device) => ({ ...device, rows: device.rows.filter((row) => row.received >= from) }))
    .filter((device) => device.rows.length > 0);
}

/** One UTC day or week of what was seen, a week named by its Monday: how many devices, how many of
 * them were first seen in it, how many addresses and rows, and where the trend is split, how many
 * devices count each value. Rows are kept 90 days, so a device back after longer counts as new. */
export type Span = {
  start: string;
  devices: number;
  newcomers: number;
  addresses: number;
  rows: number;
  by: Map<string, number>;
};

/** The day a time is on, or the Monday of its week, in UTC, as 2026-12-07. */
export function startOf(received: string, every: 'day' | 'week'): string {
  const day = received.slice(0, 10);
  if (every === 'day') return day;
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
  return at.toISOString().slice(0, 10);
}

/**
 * What each UTC day or week saw, oldest first, from the first with a row to the last and those
 * between that saw nothing: a device and an address counted once in each they sent a row in, and a
 * device once for each different value `by` gives its rows there, a row it gives none left out.
 */
export function trendOf(
  devices: readonly Device[],
  every: 'day' | 'week',
  by?: (device: Device, row: SeenRow) => string | undefined
): Span[] {
  type Seen = { devices: Set<Device>; addresses: Set<string>; rows: number; by: Set<string> };
  const seen = new Map<string, Seen>();
  for (const device of devices) {
    for (const row of device.rows) {
      const start = startOf(row.received, every);
      const on = seen.get(start) ?? {
        devices: new Set(),
        addresses: new Set(),
        rows: 0,
        by: new Set()
      };
      on.devices.add(device);
      if (row.ip !== null) on.addresses.add(row.ip);
      on.rows += 1;
      const value = by?.(device, row);
      // A device's number and a value, which no value's own text can be taken for.
      if (value !== undefined) on.by.add(JSON.stringify([device.number, value]));
      seen.set(start, on);
    }
  }
  const starts = [...seen.keys()].sort();
  const [first, last] = [starts[0], starts.at(-1)];
  if (first === undefined || last === undefined) return [];
  const spans: Span[] = [];
  const step = every === 'day' ? 1 : 7;
  for (let at = new Date(`${first}T00:00:00Z`); ; at.setUTCDate(at.getUTCDate() + step)) {
    const start = at.toISOString().slice(0, 10);
    const on = seen.get(start);
    const counts = new Map<string, number>();
    for (const pair of on?.by ?? []) {
      const [, value] = JSON.parse(pair) as [number, string];
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
    spans.push({
      start,
      devices: on?.devices.size ?? 0,
      newcomers: [...(on?.devices ?? [])].filter((device) => startOf(device.first, every) === start)
        .length,
      addresses: on?.addresses.size ?? 0,
      rows: on?.rows ?? 0,
      by: counts
    });
    if (start >= last) return spans;
  }
}

/** A kind of pad the page could not name: how many devices and rows showed it so, when it last
 * was, how the page read it, and how many devices count each browser and system it was on. */
export type Unmapped = {
  kind: string;
  devices: number;
  rows: number;
  last: string;
  readings: string[];
  where: [string, number][];
};

/**
 * The pads the page could only number, or guessed at, by kind, those most devices showed first and
 * then the latest: what to map next. A row the purge kept past its 90 days has no address left, so
 * it is a device of its own, and such a pad's devices are then its rows.
 */
export function unmappedOf(
  devices: readonly Device[],
  kindOf: (row: SeenRow) => string
): Unmapped[] {
  const unnamed = (row: SeenRow) => row.named === 'none' || row.named === 'guess';
  const kinds = new Set(devices.flatMap((device) => device.rows.filter(unnamed).map(kindOf)));
  return [...kinds]
    .map((kind) => {
      const showed = devices
        .map((device) => device.rows.filter((row) => unnamed(row) && kindOf(row) === kind))
        .filter((rows) => rows.length > 0);
      const rows = showed.flat();
      const on = new Map<string, number>();
      for (const its of showed) {
        for (const where of new Set(
          its.map((row) => `${row.browser ?? '?'} on ${row.system ?? '?'}`)
        ))
          on.set(where, (on.get(where) ?? 0) + 1);
      }
      return {
        kind,
        devices: showed.length,
        rows: rows.length,
        last: rows
          .map((row) => row.received)
          .sort()
          .at(-1)!,
        readings: [...new Set(rows.flatMap((row) => readingOf(row) ?? []))],
        where: [...on].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      };
    })
    .sort((a, b) => b.devices - a.devices || b.last.localeCompare(a.last));
}
