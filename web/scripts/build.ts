// Builds the website into web/build, once per language (docs/plan.md, Translations from day one).
// Each message carries every language's words, so one build would have every page carry them all,
// and English's first paint pay for each language added. Instead each language is built alone,
// its language fixed in Paraglide's runtime (vite.config.ts), so the bundler leaves the others'
// words out: English into build/, then each other language beside it, whose own pages, under its
// address, and the scripts and styles they name are merged into build/. Those are named by their
// contents, so a file both builds write is the same file. Last, the scripts in <head> lose their
// comments. `just build-web` runs it, after `just gen`.

import { cpSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { minifySync } from 'vite';

const web = fileURLToPath(new URL('../', import.meta.url));
const vite = join(
  dirname(createRequire(import.meta.url).resolve('vite/package.json')),
  'bin/vite.js'
);
const { baseLocale, locales } = JSON.parse(
  readFileSync(join(web, 'project.inlang', 'settings.json'), 'utf8')
) as { baseLocale: string; locales: string[] };

function build(locale: string): void {
  console.log(`\nBuilding the website in ${locale}`);
  const { status } = spawnSync(process.execPath, [vite, 'build'], {
    cwd: web,
    stdio: 'inherit',
    env: { ...process.env, PADBENCH_LOCALE: locale }
  });
  if (status !== 0) process.exit(status ?? 1);
}

build(baseLocale);
for (const locale of locales.filter((locale) => locale !== baseLocale)) {
  build(locale);
  // A language's pages: its home page, and every other page under its address. The build also
  // prerenders the routes whose pages are listed, as Help's articles are, at English's
  // addresses, in its language; those stay behind.
  const built = join(web, '.svelte-kit', 'languages', locale);
  const own = readdirSync(built).filter((name) => name === locale || name === `${locale}.html`);
  if (!own.includes(`${locale}.html`)) throw new Error(`The ${locale} build has no home page`);
  for (const name of [...own, join('_app', 'immutable')]) {
    cpSync(join(built, name), join(web, 'build', name), { recursive: true });
  }
}

// The scripts static/ holds, which every page's <head> loads before its first paint (app.html), are
// served without their comments, which the first paint would otherwise wait on too.
for (const script of readdirSync(join(web, 'static')).filter((name) => name.endsWith('.js'))) {
  const file = join(web, 'build', script);
  writeFileSync(file, minifySync(script, readFileSync(file, 'utf8')).code);
}
