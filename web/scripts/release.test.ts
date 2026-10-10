import { describe, expect, it } from 'vitest';
import {
  bumpVersion,
  chooseVersion,
  compareVersions,
  nextVersion,
  parseVersion,
  releaseNotes
} from './release';

// How a release of the website picks its version and writes its notes (docs/plan.md, Releases).

const version = (text: string) => {
  const parsed = parseVersion(text);
  if (!parsed) throw new Error(`${text} does not parse`);
  return parsed;
};

describe('parseVersion', () => {
  it('reads plain and pre-release versions', () => {
    expect(parseVersion('1.2.3')).toEqual({ core: [1, 2, 3], pre: [] });
    expect(parseVersion('0.1.0-alpha.6')).toEqual({ core: [0, 1, 0], pre: ['alpha', '6'] });
  });

  it('refuses what semver refuses', () => {
    for (const text of ['1.2', 'v1.2.3', '01.2.3', '1.2.3-', '1.2.3-alpha..1', '1.2.3 ', '']) {
      expect(parseVersion(text)).toBeUndefined();
    }
  });
});

describe('compareVersions', () => {
  it('follows semver precedence', () => {
    const order = [
      '0.1.0-alpha',
      '0.1.0-alpha.2',
      '0.1.0-alpha.10',
      '0.1.0-alpha.beta',
      '0.1.0-beta.1',
      '0.1.0-rc.1',
      '0.1.0',
      '0.1.1',
      '0.2.0',
      '1.0.0'
    ];
    for (let i = 0; i < order.length - 1; i++) {
      expect(compareVersions(version(order[i]), version(order[i + 1]))).toBeLessThan(0);
      expect(compareVersions(version(order[i + 1]), version(order[i]))).toBeGreaterThan(0);
    }
    expect(compareVersions(version('0.1.0-alpha.6'), version('0.1.0-alpha.6'))).toBe(0);
  });
});

describe('nextVersion', () => {
  it('counts on a pre-release, or the patch of a plain version', () => {
    expect(nextVersion(version('0.1.0-alpha.6'))).toEqual(version('0.1.0-alpha.7'));
    expect(nextVersion(version('0.1.0-alpha.9'))).toEqual(version('0.1.0-alpha.10'));
    expect(nextVersion(version('0.1.0-beta'))).toEqual(version('0.1.0-beta.1'));
    expect(nextVersion(version('0.1.0'))).toEqual(version('0.1.1'));
  });
});

describe('bumpVersion', () => {
  it('counts on the stage asked for, or starts the betas', () => {
    expect(bumpVersion(version('0.2.0-alpha.1'), 'alpha')).toEqual(version('0.2.0-alpha.2'));
    expect(bumpVersion(version('0.2.0-alpha.3'), 'beta')).toEqual(version('0.2.0-beta.1'));
    expect(bumpVersion(version('0.2.0-beta.1'), 'beta')).toEqual(version('0.2.0-beta.2'));
  });

  it('raises fix or minor in the same stage', () => {
    expect(bumpVersion(version('0.1.0-alpha.10'), 'minor')).toEqual(version('0.2.0-alpha.1'));
    expect(bumpVersion(version('0.2.0-alpha.1'), 'fix')).toEqual(version('0.2.1-alpha.1'));
    expect(bumpVersion(version('0.2.3-beta.2'), 'minor')).toEqual(version('0.3.0-beta.1'));
    expect(bumpVersion(version('1.2.3'), 'fix')).toEqual(version('1.2.4'));
    expect(bumpVersion(version('1.2.3'), 'minor')).toEqual(version('1.3.0'));
  });

  it('takes major to the next major release, 1.0.0 from the alphas and betas', () => {
    expect(bumpVersion(version('0.2.0-alpha.1'), 'major')).toEqual(version('1.0.0'));
    expect(bumpVersion(version('0.4.0-beta.2'), 'major')).toEqual(version('1.0.0'));
    expect(bumpVersion(version('1.2.3'), 'major')).toEqual(version('2.0.0'));
  });
});

describe('chooseVersion', () => {
  const tags = ['web-v0.1.0-alpha.4', 'web-v0.1.0-alpha.5'];

  it('takes the next after the current version when none is asked for', () => {
    expect(chooseVersion(undefined, '0.1.0-alpha.6', tags)).toBe('0.1.0-alpha.7');
  });

  it('takes the bump asked for', () => {
    expect(chooseVersion('alpha', '0.1.0-alpha.6', tags)).toBe('0.1.0-alpha.7');
    expect(chooseVersion('beta', '0.1.0-alpha.6', tags)).toBe('0.1.0-beta.1');
    expect(chooseVersion('minor', '0.1.0-alpha.6', tags)).toBe('0.2.0-alpha.1');
    expect(chooseVersion('major', '0.4.0-beta.2', ['web-v0.4.0-beta.2'])).toBe('1.0.0');
    expect(chooseVersion('minor', '1.0.0', ['web-v1.0.0'])).toBe('1.1.0');
  });

  it('takes the version asked for, including the current one when it is untagged', () => {
    expect(chooseVersion('0.1.0-beta.1', '0.1.0-alpha.6', tags)).toBe('0.1.0-beta.1');
    expect(chooseVersion('0.1.0-alpha.6', '0.1.0-alpha.6', tags)).toBe('0.1.0-alpha.6');
    expect(chooseVersion('1.0.0', '0.4.0-beta.2', ['web-v0.4.0-beta.2'])).toBe('1.0.0');
  });

  it('refuses a version already tagged, older or not semver', () => {
    expect(() => chooseVersion(undefined, '0.1.0-alpha.4', tags)).toThrow('already tagged');
    expect(() => chooseVersion('0.1.0-alpha.3', '0.1.0-alpha.2', tags)).toThrow('not newer');
    expect(() => chooseVersion('0.1.0-alpha.5', '0.1.0-alpha.6', [])).toThrow('older');
    expect(() => chooseVersion('rc', '0.1.0-alpha.6', tags)).toThrow('nor a semver');
    expect(() => chooseVersion(undefined, 'next', tags)).toThrow('not a semver');
  });

  it('refuses a version that is no alpha, beta or release of the website', () => {
    const refusals = {
      '0.3.0': 'a 0.x version is an alpha or a beta',
      '1.0.0-beta.1': 'every version from 1.0.0 is a release',
      '0.3.0-rc.1': 'neither an alpha, a beta nor a release',
      '0.3.0-alpha': 'not numbered as an alpha is, as 0.3.0-alpha.1',
      '0.3.0-beta.0': 'not numbered as a beta is',
      '0.3.0-alpha.1.2': 'not numbered as an alpha is'
    };
    for (const [asked, reason] of Object.entries(refusals)) {
      expect(() => chooseVersion(asked, '0.2.0-alpha.1', tags)).toThrow(reason);
    }
  });

  it('never goes back a stage, and releases 1.0.0 first', () => {
    const betas = [...tags, 'web-v0.2.0-beta.1'];
    expect(() => chooseVersion('alpha', '0.2.0-beta.1', betas)).toThrow(
      '0.2.0-alpha.1 is an alpha, but 0.2.0-beta.1 is a beta already'
    );
    expect(() => chooseVersion('0.3.0-alpha.1', '0.2.0-beta.1', betas)).toThrow('never back');
    expect(() => chooseVersion('alpha', '0.2.0-alpha.1', betas)).toThrow('a beta already');
    expect(() => chooseVersion('beta', '1.0.0', ['web-v1.0.0'])).toThrow(
      'every version from 1.0.0 is a release'
    );
    expect(() => chooseVersion('2.0.0', '0.2.0-beta.1', betas)).toThrow(
      "2.0.0 would be the website's first release, which is 1.0.0."
    );
  });
});

describe('releaseNotes', () => {
  const commits = [
    { hash: '5325171', subject: 'Leave the trigger bars out of the Sticks tab' },
    { hash: '9ab04c4', subject: 'Shorten the landing to a headline' }
  ];

  it('lists each commit, and links every commit since the last release', () => {
    expect(releaseNotes('0.1.0-alpha.7', '0.1.0-alpha.6', commits, '2026-10-06')).toBe(
      [
        'The website as deployed to https://padbench.com on 2026-10-06.',
        '',
        '## Changes since 0.1.0-alpha.6',
        '',
        '- Leave the trigger bars out of the Sticks tab (5325171)',
        '- Shorten the landing to a headline (9ab04c4)',
        '',
        '**Every commit:** https://github.com/aaronding/padbench/compare/web-v0.1.0-alpha.6...web-v0.1.0-alpha.7',
        ''
      ].join('\n')
    );
  });

  it('leaves out the commit that set the last release', () => {
    const released = [
      ...commits,
      { hash: '1a2b3c4', subject: 'Release the website as 0.1.0-alpha.6' }
    ];
    expect(releaseNotes('0.1.0-alpha.7', '0.1.0-alpha.6', released, '2026-10-06')).toBe(
      releaseNotes('0.1.0-alpha.7', '0.1.0-alpha.6', commits, '2026-10-06')
    );
  });

  it('says so when nothing changed, and has no comparison for a first release', () => {
    const notes = releaseNotes('0.1.0', undefined, [], '2026-10-06');
    expect(notes).toContain('## Changes\n\nNothing in the website changed.\n');
    expect(notes).not.toContain('compare');
  });
});
