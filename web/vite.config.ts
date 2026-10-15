import { createReadStream, readFileSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { isCSSRequest, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { FALLBACKS } from './src/lib/fallbacks.ts';

/** The languages, from Paraglide's settings: English, the base, and those translated from it. */
const languages = JSON.parse(
  readFileSync(new URL('./project.inlang/settings.json', import.meta.url), 'utf8')
) as { baseLocale: string; locales: string[] };

/**
 * The language a build is for (docs/plan.md, Translations from day one). scripts/build.ts builds
 * the site once per language, English into build/ and each other language beside it, then merges
 * the other languages' pages into build/, so each language's pages carry only its own words.
 */
const locale = process.env.PADBENCH_LOCALE ?? languages.baseLocale;
if (!languages.locales.includes(locale)) throw new Error(`padbench has no language ${locale}`);
const base = locale === languages.baseLocale;

/**
 * Fixes a build's language in Paraglide's runtime, so each message picks its words for that
 * language alone and the bundler leaves every other language's out. Paraglide's own option,
 * experimentalStaticLocale, writes the language through a call the bundler cannot see through, so
 * every language's words stayed; written as a plain string, the bundler folds each message's
 * choice of language away. Development keeps every language, as do the unit tests.
 */
function staticLocale(): Plugin {
  const unset = 'export const experimentalStaticLocale = undefined;';
  return {
    name: 'padbench:static-locale',
    apply: 'build',
    transform(code, id) {
      if (!id.endsWith('/src/lib/paraglide/runtime.js')) return;
      if (!code.includes(unset)) throw new Error(`Paraglide's runtime no longer says ${unset}`);
      const set = `export const experimentalStaticLocale = ${JSON.stringify(locale)};`;
      return { code: code.replace(unset, set), map: null };
    }
  };
}

/**
 * Points a language's missing messages at the language it falls back to (src/lib/fallbacks.ts),
 * rather than at English, where Paraglide points them, in its compiled messages: a message module
 * per message, as the build and the tests compile them, or a module per language, as `pnpm dev`
 * does.
 */
function messageFallbacks(): Plugin {
  return {
    name: 'padbench:message-fallbacks',
    transform(code, id) {
      const file = /\/src\/lib\/paraglide\/messages\/([^/]+)\.js$/.exec(id)?.[1];
      if (!file) return;
      for (const [from, to] of Object.entries(FALLBACKS)) {
        if (file === from) {
          // A language's module: what it lacks it takes from English's.
          code = code.replaceAll(`from "./${languages.baseLocale}.js"`, `from "./${to}.js"`);
          continue;
        }
        // A message's module: each language's function by name, as it picks one.
        const named = Object.fromEntries(
          [...code.matchAll(/if \(locale === "([^"]+)"\) return (\w+)\(inputs\)/g)].map(
            ([, locale, name]) => [locale, name]
          )
        );
        const base = /return (\w+)\(inputs\)\s*\}\);?\s*$/.exec(code)?.[1];
        const [own, fallback] = [named[from], named[to]];
        if (!own || !fallback || !base) continue;
        const missing = `const ${own} = ${base};`;
        if (code.includes(missing) && !code.includes(`const ${fallback} = ${base};`)) {
          code = code.replace(missing, `const ${own} = ${fallback};`);
        }
      }
      return { code, map: null };
    }
  };
}

/**
 * Has `vite preview` serve build/, as the website is deployed, every language's pages in it,
 * rather than SvelteKit's own output, which holds the last language built alone. As on
 * Cloudflare, a page's address leaves out its .html, and one ending in a slash is sent to the
 * address without it.
 */
function previewTheBuild(): Plugin {
  const root = fileURLToPath(new URL('./build/', import.meta.url));
  const types: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.xml': 'application/xml',
    '.txt': 'text/plain; charset=utf-8',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.svg': 'image/svg+xml',
    '.woff2': 'font/woff2'
  };
  const file = (path: string) => {
    const found = join(root, path);
    return found.startsWith(root) && statSync(found, { throwIfNoEntry: false })?.isFile()
      ? found
      : undefined;
  };
  return {
    name: 'padbench:preview-the-build',
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const { pathname, search } = new URL(request.url ?? '/', 'http://localhost');
        const path = decodeURIComponent(pathname);
        if (path.length > 1 && path.endsWith('/') && file(`${path.slice(0, -1)}.html`)) {
          response.writeHead(307, { Location: `${pathname.slice(0, -1)}${search}` }).end();
          return;
        }
        const found = file(path) ?? file(`${path}.html`) ?? file(`${path}/index.html`);
        if (!found) return next();
        response.setHeader('Content-Type', types[extname(found)] ?? 'application/octet-stream');
        createReadStream(found).pipe(response);
      });
    }
  };
}

/**
 * The cascade layers' order, from the first line of src/lib/styles/index.css, put at the start of
 * every stylesheet, in development only. A layer takes its place in the order where a stylesheet
 * first names it, so the order holds only while index.css comes before every component's styles.
 * The build links the root layout's styles first on every page, but the dev server puts each
 * module's styles in as the module runs, and SvelteKit loads a page's layouts and the page itself
 * at once, so a Help page loaded directly could get its components' styles first: their layer,
 * components, then came below base, whose rules beat theirs, there and on every page after it.
 */
function layerOrderInDev(): Plugin {
  const css = readFileSync(new URL('./src/lib/styles/index.css', import.meta.url), 'utf8');
  const order = /^@layer [\w\s,-]+;/m.exec(css)?.[0];
  if (!order) throw new Error('src/lib/styles/index.css does not order the cascade layers');
  return {
    name: 'padbench:layer-order-in-dev',
    apply: 'serve',
    // After Vite's CSS plugin, so the styles are CSS, Svelte's compiled and index.css's imports
    // inlined, and before it wraps them in the script that puts them on the page.
    transform(code, id) {
      if (isCSSRequest(id)) return { code: `${order}\n${code}`, map: null };
    }
  };
}

export default defineConfig({
  plugins: [
    layerOrderInDev(),
    staticLocale(),
    messageFallbacks(),
    previewTheBuild(),
    sveltekit({
      compilerOptions: {
        // Force runes mode for the project, except for libraries. Can be removed in svelte 6.
        runes: ({ filename }) =>
          filename.split(/[/\\]/).includes('node_modules') ? undefined : true
      },
      // Every page is prerendered to plain HTML in build/, which both the website and the
      // Windows app serve. There is no server. Another language's build goes beside it, for
      // scripts/build.ts to merge in.
      adapter: adapter({ pages: base ? 'build' : `.svelte-kit/languages/${locale}` }),
      // English's build prerenders every page from its address; another language's starts from
      // its home page, at its address, and finds the rest by the links on its pages, which all
      // lead to its own addresses. The sitemap lists every language's pages, from English's.
      prerender: {
        entries: base ? ['*'] : [`/${locale}`],
        handleUnseenRoutes: ({ routes, message }) => {
          if (base || routes.some((route) => route !== '/sitemap.xml')) throw new Error(message);
        }
      },
      // The security policy, a <meta> in every prerendered page, so the app's pages carry it too
      // (docs/plan.md, Build artifacts). In hash mode SvelteKit adds the hash of each inline
      // script it writes; everything else comes from padbench itself. Style attributes stay
      // allowed, since Svelte writes its style: directives as attributes in prerendered pages,
      // but style elements do not. Connections may go to padbench.com, which the app's feedback
      // will post to, and to Tauri's IPC, for the app's commands. Framing is refused by a header,
      // in static/_headers, since a <meta> policy cannot.
      csp: {
        mode: 'hash',
        directives: {
          'default-src': ['self'],
          'style-src-attr': ['unsafe-inline'],
          'connect-src': ['self', 'https://padbench.com', 'ipc:', 'http://ipc.localhost'],
          'object-src': ['none'],
          'base-uri': ['none'],
          'form-action': ['self']
        }
      },
      // The website's generators in scripts/, which Node runs directly, are type-checked too.
      typescript: {
        config: (config) => {
          config.include.push('../scripts/**/*.ts');
        }
      }
    }),

    // Its strategy, and how it writes addresses, are in project.inlang/paraglide.config.js.
    paraglideVitePlugin({
      project: './project.inlang',
      outdir: './src/lib/paraglide',
      emitTsDeclarations: true
    })
  ],

  // The Windows app's dev window loads this exact address, so the port must never drift. The dev
  // script adds --host, so the page is also served at this machine's address on the network; it is
  // not set here, since `vite preview`, which the end-to-end tests start, would take it too.
  server: { port: 5173, strictPort: true },

  // Keep Rust's compile errors visible when the Tauri CLI runs this dev server.
  clearScreen: false,

  // The minimum browsers, which light-dark() already requires (docs/plan.md, Stack). Without
  // them, the build assumes older browsers and rewrites light-dark() into a form that works only
  // on a page declaring color-scheme, which turned the controller drawing black.
  build: {
    target: ['chrome123', 'edge123', 'safari17.5', 'firefox120'],
    cssTarget: ['chrome123', 'edge123', 'safari17.5', 'firefox120'],
    // The first-person shooter's chunk carries Three.js, about 580 kB before compression, which
    // loads only as that game opens (docs/plan.md, Performance); the page's own chunks stay far
    // under it, and tests/loading.test.ts holds what the home page loads to its budget.
    chunkSizeWarningLimit: 640,
    // Fonts stay files of their own, however small: the security policy takes fonts from the
    // site alone, never from a data: address, and a file is cached across pages.
    assetsInlineLimit: (file) => (file.endsWith('.woff2') ? false : undefined)
  },

  test: {
    expect: { requireAssertions: true },
    projects: [
      {
        extends: './vite.config.ts',
        test: {
          name: 'server',
          environment: 'node',
          // The checklist of end-to-end tests is checked here, beside the code it checks.
          include: [
            'src/**/*.{test,spec}.{js,ts}',
            'scripts/**/*.test.ts',
            'tests/checklist.test.ts'
          ],
          exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
        }
      }
    ]
  }
});
