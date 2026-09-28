// Makes everything drawn from the logo and the name in shared/brand/ (docs/plan.md, Logo and
// name): the app's icons in desktop/icons/, the website's favicons in web/static/, and the top
// bar's copies of the logo and the name in web/src/lib/ui/brand/. `just icons` runs it, when a
// file in shared/brand/ changes, and everything it writes is committed, so the app and the
// website each build from their own files. It draws the PNGs with the Tauri CLI, `cargo tauri
// icon`, and packs the .ico files itself, since those take their 16-pixel size from logo-16.svg,
// the plain pad, which reads at that size where the lens cannot.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const brand = join(repo, 'shared', 'brand');
const desktop = join(repo, 'desktop');
const icons = join(desktop, 'icons');
const statics = join(repo, 'web', 'static');
const copies = join(repo, 'web', 'src', 'lib', 'ui', 'brand');

/** Runs the Tauri CLI in desktop/, the Tauri project it expects to find. */
function tauriIcon(args: string[]): void {
  // On Windows cargo is cargo.exe, which execFileSync finds without a shell.
  execFileSync('cargo', ['tauri', 'icon', ...args], { cwd: desktop, stdio: 'inherit' });
}

/** Draws an SVG at each size, and returns each size's PNG. */
function draw(svg: string, sizes: number[]): Map<number, Buffer> {
  const out = mkdtempSync(join(tmpdir(), 'padbench-icons-'));
  try {
    tauriIcon([join(brand, svg), '--png', sizes.join(','), '--output', out]);
    const pngs = new Map<number, Buffer>();
    for (const size of sizes) pngs.set(size, readFileSync(join(out, `${size}x${size}.png`)));
    return pngs;
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

/** An .ico holding each PNG as it is, which Windows has read since Vista. The 32-pixel layer
 * goes first, then the rest from the smallest, as in Tauri's own icon.ico: on Windows, Tauri's
 * build takes the first layer as the window's icon and scales it for the title bar and the
 * taskbar alike, where 16 pixels blown up would blur. */
function ico(pngs: Map<number, Buffer>): Buffer {
  const sizes = [...pngs.keys()].sort((a, b) => (a === 32 ? -1 : b === 32 ? 1 : a - b));
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // an icon, not a cursor
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((size, i) => {
    const png = pngs.get(size)!;
    const entry = 6 + 16 * i;
    header.writeUInt8(size >= 256 ? 0 : size, entry); // 0 stands for 256
    header.writeUInt8(size >= 256 ? 0 : size, entry + 1);
    header.writeUInt8(0, entry + 2); // no palette
    header.writeUInt8(0, entry + 3); // reserved
    header.writeUInt16LE(1, entry + 4); // colour planes
    header.writeUInt16LE(32, entry + 6); // bits per pixel
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...sizes.map((size) => pngs.get(size)!)]);
}

/** An .icns with its icons in order of their types. The Tauri CLI writes them in a different
 * order on every run, so without this the file would change each time even when the logo has
 * not. Readers find each icon by its type, so the order does not matter to them. */
function sortedIcns(icns: Buffer): Buffer {
  const chunks: Buffer[] = [];
  for (let at = 8; at < icns.length;) {
    const length = icns.readUInt32BE(at + 4);
    chunks.push(icns.subarray(at, at + length));
    at += length;
  }
  chunks.sort((a, b) => Buffer.compare(a.subarray(0, 4), b.subarray(0, 4)));
  return Buffer.concat([icns.subarray(0, 8), ...chunks]);
}

/** The copy of a brand SVG the top bar draws inline. Its style sheet is left out, since a style
 * sheet inside inline SVG reaches every SVG on the page, and so is its title, since the heading
 * names the site; Brand.svelte colours it from the tokens instead. Its ids are made unique. */
function inlineCopy(svg: string, source: string, prefix: string): string {
  const body = svg
    .replace(/\s*<title>[^<]*<\/title>/, '')
    .replace(/\s*<style>[\s\S]*?<\/style>/, '')
    .replace(' role="img"', ' aria-hidden="true" focusable="false"')
    .replace(/id="([^"]+)"/g, `id="${prefix}-$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#${prefix}-$1)`);
  return `<!-- Written by just icons from shared/brand/${source}. Never edit it by hand. -->\n${body}`;
}

// The top bar's logo and name.
for (const [source, prefix] of [
  ['logo.svg', 'logo'],
  ['name.svg', 'name']
]) {
  const svg = readFileSync(join(brand, source), 'utf8');
  writeFileSync(join(copies, source), inlineCopy(svg, source, prefix));
}

// The app's icons: Tauri's set from the logo, then an .ico of our own.
tauriIcon([join(brand, 'logo.svg'), '--output', icons]);
// Tauri adds phones' icons and a 64-pixel PNG, which no build of the app uses.
for (const unused of ['android', 'ios', '64x64.png']) {
  rmSync(join(icons, unused), { recursive: true, force: true });
}
writeFileSync(join(icons, 'icon.icns'), sortedIcns(readFileSync(join(icons, 'icon.icns'))));
const app = draw('logo.svg', [24, 32, 48, 64, 256]);
const plain = draw('logo-16.svg', [16]).get(16)!;
app.set(16, plain);
writeFileSync(join(icons, 'icon.ico'), ico(app));

// The website's favicons.
const web = draw('logo.svg', [32, 180, 192, 512]);
writeFileSync(join(statics, 'favicon-32.png'), web.get(32)!);
writeFileSync(join(statics, 'apple-touch-icon.png'), web.get(180)!);
writeFileSync(join(statics, 'icon-192.png'), web.get(192)!);
writeFileSync(join(statics, 'icon-512.png'), web.get(512)!);
const favicon = new Map([[32, web.get(32)!]]);
favicon.set(16, plain);
writeFileSync(join(statics, 'favicon.ico'), ico(favicon));
