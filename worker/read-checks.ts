// `just checks`: prints Check every control results and player-submitted maps sent from
// padbench.com (docs/plan.md, Sending a pad's details and Privacy), newest first, from
// padbench.com's database or with --local from `just worker-dev`'s. Shows usage counts (total
// checks, distinct visitors or devices, breakdown by kind/controller/browser) followed by the
// latest results with their details text; --rows prints a compact one-line summary per check, and
// --maps aggregates unverified player maps with visitor agreement counts.

import {
  checkControllersOf,
  checkDevicesOf,
  checkTally,
  checkVisitorsOf,
  mapsOf,
  parseList,
  type CheckRow
} from './checks-view.ts';
import { newestRows, readArgs, type Count } from './read.ts';

const SOURCES = { gamepad: 'Gamepad API', webhid: 'WebHID', keyboard: 'Keyboard' };
const VIEWS = ['--maps', '--rows'] as const;

const args = readArgs(
  'just checks [count|all] [--maps | --rows] [--since=days] [--devices] [--local]',
  [...VIEWS, '--devices'],
  ['--since']
);
const viewCount = VIEWS.filter((flag) => args.flags.has(flag)).length;
const window = args.options.get('--since');
if (viewCount > 1 || (window !== undefined && !/^[1-9]\d*$/.test(window))) args.fail();

const byDevice = args.flags.has('--devices');
const [one, many] = byDevice ? ['device', 'devices'] : ['visitor', 'visitors'];

const kept: CheckRow[] = [...newestRows<CheckRow>('checks', args.local)];
const from =
  window === undefined
    ? undefined
    : new Date(Date.now() - (Number(window) - 1) * 86_400_000).toISOString().slice(0, 10);
const rows = from === undefined ? kept : kept.filter((row) => row.received >= from);
const within = from === undefined ? '' : ` in the latest ${window} day${window === '1' ? '' : 's'}`;

if (rows.length === 0) {
  console.log(from === undefined ? 'No check results yet.' : `No check results${within}.`);
  process.exit(0);
}

const groups = byDevice ? checkDevicesOf(rows) : checkVisitorsOf(rows);
const identified = groups.filter((group) => group.address !== null);
const unattributed = rows.filter((row) => row.ip === null).length;
const controllers = checkControllersOf(kept);
const latest = <T>(list: readonly T[], count: Count): T[] =>
  count === 'all' ? [...list] : list.slice(0, count);
const time = (received: string) => received.slice(0, 16).replace('T', ' ');
const plural = (n: number, singular: string, pluralWord: string) =>
  `${n} ${n === 1 ? singular : pluralWord}`;
const whereSeen = (row: CheckRow) =>
  row.browser !== null || row.system !== null
    ? `${row.browser ?? '?'} on ${row.system ?? '?'}`
    : '-';
const place = (row: CheckRow) =>
  [row.city, row.country].filter((part) => part !== null).join(', ') || '-';
const padLabel = (kind: string) => {
  const label = controllers.labelOf(kind);
  return /^[0-9a-f]{4}:[0-9a-f]{4}$/.test(kind) && kind !== label ? `${label}  ${kind}` : label;
};
const table = (cells: string[][], indent = '') => {
  const widths = (cells[0] ?? []).map((_, i) => Math.max(...cells.map((row) => row[i].length)));
  return cells.map(
    (row) =>
      indent + row.map((cell, i) => (i < row.length - 1 ? cell.padEnd(widths[i]) : cell)).join('  ')
  );
};

const kinds = ['check', 'map', 'capture'] as const;
const kindSummary = kinds
  .map((k) => [k, rows.filter((r) => r.kind === k).length] as const)
  .filter(([, n]) => n > 0)
  .map(([k, n]) => `${n} ${k}`)
  .join(', ');

console.log(
  `${plural(rows.length, 'check', 'checks')}${within}${within && ','} since ` +
    `${time(rows.at(-1)!.received)} UTC, from ${plural(identified.length, one, many)} with addresses` +
    `${unattributed ? ` and ${plural(unattributed, 'row', 'rows')} without` : ''} (${kindSummary}).`
);

if (args.flags.has('--maps')) {
  const maps = mapsOf(groups, controllers.kindOf);
  if (maps.length === 0) {
    console.log(`\nNo maps from players' checks${within}.`);
    process.exit(0);
  }
  const shown = latest(maps, args.count ?? 20);
  console.log(
    `\n${shown.length === maps.length ? 'Every map' : `The ${shown.length} maps of the pads most ${many} sent one of, of the ${maps.length}`} ` +
      "players' checks made, last sent in UTC. Each is a player's, unverified: a record takes one " +
      'only marked "unverified": "players" (web/models/README.md).'
  );
  for (const found of shown) {
    const numbering = found.numbering
      ? `${found.numbering} numbering`
      : "the browser's own numbering";
    console.log(
      `\n${padLabel(found.kind)}\n  ${plural(found.count, one, many)} with addresses, ${plural(found.unattributed, 'row', 'rows')} without, ${plural(found.rows, 'row', 'rows')} in all, last ${time(found.last)}, ` +
        `in ${numbering}, submissions on ${found.where.map(([where, n]) => `${where} ${n}`).join(', ')}\n  ${found.map}`
    );
  }
  process.exit(0);
}

if (args.flags.has('--rows')) {
  console.log('\nThe latest, in UTC:\n');
  const shown = latest(rows, args.count ?? 20).map((row) => [
    time(row.received),
    row.kind,
    row.kind === 'capture' ? '-' : `${row.done}/${row.total}`,
    SOURCES[row.source],
    whereSeen(row),
    place(row),
    padLabel(controllers.kindOf(row)),
    row.map ? 'mapped' : ''
  ]);
  for (const line of table(shown)) console.log(line.trimEnd());
  process.exit(0);
}

const itself = (value: string) => value;
const summary = (pairs: [string, number][], named: (value: string) => string, shown = 8) => {
  const listed = pairs.slice(0, shown).map(([value, n]) => `${named(value)} ${n}`);
  return pairs.length > shown
    ? `${listed.join(', ')}, and ${pairs.length - shown} more`
    : listed.join(', ');
};
const tallies: [string, [string, number][], (value: string) => string][] = [
  ['Kinds', checkTally(identified, (g) => g.rows.map((r) => r.kind)), itself],
  [
    'Controllers',
    checkTally(identified, (g) => g.rows.map(controllers.kindOf)),
    controllers.labelOf
  ],
  ['Sources', checkTally(identified, (g) => g.rows.map((r) => SOURCES[r.source])), itself],
  ['Systems', checkTally(identified, (g) => g.rows.map((r) => r.system ?? 'unknown')), itself],
  ['Browsers', checkTally(identified, (g) => g.rows.map((r) => r.browser ?? 'unknown')), itself]
];
console.log(`\nHow many ${many} with addresses each counts${within}:\n`);
for (const line of table(
  tallies.map(([what, pairs, named]) => [what, summary(pairs, named)]),
  '  '
))
  console.log(line);

const shown = latest(rows, args.count ?? 10);
console.log(
  `\n${shown.length === rows.length ? 'Every check' : `The latest ${shown.length} checks`}, newest first, in UTC:`
);
for (const row of shown) {
  const progress =
    row.kind === 'capture' ? 'capture' : `${row.done}/${row.total} done (${row.kind})`;
  console.log(
    `\n── ${time(row.received)} UTC · ${padLabel(controllers.kindOf(row))} · ${SOURCES[row.source]} · ${whereSeen(row)} · ${place(row)} · ${progress}`
  );
  const skipped = parseList(row.skipped);
  const absent = parseList(row.absent);
  if (skipped.length > 0) console.log(`Skipped: ${skipped.join(', ')}`);
  if (absent.length > 0) console.log(`Absent: ${absent.join(', ')}`);
  if (row.map !== null) {
    const numbering = row.numbering ? `${row.numbering} numbering` : "browser's own numbering";
    console.log(`Map (${numbering}, unverified): ${row.map}`);
  }
  if (row.details !== null) console.log(`\n${row.details.replace(/^/gm, '    ')}`);
}
