import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// A browser works out a colour a keyframe names once and keeps it (docs/plan.md, Mode and skins),
// so a keyframe naming a colour that follows the mode, through light-dark(), a system colour or a
// custom property holding either, keeps the mode it was first worked out in once the mode changes.
// It may name one only through a custom property registered as <color>, which is a plain colour
// once computed, so a change of mode changes what the keyframe reads.

interface Sheet {
  file: string;
  css: string;
}

/** A colour that follows the mode where it is used. */
const FOLLOWS =
  /light-dark\(|\b(?:AccentColor|AccentColorText|ActiveText|ButtonBorder|ButtonFace|ButtonText|Canvas|CanvasText|Field|FieldText|GrayText|Highlight|HighlightText|LinkText|Mark|MarkText|SelectedItem|SelectedItemText|VisitedText)\b/;

/** Each `@keyframes` block in a stylesheet, its name and its body, and the sheet without them. */
function keyframes(css: string): { blocks: { name: string; body: string }[]; rest: string } {
  const blocks: { name: string; body: string }[] = [];
  let rest = '';
  let from = 0;
  for (const match of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    if (match.index < from) continue;
    let depth = 1;
    let end = match.index + match[0].length;
    while (depth > 0 && end < css.length) {
      if (css[end] === '{') depth++;
      else if (css[end] === '}') depth--;
      end++;
    }
    blocks.push({ name: match[1], body: css.slice(match.index + match[0].length, end - 1) });
    rest += css.slice(from, match.index);
    from = end;
  }
  return { blocks, rest: rest + css.slice(from) };
}

/** Each keyframe, by its sheet and name, that names a colour following the mode any other way
 * than through a registered colour. */
function stale(sheets: readonly Sheet[]): string[] {
  const parsed = sheets.map(({ file, css }) => ({
    file,
    ...keyframes(css.replace(/\/\*[\s\S]*?\*\//g, ''))
  }));
  // Every value each custom property is given outside keyframes, and those registered as colours.
  const given = new Map<string, string[]>();
  const registered = new Set<string>();
  for (const { rest } of parsed) {
    for (const [, name, body] of rest.matchAll(/@property\s+(--[\w-]+)\s*\{([^}]*)\}/g)) {
      if (/syntax:\s*['"]<color>['"]/.test(body)) registered.add(name);
    }
    for (const [, name, value] of rest.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+)/g)) {
      given.set(name, [...(given.get(name) ?? []), value]);
    }
  }
  // The custom properties that follow the mode: those given a colour that does, or another such
  // property, unless registered as a colour.
  const follows = new Set<string>();
  const followsMode = (value: string) =>
    FOLLOWS.test(value) ||
    [...value.matchAll(/var\(\s*(--[\w-]+)/g)].some(([, name]) => follows.has(name));
  for (let grew = true; grew;) {
    grew = false;
    for (const [name, values] of given) {
      if (follows.has(name) || registered.has(name) || !values.some(followsMode)) continue;
      follows.add(name);
      grew = true;
    }
  }
  const found: string[] = [];
  for (const { file, blocks } of parsed) {
    for (const { name, body } of blocks) {
      for (const [, property, value] of body.matchAll(/([\w-]+)\s*:\s*([^;{}]+)/g)) {
        if (!property.startsWith('--') && followsMode(value)) {
          found.push(`${file}: @keyframes ${name} sets ${property}: ${value.trim()}`);
        }
      }
    }
  }
  return found;
}

/** padbench's stylesheets and its components' styles, from src/. */
function padbench(): Sheet[] {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.(css|svelte)$/.test(file) && !file.includes('paraglide'))
    .map((file) => {
      const text = readFileSync(root + file, 'utf8');
      const css = file.endsWith('.css')
        ? text
        : [...text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
            .map(([, style]) => style)
            .join('\n');
      return { file, css };
    });
}

describe("keyframes' colours", () => {
  const tokens = `:root { --accent: light-dark(#0a9a95, #4df3ff); --lit: var(--accent);
    --edge: color-mix(in oklab, var(--accent), black); --still: #ffffff; }`;

  it('are found where a keyframe names a token that follows the mode, or light-dark() itself', () => {
    const found = stale([
      { file: 'tokens.css', css: tokens },
      {
        file: 'Part.svelte',
        css: `@keyframes press { from { fill: var(--lit); } to { opacity: 0.5; } }
          @keyframes ring { 50% { stroke: color-mix(in oklab, var(--edge), transparent); } }
          @keyframes bare { to { color: light-dark(#000, #fff); } }
          @keyframes forced { to { fill: CanvasText; } }`
      }
    ]);
    expect(found).toEqual([
      'Part.svelte: @keyframes press sets fill: var(--lit)',
      'Part.svelte: @keyframes ring sets stroke: color-mix(in oklab, var(--edge), transparent)',
      'Part.svelte: @keyframes bare sets color: light-dark(#000, #fff)',
      'Part.svelte: @keyframes forced sets fill: CanvasText'
    ]);
  });

  it('may follow the mode through a registered colour, or keep a colour of their own', () => {
    const found = stale([
      { file: 'tokens.css', css: tokens },
      {
        file: 'Part.svelte',
        css: `@property --part-lit { syntax: '<color>'; inherits: true; initial-value: transparent; }
          .part { --part-lit: var(--lit); --x: 0; }
          @keyframes press { from { fill: var(--part-lit); --x: 1; } to { fill: var(--still); } }`
      }
    ]);
    expect(found).toEqual([]);
  });

  it("follow the mode in every one of padbench's keyframes", () => {
    const sheets = padbench();
    // The tokens are read, so a keyframe naming one would be found.
    expect(sheets.some(({ css }) => css.includes('--accent: light-dark('))).toBe(true);
    expect(stale(sheets)).toEqual([]);
  });
});
