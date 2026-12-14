<script lang="ts">
  import { onMount } from 'svelte';
  import { assets } from '$app/paths';
  import { page } from '$app/state';
  import type { InputSource } from '$lib/input/contract';
  import { NamedControls, setNamedControls } from '$lib/input/control-map';
  import { Controllers, setControllers } from '$lib/input/controllers.svelte';
  import { EngineSource, setEngine } from '$lib/input/engine';
  import { GamepadSource, setGamepad } from '$lib/input/gamepad';
  import { KeyboardSource, setKeyboard } from '$lib/input/keyboard';
  import { RecordedSource, setRecorded } from '$lib/input/recorded.svelte';
  import { Recorder, setRecorder } from '$lib/input/recorder.svelte';
  import { SEEN_ORIGIN, arrival, reporter } from '$lib/input/seen';
  import { WebHidSource, setWebHid } from '$lib/input/webhid';
  import { LANGUAGES, ogLocale, pageIn } from '$lib/languages';
  import { baseLocale, deLocalizeHref, getLocale, localizeHref } from '$lib/paraglide/runtime';
  import { m } from '$lib/paraglide/messages.js';
  import { caughtErrors } from '$lib/ui/errors.svelte';
  import { inHelpWindow, noBrowserMenu } from '$lib/ui/screen/window';
  import '$lib/styles/index.css';
  import spaceGrotesk from '@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2?url';

  let { children } = $props();

  const address = $derived(new URL(page.url.pathname, 'https://padbench.com').href);
  /** The page's address in English, and the languages it is in, each at its own address. */
  const path = $derived(deLocalizeHref(page.url.pathname));
  const alternates = $derived(
    LANGUAGES.filter((locale) => pageIn(path, locale)).map((locale) => ({
      locale,
      href: new URL(localizeHref(path, { locale }), 'https://padbench.com').href
    }))
  );

  // Sources start here, in the root layout, so moving between pages does not reset them; and
  // after the page mounts, since pages are prerendered in Node, which has no controllers.
  const controllers = new Controllers();
  setControllers(controllers);
  // Every source feeds the controllers through what names the controls a source could only
  // number, once the screen can recognise the pads.
  const named = new NamedControls(controllers);
  setNamedControls(named);
  // Before that, the recorder, which keeps every pad's latest state and records one when asked.
  const recorder = new Recorder(named);
  setRecorder(recorder);
  // And so Open recording can reach it: the recorded source, which plays a recording back, past
  // the recorder, since a recording is never recorded again.
  const recorded = new RecordedSource();
  setRecorded(recorded);
  // Made here so the pages' picker buttons can reach it; started only where WebHID exists.
  const webhid = new WebHidSource();
  setWebHid(webhid);
  // And so the Raw tab can reach this; started only inside the app.
  const engine = new EngineSource();
  setEngine(engine);
  // And so Vibrate can reach the Gamepad API's pads; started only where the browser has it.
  const gamepad = new GamepadSource();
  setGamepad(gamepad);
  // And so the keyboard's panel can turn keyboard mode on; started only in a browser, since in
  // the app the engine reads the keyboard.
  const keyboard = new KeyboardSource();
  setKeyboard(keyboard);

  onMount(() => {
    // Help's own window in the app starts none: the tester's window reads the pads, and keeps
    // reading them while Help is open beside it.
    if (inHelpWindow()) return;
    controllers.restoreDetails();
    controllers.fightingTest.restore();
    const sources: InputSource[] = [];
    // Inside the app the engine reads the pads and the keyboard; everywhere else the browser
    // does, through the Gamepad API, in Chromium browsers through WebHID too, for pads the user
    // approves, and through key events in the keyboard's test area.
    if ('__TAURI_INTERNALS__' in window) sources.push(engine);
    else if (typeof navigator.getGamepads === 'function') sources.push(gamepad);
    if (!('__TAURI_INTERNALS__' in window) && 'hid' in navigator) sources.push(webhid);
    if (sources.length === 0) controllers.status('gamepad', 'unavailable');
    if (!('__TAURI_INTERNALS__' in window)) sources.push(keyboard);
    for (const source of sources) source.start(recorder);
    recorded.start(named);
    return () => {
      sources.forEach((source) => source.stop());
      recorded.stop();
    };
  });

  // For now, padbench.com alone tells itself of each kind of controller it sees, with the site
  // that led here, and nothing else (see seen.ts); the app, `just dev` and the tests never do. A
  // pad nothing names yet waits while the tester's screen loads what could name it, and goes as
  // it stands when the page is hidden or left first; on a page without the screen, as Help,
  // nothing is loading, and it goes at once. Each goes with the counts its source declared, as
  // what names its controls keeps them.
  let reportSeen: ReturnType<typeof reporter> | undefined;
  $effect(() => {
    if (location.origin !== SEEN_ORIGIN) return;
    reportSeen ??= controllers.report = reporter(arrival());
    const settled = !controllers.namingPending;
    for (const { info } of controllers.devices) reportSeen(info, settled, named.source(info.id));
    if (settled) reportSeen.flush();
  });
  $effect(() => {
    const hidden = () => document.visibilityState === 'hidden' && reportSeen?.flush();
    const left = () => reportSeen?.flush();
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', left);
    return () => {
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', left);
    };
  });
</script>

<svelte:head>
  <!-- Space Grotesk's Latin letters, fetched beside the page's styles rather than once they have
       been read, since the landing's headline, which the first paint is timed by, is set in it.
       Its address is relative, as the build writes the page's other files', so the page works
       wherever it is served from. A language in another script, as Chinese, takes its letters
       from the system, so it fetches none. -->
  {#if new Intl.Locale(getLocale()).maximize().script === 'Latn'}
    <link
      rel="preload"
      href="{assets}{spaceGrotesk}"
      as="font"
      type="font/woff2"
      crossorigin="anonymous"
    />
  {/if}
  <!-- The page's own address on padbench.com, whatever address served it, so search engines
       index that one: a preview address, the app's pages and a link with a query all name it. -->
  <link rel="canonical" href={address} />
  <!-- The same page in each language it is in, so search engines show each its own, and English
       to anyone else (docs/plan.md, Search engines and link previews). A page shown in another
       language than its address's, as Help is on Traditional Chinese's, names none of them, and
       says noindex. -->
  {#if alternates.length > 1 && pageIn(path, getLocale())}
    {#each alternates as { locale, href } (locale)}
      <link rel="alternate" hreflang={locale} {href} />
    {/each}
    <link rel="alternate" hreflang="x-default" href={alternates[0].href} />
  {/if}
  {#if !pageIn(path, getLocale())}
    <meta name="robots" content="noindex" />
  {/if}
  <!-- What a link to any page shows on Reddit, Discord and the like, beside the page's own title
       and description (PageHead.svelte): the site's name and the preview image, which
       `just link-preview` draws (docs/plan.md, Search engines and link previews). -->
  <meta property="og:url" content={address} />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content={m.site_name()} />
  <meta property="og:locale" content={ogLocale(getLocale())} />
  {#if alternates.length > 1 && pageIn(path, getLocale())}
    {#each alternates.filter(({ locale }) => locale !== getLocale()) as { locale } (locale)}
      <meta property="og:locale:alternate" content={ogLocale(locale)} />
    {/each}
  {/if}
  <meta
    property="og:image"
    content="https://padbench.com/link-preview{getLocale() === baseLocale
      ? ''
      : `-${getLocale()}`}.png"
  />
  <meta property="og:image:type" content="image/png" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content={m.link_preview_alt({ headline: m.landing_title() })} />
  <meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<!-- In the app, in either window, a right click opens no browser menu (window.ts). -->
<svelte:window oncontextmenu={noBrowserMenu} />

<!-- Shown by CSS alone, in a browser too old for the tokens (see base.css), and kept as plain
     HTML text so it still shows if CSS or cascade layers are unsupported. Marked data-nosnippet on
     an inner span (one of the elements Google reads data-nosnippet on) so search engines do not
     use it as the page's snippet while the <p> keeps its default unstyled paragraph margins. -->
<p class="too-old" role="alert"><span data-nosnippet>{m.browser_too_old()}</span></p>

{@render children()}

<!-- What the global error handler shows, over any page (see hooks.client.ts), loaded once an error
     comes. Loaded with the page, its styles and its icons' would come first, in a file of their
     own, before index.css could order the cascade layers they name. -->
{#if caughtErrors.shown}
  {#await import('$lib/ui/ErrorNotice.svelte') then { default: ErrorNotice }}
    <ErrorNotice />
  {/await}
{/if}
