// Prepares a release of the website (docs/plan.md, Releases): sets its version in
// web/package.json, and writes its release notes to dist/padbench-web-<version>.md, from the
// commits since the last web-v tag that reach the website. `just version-web` runs it, with the
// bump to make, such as alpha or minor, or the version to release, or neither for the next after
// web/package.json's, as 0.1.0-alpha.6 to 0.1.0-alpha.7, or 1.0.0 to 1.0.1. The release workflow,
// .github/workflows/release-web.yml, then commits the version, tags it and deploys; run on its own,
// it shows what a release would say.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const packageJson = join(repo, 'web', 'package.json');
const address = 'https://github.com/aaronding/padbench';

/** The website's tags name the part they release, as web-v0.1.0-alpha.1. */
export const TAG_PREFIX = 'web-v';

/** The folders whose changes reach the website, and so its release notes. */
export const WEBSITE_PATHS = ['web', 'worker', 'shared'];

/** A version as semver reads it: three numbers, then any pre-release identifiers. */
export interface Version {
  core: [number, number, number];
  pre: string[];
}

export function parseVersion(text: string): Version | undefined {
  const match =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/.exec(
      text
    );
  if (!match) return undefined;
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] ? match[4].split('.') : []
  };
}

export function formatVersion({ core, pre }: Version): string {
  return core.join('.') + (pre.length > 0 ? `-${pre.join('.')}` : '');
}

/** Semver's order: below zero when a comes first. A pre-release comes before its plain version. */
export function compareVersions(a: Version, b: Version): number {
  for (let i = 0; i < 3; i++) {
    if (a.core[i] !== b.core[i]) return a.core[i] - b.core[i];
  }
  if (a.pre.length === 0 || b.pre.length === 0) return b.pre.length - a.pre.length;
  for (let i = 0; i < Math.min(a.pre.length, b.pre.length); i++) {
    const [x, y] = [a.pre[i], b.pre[i]];
    if (x === y) continue;
    const [xn, yn] = [/^\d+$/.test(x), /^\d+$/.test(y)];
    if (xn && yn) return Number(x) - Number(y);
    if (xn !== yn) return xn ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return a.pre.length - b.pre.length;
}

/** The next version: the next pre-release of the same kind, or else the next patch. */
export function nextVersion({ core, pre }: Version): Version {
  if (pre.length === 0) return { core: [core[0], core[1], core[2] + 1], pre: [] };
  const last = pre[pre.length - 1];
  return /^\d+$/.test(last)
    ? { core, pre: [...pre.slice(0, -1), String(Number(last) + 1)] }
    : { core, pre: [...pre, '1'] };
}

/**
 * The website's stages, in order, which its versions never go back through: alphas, then betas,
 * both 0.x versions numbered from 1, as 0.2.0-alpha.1 and 0.4.0-beta.2, then releases, from 1.0.0
 * on, with no alphas or betas after.
 */
export const STAGES = ['alpha', 'beta', 'release'] as const;
export type Stage = (typeof STAGES)[number];

export function stageOf({ pre }: Version): Stage | undefined {
  if (pre.length === 0) return 'release';
  return pre[0] === 'alpha' || pre[0] === 'beta' ? pre[0] : undefined;
}

const named = (stage: Stage) => (stage === 'alpha' ? 'an alpha' : `a ${stage}`);

/** Refuses a version that is none of the website's, as STAGES has them. */
export function checkShape(version: Version) {
  const { core, pre } = version;
  const text = formatVersion(version);
  const stage = stageOf(version);
  if (!stage) {
    throw new Error(
      `${text} is neither an alpha, a beta nor a release, as 0.2.0-alpha.1, 0.2.0-beta.1 or 1.0.0.`
    );
  }
  if (stage === 'release') {
    if (core[0] === 0) {
      throw new Error(`${text} is a 0.x release, but a 0.x version is an alpha or a beta.`);
    }
    return;
  }
  if (core[0] !== 0) {
    throw new Error(
      `${text} is ${named(stage)} from 1.0.0 on, but every version from 1.0.0 is a release.`
    );
  }
  if (pre.length !== 2 || !/^[1-9]\d*$/.test(pre[1])) {
    const example = formatVersion({ core, pre: [stage, '1'] });
    throw new Error(`${text} is not numbered as ${named(stage)} is, as ${example}.`);
  }
}

/**
 * The bumps a release can ask for instead of a version: alpha or beta, the next of that stage, as
 * 0.2.0-alpha.1 to 0.2.0-alpha.2 or 0.2.0-beta.1; fix or minor, that number raised in the same
 * stage, as 0.2.0-alpha.1 to 0.3.0-alpha.1 for minor; major, the next major release, as
 * 0.4.0-beta.2 to 1.0.0, or 1.2.3 to 2.0.0.
 */
export const BUMPS = ['alpha', 'beta', 'fix', 'minor', 'major'] as const;
export type Bump = (typeof BUMPS)[number];

export function isBump(text: string): text is Bump {
  return (BUMPS as readonly string[]).includes(text);
}

export function bumpVersion(version: Version, bump: Bump): Version {
  const { core, pre } = version;
  const stage = pre.length > 0 ? [pre[0], '1'] : [];
  switch (bump) {
    case 'fix':
      return { core: [core[0], core[1], core[2] + 1], pre: stage };
    case 'minor':
      return { core: [core[0], core[1] + 1, 0], pre: stage };
    case 'major':
      return { core: [core[0] + 1, 0, 0], pre: [] };
  }
  return pre[0] === bump ? nextVersion(version) : { core, pre: [bump, '1'] };
}

/**
 * The version to release: the bump asked for, or the version, or the next after
 * web/package.json's. It must be one of the website's versions, in the same stage as the latest,
 * web/package.json's or the newest tagged, or a later one, with 1.0.0 the first release. It must
 * also be untagged, no older than web/package.json's, and newer than every version already tagged.
 */
export function chooseVersion(asked: string | undefined, current: string, tags: string[]): string {
  const now = parseVersion(current);
  if (!now) throw new Error(`web/package.json's version, ${current}, is not a semver version.`);
  const chosen = !asked
    ? nextVersion(now)
    : isBump(asked)
      ? bumpVersion(now, asked)
      : parseVersion(asked);
  if (!chosen) {
    throw new Error(
      `${asked} is neither a bump (${BUMPS.join(', ')}) nor a semver version, such as 1.0.0.`
    );
  }
  const version = formatVersion(chosen);
  checkShape(chosen);

  const newest = tags
    .filter((tag) => tag.startsWith(TAG_PREFIX))
    .map((tag) => parseVersion(tag.slice(TAG_PREFIX.length)))
    .filter((tagged) => tagged !== undefined)
    .sort(compareVersions)
    .at(-1);
  const latest = newest && compareVersions(newest, now) > 0 ? newest : now;
  const [from, to] = [stageOf(latest), stageOf(chosen)];
  if (from && to && STAGES.indexOf(to) < STAGES.indexOf(from)) {
    throw new Error(
      `${version} is ${named(to)}, but ${formatVersion(latest)} is ${named(from)} already: the ` +
        `website goes from alphas to betas to releases, never back.`
    );
  }
  if (to === 'release' && (!newest || stageOf(newest) !== 'release') && version !== '1.0.0') {
    throw new Error(`${version} would be the website's first release, which is 1.0.0.`);
  }

  if (tags.includes(TAG_PREFIX + version)) throw new Error(`${version} is already tagged.`);
  if (compareVersions(chosen, now) < 0) {
    throw new Error(`${version} is older than web/package.json's version, ${current}.`);
  }
  if (newest && compareVersions(chosen, newest) <= 0) {
    throw new Error(`${version} is not newer than the last tagged, ${formatVersion(newest)}.`);
  }
  return version;
}

/** One commit, as git log gives it: its short hash and its subject. */
export interface Commit {
  hash: string;
  subject: string;
}

/** The subject of the commit the release workflow makes to set the version. */
export const RELEASE_SUBJECT = 'Release the website as ';

/**
 * The release notes: each commit's subject, newest first, but for the commits that set an earlier
 * release's version, and the full comparison on GitHub.
 */
export function releaseNotes(
  version: string,
  previous: string | undefined,
  all: Commit[],
  date: string
): string {
  const commits = all.filter(({ subject }) => !subject.startsWith(RELEASE_SUBJECT));
  const lines = [`The website as deployed to https://padbench.com on ${date}.`, ''];
  lines.push(previous ? `## Changes since ${previous}` : '## Changes', '');
  if (commits.length === 0) lines.push('Nothing in the website changed.');
  for (const { hash, subject } of commits) lines.push(`- ${subject} (${hash})`);
  if (previous) {
    lines.push(
      '',
      `**Every commit:** ${address}/compare/${TAG_PREFIX}${previous}...${TAG_PREFIX}${version}`
    );
  }
  return `${lines.join('\n')}\n`;
}

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: 'pipe' }).trim();
}

function main() {
  const text = readFileSync(packageJson, 'utf8');
  const { version: current } = JSON.parse(text) as { version: string };
  const tags = git('tag', '--list', `${TAG_PREFIX}*`).split('\n').filter(Boolean);
  let version: string;
  try {
    version = chooseVersion(process.argv[2] || undefined, current, tags);
  } catch (error) {
    console.error((error as Error).message);
    process.exit(1);
  }

  // The last web-v tag the commit descends from, which the notes count from.
  let previous: string | undefined;
  try {
    previous = git('describe', '--tags', '--abbrev=0', `--match=${TAG_PREFIX}*`, 'HEAD').slice(
      TAG_PREFIX.length
    );
  } catch {
    previous = undefined;
  }
  const range = previous ? [`${TAG_PREFIX}${previous}..HEAD`] : ['HEAD'];
  const log = git('log', '--no-merges', '--format=%h%x09%s', ...range, '--', ...WEBSITE_PATHS);
  const commits = log
    .split('\n')
    .filter(Boolean)
    .map((line) => {
      const [hash, ...subject] = line.split('\t');
      return { hash, subject: subject.join('\t') };
    });

  if (version !== current) {
    writeFileSync(packageJson, text.replace(/"version": "[^"]*"/, `"version": "${version}"`));
  }
  const dist = join(repo, 'dist');
  mkdirSync(dist, { recursive: true });
  const notes = join(dist, `padbench-web-${version}.md`);
  const date = new Date().toISOString().slice(0, 10);
  writeFileSync(notes, releaseNotes(version, previous, commits, date));
  console.log(
    `The website's version goes from ${current} to ${version}, and its notes are in ` +
      `dist/padbench-web-${version}.md.`
  );
}

// Run by `just version-web`; the website's tests import the functions above without running it.
// Both paths are compared as real ones, since Node resolves the links in the script's, such as a
// Windows junction, and argv keeps them.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
