// Writes web/static/version.json, the website's version, which the build serves at
// padbench.com/version.json (docs/plan.md, Build artifacts), from web/package.json, which holds
// it. `just gen` runs it, as the website's check, lint, test and build do first, and the file is
// not committed. About shows the same version, which the page takes from web/package.json as it
// is built.

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../', import.meta.url));
const { version } = JSON.parse(readFileSync(join(web, 'package.json'), 'utf8')) as {
  version: string;
};
writeFileSync(join(web, 'static', 'version.json'), `${JSON.stringify({ version })}\n`);
