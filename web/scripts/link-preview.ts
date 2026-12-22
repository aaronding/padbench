// Draws the website's link previews, the image a link to padbench.com shows on Reddit, Discord and
// the like (docs/plan.md, Search engines and link previews), one for each language, from its own
// home page: web/static/link-preview.png for English's and link-preview-<language>.png for each
// other's, as link-preview-zh-Hans.png. Each has the logo and the name, the landing's headline, and
// the pad drawing with a few controls in use, 1200 by 630 pixels, on dark mode's ground, opaque, so
// it reads alike in light and dark feeds. `just link-preview` builds the website and runs it, when
// the logo, the headline or the drawing changes, and the images are committed.
//
// It draws them as the website does, from the built site in Playwright's Chromium: it opens a home
// page, brings a pad faked through the Gamepad API onto the stage, and lays copies of the top bar's
// lockup, the landing's headline and the drawing out over the page before taking the picture. The
// Latin letters are set in Space Grotesk, the page's own font, which the build serves, so English's
// image looks the same whichever machine draws it; another script's come from the machine's own
// fonts, as on the page, so Chinese's are drawn on a machine with Noto Sans CJK SC, as Linux and
// Android have. With reduced motion, the lockup is drawn lit rather than as it powers on.

import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const web = fileURLToPath(new URL('../', import.meta.url));
const { baseLocale, locales } = JSON.parse(
  readFileSync(join(web, 'project.inlang', 'settings.json'), 'utf8')
) as { baseLocale: string; locales: string[] };

// The card laid over the page: the logo and the name, the headline under them, and the drawing
// beside both, each side centred. The page's own tokens colour it.
const style = `
  #link-preview {
    position: fixed;
    inset: 0;
    z-index: 2147483647;
    display: grid;
    grid-template-columns: 540px minmax(0, 1fr);
    align-content: center;
    gap: 40px;
    padding-block: 48px;
    padding-inline: 72px 48px;
    background: var(--bg);
    color: var(--text);
  }

  #link-preview .brand {
    zoom: 2;
  }

  #link-preview #landing-title {
    margin: 0;
    font-size: 62px;
    text-align: start;
  }

  #link-preview .pad-frame {
    grid-column: 2;
    grid-row: 1 / span 2;
    align-self: center;
  }

`;

// SvelteKit takes the working directory as the website's root.
process.chdir(web);
const server = await preview({ logLevel: 'warn', preview: { port: 4180 } });
const browser = await chromium.launch();

/** Draws a language's image from its home page, at its address: /, or /zh-Hans. */
async function draw(locale: string): Promise<void> {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    colorScheme: 'dark',
    reducedMotion: 'reduce',
    // English, so the home page stays English's rather than going to the browser's language.
    locale: 'en-US',
    // For the card's style sheet and its font, which the pages' security policy would refuse.
    bypassCSP: true
  });

  // A standard pad, by ids no list or record knows, so it is drawn as a pad with Xbox labels,
  // which stands for any pad. It comes onto the stage with A held, the right trigger most of the
  // way in and the left stick pushed up and to the right.
  await page.addInitScript(() => {
    const pad = {
      id: 'Gamepad (STANDARD GAMEPAD Vendor: abcd Product: 1234)',
      index: 0,
      connected: true,
      mapping: 'standard',
      timestamp: 0,
      axes: [0.55, -0.55, 0, 0],
      buttons: Array.from({ length: 17 }, (_, i) => {
        const value = i === 0 ? 1 : i === 7 ? 0.7 : 0;
        return { pressed: value > 0, touched: value > 0, value };
      })
    };
    const slots: (typeof pad | null)[] = [null, null, null, null];
    Object.defineProperty(Navigator.prototype, 'getGamepads', {
      configurable: true,
      value: () => [...slots]
    });
    Object.assign(window, {
      connectPad() {
        pad.timestamp = performance.now();
        slots[0] = pad;
        const event = new Event('gamepadconnected');
        Object.defineProperty(event, 'gamepad', { value: pad });
        window.dispatchEvent(event);
      }
    });
  });

  const home = locale === baseLocale ? '' : locale;
  await page.goto(new URL(home, server.resolvedUrls!.local[0]).href);
  // The headline, as the landing sets it, kept before the pad comes and the landing goes.
  const headline = await page.locator('#landing-title').evaluate((title) => title.outerHTML);
  await page.locator('footer.status[data-gamepad="live"]').waitFor({ state: 'attached' });
  await page.evaluate(() => (window as unknown as { connectPad(): void }).connectPad());
  await page.locator('.pad-drawing [data-control="south"].pressed').waitFor();

  await page.addStyleTag({ content: style });
  await page.evaluate(async (headline) => {
    const card = document.createElement('div');
    card.id = 'link-preview';
    card.innerHTML = headline;
    card.prepend(document.querySelector('.brand')!.cloneNode(true));
    card.append(document.querySelector('.pad-frame')!.cloneNode(true));
    document.body.append(card);
    await document.fonts.ready;
  }, headline);
  const name = locale === baseLocale ? 'link-preview.png' : `link-preview-${locale}.png`;
  await page.screenshot({ path: join(web, 'static', name) });
  await page.close();
}

try {
  for (const locale of locales) await draw(locale);
} finally {
  await browser.close();
  await new Promise((done) => server.httpServer.close(done));
}
