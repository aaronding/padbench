// Prepares a release of the website (docs/plan.md, Releases): sets its version in
// web/package.json, and writes its release notes to dist/padbench-web-<version>.md, from the
// commits since the last web-v tag that reach the website. `just version-web` runs it, with the
// version to release, or none for the next after web/package.json's, as 0.1.0-alpha.6 to
// 0.1.0-alpha.7, or 0.1.0 to 0.1.1. The release workflow, .github/workflows/release-web.yml, then
// commits the version, tags it and deploys; run on its own, it shows what a release would say.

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
 * The version to release: the one asked for, or the next after web/package.json's. It must be
 * untagged, no older than web/package.json's, and newer than every version already tagged.
 */
export function chooseVersion(asked: string | undefined, current: string, tags: string[]): string {
  const now = parseVersion(current);
  if (!now) throw new Error(`web/package.json's version, ${current}, is not a semver version.`);
  const chosen = asked ? parseVersion(asked) : nextVersion(now);
  if (!chosen) throw new Error(`${asked} is not a semver version, such as 0.1.0-beta.1.`);
  const version = formatVersion(chosen);
  if (tags.includes(TAG_PREFIX + version)) throw new Error(`${version} is already tagged.`);
  if (compareVersions(chosen, now) < 0) {
    throw new Error(`${version} is older than web/package.json's version, ${current}.`);
  }
  const newest = tags
    .filter((tag) => tag.startsWith(TAG_PREFIX))
    .map((tag) => parseVersion(tag.slice(TAG_PREFIX.length)))
    .filter((tagged) => tagged !== undefined)
    .sort(compareVersions)
    .at(-1);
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
    `The website's version is ${version}, and its notes are in dist/padbench-web-${version}.md.`
  );
}

// Run by `just version-web`; the website's tests import the functions above without running it.
// Both paths are compared as real ones, since Node resolves the links in the script's, such as a
// Windows junction, and argv keeps them.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
