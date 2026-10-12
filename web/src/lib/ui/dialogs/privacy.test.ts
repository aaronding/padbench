import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// /privacy lists every item PadBench keeps on the device (docs/plan.md, Privacy), so a new one
// fails here until PrivacyDialog.svelte lists it too, and it joins the list below.

/** Each key PadBench keeps in local storage, and the line of /privacy that says what it holds: the
 * player's settings, or what they told PadBench about each controller. */
const LISTED: Record<string, string> = {
  'padbench.mode': 'privacy_kept_settings',
  'padbench.skin': 'privacy_kept_settings',
  'padbench.notices': 'privacy_kept_settings',
  'padbench.panel': 'privacy_kept_settings',
  'padbench.keyboard': 'privacy_kept_settings',
  'padbench.details': 'privacy_kept_settings',
  'padbench.shooter': 'privacy_kept_settings',
  'padbench.racing': 'privacy_kept_settings',
  'padbench.layouts': 'privacy_kept_controllers',
  'padbench.controls': 'privacy_kept_controllers',
  'padbench.presses': 'privacy_kept_controllers',
  'padbench.sources': 'privacy_kept_controllers'
};

/** Keys an older version kept, which the page now only removes, so /privacy has nothing to say of
 * them. */
const REMOVED = ['padbench.view', 'padbench.motions'];

describe('the items /privacy lists', () => {
  it('are every key the page keeps', () => {
    const web = fileURLToPath(new URL('../../../../', import.meta.url));
    const keys = new Set<string>();
    for (const folder of ['src', 'static']) {
      const files = readdirSync(join(web, folder), { recursive: true, encoding: 'utf8' }).filter(
        (file) => /\.(svelte|ts|js)$/.test(file) && !/paraglide|\.test\.ts$/.test(file)
      );
      for (const file of files) {
        const text = readFileSync(join(web, folder, file), 'utf8');
        for (const [, key] of text.matchAll(/'(padbench\.[a-z]+)'/g)) keys.add(key);
      }
    }
    for (const key of REMOVED) keys.delete(key);
    expect([...keys].sort()).toEqual(Object.keys(LISTED).sort());

    const dialog = readFileSync(new URL('PrivacyDialog.svelte', import.meta.url), 'utf8');
    for (const message of Object.values(LISTED)) expect(dialog).toContain(`m.${message},`);
  });
});
