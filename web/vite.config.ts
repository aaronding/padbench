import { readFileSync } from 'node:fs';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { isCSSRequest, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';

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
    sveltekit({
      compilerOptions: {
        // Force runes mode for the project, except for libraries. Can be removed in svelte 6.
        runes: ({ filename }) =>
          filename.split(/[/\\]/).includes('node_modules') ? undefined : true
      },
      // Every page is prerendered to plain HTML in build/, which both the website and the
      // Windows app serve. There is no server.
      adapter: adapter(),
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

    paraglideVitePlugin({
      project: './project.inlang',
      outdir: './src/lib/paraglide',
      emitTsDeclarations: true,
      // The URL decides first, so a shared /ja/ link always opens in Japanese. No cookie.
      strategy: ['url', 'localStorage', 'preferredLanguage', 'baseLocale']
    })
  ],

  // The Windows app's dev window loads this exact address, so the port must never drift.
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
          include: ['src/**/*.{test,spec}.{js,ts}', 'scripts/**/*.test.ts'],
          exclude: ['src/**/*.svelte.{test,spec}.{js,ts}']
        }
      }
    ]
  }
});
