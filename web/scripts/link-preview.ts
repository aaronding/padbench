// Draws the website's link preview, web/static/link-preview.png, the image a link to padbench.com
// shows on Reddit, Discord and the like (docs/plan.md, Search engines and link previews): the logo
// and the name, the landing's headline, and the pad drawing with a few controls in use, 1200 by
// 630 pixels, on dark mode's ground, opaque, so it reads alike in light and dark feeds.
// `just link-preview` builds the website and runs it, when the logo, the headline or the drawing
// changes, and the image is committed.
//
// It draws them as the website does, from the built site in Playwright's Chromium: it opens the
// home page, brings a pad faked through the Gamepad API onto the stage, and lays copies of the top
// bar's lockup, the landing's headline and the drawing out over the page before taking the
// picture. The words are set in Space Grotesk, the page's own font, which the build serves, so the
// image looks the same whichever machine draws it; with reduced motion, the lockup is drawn lit
// rather than as it powers on.

import { chromium } from '@playwright/test';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const web = fileURLToPath(new URL('../', import.meta.url));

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

  #link-preview .title {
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
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    colorScheme: 'dark',
    reducedMotion: 'reduce',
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

  await page.goto(server.resolvedUrls!.local[0]);
  // The headline, as the landing sets it, kept before the pad comes and the landing goes.
  const headline = await page.locator('#landing-title').evaluate((title) => title.outerHTML);
  await page.locator('footer.status[data-gamepad="live"]').waitFor();
  await page.evaluate(() => (window as unknown as { connectPad(): void }).connectPad());
  await page.locator('.pad-drawing [data-control="south"].pressed').waitFor();

  await page.addStyleTag({ content: style });
  await page.evaluate(async (headline) => {
    const card = document.createElement('div');
    card.id = 'link-preview';
    card.innerHTML = headline;
    card.prepend(document.querySelector('h1.brand')!.cloneNode(true));
    card.append(document.querySelector('.pad-frame')!.cloneNode(true));
    document.body.append(card);
    await document.fonts.ready;
  }, headline);
  await page.screenshot({ path: join(web, 'static', 'link-preview.png') });
} finally {
  await browser.close();
  await new Promise((done) => server.httpServer.close(done));
}
