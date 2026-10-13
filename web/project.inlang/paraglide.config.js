// Paraglide's options, read by its command line, which `just gen` runs, and by its Vite plugin
// alike, so the unit tests' messages and the site's are compiled the same way (docs/plan.md,
// Translations from day one). It is in git though the .gitignore inlang writes here leaves out all
// but settings.json, which git honours only for files it does not track already.
import { defineConfig } from '@inlang/paraglide-js';

export default defineConfig({
  // The URL decides first, so a shared /zh-Hans/ link always opens in Chinese; then the language
  // the picker saved, then the browser's. No cookie.
  strategy: ['url', 'localStorage', 'preferredLanguage', 'baseLocale'],
  // A language's home page is /zh-Hans, as SvelteKit builds it, not /zh-Hans/.
  trailingSlash: 'never'
});
