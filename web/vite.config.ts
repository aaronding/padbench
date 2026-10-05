import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { defineConfig } from 'vitest/config';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';

export default defineConfig({
  plugins: [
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
    chunkSizeWarningLimit: 640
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
