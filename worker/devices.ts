// What `just seen` makes of the controllers seen (docs/plan.md, Privacy): the rows grouped into the
// devices that sent them, and how many devices each system, browser, country, referrer, controller
// and source counts. A device is told from another by the network its address is in and by its browser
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
      device = { number: devices.length + 1, address, rows: [] };
      devices.push(device);
      if (key !== undefined) byKey.set(key, device);
    }
    device.rows.push(row);
  }
  return devices;
}

/**
 * What tells controllers apart, learnt from all the rows: a pad's ids where it has them, and for a
 * pad whose browser gives its name but no ids, as Safari, the ids the other rows give that name,
 * where they give it only one; and what to call each kind, its first name seen.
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
  const labels = new Map<string, string>();
  for (const row of [...rows].sort((a, b) => a.received.localeCompare(b.received))) {
    const kind = kindOf(row);
    if (!labels.has(kind)) labels.set(kind, row.name ?? (row.xinput ? 'an XInput pad' : kind));
  }
  return { kindOf, labelOf: (kind) => labels.get(kind) ?? kind };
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
  const said = device.rows.filter((row) => row.referrer !== null);
  if (said.length === 0) return undefined;
  return said.find((row) => row.referrer !== '')?.referrer ?? 'none';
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
