# Plan

Decisions made before the first code (2026-09-24), and the order of work.

## What padbench is

A comprehensive gamepad tester: a web version for every major browser, and native desktop apps
that measure what browsers cannot. It was inspired by the gamepad test page of sf6-input-check,
the developer's earlier Street Fighter 6 tool; here fighting games are one test among several (see
The fighting-game test) rather than the product.

It is a portfolio project, not a business. No ads, no paywall; only a donation link, once people
use it (see Donations).

## Targets, in order

1. **Chrome on Windows and the Mac, with the Windows app built beside it.** They share the UI
   and the source contract, so building both from the start keeps the contract honest: every
   feature is checked against a browser source and the engine at once. Edge comes with Chrome,
   since it is the same engine. The website goes out as alphas and betas on padbench.com while
   the app keeps up with every step, tested locally and not released.
2. **Safari on the Mac.**
3. **Safari on iPhone and iPad, and Chrome on Android,** with a phone layout. No store apps: new
   tester apps in the iOS and Android stores get almost no installs.
4. **Firefox** gets the basics working, with no extra effort beyond that.
5. **The Windows app's download,** once the website works in each browser above, for x64 and
   ARM64, linked from the website, and later on the Microsoft Store, which signs it for free.
6. **Mac and Linux apps,** later, from the same Tauri shell. A Mac app needs the Apple Developer
   Program at $99 a year.

Across the browsers, the pads come in three rounds: Sony's, Nintendo's and Microsoft's own pads
first, then pads made under their licence, such as HORI's, then third-party pads, such as Beitong's
and GameSir's, in the modes they present as. The order of work is under Milestones.

## Stack

### Web: SvelteKit, static output

- **SvelteKit** with `adapter-static`, built by Vite. Every page is prerendered to plain HTML at
  build time, so search engines and link previews (Reddit, Discord) see real content and each page
  has its own title, description and preview tags, and a canonical link to its own address on
  padbench.com, in its language, so search engines index that one whatever address served it, such
  as a preview address or a link with a query (see Search engines and link previews). The output
  is static files. The only server code is the feedback and report endpoints (see Feedback and
  Spec sheets), in the small Cloudflare Worker that also serves the static site.
- **Why Svelte:** it compiles components to plain JavaScript that updates only the elements that
  changed, with no virtual DOM and a runtime of a few KB. That suits a page updating 60 times a
  second, and keeps the app's web view small.
- **Why SvelteKit over plain Svelte:** padbench will have more than one page: the tester, privacy
  and about, and Help, with a page for each controller. SvelteKit gives routing, shared layouts and
  per-page HTML.
- **One build for the website and the app.** The same output runs on padbench.com and inside Tauri.
  A small script in `<head>` marks `<html>` with `data-app` inside the app before the first paint,
  so website-only parts never flash in the app (see Mode and skins). `@tauri-apps/api` is loaded by
  dynamic import, only in the app.
- **Browser-only code runs in the browser.** Pages are prerendered in Node, where there is no
  `navigator.getGamepads`. Anything touching the controller, `window` or storage runs after the page
  mounts, never at the top level of a module.
- **Sources start in the root `+layout`,** so moving between pages does not reset measurements.
- **TypeScript,** in `.ts` files and in `<script lang="ts">` components, checked by
  `svelte-check`. With a build step anyway, it costs nothing extra.
- **The fast paths stay plain TypeScript** outside Svelte's reactivity: canvas stick traces, sample
  ring buffers and timing. Components only display their results.
- **No CSS framework from outside.** Our own small one, described under Styling.
- **Three.js** draws the 3D games, from shapes they make themselves, with no models or textures to
  load. Only the 3D games import it, so it comes with the first of them to open, never with the
  page (see Performance).
- **Minimum browsers:** Chrome and Edge 123, Safari 17.5, Firefox 120, which `light-dark()` already
  requires. Vite's `build.target` uses the same numbers. Older browsers get a "browser too old"
  notice rather than a page whose colours have silently vanished.
- **Hosting:** Cloudflare Workers with static assets, on the Free plan, at padbench.com (see
  Hosting below). The domain is registered at Namecheap, with DNS on Cloudflare.

### Search engines and link previews

Every page carries in its prerendered HTML what search engines and link previews read, before any
script runs, and its words come from `web/messages/` like every other string.

- **Each page's title and description,** which `PageHead.svelte` writes, and with them the
  preview tags `og:title` and `og:description`, from the same messages. The home page's title leads
  with what padbench does, "Gamepad Tester – Controller, Drift & Polling Rate · PadBench"; every
  other page's is its own name, then the site's, as in "About · PadBench" and "Privacy · PadBench".
- **What every page shares,** from the root layout: the canonical link to the page's own address
  on padbench.com, the same address as `og:url`, `og:type` `website`, `og:site_name` PadBench,
  `og:locale` (and `og:locale:alternate` for the page's other languages), the
  preview image with its type, size and alt text, and `twitter:card` `summary_large_image`, so X
  shows the large image as the others do. Every address in them is absolute, on
  https://padbench.com. They are only text: nothing in them is fetched by the page, so the privacy
  promise holds.
- **The same page in each language,** named in `<link rel="alternate" hreflang>`, English's as
  `x-default` too, by each language's canonical address, so search engines show each reader their
  own. A page in English alone, as Help's are in a language Help has yet to reach, names none, and
  its copy under that language's address says `noindex` (see Help center).
- **The preview image,** `link-preview.png`, 1200 by 630 pixels, served from padbench.com: the
  logo and the name, the landing's headline, and the pad drawing with a button, a trigger and a
  stick in use, on dark mode's ground. It is opaque, so it reads alike in light and dark feeds.
  `just link-preview` draws it from the built site in Playwright's Chromium, so the logo, the
  words and the drawing are the website's own; the lockup is drawn lit, and the headline is set as
  the landing sets it, in Space Grotesk, the page's own font, which the build serves, so the image
  looks the same whichever machine draws it.
  Each language has an image of its own, drawn from its own landing, as `link-preview-zh-Hans.png`,
  which its pages name; a script with no Latin letters is set in the drawing machine's own font, as
  on the page, so Chinese's is drawn where Noto Sans CJK SC is and Japanese's where Noto Sans CJK
  JP is, as on Linux. The images are
  committed, and drawn again when the logo, the headline or the drawing changes.
- **The sitemap,** padbench.com/sitemap.xml, built with the site from the pages' files, and a
  route with a parameter from what it lists, as Help's articles from its tree: every page in every
  language it is in, by its canonical address, and no dates, since a build's date would say every
  page changed. `robots.txt` allows every page and names the sitemap. A page that must not be indexed,
  such as the admin page (milestone 14), says `noindex` and is left out.
- **Structured data:** a JSON-LD block (`JsonLd.svelte`) on the home page naming the site
  (`WebSite`, so search results can call it PadBench), the tester (`WebApplication`: a free
  utility, in any browser, at its address in the page's language, with its preview image and
  `featureList`), and the visible home FAQs (`FAQPage`); on the dedicated polling rate page
  (`/polling-rate-test`), `BreadcrumbList`, `WebApplication` and `FAQPage`
  from the same visible FAQ items; and on Help's pages (`BreadcrumbList`, plus `FAQPage` on
  `/help/faq` and `TechArticle` on each article). It is a data block, which no browser runs, so the
  security policy needs no hash for it, and SvelteKit adds none.
- **Headings:** on the website, the logo and the name sit in a link (`<a>`) in the top bar, and
  each page's own title is its `<h1>`: the home page's banner ("Online Gamepad & Controller
  Tester") while no controller is connected, the dedicated polling rate page's heading ("Controller
  Polling Rate Test"), and Help's titles (Help, Frequently asked
  questions, or the article's title), with sections as `<h2>` and subheadings as `<h3>`. In the
  desktop app, the logo and the name stay the `<h1>` in the title bar and the empty state's
  headline is an `<h2>`.
- **Tested** by `tests/head.test.ts`, which reads each prerendered page's head as it is served, in
  each language: its title, description, canonical link and preview tags, its alternates and its
  `noindex`, each image's type and size, the structured data, and that the sitemap lists every
  page but those that say `noindex`. The privacy
  test loads the home page, structured data and all, and fails on any policy violation.

### Hosting: Cloudflare Workers with static assets

Chosen after comparing Cloudflare with AWS, Google Cloud, Azure, Vercel, Netlify,
DigitalOcean, Fly.io, Render and Railway.

- **One Worker serves the whole site:** the SvelteKit build as static assets, plus the `/api/*`
  endpoints. `run_worker_first` limits the Worker to `/api/*`, so static pages, and scanners
  probing for missing paths, never run code. Static assets get their headers from `_headers`; the
  Worker sets its own on its responses. Cloudflare recommends this over Pages for new
  projects.
- **The Free plan,** which is a real spending cap: requests over its limits fail instead of being
  billed. At 20K or 200K visits a month padbench costs $0 there (static requests and bandwidth are
  free and unlimited; the endpoints get 100K requests a day). AWS, Google Cloud and Azure could
  only alert on spend, not stop it. Upgrading to Workers Paid ($5 a month) applies to the whole
  Cloudflare account, so to the developer's other sites too, and removes the cap, so it waits for
  a real need.
- **Abuse protection** from the endpoints' first version, since they are the only things that cost
  anything: rate limiting before any database write, a honeypot field, logs that hold only the
  Worker's own errors rather than a record of every request, and no secondary indexes on the
  feedback, report and seen tables, whose rows are only ever added and deleted.
- **Deploys** with `wrangler deploy`, from GitHub Actions as each release runs (see Releases), or
  from the developer's machine with `just deploy-web`. `wrangler.jsonc` names the D1 database
  without its id: the first deploy creates it, and later ones find it by name. Each deploy then
  applies the database's new migrations, from `worker/migrations/`, so a migration only ever adds
  what the code just deployed needs, and an endpoint that needs it fails for those seconds. The
  Workers token the release workflow deploys with needs D1's Edit permission besides its
  template's.
- **One address,** https://padbench.com. `www.padbench.com`, in http and in https, answers with a
  301 to the same path and query on it. That is a Redirect Rule in the zone, not code in the Worker,
  so it costs nothing and the static pages still run no code: a Single Redirect (the Free plan
  allows ten) for the host `www.padbench.com`, to the dynamic address
  `concat("https://padbench.com", http.request.uri.path)` with the query string kept, behind a
  `www` DNS record that is proxied, as an AAAA record for `100::`, which nothing ever reaches.
  The rule matches by a custom filter expression, `(http.host eq "www.padbench.com")`, with the
  redirect's type set to Dynamic. Cloudflare's "Redirect from WWW to root" template does not do:
  its wildcard pattern, `https://www.*`, matches only https, and its target is a plain address,
  which a pasted expression would not be read as. Since the zone holds the rule,
  `worker/check-deploy.ts` fetches both schemes after each deploy and fails when the redirect is
  gone.

**Portability,** so moving away stays easy:

- **The site is plain files** in `web/build/`. Any static host serves it; only the `_headers` rules
  need rewriting into the new host's format (a CloudFront response-headers policy,
  `staticwebapp.config.json`, `firebase.json`).
- **The Worker's logic is plain TypeScript** on standard `Request` and `Response`, with
  Cloudflare's bindings (the database, email sending, rate limiting) behind one thin adapter.
  Moving it means a new adapter for Lambda, Azure Functions or Cloud Run, not a rewrite.
- **The database is D1, which is SQLite,** with plain SQL and a schema in the repo; it exports as
  SQLite and moves to Postgres without drama. No Durable Objects or other Cloudflare-only stores
  unless a feature truly needs them.
- **Nothing outside ever sees a Cloudflare address.** The desktop app, the updater's
  `latest.json` and every link use padbench.com, never `*.workers.dev`, so moving the site never
  breaks an installed app.
- **DNS stays on Cloudflare** wherever the site lives, and it can point anywhere. Cloudflare's
  server-side analytics keep working as long as traffic passes through its proxy.

**Future, more complex apps** are not bound by this. A sensible split: Cloudflare for DNS, front
ends and small edge APIs; C# backends on Azure Container Apps (the best fit for .NET, and it scales
to zero) or AWS (the most widely used), with Postgres rather than a
provider-specific database.

### Translations from day one

Fighting-game communities are large outside English (Japan above all), and
retrofitting translations means touching every string, so the plumbing goes in first.

- **Paraglide JS** (inlang), SvelteKit's official i18n option. It compiles messages into typed
  functions, so a missing key is a type error, and a page ships only the strings it uses. Its
  strategy is `url, localStorage, preferredLanguage, baseLocale`, with no cookie, and its addresses
  have no trailing slash, as SvelteKit's pages have none: both in its own config file,
  `project.inlang/paraglide.config.js`, which its command line, and so the unit tests, read as its
  Vite plugin does. It is in git though the `.gitignore` inlang writes there leaves out all but
  `settings.json`.
- **Each language's pages carry its words alone.** A compiled message holds every language's
  words and picks one as it runs, so one build would have English's first paint carry every
  language's too. The site is built once per language instead (`web/scripts/build.ts`): English
  into `web/build`, then each other language beside it, whose own pages and the scripts and styles
  they name are merged in, files that are named by their contents, so one both builds write is the
  same file. Each build fixes its language in Paraglide's runtime as a plain string, and the bundler
  folds every message's choice of language away and leaves the others' words out. Paraglide's own
  option for this, `experimentalStaticLocale`, writes the language through a call the bundler
  cannot see through, and its per-language build has every message warn when told another
  language, which cost English's first paint 1.3 KB; neither fits SvelteKit's build. `vite preview`
  serves the merged `web/build`, as the website is deployed.
- **Every user-visible string goes through a message from the first component,** including page
  titles, meta descriptions, `aria-label`s and notices. No hard-coded text.
- **Language by URL:** English at `/`, others under their code, as Paraglide writes it:
  `/zh-Hans` for Chinese's home page, `/zh-Hans/about` for its About. Each is prerendered as static
  HTML with `hreflang` alternates, so search engines index each language. Addresses of padbench's
  own, such as a lowercase `/zh-hans/`, would need Paraglide's URL patterns, which bring a
  URLPattern polyfill of 6 KB gzipped into every first paint.
- **Default language, chosen in this order:**
  1. The visitor's own saved choice from the language switcher.
  2. The first language in the browser's list (`navigator.languages`) that padbench has. Region
     variants fall back to the base language in the same script: `zh-CN` and `zh-SG` get
     `zh-Hans`, `zh-TW` and `zh-HK` get `zh-Hant`, `ja-JP` gets `ja`, and `pt-PT` gets `pt-BR` if
     there is no `pt`.
  3. English.

  A tiny script in `<head>`, `static/language.js`, does this before the page draws, and only on an
  English URL: it replaces the page with the same page at the language's address, its query and
  part kept, so Back skips the English one. A saved choice wins (a saved English means stay), as
  the picker saves it, in Paraglide's own key; otherwise the browser's list decides. A link someone
  shares to `/zh-Hans/` always opens in Chinese. Search-engine crawlers report English, so they
  are never redirected. In the desktop app the web view reports the system's languages, so the
  same rule works there. It is a file of its own, after the security policy, as `mode.js` is, so
  the policy needs no hash for it; it cannot import Paraglide's runtime, so a unit test holds its
  languages and its addresses to Paraglide's.

  **Not by country or IP address.** A static page cannot learn the visitor's IP location without a
  server or a third-party lookup, which breaks the privacy promise (see Privacy). It is also often
  wrong: countries with several languages (Canada, Switzerland, India), travellers and expats. The
  browser list is what the visitor actually chose, and its region part (`fr-CA`) already carries
  the country when it matters.
- **Numbers and units through `Intl`** (Hz, ms, percentages).
- **Controller labels are not translated:** ✕ ○ □ △, A B X Y and LB/RB are what is printed on the
  device. The words around them are.
- **Layouts tolerate longer text** (German runs long) and CJK scripts, which the system fonts cover:
  Chinese and Japanese have font stacks of their own, a taller line and no letter-spacing (see
  Styling).
- **Right-to-left languages are supported** (Arabic, Hebrew). CSS uses logical
  properties from the first line (`margin-inline-start`, `inset-inline-end`, `text-align: start`),
  never left and right, and the page sets `dir` from the language. The controller drawing and the
  stick gates stay `dir="ltr"`, because a controller's left stick is on the left in every language.
- **The desktop app** uses the same messages. The tray menu's labels live in `web/messages/*.json`
  with every other string, and `just gen` copies the tray's strings into `desktop/`, where the copy
  is committed, so the host builds from its own files; `just verify` fails if the copy is out of
  date. The host picks them by the UI's last language or the system locale, because tray mode
  destroys the UI that would otherwise supply them.
- **The groundwork, before the first translation:**
  - **A check,** which `just test`, and so `just verify-web`, runs (`web/scripts/translations.test.ts`):
    each language's missing and extra messages, a message in another file than English's, variables
    that differ from English's, and translations whose English has changed since they were made.
    Help's pages follow the screen (see Help center), so a language may lack Help's messages until
    Help is in it, but not the "?"s' short answers, which show on the screen, nor Help's name and
    its frame's; once Help is in it, it has them all.
  - **A record of the English each translation was made from,** a short hash per message in
    `web/messages/translated/<language>.json`, which `just translated <language> [key ...]`
    writes: with keys, for those, once they are translated again after their English changed; with
    none, for every translation not yet recorded, so a new message needs no key.
  - **The script in `<head>` that picks the language, the `hreflang` alternates, each language's
    pages in the sitemap and each language's own link preview** (above, and Search engines and
    link previews).

  It came with the first translation, Simplified Chinese, the screen's and then Help's, before
  beta 1: Chinese sets taller than English, in the system's fonts, since neither of padbench's
  typefaces has its characters, so the screen is laid out with it from the start rather than
  refitted later. The other languages wait
  until the screen's words settle, after milestone 9, since every change to an English string
  after that means translating it again in every language.
- **A language can ship without a native speaker to review it,** since there will not be one for
  every language. What a reviewer would catch is caught in other ways:
  - **A glossary first:** the language's words for buttons, sticks, triggers, the d-pad, drift,
    chatter, the polling rate and the rest, taken from what is published in that language: the
    manuals and support pages of Sony, Microsoft and Nintendo, and for fighting-game terms, how
    players there write them (Japanese レバーレス for leverless). It is a file beside the
    language's messages, as `web/messages/zh-Hans.glossary.md`, with the language's style: its
    register, its punctuation, its spacing around Latin words and numbers. Each entry names its
    source and how far it was confirmed, so anyone can check it.
  - **Translated with context:** each string with where it shows, its variables and the glossary,
    since a short string such as "Rest" or "Off" means little alone, and an English message found
    longer than it need be is shortened first. A second pass translates the result back into
    English, without seeing the original, then flags any change of meaning against it; the errors
    are fixed, and the nuances kept are listed for the review. The checks above run on it, and the
    screen and Help's pages are checked laid out in it at every size (`tests/translated.test.ts`).
  - **Marked until reviewed:** a language no native speaker has read, which
    `web/src/lib/languages.ts` lists as `UNREVIEWED`, says so to its own readers, and to no
    others, in three places. Where the language is chosen, in the status bar, a small boxed mark
    beside the picker says "AI-translated" in the language (Japanese's AI 翻訳); it opens
    Feedback, and its tooltip is the whole sentence. The phone's menu has the same mark under the
    picker. About says the whole sentence, under the contact address: that AI made this
    translation, and that Feedback, which the sentence names as a link, is where to say what reads
    wrong. Its link opens Feedback over About, which Back returns to. The sentence is About's
    alone, so the first paint, which About comes after, carries only the mark. It is set as Help's line is on a page in
    another language, a soft band with the accent at its start; it is not one of the stage's
    notices, which are about the pad shown and can be dismissed, since this is about padbench and
    stays until it is no longer true. A native speaker's review, once there is one, takes the
    language off the list, and the mark with it.
  - **Indexed like any other language.** Google's spam policy is aimed at translating others'
    content at scale to game the rankings, not at a tool translated for the people who use it. A
    language that turns out rough says `noindex`, and leaves the sitemap, until it is fixed.
- **Languages, one at a time:** first Simplified Chinese (`zh-Hans`), which the developer reads
  and reviews, and Traditional Chinese (`zh-Hant`) as Taiwan writes it, its words as well as its
  characters, translated with Simplified Chinese beside it, from a glossary of its own
  (`web/messages/zh-Hant.glossary.md`); then Japanese (`ja`), its glossary
  (`web/messages/ja.glossary.md`) from Steam's and GP2040-CE's Japanese strings and the makers'
  words, translated by AI with no native speaker to review it, and so marked; then Korean, Spanish,
  Portuguese (`pt-BR`, Brazilian), German and Indonesian. Simplified and Traditional Chinese say each message the same
  way, but for the terms each glossary sets, as 手柄 and 控制器, and the words each place writes,
  as 设置 and 設定: a change to one's wording is made to the other's too.
  They follow where gamepad testers are searched for: the large gaming markets in East Asia, Latin
  America and Southeast Asia, plus Germany. India is served by English. Simplified and Traditional
  Chinese are separate languages and scripts, with their own words for some controls, so a review
  of one does not cover the other.
- **A language's missing messages** come from another its readers read, before English:
  Traditional Chinese's from Simplified Chinese, as `web/src/lib/fallbacks.ts` says. Paraglide
  falls back to English alone, so a transform in `web/vite.config.ts` points a language's
  compiled messages at its fallback's. Traditional Chinese has the screen's every message; it takes
  Help's from Simplified Chinese until Help is translated. Japanese has the screen's every message
  and the "?"s' short answers too, and falls back to English alone, so its Help's pages are
  English's until Help is translated into it.
- **Later languages,** in this order: French, Russian, Turkish, Polish, Italian, Arabic and
  Vietnamese. Padbench's own country counts from Cloudflare, which need no tracking, decide the
  order once there is traffic. They count requests, crawlers' and scanners' among them, which
  outnumber people's until padbench is announced, so they mean something only after that. Adding a
  language is a translation file and its glossary, not a code change.

### Tooling: each part's own tools, with just across them

The project can be developed and built from Windows, macOS or Linux.

- **Each part uses its own ecosystem's tools:** pnpm and Node for `web/` and `worker/`, cargo for
  `desktop/`, `dotnet` for `engine/`. Nothing JavaScript lives outside `web/` and `worker/`, and
  the root holds no tool's files but the justfile.
- **Node.js LTS** runs the website's tools: Vite, Playwright, `svelte-check`, and `wrangler`,
  Cloudflare's deploy tool.
- **Toolchains are pinned** beside what they build: the .NET 10 SDK in `engine/global.json`,
  stable Rust in `desktop/rust-toolchain.toml`. .NET and rustup look for their pin from the folder
  they run in, so the engine and host commands run inside `engine/` and `desktop/`. Node, pnpm
  and the Tauri CLI are not pinned: pnpm reads its pins only from a `package.json` at the root of
  a workspace, and the Tauri CLI is installed per machine. `docs/setup.md` states their versions
  instead (Node 22.18 or later, pnpm 12, the Tauri CLI 2.11.5), and the release workflow pins Node
  24, pnpm 12 and just 1.43.0 in its own file. No `.node-version` either: it only serves Node
  version managers.
- **just** runs every command, from the root `justfile`. Each recipe runs a part's own tool in that
  part's folder: pnpm for `web/`, cargo for `desktop/`, `dotnet` for `engine/`. `just` on its own
  lists them. It is one small program on Windows, macOS and Linux, and the justfile needs version
  1.38 or later. Inside `web/`, its own `package.json` scripts work too; the recipes call them.
- **pnpm, in `web/` only.** The website is the only part with JavaScript dependencies, so it is a
  single pnpm project: `web/package.json`, its `pnpm-lock.yaml`, and `web/pnpm-workspace.yaml`,
  which holds pnpm's settings because pnpm ignores them in `.npmrc`. Install pnpm directly rather
  than relying on Corepack, which newer Node versions no longer ship. The lockfile is committed,
  installs use `--frozen-lockfile`, and pnpm's `minimumReleaseAge` holds back packages published
  only minutes ago. The inlang plugin URLs in `web/project.inlang/settings.json` load from
  jsDelivr at build time, outside the lockfile, so they are pinned to exact versions. The Worker
  is a second pnpm project of its own, in `worker/`, with the same settings.
- **The Tauri CLI is cargo's,** `cargo tauri`, installed once per machine at the version
  `docs/setup.md` states, so `desktop/` needs no JavaScript. Installing it compiles it, which
  takes a few minutes.
- **Helper programs live with the part they serve,** and just runs them. The engine's build step,
  which publishes it and hands it to Tauri, is `engine/build.cs`, a C# file .NET runs directly:
  the compiler holds it to the engine's rules, and `just engine-check` checks its whitespace. The
  website's generators are `.ts` files in `web/scripts/`, run directly by Node, which strips the
  types itself, and checked by the website's own TypeScript, Prettier and unit tests: `icons.ts`
  for the icons, `models.ts` for `models.json` and from milestone 13 `specs.json`, and `version.ts`
  for `version.json`. No helper imports another part's code.
- **Vitest** for unit tests of the logic: drift maths, layout detection, message parsing. It runs on
  Vite, so it shares SvelteKit's configuration.
- **Playwright** for whole pages in Chromium, WebKit and Firefox, driven by sources faked in the
  page and by recordings opened through "Open recording" (see Recordings), so no controller is
  needed.
- **A checklist of the end-to-end tests,** `web/tests/checklist.ts`: everything the tester does, a
  row each, taken from The screen and Pad tools rather than from the tests, and for each source a
  pad is read through, and a recording played back, the tests that cover it there, why it is not
  on that source, or a gap. Where the source's capabilities say why, the reason is the capability
  itself, as the Gamepad API's `reportRate: none` is why it has no Polling rate card. What the page
  does whatever reads the pad, such as the landing, the dialogs and the privacy and budget tests,
  has a row of its tests. It is a typed file rather than a document: the type gives every row a
  cell for each source, so a new source asks for its cells, and `checklist.test.ts` beside it, a
  unit test Vitest runs with the rest, fails when a test it names is no longer one Playwright
  lists, or a reason disagrees with what that source declares, and counts the gaps as its todos.
- **Each commit runs the checks of what it changes,** and before its pull request a branch runs
  every check of the parts it reaches: `just verify-web` for the website and the Worker, and
  `just verify` once it reaches the engine or the host. A change to one part, or to its recipes in
  the `justfile`, needs nothing of the others, and a change to the docs needs no check at all, since
  nothing reads them. Within the website, the end-to-end tests take most of `just verify-web`'s
  time, and measured by coverage, most of its code runs in nearly every one of them, so a change
  there runs them all. A few modules run in only a few tests: the games, recordings' files,
  Nintendo's, Xbox's and the arcade drawings, and About and Privacy. A change to one runs only
  those, by file name, or by a tag in the tests' titles, such as `@games`, where they sit among
  other tests. `CLAUDE.md` holds the table of what each change runs, since every session follows it.
  `just lint` keeps Prettier's and ESLint's caches in `web/node_modules/.cache/`, so it rechecks
  only the files that changed. Two of the Svelte rules read types from other files, which ESLint's
  cache does not follow, so `just verify-web`, and with it `just verify`, runs `just lint-full`,
  which lints every file afresh.
- **Each part formats itself with its own tool,** and nothing is global: Prettier for `web/`
  (with its Svelte plugin) and for `worker/`, each with its settings in its own `package.json`;
  rustfmt for `desktop/`; `dotnet format` for `engine/`, following `.editorconfig`. **ESLint**,
  with its official Svelte plugin, checks the UI and lives in `web/`; the Worker has its own, in
  `worker/`, with the same recommended rules. The Worker's TypeScript is type-checked by its own
  `tsc` and `tsconfig.json`, and its tests run on Node's own runner, which needs no dependency.
- **No PowerShell or shell scripts in the build.** Every recipe line is one plain command (pnpm,
  cargo or `dotnet`), so cmd.exe and a Unix shell run it alike, and anything longer is a program in
  the part it serves. All of them run the same on every OS. The one shell script, the cloud
  sessions' hook (see Development machines), is no part of the build: it sets up a Linux container
  before anything it could run instead is installed.
- **LF line endings everywhere,** in the repository and in every working copy, whatever the OS or
  its `core.autocrlf` setting. `.gitattributes` enforces it with no exceptions, `.editorconfig`
  tells editors, and every formatter writes LF.

The commands, run from the repository root:

| Command | Does |
|---|---|
| `just install` | The website's and the Worker's dependencies, with pnpm |
| `just gen` | Generated files: Paraglide's compiled messages and `version.json`, the website's version from `web/package.json`, and later the tray's strings copied into `desktop/`. The website's own check, lint, test and build run its part first, so a fresh clone passes `just check` |
| `just models` | Regenerates `web/static/models.json`, and from milestone 13 `web/static/specs.json`, from SDL's lists, SDL_GameControllerDB and usb.ids at the versions its generator pins and the records in `web/models/`, whenever a pin or a record changes; it needs the network, and both files are committed |
| `just icons` | Regenerates the app's icons and the website's favicons from `shared/brand/`; the files are committed |
| `just dev` | Vite dev server with instant reload, at http://localhost:5173 and, through `--host`, at the machine's address on the network, which it prints, so a phone or another computer on the network can open the page; at that address the page is not a secure context, so WebHID is missing there. Paraglide's messages are compiled first as one module per language, as the dev server keeps them, so it never starts by watching the thousands of files, one per message, that `just gen` and the build write, while it replaces them |
| `just check` | The website's type checks, with `svelte-check` |
| `just lint` / `just format` | The website's format check and lint (Prettier and ESLint), rechecking only the files that changed; `just lint-full`, which `just verify` runs, lints every file / its formatter |
| `just test` | Vitest unit tests; `just test <name>` runs only the files whose path holds the name |
| `just test-e2e` | Playwright tests in Chromium; `just test-e2e-all` adds WebKit and Firefox. Names narrow either to the files whose name holds one, and `--grep @games` to the tests tagged `@games`. `just verify` runs the Chromium set until milestone 9 |
| `just browsers` | Downloads the browsers Playwright runs in, once per machine |
| `just engine-build` / `just engine-test` | Publish the C# engine for Tauri, through `engine/build.cs` / run its tests |
| `just engine-format` / `just engine-check` | `dotnet format`, with the whitespace rules for `engine/build.cs` / the same, checking only |
| `just host-format` / `just host-check` / `just host-test` | `cargo fmt` / `cargo fmt --check` and `clippy` / `cargo test`, for the Tauri host |
| `just worker-format` / `just worker-check` / `just worker-test` | The Worker's Prettier / its type check (`tsc`), format check and lint / its tests, on Node's own runner |
| `just worker-dev` | The built site with the Worker's endpoints at http://localhost:8787, through `wrangler dev`, with a D1 database of its own on the machine |
| `just feedback` | The latest feedback in padbench.com's D1, newest first: 10, as many as given, or `all`; `--local` reads `just worker-dev`'s database. Where wrangler is not signed in to the Cloudflare account, it runs `wrangler login`, which opens the browser, and asks again once, unless `CLOUDFLARE_API_TOKEN` is set, which a login would not mend |
| `just seen` | For now, what padbench.com has seen, by visitor (see Privacy): how many rows since when, from how many visitors (new and returned), across how many devices and in how many countries; how many visitors each system, browser, country, referrer, controller and source counts; then the latest visitors, newest first, each marked new or returned, with its browsers and systems, city, country, network, address, referrer and controllers: 20, as many as given, or `all`. `--devices` groups by address, browser and system instead, in any view; `--rows` lists the latest rows instead, and `--csv` writes them to `dist/seen.csv`, every one unless a number is given, oldest first, each with its visitor's (or device's) number; `--days` shows the trend instead, how many visitors each UTC day saw, how many of them new and how many returned, and how many devices and rows, oldest first, every day unless a number gives the latest so many, and `--weeks` the same by week, each named by its Monday; with either, `--by=referrer`, or `country`, `system`, `browser`, `controller` or `source`, shows how many of each day's or week's visitors count each of the five that most visitors count, and the rest together; `--unmapped` lists the pads the page could not name, those most visitors showed first, 20, as many as given, or `all`, each with the browsers it was on and how the page read it, which is what to map next; `--since=7` keeps any of these to the latest 7 UTC days, today among them, visitors keeping their numbers; `--local` and signing in as `just feedback` |
| `just checks` | For now, the results of Check every control and player-submitted maps sent from padbench.com (see Sending a pad's details and Privacy): how many checks since when, from how many visitors (or devices with `--devices`), how many count each kind, controller, source, system and browser, and the latest 10 (or as many as given, or `all`) with their skipped/absent controls, maps and indented details text; `--rows` prints a compact one-line summary per check, `--maps` aggregates unverified player maps with visitor agreement counts, `--since=7` limits to the latest 7 UTC days, and `--local` reads `just worker-dev`'s database |
| `just forget` | For now, deletes every controller seen and check result from one IP address, as `just forget 203.0.113.7`, which is how the developer's own testing is taken out of what `just seen` and `just checks` count: it prints how many rows the address holds, from when to when, and the places and browsers they name, asks, deletes them, and checks none are left. `--yes` does not ask; `--local` and signing in as `just feedback`. Feedback keeps no address, so none of it can be chosen this way |
| `just verify` | Every check and every test above: the website's and the Worker's, then the engine's and the host's. A branch that reaches the engine or the host passes it before its pull request, and one that changes only the website or the Worker passes `just verify-web`; each commit runs only the checks of what it changes. It stands in for CI; the website's release workflow runs `just verify-web` (see Releases) |
| `just verify-web` | The website's and the Worker's checks alone, for a machine without .NET or Rust, and before each release of the website |
| `just check-links` | Checks that every maker's link in `web/static/specs.json` still answers. It needs the network, so `just verify` does not run it |
| `just build-web` | The site, into `web/build/`: Tauri's `frontendDist`, and what wrangler deploys |
| `just deploy-web` | `wrangler deploy`: the static assets in `web/build/` and the Worker, together; then the database's new migrations, and the check that nothing was injected into the pages |
| `just version-web` | Sets the website's version in `web/package.json` to the next after it, to a bump of it such as `alpha` or `minor`, or to the one given, and writes its release notes to `dist/` (see Releases) |
| `just app` | The Tauri app against the dev server, through `cargo tauri dev`, which starts `just dev`, so the page is at the machine's address on the network too |
| `just build-app` | The Tauri app for the OS it runs on, through `cargo tauri build`: the exe in `desktop/target/release/`, with the engine beside it, and the installer in `desktop/target/release/bundle/nsis/`. A build for another target, such as ARM64, goes under `desktop/target/<triple>/` instead |
| `just release` | Gathers the installers, the MSIX bundle and `padbench-web-<version>.zip` into `dist/` for a GitHub release |

Every OS can do everything except build another OS's app. The C# engine compiles ahead of time only
for the OS it is built on, and Tauri's Windows builds from other systems are experimental. So the
Windows app is built on Windows, or by GitHub Actions on a Windows runner once the repo is on
GitHub.

### Development machines

- **The Windows PC is the main machine.** The Windows app is the most important part, so most work
  happens there, with the full toolchain: Node, pnpm, just, the .NET 10 SDK, Rust, the Tauri CLI
  and the Visual Studio Build Tools (C++ workload with the ARM64 tools). It is also the controller
  test bench.
- **A Mac checks out the same repo and runs the web app,** with only Node, pnpm and just
  installed. So the web side must never need .NET or Rust: `just dev`, `just test`,
  `just test-e2e` and `just build-web` work without them. The engine and the host are built only
  from Tauri's hooks, `just engine-*` and `just host-*`. The Mac checks its work with
  `just verify-web`, the website's and the Worker's half of `just verify`: just cannot yet tell
  whether a tool is installed without an unstable feature, so `just verify` does not skip
  anything.
- **Claude Code's cloud sessions** run in a Linux container with Node and pnpm but neither just nor
  .NET, so they check their work as the Mac does, with `just verify-web`, and a change that reaches
  the engine or the host waits for the Windows PC. A SessionStart hook,
  `.claude/hooks/session-start.sh`, registered in `.claude/settings.json`, sets each one up before
  it starts: just at a pinned version, checked against its release's SHA256SUMS; `just install`; and
  the Chromium build the website's Playwright looks for, from Playwright's download site, which the
  environment's network settings allow. Where a network refuses it, the newest headless Chromium the
  container already has is linked where Playwright looks instead. The hook runs only in the cloud,
  and each step skips what is already there.
- **Setup** for both goes in `docs/setup.md`, written with the scaffold.
- **Testing priority:** the order of Targets: Chrome on Windows and macOS first, then Safari on the
  Mac, then Safari on iPhone and iPad and Chrome on Android, then Firefox. Every browser is checked,
  and problems found in one that is not yet a target are logged as GitHub issues, fixed when their
  milestone comes, not blocking before.
- **Pad priority:** Sony's pads first, then Nintendo's, then Xbox's, then licensed pads, then other
  third-party pads, and the GP2040-CE board's own quirks last. What padbench offers a pad beyond its
  controls, such as a stage of its family's own, comes in that order.

### Desktop: Tauri 2 with a C# engine

Chosen after comparing C# + WebView2, Electron and fully native UIs.

- **Shell:** Tauri 2 (2.11.x; 3.0 is in alpha). It shows the SvelteKit build in the system web
  view: WebView2 on Windows, WKWebView on macOS, WebKitGTK on Linux. No HTTP server and no open
  port. The Rust host starts, restarts and relays the engine, and owns the windows and tray: a few
  hundred lines.
- **The app draws its own title bar.** Its windows have no system title bar: the page's top bar
  takes its place (see The screen), with minimise, maximise and close at its end, drawn as
  Windows draws its own, full height, with close turning red. A press on the bar's empty space
  drags the window, so the system's snapping works, a double click maximises or restores it, and a
  right click opens the window's own menu at the pointer, Windows' Restore, Move, Size, Minimise,
  Maximise and Close, each enabled as Windows enables it for the window's state. They reach the
  window they are in through two commands of the app's own, `window_control`, with a closed set of
  actions (minimise, maximise or restore, close, start dragging, open the window's menu), and
  `window_maximized`, so the page still gets no core or plugin permissions. Without the system's
  bar, Windows 11's Snap Layouts flyout on the maximise button is lost; Win+Z and dragging to a
  screen edge still snap.
- **No browser menu:** a right click anywhere else in the app opens nothing, as in a native app,
  but in a text field, where the web view's menu cuts, copies and pastes. On the website the
  browser keeps its menu.
- **No browser shortcuts in the released app:** the web view's own, reload (Ctrl+R and F5),
  print, find, the back and forward keys and the like, are off in both windows, so a stray key
  never reloads the tester and throws away what it measured. The host turns them off through
  WebView2's own setting, which Tauri leaves out. A development build, as `just app` runs, keeps
  them, so a page can be reloaded while it is worked on; text editing keys and Alt+F4 stay either
  way.
- **Two windows: the tester's, and Help's beside it** (see Help center). Help's is one window
  only, labelled `help`, which the host opens and every link into Help reuses; no page can open a
  window. The tester's page asks for Help with `help_open`, naming one of Help's own pages: its
  home, an article or the questions, under a language's address or not, and at one of its parts or
  not, such as `/ja/help/sticks#drift`. The host refuses anything else with an error. It opens the
  window at that page, at the tester's own address, 960 by 800 with the tester's minimum, without
  the system's title bar and titled as its page is; or, when the window is open, it loads the page
  there and brings the window to the front, restored if it was minimised. Every page the window
  loads, its reloads and language switches included, carries the host's mark before any of the
  page's scripts runs, so it knows it is Help's window and starts no source, and the host lets the
  window load Help's pages and nothing else. Help's way back is `tester_show`, which brings the
  tester's window to the front, restored. Each window has a capability file of its own, listing
  only the app's own commands: the tester's the engine's two, its title bar's two and
  `help_open`; Help's its title bar's two and `tester_show`, and none of the engine's, so its page
  never reaches the engine. Help's close button closes Help's window alone; closing the tester's
  closes Help's with it, so the app exits and the engine stops as with the tester's alone. Help's
  window adds a WebView2 renderer process while it is open (see milestone 12's memory check).
- **Engine:** a separate C# program, compiled ahead of time with .NET NativeAOT, which Tauri
  launches as a helper ("sidecar"). It reads pads through its own XInput and HID readers on
  Windows, for timing, and uses SDL3 for device discovery and the identity facts (vendor and
  product id, name, bus) the UI matches models from. It timestamps every report as it arrives,
  keeps ring buffers, and sends batches to the UI about 60 times a second over stdin and stdout,
  as JSON lines with sequence numbers so the UI can catch up after a gap.
- **One message format:** the UI talks to every source through the same contract: the Gamepad API
  and WebHID in a browser, the engine in the app. Controls, drawings, axes and measurements read
  what a source can measure, never which source it is. Only what belongs to one source names it:
  WebHID's picker, its raw reports and the way to stop it, and, when several sources run,
  which one a pad came through.
- **Supported Windows:** Windows 10 22H2 and later.
- **The app's identifier,** `com.padbench.desktop`, never changes after release, because it names
  the WebView2 data folder. Tauri's default
  `useHttpsScheme` (off) is kept for the same reason: changing it changes the page's origin, which
  loses local storage and breaks the `http://ipc.localhost` entry in the app's security policy.

How the pieces run:

```
Website                              Desktop app
-------                              -----------
one browser tab                      engine process (C#)
  UI ── navigator.getGamepads()        SDL3, XInput and HID readers, loaded inside it
  (the browser polls the pad in          │  timestamps each report as it arrives
   its own process and hands the         │  stdout: JSON lines    stdin: commands
   page a snapshot)                      ▼
                                     Tauri host process (Rust)
                                       windows, tray, starts and restarts the engine, relays
                                         │  Tauri IPC: a Channel for the stream,
                                         │  invoke() for commands
                                         ▼
                                     WebView2 processes
                                       the same UI, plus its own Gamepad API
                                       for the comparison view
```

- **SDL3 is a library inside the engine process,** not a process of its own.
- **Two hops,** engine to host over a pipe and host to UI over Tauri's IPC. Delivery takes well
  under a frame, and it does not affect any measurement: the engine timestamps each report when it
  arrives, before anything is sent.
- **Why a separate engine process** rather than loading the engine into the Rust host:
  - On macOS, SDL wants the process's main thread, which Tauri's own event loop already owns.
  - An engine crash cannot take the window down with it.
  - It keeps capturing whatever the UI is doing, and it runs headless for tests and CI.
  - Because the engine core is a library (below), moving it in-process later stays possible if
    measurements ever favour it.
- **Message encoding:** JSON lines. At these volumes it costs nothing noticeable, and `JSON.parse`
  is native code. Axis samples go as short arrays (`[t, values...]`, in the order the `device`
  message declared the axes, so a standard pad's row is `[t, lx, ly, rx, ry, lt, rt]`) rather than
  named objects, about 3–5 times smaller; device and settings messages stay readable. C# uses
  `System.Text.Json`'s source-generated serializers, which work with NativeAOT. The sample stream
  moves to a binary encoding only if the thin slice or the go/no-go checks measure a need. Not
  YAML: browsers have no built-in parser, it depends on whitespace, and it is not smaller. An
  8 kHz pad under the thinning rule sends at most 2,250 rows a second (see Engine messages). A
  worst-case row, a 10-digit time with four 16-bit stick values and two 10-bit triggers, is
  50 bytes plus its comma; with about 60 batch envelopes of ~52 bytes, that is about 118 KB a
  second per pad (under 1 Mbit/s), and about 95 KB with typical values. The full stream of the
  same pad is about 411 KB a second. Each thinned batch line is about 2 KB, under the 8 KB up to
  which Tauri delivers a Channel message directly; a full-stream line at 8 kHz is about 7 KB, close
  to that limit. None of this needs a binary encoding.
- **Tray mode:** closing the tester's window destroys its web view, and Help's, rather than hiding
  them. The engine keeps capturing, and a tray icon reopens the tester's window. The new page gets
  the current state through `attach`, then backfills the tray session from the replay buffers with
  `replay` (see Engine messages).
- **Keeping the message format in sync:** the TypeScript types in `web/src/lib/input/contract.ts`
  are the source of truth, and `shared/protocol/` holds sample lines every side's tests read in
  place. `messages/` holds engine sessions the TypeScript line parser must accept and the C#
  records must round-trip; `commands/` commands the engine must accept and the host must read
  and write; `invalid/messages/` sessions whose last line the TypeScript parser must reject; and
  `invalid/commands/` commands the engine must reject, with the answer each must get. The reason
  codes and every other closed list's values in the samples must be exactly each side's own, so a
  value added on one side only fails a test. The samples double as test fixtures.
- **Updates, opt-in:** Tauri's updater runs only when the user clicks "Check for updates"; nothing
  checks in the background. The Microsoft Store build is updated by the Store, drops the updater
  through a config overlay, and hides the button based on a `build_info` command.

Why Tauri:

- **Memory,** which gamers care about. On Windows every web-view option uses WebView2, and that is
  most of the memory, so the saving comes from tray mode rather than from the shell. The Rust host
  is also far smaller than a .NET window, which matters once the web view is gone.
- **Mac and Linux later** use the same shell, UI and engine; only the platform input readers
  differ.
- For comparison, GameSir Connect is Electron 13 (2021) and uses about 206 MB of private memory
  sitting open.

Rough targets, all estimates until the go/no-go checks measure them:

| State | Target |
|---|---|
| Window open | ~115–245 MB, mostly WebView2 |
| Tray (web view destroyed) | ~15–45 MB: Rust host 5–15, engine 10–30 |

Not chosen:

- **C# + WebView2:** one language and one exe, but Windows-only, and the .NET window stays resident
  in tray mode (~40–70 MB).
- **Electron:** ships its own Chromium, so it costs more memory and a larger download.
- **A fully native UI** (Dear ImGui or custom drawing on SDL3): the lowest memory with the window
  open, but it means building every panel twice, once for the web and once natively. The saving
  during a game would only be ~5–15 MB over tray mode. A native **input-display overlay** for
  streaming is the place native drawing makes sense, as a separate small feature later.
- **Mobile through Tauri:** Tauri builds for iOS and Android, but the C# engine cannot run as a
  helper there, so input would need new Swift and Kotlin plugins. The website covers phones instead.

### Build artifacts

The website and the desktop app each have their own version, and tags name the part they release,
such as `web-v0.1.0-alpha.1` (see Milestones).

| Artifact | Contents | Built by | Published |
|---|---|---|---|
| **Website** | The SvelteKit static build in `web/build/`, including generated `version.json`, `sitemap.xml`, `models.json` and `specs.json` (from SDL's lists, SDL_GameControllerDB, usb.ids and padbench's own records), the committed `link-preview.png` (see Search engines and link previews) and `_headers` (frame-ancestors, Permissions-Policy allowing the gamepad, WebHID, WebUSB, the microphone and the choice of output for self, Referrer-Policy, caching; see below). The security policy is a per-page `<meta>` from `kit.csp`, which the app's pages carry too; `tauri.conf.json` adds the app's own | `just build-web` | Cloudflare, by the release workflow's `just deploy-web` (see Releases). Zipped as `padbench-web-<version>.zip` only as a release asset on GitHub |
| **Windows app, x64 and ARM64** | The Tauri app with the engine bundled in: a per-user NSIS installer per architecture (not a portable build, which Tauri's updater cannot update); later an MSIX bundle carrying both architectures for the Microsoft Store, which signs it for free | `just build-app` on Windows; `just release` gathers everything into `dist/` | A download on padbench.com, linked from the website; later the Microsoft Store |

**The security policy** is a `<meta>` in every prerendered page, from `kit.csp` in hash mode, so
the app's pages carry it too: `default-src 'self'`, to which SvelteKit adds the hash of each
inline script it writes, while the home page's structured data, a data block no browser runs,
needs none; `style-src-attr 'unsafe-inline'`, since Svelte writes its `style:` directives as
`style` attributes in prerendered pages, which a policy without it leaves unapplied until their
values change, while style elements stay refused; `connect-src 'self'
https://padbench.com ipc: http://ipc.localhost`, for the app's feedback and Tauri's IPC; and
`object-src 'none'`, `base-uri 'none'` and `form-action 'self'`. Under `just dev`, SvelteKit sends
it as a header and allows the inline styles Vite injects. A `<meta>` policy cannot refuse framing,
so `_headers` does, with `frame-ancestors 'none'`, beside `Permissions-Policy: gamepad=(self),
hid=(self), usb=(self), microphone=(self), speaker-selection=(self)`, for the pads, a Switch 2 Pro
Controller's setup and a DualSense's frequencies, `Referrer-Policy: no-referrer`, so no address is
passed on to another site, and a year's immutable caching for `/_app/immutable/`, whose files are
named by their contents. Every other file keeps Cloudflare's default, revalidated on each load.

**Windows on ARM64** (Snapdragon laptops) ships with the first download, beside x64. Every layer
supports it: Tauri (`aarch64-pc-windows-msvc`), .NET NativeAOT (`win-arm64`), ppy.SDL3-CS (ships
a `win-arm64` SDL) and WebView2. NativeAOT can compile ARM64 on an x64 PC with Visual Studio's
ARM64 build tools, and GitHub has Windows ARM64 runners for CI. The thin slice builds x64 only;
`just build-app` builds both from milestone 12 on, when the app's download needs both. Testing it
properly needs an ARM64 machine or a trusted tester with one; until then the ARM64 build is
marked untested on real hardware.

### Releases

The website is released from GitHub Actions, by the "Release the website" workflow,
`.github/workflows/release-web.yml`, started by hand from the Actions tab on `main`.

The website's versions go through three stages, and never back: alphas, then betas, both 0.x
versions numbered from 1, as 0.2.0-alpha.1 and 0.6.0-beta.2, then releases, from 1.0.0 on, with no
alphas or betas after. The alphas ended with beta 1, so the form offers no `alpha`. It takes a bump
of `web/package.json`'s version: `beta`, the default, the next beta (0.6.0-beta.1 to 0.6.0-beta.2);
`fix` or `minor`, that number raised in the same stage (0.6.0-beta.1 to 0.6.1-beta.1 or
0.7.0-beta.1, 1.2.3 to 1.2.4 or 1.3.0); or `major`, the next major release (0.6.0-beta.2 to 1.0.0,
1.2.3 to 2.0.0). A version named in the form overrides the bump. Either way the version must be one
of the website's, in the latest version's stage or a later one, with 1.0.0 the first release, and
newer than every one tagged, so an alpha after a beta, a 0.x release or a beta from 1.0.0 on stops
the run.

In order, the workflow:

1. **Chooses the version** through `just version-web`, which also writes the release notes,
   `dist/padbench-web-<version>.md`: the subjects of the commits since the last `web-v` tag that
   change `web/`, `worker/` or `shared/`, newest first, without the commits that set earlier
   versions, and a link comparing the two tags. The subjects already say what changed, in plain
   words, so they are the notes; `just version-web` run on a machine shows what a release would
   say. The run's page shows `web/package.json`'s current version, the one chosen and the notes
   within a minute, and a version that cannot be released stops the run there, before the checks.
   The form's "Preview" stops every run there: GitHub fills its form from the workflow's file
   alone, so a preview is how it shows the current version before a release.
2. **Runs `just verify-web`,** the website's and the Worker's checks, on Linux. A website release
   reaches nothing else, as a pull request that changes only the website needs nothing else. The
   engine's and the host's checks wait for the app's releases, and for a real Windows PC: the
   engine's tests time its 1 ms poll, which GitHub's shared Windows machines stretch to 2 ms.
   The form's "Skip just verify-web" leaves this step out, when the checks have already passed on
   a machine on the same commit.
3. **Sets the version** in `web/package.json`, through `just version-web` with the version chosen.
4. **Commits the version and tags it,** as the person who started the run, under their GitHub
   no-reply address, as every commit is; the tag is `web-v<version>`, annotated "Website
   <version>".
5. **Deploys** with `just deploy-web`, whose check after the deploy finds nothing injected.
6. **Pushes the commit and the tag** together, atomically, so neither lands when `main` has moved
   on since the run started.
7. **Publishes a GitHub release** on the tag, with the notes and `padbench-web-<version>.zip`,
   marked a pre-release while the version has a pre-release part, as alphas and betas do.

It deploys before it pushes, so a run that fails leaves no tag without its deploy, and the next run
releases the same version. A version must be newer than every one tagged and no older than
`web/package.json`'s, so one set in `web/package.json` by a pull request and not yet tagged is
released as it is when it is asked for by name. One release runs at a time. The deploy's
credentials are two secrets, `CLOUDFLARE_API_TOKEN`, a token from Cloudflare's "Edit Cloudflare
Workers" template, and `CLOUDFLARE_ACCOUNT_ID`, in the repository's `padbench.com` environment,
which can also ask for an approval before each deploy. The Windows app's releases join the same
way with its download (milestone 12). The README's Status names no version, so a release leaves it
as it is: it says what the tester does, and changes with the features, while the Releases page
lists the versions.

### Repository layout

```
padbench/
  justfile              every command (just dev, just app, just verify, ...), each running a
                        part's own tool in that part's folder; `just` lists them
  CLAUDE.md             the working rules Claude reads at the start of every session
  .claude/              Claude Code's settings, and the hook that sets up its cloud sessions
  .github/workflows/    release-web.yml, the workflow that releases the website (see Releases)
  .github/pull_request_template.md    the sections a pull request's description has
  web/                  the UI: the website, and the page the Windows app shows (SvelteKit)
    package.json        the website's version, its dependencies, and its Prettier settings
    pnpm-lock.yaml      the exact version of every dependency
    pnpm-workspace.yaml pnpm's settings, such as the one-day hold on new releases
    eslint.config.js, .prettierignore    lint rules, and what its formatter skips
    vite.config.ts      Vite, SvelteKit (its config lives here) and Vitest
    tsconfig.json, playwright.config.ts
    messages/           translations, one JSON file per language (Paraglide); help/ holds
                        Help's, the same way
    models/             the hand-edited records just models reads: the override file and one
                        record per curated pad (see Model matching and Spec sheets)
    project.inlang/     Paraglide's settings
    scripts/            Node .ts generators: the icons for just icons, models.json (and later
                        specs.json) for just models, version.json for just gen, the link
                        preview for just link-preview, and the version and release notes for
                        just version-web
    src/
      routes/           pages: / (tester), /privacy, /about, /help/... (Help);
                        and sitemap.xml, built from them
      lib/
        input/          sources behind one contract (contract.ts): Gamepad API, WebHID (its
                        report decoders and worker in hid/), keyboard, engine (Tauri), and
                        recorded, which plays recordings, with the recorder that makes them
        model/          named controls and label sets (controls.ts), layouts, controller
                        models (models.ts) and their spec sheets, diagnostics
        ui/             Svelte components; the controller drawings in ui/pad/
        help/           Help's tree, its articles and the parts of its pages
        styles/         tokens, skins, base, components
        paraglide/      compiled messages, written by just gen and ignored
    static/             favicons, the link preview, robots.txt, _headers, models.json,
                        specs.json, anything served as it is; just gen writes version.json here
                        (ignored)
    tests/              Playwright (unit tests sit next to the code they test)
  desktop/              the Windows app's host (Tauri, Rust): Cargo.toml, tauri.conf.json with
                        the app's version, src/, capabilities/, icons/, rust-toolchain.toml;
                        binaries/ holds the built engine (ignored)
  engine/               the C# input engine: Engine.Core, Engine.Windows, Engine.Cli (the
                        padengine exe) and Engine.Tests, in Padbench.Engine.slnx; global.json;
                        build.cs, which publishes padengine for Tauri
  worker/               the Cloudflare Worker, its own pnpm project like web/: only /api/feedback,
                        /api/seen for now, and /api/report from milestone 13, its logic in plain
                        TypeScript in src/ and Cloudflare's bindings in one thin adapter,
                        src/index.ts; migrations/, D1's tables; its wrangler.jsonc also serves
                        web/build as static assets, with run_worker_first for /api/*
  shared/               files more than one project uses, which none of them owns
    brand/              the logo, drawn once, its plain version for 16 pixels, and the name;
                        just icons makes the app's icons, the website's favicons and the top
                        bar's copies from them
    protocol/           sample engine messages both the TypeScript and C# tests must parse;
                        invalid/messages/ and invalid/commands/ hold lines each side must reject
    fixtures/           hid/<vid-pid>-<bus>/, reports captured from real pads, with a README
                        of the files' form and what a decoder must give; recordings/, pads
                        recorded through each source
  docs/                 plan.md; setup.md, how to set up a Windows or Mac machine; and
                        structure.md, what each folder holds
```

One folder per part, as in the diagram under Desktop: `web/` is the only UI, `desktop/` is the host
around it in the app, and `engine/` reads the controllers. Each builds from its own files.
`shared/` holds what several of them use and none owns. Nothing builds from it directly: a just
recipe writes each project's copy, which is committed. Test data is the exception, read in place,
because both sides must test against the same bytes. [structure.md](structure.md) explains each
folder in full.

## Input sources

The UI receives input only through **sources**, and every source implements the same contract. The
**engine** is one of them: the C# helper in the desktop app, which hides several per-OS backends.

| Source | Where | Notes |
|---|---|---|
| **Gamepad API** | Every browser, and the app's own web view | The default in browsers. Chrome samples every 4 ms, so rates above ~250 Hz look alike. In the app the engine is the default; the web view's Gamepad API (if the WebView2 check passes) feeds the comparison view, and stands in while the engine is down |
| **WebHID** | Chromium desktop only: Chrome and Edge on Windows, macOS, Linux and ChromeOS | Opt-in, chosen pad by pad, below |
| **Keyboard** | Every browser and the app | For leverless boards and hitboxes set to keyboard mode, and keyboard players. In a browser, only inside the keyboard's focused test area |
| **Engine** | Desktop app only | Reads while a game has focus: true report rates for HID pads, state-change counts for XInput |
| **Recorded** | "Open recording", and the tests | Plays back a recording of a pad, made through any of the others, so tests need no controller (see Recordings) |

Every source also reports **what it can measure**, and the UI labels each number from that. For
example, the report rate is a true report count (HID reads, WebHID, hidraw), state changes only
(XInput), or capped at ~250 Hz (the Gamepad API in Chrome).

### The source contract

The exact types are written in TypeScript (`web/src/lib/input/contract.ts`) during
the thin slice, fed by both the Gamepad API and the engine from the start; the C# records follow
them.

1. **Devices:** connect and disconnect events, each with:
   - **an `id` for this connection,** unique and never reused in the session: an engine counter in
     the app, a new id on each `gamepadconnected` in the browser. Never the Gamepad API's index,
     which Chrome reuses for a different pad. The key for remembering a pad's layout is a separate
     field (see Model matching);
   - identity: name, vendor and product id when known, the matched model;
   - the controls present, by name (below);
   - connection type (USB, Bluetooth, dongle, unknown) when known;
   - capabilities: per measurement, whether this source can make it and how.

   A disconnect where the source keeps listening for the pad, as WebHID does for one gone silent,
   names the id the pad's next report will come under, so the screen can take that reading for the
   same pad (see WebHID: opt-in, pad by pad).
2. **Input,** as two streams handled differently:
   - **Button changes, never dropped:** every press and release, in order, with a timestamp and a
     sequence number. The checklist, chatter detection and the fighting-game test need every one. A
     polled source (the Gamepad API) can miss a press and release inside one poll interval, and
     its capabilities say so: `buttonChanges: complete | sampled`, with the interval. The Gamepad
     API's is measured, not assumed: the median interval between the page's frames, never less
     than how often its browser hands a pad's state over, every 4 ms at best in Chrome and
     Firefox, 120 times a second in Safari, and in a burst every 50 ms in WebKitGTK and in Firefox
     on macOS up to 158; declared anew when it moves by a fifth, as when the window goes to a
     faster screen.
   - **Stick and trigger samples, thinned when fast:** at high rates, each interval keeps its
     outermost and innermost samples per stick and trigger, so the gate trace keeps every edge the
     stick reached without sending 8,000 points a second.
   - **Touch, motion and battery** when the source reads them for the pad: touch and motion as
     rows of their own beside the axis rows, declared on the device like its axes; the battery as
     part of the device's state, which changes over minutes (see Engine messages). The
     capabilities say, for each, whether the source reads it, whether the pad sends it only after
     a switch, or whether the source cannot read it at all.
   - **Gaps:** when input went missing (an engine queue dropped axis rows, lines were lost on the
     way, or the browser stopped reporting while the tab was hidden), the source says from when to
     when, whether button changes may be among what was lost, so no panel bridges it silently, and
     why where it knows: a hidden tab, or in WebKit a window not in front, which the stage then
     says (see The stage).
3. **Measurements:** the report rate with its kind, and the window it covers.
4. **Commands** from the UI to the source: rumble, trigger effects, the light test, keyboard
   capture on and off.

**Timestamps** are microseconds on one clock per session. Web sources use `performance.now()`. The
Gamepad API source times a change by `Gamepad.timestamp`, converted before anything else sees it.
Chrome's and Firefox's are milliseconds on `performance.now()`'s own clock and origin: Firefox
stamps the moment the page's copy took the change, and Chrome, by platform, the change itself or the
pad's latest report or the browser's latest poll before the page saw it, as on Windows. Safari's are
seconds on the same monotonic clock, but counted from the system's start, so they need an offset as
well as ×1000; the offset stays the same for the page's life, and is learnt as the most any stamp
ran ahead of the poll that read it. The source tells the unit by how fast the stamps move against
its polls, times changes by the poll until it can, and never times one after the poll that read it.
The engine takes every timestamp from the OS's high-precision timer, and the page works out the
offset on every attach: several `clock` round trips, one at a time, using the midpoint of the
fastest, with half its round-trip time shown as the uncertainty. The engine source holds the lines
that arrive before the offset exists, then converts and delivers them in order, and the offset
stays fixed until the next attach, so page times never jump. Every engine timestamp is converted
to the page's timebase before anything else sees it.

**Reading the Gamepad API.** Every browser shows a pad only once the page has seen input from it:
Chrome after a press or a push of a stick on any pad, Firefox after input from that pad, Safari
after a press. So the source declares a pad at rest, and what its first snapshot holds comes as its
first changes: the press that revealed it counts like any other. Each animation frame the source
calls `getGamepads()` once and compares each pad's snapshot with the last, reading its buttons and
axes once, since Safari builds them afresh each time they are read. With no pad to read, once it has
measured the frames' interval, about half a second at 60 Hz, it looks for one ten times a second
instead, by a timer, and reads every frame again from the moment one comes, at once on
`gamepadconnected`: a page waiting for a pad asks the browser for no frames, and a pad Chrome shows
before its event waits a tenth of a second at most. A hidden page reads nothing, as frames stop
while it is hidden. A slot whose pad has another mapping, or another count of buttons or axes, than
the one declared holds another pad, though its id is the same and no event came, as Chrome can swap
one in. Chrome and Edge on Windows list a headset, a microphone or their dongle as a gamepad, for
its volume and mute keys, with no standard layout, no axes and seven buttons: of the devices
padbench.com saw that the page could only number, nearly half were these. The source sets such a
device aside (`isController`), one with no standard layout, no axes and exactly seven buttons, so it
gets no tab; a board, a button box or a pedal with no axes lists
another count of buttons, and stays. A notice says of such a device, by its name, that it does not
appear to be a controller and is not shown (see The stage): a later part looks at what the browser
lists by itself, twice a second while the notices are on the page, a controller shown or none, and names those the rule sets
aside (`ui/others.svelte.ts`), so the source and the first paint carry none of it; on padbench.com
it also tells padbench.com of each kind, marked a headset (see Privacy). An axis that reads as no number, which Safari passes on unchecked, keeps its
last value. What the page asks of a pad between frames, such as whether it can rumble, is answered
from the latest read, a frame's or a `gamepadconnected` event's, since Chrome can fire that event
inside `getGamepads()`, which must not happen inside a reactive read; only a rumble itself asks the
browser afresh. Safari fires `gamepadconnected` again for a pad a page already reads when another of
its windows first sees it, with the very object the page reads, which is the same connection. Chrome
and Firefox keep reading a page whose window is not in front. WebKit, Safari's and WebKitGTK's
alike, hands input only to the page in the window in front, so there the time out of front is lost
as a hidden page's is, and counted as a gap once the page is back. WebKit resends nothing then, so
its pads read as they were until their next input, which the gap keeps from being timed against what
came before.

Each browser writes `Gamepad.id` its own way, and the source reads the name and ids from every form.
Chrome writes `Name (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)`, cut to 127 characters, which can
leave a long name's ids half written or gone, so only whole ids count. Firefox writes
`054c-0ce6-Name` (`54c-ce6-Name` on macOS before 140), where ids of `0000` are none and `Unknown
Device` is no name. Safari writes the name and the Apple profile it matched, `Name Extended
Gamepad`, or `Name Gamepad` for a simpler pad, with no ids. WebKit is told apart by its buttons, the
only ones without `touched`, and Apple's from WebKitGTK, Linux's, which writes the device's own
name, by the platform. Button 17, past the standard layout, is named by the pad's maker where
Chrome's use of it is known: Sony's touchpad, Nintendo's Capture, Microsoft's Share, though not on
an Elite pad, whose 17 to 20 are its paddles. The source knows the maker by the pad's ids. Chrome
on a Mac gives none for the pads it reads through Apple's Game Controller framework, its
PlayStation pads among them, and fills their button 17 by maker all the same, so there the source
leaves it numbered, and the page names it by the maker of the model the pad's name or the
player's answer settles, or failing one, by the maker every model it could be shares, as for a pad
that names itself "Wireless Controller", which only the DualShock 4 could be. A model's maker is
the vendor id its own ids share (see Model matching).

**Named controls use SDL3's names**: neutral and positional. The ids are SDL3's
enum names, lowercased without the `SDL_GAMEPAD_BUTTON_` / `SDL_GAMEPAD_AXIS_` prefix. SDL's own
mapping strings differ (`a`, `leftshoulder`, `dpup`), so the engine maps through a fixed table and
never sends them.

| Internal id | Xbox | PlayStation | Switch |
|---|---|---|---|
| `south` `east` `west` `north` | A B X Y | ✕ ○ □ △ | B A Y X |
| `left_shoulder` `right_shoulder` | LB RB | L1 R1 | L R |
| `left_trigger` `right_trigger` (axes) | LT RT | L2 R2 | ZL ZR |
| `back` `start` | View Menu | Create Options (Share on PS4) | − + |
| `guide` | Xbox | PS | Home |
| `left_stick` `right_stick` (clicks) | LS RS | L3 R3 | LS RS |
| `dpad_up` `dpad_down` `dpad_left` `dpad_right` | D-pad | D-pad | D-pad |
| `misc1` | Share (Series) | Mute | Capture |
| `touchpad` | — | Touchpad click | — |
| `left_paddle1` `right_paddle1` `left_paddle2` `right_paddle2` | Elite paddles | Edge back buttons | — |
| `misc2`–`misc6` | other pads' extra buttons | | |
| `leftx` `lefty` `rightx` `righty` | sticks | sticks | sticks |

Three layers, each for a different reader:

1. **Internal id** (`left_shoulder`), for code and messages. The same on every controller.
2. **Label** (LB, L1 or L), what is printed on the controller, from the detected layout or the
   chosen skin. This is what the UI shows. Arcade layouts label buttons by position, not by any
   one game's attack names.
3. **Raw number** (`B4`), what the device or the Gamepad API calls it, shown beside the label in
   the Raw tab, as hardwaretester.com's gamepad tester shows it. For engine devices it is the
   HID usage or the XInput bit. For unknown pads that do not follow the standard layout it is the
   only honest name, so they get `B0`, `B1` and so on.

Triggers are axes, as in SDL (the W3C layout lists them as analog buttons 6 and 7), with a
"pressed" threshold on top: two in fact, pressed from 18% of the travel and released below 8%,
because a trigger resting near a single threshold chatters across it. Both live in the contract.

**A trigger that only clicks** reads fully pulled or let go, as a Switch pad's ZL and ZR do, and the
screen takes it as a button: no meter, percentage or ticks, and its presses timed (see The stage).
A source that reads it as such declares it over one step, from 0 to 1: a decoder for a Nintendo
pad, a map naming a trigger from a button, and the keyboard. The Gamepad API declares every trigger
from 0 to 1 and says nothing more, so there a trigger clicks when the pad is recognised as a
Switch pad, a Switch Pro Controller, a Joy-Con or a pad of the Switch family, or failing any model,
by Nintendo's vendor id; never the Switch 2's GameCube controller, whose L and R are analog. A
layout that draws triggers as buttons, the fight pad's, the arcade stick's and the leverless
layouts, takes them as clicks whatever the source declares. One helper beside the trigger
thresholds decides it, from the device's facts and what recognition found.

**Any number of controllers.** The contract has no limit (Chrome's Gamepad API has 8 slots from
Chrome 155, 4 before; the engine has none). The UI shows up to 4 at once by default and lets the
user pick which.

**Model matching** happens in one place, in the UI, from `models.json`, for every source
(`web/src/lib/model/models.ts`). The engine sends only facts (vendor and product id, USB name, bus,
and on Windows the device type). The device type is XInput's subtype, which SDL3 reports as the
joystick type: gamepad, arcade stick, arcade pad (a fight pad), wheel, flight stick, throttle,
guitar, drum kit or dance pad. It lets the app recognise an XInput-mode fight stick or fight pad,
and a device that should get no drawing, with no model list. No browser gives it: Chrome and Edge on
Windows read pads through Windows.Gaming.Input, whose ids carry no subtype, so in a browser only the
model list and the picker decide. There an XInput pad missing from Chrome's own list of pads gets
`Xbox 360 Controller for Windows (STANDARD GAMEPAD)`, the name Windows gives every XInput pad, in
the system's language (`支持 Windows 的 XBOX 360 手柄` on a Chinese one), with no ids; one on the
list gets `Xbox 360 Controller (XInput STANDARD GAMEPAD)`; and Firefox writes `xinput`. The Gamepad
API source takes each as an XInput pad with no name, a name in any language by the `Xbox 360` and
`Windows` every one keeps. `models.json` says which
pad this is: its ids and name patterns lead to a model, the model's family, and its layout and label
set. It also names the model: the name the screen shows is padbench's, not the one the pad reports,
which is often long or generic ("Wireless Controller"), with its brand for its tab; any word in a
name that is not a product's own is translated like every other string. A pad no model names is
called by the name it reports, and where its tab has no brand to show, by that name without the
generic words at its end. A reading that reports no name, linked to one through the other source
that does, as an XInput pad to the device Windows makes for it, is called by that one's, so the pad
keeps one name through either source; a pad read through XInput with neither is called "XInput".
What the model is like is its spec sheet's job (see Spec sheets). The file is generated from four
sources, each with its licence notice, and records each one's version:

- **SDL's own lists** (zlib), at the SDL commit inside the pinned ppy.SDL3-CS release, which is a
  commit on SDL's main branch rather than one of SDL's releases: `controller_list.h` gives the
  family of each vendor and product id, and a name for about a quarter of them (142 of 605 at
  ppy.SDL3-CS 2026.722.0), and `SDL_joystick.c` lists the ids of arcade sticks, whose layout it
  gives, and of wheels, flight sticks, throttles, guitars and drum kits, which are no pads.
- **SDL_GameControllerDB** (zlib), at a commit the generator pins: names from the community, used
  only where an id has exactly one name there, SDL's list has none, and it is not a copied id. It
  has names for about 620 ids that SDL's list lacks, and they are uneven: the DualSense is "PS5
  Controller". Its Windows mappings, where an id's all agree and it is not copied, name a generic
  HID pad's numbered controls where nothing better does (below); about 830 ids have one.
- **usb.ids** (under its BSD-3-Clause option), at a version the generator pins, from the
  usbids/usbids mirror of linux-usb.org's file: the maker behind each vendor id that SDL's list, a
  record or the override file names, since many of the ids only SDL_GameControllerDB gives are
  cheap pads' made-up ones, whose owner made no pad. It lacks some pad makers, such as GameSir's
  `3537` and PowerA's `20d6`, and names `0e6f` "Logic3", though the pads that carry it are PDP's;
  and some vendor ids carry several makers' pads, as `24c6` carries HORI's, PowerA's and Razer's,
  so they name no maker.
- **padbench's own records** in `web/models/`, whose README gives their fields: an override file
  that corrects the lists (copied ids and their names, the layout of models SDL only calls a pad,
  such as fight pads and many arcade sticks, the makers usb.ids lacks or misnames and the vendor ids
  that name none, names that propose a layout, such as "leverless" and GP2040-CE's, names too common
  to say which pad reports them, such as "Controller", the makers' names browsers put before a pad's
  own, and the maps of ids every pad presenting them reports alike), and a record for each curated
  pad with its ids per mode and connection, its name patterns and its modes' maps (see Spec sheets).

A **family** is what a pad presents itself as: an Xbox 360 or Xbox One controller, a PS3, PS4 or
PS5 controller, a Switch pad, a Pro Controller, a Switch 2 pad, a lone Joy-Con or a Steam
controller, or for generic devices HID, a keyboard or SInput. SDL's list gives each id's, and a
record each mode's. It gives the label set where the model does not: a board in PS4 mode gets
PlayStation's, and a lone Joy-Con, which Chrome turns sideways, Xbox's. SDL's types for an XInput
pad printed with PlayStation's or Nintendo's labels, as the PC modes of HORI's PS4 pads are, take
that console's family, for its labels.

**Matching** runs for each device. Ids name a model when one record lists them and they are not
copied. A name settles which of the records that list its ids the pad is, unless the ids are copied
and the name is a common one, which their copies report too; and it names a model by itself when
only one record's patterns match it and it is not a common one, as for Safari, whose pads report no
ids. The patterns match the whole name, compared with runs of spaces as one, and allow for what
browsers add, such as the USB maker's name Chrome on Linux puts first, which a name is also compared
with the common ones without. A record that lists one id in several modes, as GP2040-CE lists its
Generic HID id for its PS3 mode too, gives each mode's own name patterns. What fits and is not
settled is offered (below). A pad with no ids that nothing settles takes what every model it could
be shares, their family, label set and layout, and where its name could be only one model, it
presents as that one, as a copy presents as the pad whose ids it borrows: Apple's Game Controller
framework, which Safari and Chrome on a Mac read pads through, gives no ids, and names a DualShock 4
only "Wireless Controller" and a Switch Pro Controller only "Pro Controller", names their copies
report too. The layout proposed is the model's; failing a model, its ids' in the lists, which also
place a pad whose listed name says what it is, such as "Hori Fighting Commander Octa"; the one every
model a pad with no ids could be shares; a name that says so; or, for ids not copied, a pad for a
family of pads, unless SDL lists it as a wheel, a guitar or the like. A model that goes into any
case, such as a board, proposes none, except that a name saying it is a GP2040-CE proposes the
leverless layout, since most of its boards are all-button ones. The label set is the model's, the
one every model a pad with no ids could be shares, or the family's of its mode or its ids. Where
nothing proposes a layout, the pad is drawn as a pad and a notice says it may be drawn wrong (see
The stage). Until `models.json` is read, and if it cannot be, a pad is drawn with its vendor's
labels (see Controller drawings), and the notice waits until the file is read or fails to be.

**Copied ids** are marked in the override file, and in a record for each mode that borrows one: ids
that other makers' pads present as their own, such as Microsoft's `045e:028e`, which
SDL_GameControllerDB alone gives 11 names, the ids multi-mode boards borrow, and chips several
makers use. A copied id never names a model by itself, though a pad's name can settle which pad it
is (see Multi-mode boards). Either way the UI says what the pad presents as: the product whose
record lists the id as its own, or failing one the lists' name for it; and for a pad with no ids,
the only model its name could be. Beside any pad's ids it says whose they are: the one pad whose
record lists them as its own, so a copy's name the pad it copies them from, since ids two records
list could be either pad's; failing that, the lists' name for them, after the maker where the name
leaves it out; or the maker alone. When models fit a pad and none is settled, the Controller tab
asks **"Which pad is this?"** in What it is (see The stage), with up to five of them and "None of
these", narrowed by what the tester has seen the pad do: of the models that fit, only those with
every control beyond a standard pad's it has pressed, such as a touchpad's click or a back button.
Where more than five fit, and for a pad that reports no name and no ids, such as an XInput pad in
Chrome on Windows, it asks with a search box over every model instead. The answer is remembered for
the pad's device key, beside its chosen layout, with the name the pad reports, and names the pad
from then on, its layout and labels among it, while it reports that name: a board that borrows a
pad's ids and names itself is not taken for the pad. A pad that reports no ids and no name has no
key of its own, so its answer holds only while it is connected. A reading with no ids linked to one
that has them, as an XInput pad is to the device Windows makes for it, and Chrome's reading of a
PlayStation pad on a Mac, by its name alone, to WebHID's (see WebHID: opt-in, pad by pad), is asked
and answered as that reading, and its layout and the source chosen for it are kept by that reading's
key, so they hold for both: kept by each reading's own key, a Mac's two readings of a DualSense
could each remember the other source, and neither show. An answer naming a model the file no longer
holds counts as none. "None of these" stops the asking; a button asks again, with what fits as
though unanswered, "Not this pad?" for a pad a model was found for, and "Which pad is this?" for one
answered with none.

**Numbered controls are named by a map.** A generic HID pad's controls are numbered (see WebHID:
opt-in, pad by pad), and a map says which numbered button or axis is which control: for each
control it names, the button or axis behind it, with `~` after an axis that runs the other way,
and the numbered buttons that repeat a named control, such as the four buttons some pads report
beside their hat for the d-pad, which are left out. A trigger a map names from a button reads as
a trigger fully pulled or let go; one it names from half an axis, as Windows puts both of an Xbox
pad's triggers on one axis, reads from the axis's middle out to the end of its half, and rests
while the other half moves; and a stick's axis reads as the stick. What a map leaves unnamed keeps
its number. Maps come from four places, the first that has one for the pad naming it:

1. **The pad's record,** for the mode recognition finds, under its numbering (`hid`, the generic
   decoder's, the same in WebHID and the engine), taken from a guided capture or the maker's
   source, and checked by every capture of the pad in `shared/fixtures/hid/`. A multi-mode
   board's modes that share ids take one each, told apart by name, as GP2040-CE's Generic HID
   and PS3 modes are. A mode's map, made under one of its ids, also names a pad at the record's
   other ids in that mode and over that connection that have none, and at ids the record lacks
   whose pad its name or the player's answer settles, from any of its modes; where more than one
   map would, only if they agree. It does so only for a pad read through its descriptor, in
   WebHID or the app, that declares every control the map names, each at the usage its number
   stands for, Button 1 for `button0` and X for `axis0`, so its numbers mean there what they
   meant where the map was made. A unit presenting other ids than the one the map was made from,
   as SDL's lists give HORI's Fighting Stick α other ids than the stick on hand presents, is then
   named as that one is; the Gamepad API says nothing of what a pad declares, so no map is shared
   through it. Chrome, and every browser built on Chromium, numbers a pad it gives no
   standard layout the same way on Windows and macOS, where it reads HID itself, so there the
   record's map, or its ids' (below), names the pad read through the Gamepad API too, and a
   recording of it carries the map, since another browser numbers it otherwise. A pad with a
   decoder of its own can have one for that alone, as the Switch 2 Pro Controller does, checked
   against its decoder by its captures. Through the Gamepad API, the record's maker, or the one
   every record the pad could be shares, names a standard pad's button 17 where the browser gives
   no ids, as for Chrome on a Mac (see The source contract), whether the pad is read now or played
   back.
2. **The pad's ids,** in the override file, and before any record, Windows' own report: the
   device Windows makes for a pad on either of its Xbox drivers carries the report Windows writes,
   whatever ids it has, so the map of `045e:02ff` names every such device (see WebHID: opt-in, pad
   by pad), a third-party pad's in its XInput mode included, and it is never guessed at or offered
   a check. Otherwise, in the override file, for ids whose report every pad presenting them
   sends, as a PS4 reads a DualShock 4's report from whatever presents a licensed pad's ids, such
   as the Razer Panthera's, which GP2040-CE's PS4 mode presents under the DualShock 4's own
   descriptor: one map names them all, whichever pad it is. So is the Xbox 360 controller's own
   report named, which a Mac presents a pad that speaks its protocol at `045e:028e` with, since
   Windows' own report for such a pad is named before the ids are looked at. The captures of any pad presenting the
   ids check it, and so does a capture of the descriptor they copy, as the Tarantula Pro's of the
   DualShock 4's does.
3. **The person's own guided capture,** which at its end works out the map from the steps it
   recorded: which numbered button each button's step held, and which axis each stick's or
   trigger's step moved, and which way. It names the pad in that browser from then on, kept in
   local storage by its device key with the name the pad reports, until its record or its ids
   have a map. The saved capture holds everything the map is worked out from, so one attached to
   an issue gives the pad's record its map. The check of every control maps a pad the same way
   through any source, the Gamepad API's numbering included, in browsers with no WebHID, and its
   map is kept and names the pad alike, a later check's added to an earlier one's (see Sending a
   pad's details). A stick a map names one axis of, as a check stopped after the stick's first
   step maps, is no stick: it is left out of what is kept, and of what was kept before, and a map
   naming nothing else is not kept. So a half stick never names the pad, nor keeps the maps and the
   guess below from naming it, and a later check asks for the stick again. On padbench.com, for
   now, each check result (and any map a check or guided capture keeps) goes to padbench.com too
   (see Sending a pad's details and Privacy), so the developer has it without waiting for the
   player to send it, and `just checks --maps` lists the maps. A player's map is unverified, since
   one wrong press makes a wrong map: the developer reviews the submitted maps and their browser
   and system offline. A record takes a map judged sound, marked `unverified` until a capture of
   the pad checks it and the mark goes;
   while it names a pad, Copy details and Feedback's details say its names are an unverified map
   from players' checks.
4. **SDL_GameControllerDB's Windows mapping** for the pad's ids, where every one there agrees and
   the ids are not copied, converted from the DirectInput numbering SDL gives (buttons in order
   of their usages, axes counted among those the pad has) where that leaves no doubt: buttons
   where all of the pad's run from Button 1 with no gap, and axes where none took a number left
   over, as an accelerator does. Nothing checks these, but they name most pads that are not
   curated. Through the Gamepad API they name a pad where the browser numbers its buttons as
   padbench does a HID pad's, as Chrome, Edge and Firefox do on Windows and the Mac (see Browsers
   with no standard layout, below): its buttons taken to run from Button 1 with no gap, as nearly
   every pad's do, since the Gamepad API gives no descriptor to say; its axes in Firefox on the
   Mac, which counts them from X to Rz in turn, as SDL does; and in Chrome, which lists an axis for
   every usage up to the pad's last, X and Y alone. A stick or trigger a mapping names but cannot
   place on the pad's axes, there or in any source, is guessed (below), as where a pad presents
   fewer axes than SDL counted: the GameSir X5 Lite's mapping puts its right stick on
   DirectInput's fourth and fifth axes, and on a Mac it has four. A stick the mapping places one
   axis of is guessed whole. It comes with the tester's later parts, with the guess.

A pad none of them names is drawn as a pad, its hat as the d-pad, and its tabs list its numbered
buttons and axes as `B0`, `A0` and so on. It is guessed at where WebHID or the engine reads it
through its descriptor, or the Gamepad API numbers its buttons as a HID pad's; elsewhere a notice
offers Check every control, which names them (see The stage).

**A pad none of them names is guessed at** (`web/src/lib/input/control-guess.ts`), since most
pads lay their controls out in one of a few ways, what the guess leaves unnamed still listed by
number. The guess comes with the tester's later parts (see Performance), and waits until
`models.json` is read or fails to be, so a pad a map names is never guessed at first, and the
stage says when its buttons are a guess (see The stage):

- **Its sticks and triggers, with nothing pressed,** from its axes' usages and where they rested
  as the pad was declared: X and Y are the left stick; Brake and Accelerator, where it has both,
  the left and right triggers; Z and Rz the right stick where it has no Rx and Ry, and Rx and Ry
  where it has no Z and Rz, as Windows lays out an Xbox pad for DirectInput; and where it has all
  four, the one pair resting in its middle is the right stick and the one pair resting at its
  ends the triggers, as a DualShock 4's do. The first of a pair is the stick's x, or the left
  trigger, and a trigger resting at its top runs the other way. Through the Gamepad API, which
  gives no usage: in Firefox on the Mac, which numbers a pad's axes from X to Rz in turn, the first
  two for the left stick, and of the others, the only two resting in their middle for the right
  stick and the only two resting at their ends for the triggers; and in Chrome, which numbers axes
  by usage and lists one for every usage up to the pad's last, those the pad lacks reading exactly
  0 and never moving, the same of X and Y, axes 0 and 1, and the axes after them that have read
  anything but 0, Z before Rz and Rx before Ry. Each axis that first does so names the pad afresh,
  so a stick of its own that rests at exactly 0, as one whose range runs either side of 0 can, is
  placed once it moves. Its buttons stay numbered:
  SDL_GameControllerDB's mappings put a pad's bottom face button on Button 1 or Button 2 about
  equally often.
- **Its buttons, from four presses.** The mappings number buttons in a few ways, which four
  presses tell apart: the bottom and left face buttons, the right shoulder button and Start,
  asked for one at a time in a dialog of their own, which the stage's notice for a pad whose
  buttons are only numbered opens, the drawing ringing each, with Skip for one the pad does not
  have. Each press names the button pressed. The rest are named from every id's mapping in
  `models.json`, its buttons numbered as the pad's are, where SDL's numbering is padbench's (item 4
  above), and those the pad lacks left out: of the mappings that agree with every press, each
  other control is the button most of them give it, the control most of them agree on first, and
  no button is given twice. With no mapping agreeing, or buttons SDL numbers otherwise, only the
  presses name buttons. The presses are kept in this browser by the pad's device key with the
  name it reports, as a capture's map is, and the guess is worked out from them afresh, so a newer
  `models.json` guesses anew.
- **How often it is right:** tried on those mappings themselves, each hidden in turn from the
  others, its four buttons pressed as it says, on a pad with as many buttons as it names, the
  guess names the face buttons as the hidden mapping does for 87% of the 830 with buttons, and the
  eleven buttons most pads have, the face buttons, the shoulders, Back, Start, the stick clicks and
  Guide, for 76%; for 11% it puts at least one control on another button than the hidden mapping
  does, and for another 11% no other mapping agrees with the presses, which then name only their
  own buttons. Of every four presses with the bottom face button among them, these four get the
  eleven right most often, and a fifth press would add about two points. A unit test keeps the
  guess at least that good.
- **Any map names the pad instead,** the person's own check of every control among them. The
  check sets a pad's guess aside while it runs, so it asks for every control the drawing shows, as
  for a pad nothing names, and its map, once it names anything, names the pad in the guess's
  place; a check ended before it maps anything, or anything but one axis of a stick, brings the
  guess back. A recording carries no
  guess, so a guessed pad plays back numbered, unless its recording carries a map.

Names are given in one layer between the sources and the screen, so the drawing, the stage's
cards, the comparison view and the Raw tab see named controls, as from any other source, and a map
found later, from a capture or once `models.json` is read, declares the pad anew. Raw reports and
captures stay as the pad sent them, so a map can be checked against them, or corrected, later.

**Browsers with no standard layout** give a pad only numbered buttons and axes, in an order of their
own: Firefox on the Mac did, in alpha 1. The order is the same for a given pad
in a given browser, so it is worked out once, not by each player: a pad's record gives a map for
each such browser's numbering, beside its `hid` one, which is Chrome's and Edge's on Windows and
macOS (above) and Firefox's on Windows, which reads HID as Chrome does (Firefox's
WindowsGamepad.cpp). `firefox-mac` is Firefox's on the Mac, which numbers the buttons as `hid` does
where they run from Button 1 with no gap, but the axes from X to Rz the descriptor declares in turn,
from 0, whatever their usage, with an eight-position hat among them (its CocoaGamepad.cpp); the
others are for later. Each map is taken
from reports, from a capture of the pad, or from the map a check of every control made in that
browser, which its recording carries (see Sending a pad's details), and the pad is named and drawn
there with nothing asked of the player. Where a pad's sticks cover only part of their axes, as a
browser scales each over the bits its descriptor gives it, the map gives each stick its range too,
where its ends and rest fall as fractions of its axis, which it is declared with, as assumed, and
read past, so the Sticks card measures it against what such a pad reaches and marks what it
measures as estimates (see The cards). Recognition says which pad it is, and the
record which raw button is which, since that differs by browser and OS. A pad no record covers is
named in Firefox on the Mac as in Chrome, by SDL_GameControllerDB's mapping for its ids, or failing
one by the guess (above). In a browser whose numbering padbench does not know, it keeps its
numbered buttons, pressed and counted in the Buttons card as they are, with a notice that the
browser does not say which button is which, and that Chrome or Edge on Windows or a Mac does, and
Check every control, whose map names them in that browser (see Sending a pad's details).

**Beside their controls,** such browsers give what padbench reads for what it is, whatever names the
controls. Chrome on Windows and macOS gives a hat as one axis, 9, where padbench's own numbering has
the d-pad, and Firefox on the Mac as one among the others, where the descriptor declares it: its
positions run clockwise from -1, up, to 1, up and left, and while nothing is held it reads past
them, 1.29 or 3.29. The first axis seen past -1 or 1 by more than a tenth is read as the
d-pad's four buttons, after the pad's own, by the ranges Chromium reads the same axis with for the
pads it gives the standard layout, and the pad is declared anew where that comes after it connects,
as where Chrome reads 0 until the pad's first report. On Linux, Chrome and Firefox give a hat as the
kernel does, as two axes side by side, across and then down, that only ever read -1, 0 and 1: two
such axes, each seen going from 0 to an end and back with nothing between, are read as the d-pad,
and as axes again, for good, should either read anything between, as a stick flicked faster than a
frame could. An axis resting at -1 as the pad connects, as a trigger does, reads from 0 at rest to 1
pulled all the way, unless a map names it otherwise. And since Chrome lists every axis up to the
last a pad has, a generic pad's slots between them never move: the Raw tab's readout of each axis
leaves a numbered one out until it moves (see Details panel).

**Chromium on Android** gives a pad it does not know no standard layout either, but puts it in the
standard order all the same, in Chrome and the browsers built on it there, Samsung Internet and Edge
among them: it turns Android's gamepad key codes into the standard layout's buttons, A at 0 to the
d-pad at 12 to 15 and Home at 16 where the pad has one, its triggers into buttons 6 and 7, and its
sticks into axes 0 to 3, any other axis after them, and only its mappings for an unknown pad say
they are not standard (Chromium's GamepadMappings.java). So padbench reads such a pad there in the
standard order, named and drawn with no record and nothing asked of the player. A button Android
gives no gamepad key code, such as a back paddle or a screenshot button, never reaches the page.

The website owns the file, as `web/static/models.json`, committed, so the website builds from its
own files and offline, and the page fetches it as it loads, whatever pads connect, so the request
says nothing about them. `just models` regenerates it when a pin or a record changes: its
generator, `web/scripts/models.ts`, takes SDL's lists at the SDL commit inside the ppy.SDL3-CS
release it pins, SDL_GameControllerDB and usb.ids at the versions it pins, checks each download
against its SHA-256, and applies the records in `web/models/`. Until the engine pins ppy.SDL3-CS
(milestone 12), the generator pins it itself; from then it reads the engine's pin, and `just verify`
fails if the two differ. The website's unit tests check the records offline, and that
`models.json` is written from them at the generator's pins, through a digest of the records the
file keeps. The app gets the file inside
`web/build` like the rest of the UI, so nothing is copied to `desktop/`, and the engine never reads
it. A pad's remembered settings, its answer to "Which pad is this?" among them, are keyed by a
**device key**: normalized `vid:pid`, or the name when there is none, or `keyboard` for the
keyboard source's one device, or `unknown` for a pad that reports neither, as an XInput pad does
in Chrome on Windows, which every such pad shares, so no answer is kept for it; never a serial
number or MAC address.

### Engine messages

JSON only exists between the engine and the UI; browser sources produce the
same TypeScript objects directly.

- **Every line carries `seq`,** up by one per line, so the UI can spot a gap and ask for a
  `replay` from the last engine time it holds. Until `replay` exists (milestone 12), a gap, or a
  line the UI cannot parse, makes it attach again and take the new snapshot as the truth.
- **`attach`, then `hello`.** A page is rebuilt on every dev reload, every reopen from the tray and
  every language switch, and a new page knows nothing. So the UI sends `attach` every time it
  opens a Channel, with a `req` it chose, and the engine answers, back to back with nothing
  between them:
  - **`hello`:** the attach's `req`, so a page tells its own hello from one answering the page
    before it; an engine-session id; the protocol version (the UI refuses an unknown major); the
    engine version; the engine's time as it read the attach, which makes the attach the first
    clock round trip; and whether keyboard capture is on;
  - one **`device`** per connected pad, carrying its current state: held buttons, axes, how many
    button changes it has made, stream mode;
  - the attach's `ack`, which marks the end of the snapshot. A change during the snapshot comes
    in the first batch after it.

  A new session id (after an engine restart) tells the UI to drop all engine state. The relay
  stays a pass-through; nothing is cached in the Rust host. Only the host writes `attach` and
  `detach`: it sends `detach` when the page starts navigating (a dev reload, a language switch)
  and when its web view is destroyed. Until the next attach the engine sends nothing about
  devices, drops the rows it had not sent, and keeps every device's declaration and state, so the
  next snapshot is exact. When the engine's process ends, the host says so to the page on a
  second Channel (`engine_exited`), so the page never keeps showing a pad from a dead engine.
- **`device`** when a controller appears or changes. It carries the connection `id`, which
  `batch`, `rate` and `removed` repeat to name their device, and declares the buttons and axes
  once; **later messages refer to them by position** in those lists, which keeps the fast lines
  short. Axes are declared with their raw minimum, maximum and centre, and whether the raw value
  runs the other way from SDL's (XInput's up is positive, SDL's negative); the contract's
  `normalizeAxis` converts them, one-sided for an axis that rests at its minimum, like a trigger.
  An axis whose range the engine assumed, where the pad keeps a calibration of its own that was not
  read, says so with `assumed`, true where present, as a Switch Pro Controller's stick does at its
  default (see Nintendo's handshake): what its stick measures is then an estimate (see The row of
  cards). One whose range is that calibration, read from the pad, says so with `calibrated`, true
  where present and never beside `assumed`, which the Controller tab says (see Details panel); an
  axis with neither has a range its reports fix, as XInput's sticks do. A device line's state is the
  pad's at the line's time, and everything sent later about the pad is later than that. Only its
  capabilities and stream mode can change under one id: a pad whose identity or controls change, or
  that is unplugged and plugged in again, is `removed` and comes back under a new id. A HID device's
  line also carries `hid`, what its report descriptor declares, in the same form as WebHID's
  details, so the raw report view, the guided capture and a decoder's bus read it alike from either
  source: each top-level collection's usage, its input reports' ids and lengths, and their items,
  each with its report id, size and count, its usages as a list or a range, its logical range, and
  whether it is a constant, an array, absolute and has a null state, in the order the descriptor
  gives them, padding included. They are what the generic decoder reads a pad by, so the guided
  capture keeps them, and finds a generic pad's controls and works out its map by them, in the app
  as in the browser. On Windows the engine rebuilds them through Windows' documented calls, where
  Chromium reads Windows' private copy of the descriptor: an item for each cap
  `HidP_GetButtonCaps` and `HidP_GetValueCaps` give, which come in no order of the descriptor's,
  each found in its report by setting it in a blank one, and the gaps between them padding, so the
  two give a pad the same items. Windows gives a button no logical range, so it is 0 to 0, as
  Chromium gives a variable one, and an array's fields no width, so an array runs to the item after
  it.
- **Raw integers:** axis values are sent as the device reports them, and the UI converts them. The
  Raw tab shows true device values and nothing is rounded on the way.
- **`batch`, one per controller,** about 60 a second, and at once on any button change, so button
  presses do not wait up to ~17 ms behind the Gamepad API in the comparison view (stick samples
  can still trail by up to one batch): `b` holds button changes as
  `[time, index, value]`, every one, never dropped; `a` holds axis samples as
  `[time, values...]`. `n` counts the device's button changes before the batch's first, which
  gives every change its sequence number without a field of its own. From a HID device, `r` holds
  raw reports as `{t, id, data}`, the bytes in hexadecimal: the latest of each report id since the
  batch before, not every one, so a pad at 8 kHz sends no more of them than it sends batches, which
  is all the raw report view and the guided capture need. Touch and motion get arrays of their
  own, `c` and `m`, and the battery a reading, `p`, each only when there is something to carry.
- **Touch, motion and battery** are declared on the device line like its axes, only when the
  source reads them for that pad, and the line's state carries their latest values beside the
  axes', so a snapshot stays exact. Every value is a raw integer, as the pad sends it:
  - **Touch:** `touch` declares a touch surface: how many contacts it tracks at once (two on the
    DualSense), and its width and height in raw units (1920 by 1080), from the top left. A pad
    with several surfaces of one size, as the Steam Controller's two trackpads, declares them
    together, with `surfaces`, how many there are, its contacts shared between them in order, the
    same number on each; absent, there is one. A touch row in `c` is `[time, id, x, y]` for each
    contact in turn: `id` is the pad's own number for the finger, which changes when a new finger
    lands, and −1 while no finger is on it, when its `x` and `y` hold whatever the pad last sent.
    A row goes only when something in it changed.
  - **Motion:** `motion` declares the gyroscope and the accelerometer, signed 16-bit values as the
    pad sends them: their nominal full scale, the degrees a second and the g a raw 32768 stands for
    (2000 and 4 on the DualSense, so about 16.4 units per degree a second and 8192 per g); the
    sensors' own clock, its ticks a second and the bits it counts in before it wraps (3 MHz in 32
    bits), when the pad reports one; and `calibrated: true` once the source applies the pad's own
    calibration, rounded to whole values in those units (see Calibration). A motion row in `m` is
    `[time, gyro x, y, z, accelerometer x, y, z]`, in the pad's own axes as Linux and SDL read them,
    then the sensors' clock. The clock is kept because it gives the sensors' own rate and spacing,
    which report times cannot, and since it moves with every report, so does the row.
  - **Battery:** `battery` declares a level from 0 to its most (10 on the DualSense). A level and
    a charging status change over minutes, so they are state rather than rows: the device line
    carries them, and a batch carries `p`, `{t, level, status}`, only when either changed since the
    batch before. The status is one of `discharging`, `charging`, `full`, `error` and `unknown`,
    which the DualSense's and the DualShock 4's status bits map to as Linux reads them, the level
    with it: a full battery is at its most, whatever its level bits say, as a DualSense's can say 9,
    and a fault, or a status Linux does not know, is at 0.
  - **Colours and player lights,** which a Switch Pro Controller's handshake reads (see Nintendo's
    handshake). `colours` declares the colours the pad stores: `body` and `buttons`, and `grips`,
    the left's then the right's, where it stores those too, each as red, green and blue from 0 to
    255, as the `light` command takes a colour; absent where it stores none. `playerLights`
    declares that the source reads what the pad's player lights show, and how many it has, 4,
    exactly when the capability `playerLights` says `read`. They change only when something sets
    them, so they are state, as the battery's reading is: the device line's state carries
    `playerLights`, `{lit, flashing}`, a bit in each for every light from player 1's, never both for
    one, since a light lit and flashing shows lit, and a batch carries `l`, `{t, lit, flashing}`,
    only when they changed since the batch before, never thinned. It is absent from the state until
    the pad answers, as from one that never does.
  - **Touch sensors,** SDL's capsense, as the Steam Controller has in the tops of its sticks and
    in its grips: `capsense` declares where they sit in the report and which the pad has,
    `sensors`, each once, from SDL's `left_stick`, `right_stick`, `left_grip` and `right_grip`,
    in that order, exactly when the capability `capsense` says `read`, which a pad with none
    leaves out. The device line's state carries `capsense`, those touched, a bit each in the
    declared order, and a batch carries `k`, a row `[time, touched]` for every change, as a
    button's changes go: a touch can be shorter than a batch, and none is thinned.
  - **Capabilities:** `touch`, `motion` and `battery` each say `read` (the source reads it, and the
    device declares it), `after_switch` (the pad has it, but its current report does not carry it
    until the pad is switched to its full report, as a Bluetooth Sony pad in its reduced mode), or
    `none` (the source cannot read it for this pad, such as the Gamepad API for every pad). A pad
    switched to its full report is declared again with its extras, as any change of controls is.
  - **Calibration.** A pad's motion is calibrated by its own calibration, a feature report: the
    DualSense's 0x05, or the DualShock 4's 0x02 over USB and 0x05 over Bluetooth, read as Linux
    reads them, their checksum checked over Bluetooth. Reading it over Bluetooth may be what
    switches a pad out of its reduced mode (see WebHID: opt-in, pad by pad), so there it is read
    only with the switch the player asks for, or once something else has switched the pad; over USB
    it is read as the pad opens, where it switches nothing, waiting a second at most. It is applied
    as Linux applies it: each gyroscope axis scaled by the speed its limits stand for over the span
    between them, its bias left in, so its drift at rest still shows; each accelerometer axis less
    the middle of its limits, and scaled by 2 g over their span. The values stay in the nominal
    units, a raw 32768 still the full scale, rounded to whole ones as Linux rounds its own, so they
    stay JSON integers and everything that reads motion reads either alike. A calibration with no
    span on an axis, a bias beyond 1024 or a scale more than half from nominal is taken as wrong, as
    SDL takes it, and the motion goes out raw. A Switch Pro Controller keeps its calibration in its
    memory, which its handshake reads, and WebHID applies it as SDL does (see Nintendo's
    handshake). The engine sends motion raw until it reads calibrations, with its `enhanced`
    command (milestone 12), when it applies the one a Switch Pro Controller's handshake read too. Raw, the nominal full scales give approximate units:
    at rest a DualSense's accelerometer reads about 1 g (0.98 to 1.01 g across its USB capture),
    which is enough to check the values on hardware. A pad copying another's report reads raw by its
    own sensor's scale, the Tarantula Pro's 1.13 to 1.19 g held still by the DualShock 4's; whether
    its calibration report corrects that, the hardware check finds out.
- **Thinning:** the ring buffers store raw rows, and thinning applies only on output. Time is cut
  into 4 ms windows, and when a controller reports faster, each window keeps, per stick, the
  samples furthest from and closest to centre, and per trigger the highest and lowest, plus its
  last row and any row where a trigger crosses its pressed or released threshold, so no trigger
  press is thinned away; they are sent as whole rows with duplicates removed. What needs every
  sample, the Polling rate card, asks for the **full stream**, per device; it resets to thinned on
  every attach. So does the Raw tab's "Send every sample (no thinning)" box on each engine pad,
  beside the samples the page receives a second, to compare the two streams and the work thinning
  saves (the engine's and WebView2's CPU in Task Manager).
  The box shows the device line's stream, so after an attach it is clear again. A thinning fixture in `shared/protocol/` pins the
  behaviour. A standard pad keeps at most nine rows per window (two per stick, two per trigger and
  the last), beside the rare threshold crossings, so at most 2,250 rows a second whatever its
  report rate, and at least 250 while it reports faster than every 4 ms. An 8 kHz pad reports 32
  times per window, so thinning keeps at most 28% of its rows, and one in 32 while nothing moves.
  Touch and motion rows are thinned in the same windows: each keeps its last motion row, and its
  last touch row with every row where a contact's `id` changes, so no tap is thinned away. A
  DualSense reports every 4 ms over USB, so none of its rows are thinned; a pad whose motion runs
  at 1 kHz sends one motion row in four, 250 a second, which a motion panel drawing at 60 frames a
  second has to spare, and every one on the full stream. The Raw tab counts the motion rows
  received too. The battery's reading is never thinned: a batch carries only its latest.
  Thinning fixtures for touch and motion pin those rules too.
- **`rate`** once a second per controller, counted by the engine before thinning.
- **`removed`**, **`log`** and **`gap`** (sent when a bounded queue had to drop thinned rows).
- **`keyboard`** in answer to every `keyboard` command the engine carries out, attached or not,
  saying whether capture is on (see Keyboard source).
- **Commands** on stdin: `attach`, `detach`, `clock`, `stream` (full or thinned), `rumble`, `light`
  (see Light test), `trigger` (see Trigger test), `tone` (see The stage), `replay` (by engine time,
  not by a remembered
  `seq`), `keyboard` and `enhanced` (the opt-in Bluetooth Sony full mode). A command with a `req`
  number gets exactly one answer carrying it: `ack {req, ok, code}`, with one list of reason codes
  shared by TypeScript and C#, except that an accepted `attach` is answered by its snapshot and an
  accepted `clock` by a `clock` line with the engine's time. A rejected command whose `req` cannot
  be read gets a `log` line with the code instead. The page can send only the contract's page
  commands (`clock`, `stream`, `keyboard`, `rumble`, `light`, `trigger` and `tone` now; `replay`
  and `enhanced` later), through the host's `engine_send`, which parses each into a closed enum and
  writes that, never the page's string. An accepted `stream` sends the device's pending batch, then
  its `device` line with the new stream, then the `ack`; an accepted `keyboard` is answered as
  Keyboard source says.
- **`rumble`** sets a pad's two motors, `strong` and `weak` from 0 to 65535, and on a pad with
  trigger motors, an Xbox One or Series pad's, those too, `leftTrigger` and `rightTrigger` the same
  way, each absent as 0, for `durationUs`, at most five seconds, after which the engine stops them
  itself, as it does for every pad it rumbled when it exits. It is acked once the engine has set an
  XInput pad's motors, or handed a HID pad's report to the pad's writer, or a Switch Pro
  Controller's rumble to the step machine that writes it within its spacing, whose write it does
  not wait for; or `invalid_command` after a `log` line saying why not. The device line's `rumble`
  says whether the engine can: `write`; `after_switch` for a Bluetooth Sony pad in its reduced
  mode, which the write switches (see Known limits to design around); or `none`, as when it is
  absent. Its `triggerRumble` says the same of the trigger motors, `write` or `none`, and a rumble
  that names them on a pad whose `triggerRumble` is not `write` is refused, after the `log` line.
  The engine writes rumble itself rather than through SDL, which would open the pad a second time:
  `XInputSetState` for XInput pads, the left motor from `strong` and the right from `weak`, and for
  a HID pad whose output report it knows, a DualSense or a DualShock 4, that report, or a Switch
  Pro Controller's HD rumble, paced by the step machine that shook hands with it (see Nintendo's
  handshake), through a second handle opened for writing and a writer thread of its own, so the
  session never waits on the pad. It reads a
  DualSense's firmware version from feature report 0x20 before its first write, to choose the
  older or the newer rumble. An ack never says the pad has motors: an arcade stick in XInput mode
  takes the write and nothing turns.
- **The trigger motors.** `XInputSetState` sets only the grips' motors. Windows.Gaming.Input and
  GameInput set the triggers' too, but apply rumble only to the program whose window is in front,
  which the engine, with no window, never is: SDL prefers XInput for rumble for that reason, and
  GameInput's own documentation says so. So for an Xbox One or Series pad the engine writes all four
  motors into the output report of the HID interface Windows gives the pad on a cable or the
  adapter, its path marked `IG_` as every XInput pad's is, whose descriptor declares the report the
  pad's own Bluetooth descriptor declares as 0x03: an on bit for each motor, four strengths from 0
  to 100, the triggers' before the grips', as SDL orders them, a duration, a delay and a count of
  repeats. That interface numbers no reports, so the report goes with the id 0, as Windows takes a
  report from a descriptor without ids, checked byte for byte in
  `shared/fixtures/hid/xbox-output.json`; an interface whose descriptor declares anything else is
  not written, and the log says so. The grips go in that report too, since two ways of setting a
  pad's motors cancel each other's (SDL issue 12095), so the engine stops what XInput set before
  its first. The report goes through a writer thread, as a HID pad's do. That interface, the device
  Windows makes for the pad, which WebHID reads in Chrome (see WebHID: opt-in, pad by pad), presents
  the same ids, `045e:02ff`, for every pad on a cable or the adapter, so the engine pairs each with
  its XInput slot: alone, they are each other's; beside another such pad, by a press seen through
  both within 30 ms, and on no other slot or interface near it, the presses read from the
  interface's own reports, as the page links a pad's two readings (see WebHID: opt-in, pad by pad);
  and once one is paired, the one of each left are each other's. Until then its device line says
  `triggerRumble` `none`, and the motor test asks for a press; once paired, its device line goes
  again under the same id with `write`. The interfaces are looked for as such a pad connects and
  every two seconds while one is unpaired. Should Windows refuse the report, the pad's grips go
  back to `XInputSetState`, and its device line says `none` again. Over Bluetooth, where Windows'
  own ways leave the triggers still, the pad's own HID interface takes its report 0x03, and whether
  Windows passes the triggers' strengths on is for the hardware check to find; until it shows they
  run, the device line says `none` there. Not chosen: the host, whose window is in front while the
  player tests, since the host only relays and never reads a pad.
- **`light`** sets a pad's light bar, `light` as red, green and blue from 0 to 255, its player
  lights, `players` with a bit for each from the left, from 0 to 31 on a pad with five and to 15 on
  one with four, with `flashing` the same way for those that flash, on a pad that flashes them, its
  Home ring, `home`, a brightness from 0 to 15, or several, as the light card and the light test ask
  (see Light test). It writes the same output report as WebHID, with what the engine set before kept
  as it was, through the report and the writer rumble uses, or a Switch Pro Controller's
  subcommands, its player lights followed by a read of them, or a Switch 2 Pro Controller's command
  through WinUSB (see The Switch 2 Pro Controller), and it is acked as `rumble` is, once the report
  is handed to the pad's writer, or the command is kept for the pad's second interface. A
  DualSense's light bar is handed over before the first colour, as through WebHID. As the engine
  exits, it puts back what the page does (see Light test): a Switch Pro Controller's player lights
  as the pad reported them, every other light staying as it set it. The device line's `light`,
  `players` and `home` say whether the engine can, as `rumble` does: `light` that it can for a
  DualSense and a DualShock 4, `players` for a DualSense, a Switch Pro Controller, and a Switch 2
  Pro Controller once its setup or its reads reached it through WinUSB, `home` for a Switch Pro
  Controller alone, and each `none` for every other pad for now.
- **`trigger`** sets the effect on one adaptive trigger, or both: `side` (`left`, `right` or `both`)
  and `effect`, the eleven bytes the pad takes, in lowercase hexadecimal as a raw report's bytes
  are, which the UI builds (see Trigger test), so the engine needs no table of effects and a new one
  needs no new engine. It is acked as `rumble` is, once the report is handed to the pad's writer,
  through the same report and writer; the engine sets each trigger it touched back to off when it
  exits. The device line's `triggers` says whether the engine can, as `rumble` does: `write`,
  `after_switch` or `none`, `none` for every pad but a DualSense for now.
- **`tone`** plays one frequency on a pad's actuators, for the motor test (see The stage): `side`
  (`left`, `right` or `both`), `hz`, a whole frequency from 41 to 1253, and `amplitude`, from 0 to
  1000, thousandths of the most the actuators play safely, for `durationUs`, at most five seconds,
  the side not named resting. On a Switch Pro Controller the engine encodes it as WebHID does (see
  Nintendo's handshake), both checked against `shared/fixtures/hid/switch-pro-output.json`, so the
  UI needs no tables; on a DualSense over USB it plays it as sound on the pad's actuators, a sine at
  that frequency at that share of full scale (see The DualSense's haptics). A later tone or rumble
  replaces the one going on, and the engine stops it when the time is up and as it exits, so the
  page sends it again while Play is held, and as Sweep climbs. It is acked as `rumble` is, a
  DualSense's once the engine has handed its tone to the thread that plays the pad's audio. The
  device line's `tones` says whether the engine can, as `rumble` does: `write` for a Switch Pro
  Controller, and for a DualSense over USB whose audio the engine found mixed at four channels;
  `none` for every other pad.
- **`calibrate`** runs one step of a Sony pad's stick calibration (see Stick calibration): `step`,
  one of `check`, `centre_begin`, `centre_sample`, `centre_end`, `range_begin`, `range_end`, `save`
  and `restart`. The engine holds each step's feature reports, the bytes WebHID sends, and reads
  the pad's reply itself, so the page never hands it a report to pass on. Each is acked with what
  came of it: done, or a reason from a closed list, as the check's refusals are, with the reply's
  bytes where the pad answered something else; `check` also gives the pad's battery level and
  whether its storage is locked. Between a begin and its end the engine refuses that pad's
  `rumble`, `light`, `trigger` and `tone`, and as it exits it restarts a pad left between the two.
  The device line's `stickCalibration` says whether the engine can, as `rumble` does: `write` for
  a DualSense and a DualShock 4 on a cable, `none` for every other pad. Both join the protocol as
  a minor version, the command one an older engine rejects as unknown and the field one an older
  UI skips.
- **Replay buffers:** every button change (plus stick-direction changes and trigger threshold
  crossings) for the whole session, up to a byte cap, so a tray session's presses and chatter are
  not limited to its last minute; and 60 seconds of thinned axis samples. A full stream is kept
  only while a panel asks for it, with its own cap. Preallocated structs, checked against the tray
  memory target.
- **Robustness:** stdout carries the protocol only (`Console.Out` is redirected), as UTF-8 without
  a byte-order mark, one line per LF. The readers write only to the ring buffer, and one writer
  thread serializes and numbers the lines, so a slow pipe never stalls a reader. Bounded queues
  drop thinned rows, never button changes, and send `gap`; until they come with tray mode, the
  thin slice's queue is unbounded, and the host reads stdout on a thread of its own. The engine
  caps command lines at 4,096 bytes on stdin and rejects unknown commands and fields.
- **Versions:** within a major version, lines only gain new message types and new optional fields,
  which an older UI skips. Anything else is a new major, including a new value in any closed list,
  such as a reason code or a control id. The UI and the engine ship together in the app, so that
  costs nothing there. The protocol is at 0.13: the device line gained `capsense`, a pad's touch
  sensors, and a batch `k`, their rows, which a UI that speaks 0.12 skips. At 0.12 the device
  line's `touch` gained `surfaces`, which a UI that speaks 0.11 skips, drawing every contact on
  its one surface. At 0.11 the device line's
  axes gained `assumed` and `calibrated`, which a UI that speaks 0.10 skips. At 0.10 the device line
  gained `triggerRumble`, which a UI that speaks 0.9 skips, and the `rumble` command `leftTrigger`
  and `rightTrigger`, keys an older engine rejects. At 0.9 the device line gained `colours`,
  `playerLights`, `home` and `tones`, and the batch `l`, which a UI that speaks 0.8 skips; the
  `light` command's `home` and `flashing` are keys an older engine rejects, and the `tone` command
  one it rejects as unknown. At 0.8 the device line gained `light`, `players` and `triggers`, and
  the `light` and `trigger` commands are ones an older engine rejects as unknown. At 0.7 the items
  in `hid`'s collections became a new optional field, which a UI that speaks 0.6 skips. At 0.6 the
  device line gained `rumble`, and the `rumble` command, like `keyboard` at 0.5, is one an older
  engine rejects as unknown. The keys a command may name are a closed list the engine reads, not one
  it writes, so a key added later needs only an engine that knows it.

### Multi-mode boards

Custom boards, most running **GP2040-CE** on a Raspberry Pi Pico, can present themselves as many
kinds of controller. padbench treats each mode as the controller it presents as, and says so.
Brook and other commercial boards work the same way, with their own ids. GP2040-CE has sixteen
input modes at its release v0.7.12, and eighteen on its main branch, which adds SInput and
P5General. Its descriptors give:

| Mode | Presents as (vendor:product) | USB product name | Can padbench tell it is a GP2040-CE? |
|---|---|---|---|
| Generic HID | `10c4:82c0` (shared with KADE's encoders) | "GP2040-CE (Generic)" | Yes, by name |
| Switch Pro | `057e:2009` (Nintendo) | "GP2040-CE (Pro Controller)" | Yes, by name |
| Xbox One | `0e6f:02a4` (PDP) | "GP2040-CE (Xbox One)" | Yes, by name |
| Keyboard | `cafe:0001` | "GP2040-CE (Keyboard)" | Yes, by name |
| Switch | `0f0d:0092` (HORI) | "POKKEN CONTROLLER" | No: it copies HORI's name too |
| PS4 | `1532:0401` (Razer Panthera), or `054c:09cc` (Sony) set to emulate a DualShock 4 | "GP2040-CE (PS4)" | Yes, by name |
| PS5 | The same as PS4 mode | "GP2040-CE (PS4)" | Yes, by name, but not from PS4 mode |
| PS3 | `054c:0268` (Sony), or `10c4:82c0` as its Gamepad Alt | "GP2040-CE (PS3)" | Yes, by name |
| XInput | `045e:028e` (Microsoft) | "Controller" | No |
| Xbox Original | `045e:0289` (Microsoft) | None | No |
| Sega Genesis Mini | `0ca3:0024` (Sega) | "MEGA DRIVE mini GAMEPAD" | No: it copies Sega's name |
| Astro City Mini | `0ca3:0027` (Sega) | "6B Controller" | No: it copies Sega's name |
| PC Engine Mini | `0f0d:0138` (HORI) | "PCEngine PAD" | No: it copies HORI's name |
| Egret II Mini | `0ae4:0702` | "TAITO USB Control Pad" | No: it copies Taito's name |
| Neo Geo Mini | `20bc:5500` | None | No |
| PlayStation Classic | `054c:0cda` (Sony) | "Controller" | No |
| SInput (main only) | `2e8a:10c6` (Handheld Legend's generic SInput id) | "GP2040-CE (SInput)" | Yes, by name |
| P5General (main only) | `2b81:0101` | "P5General" | No |

The six rows from Sega Genesis Mini to PlayStation Classic copy the pads that the classic consoles
and their mini editions came with, ids and names alike where they have one. Xbox Original mode is no
HID device but the original Xbox's XID class (interface class `0x58`), so a browser's gamepad list
may not show it. P5General's source defines its vendor id as `0x28b1`, but its device descriptor,
which is what a host reads, gives `0x2b81`.

Two modes change their ids with the device type the board is set to. PS3 mode presents as a
Logitech wheel (`046d:c294`), a guitar (`12ba:0200`) or a drum kit (`12ba:0210`), where its
gamepad is `054c:0268`; PS4 mode presents as a Logitech wheel (`046d:c260`) and keeps its ids for
its other device types, and PS5 mode sets the arcade stick type for itself. XInput mode takes any
vendor and product id its owner enters under the web configurator's Advanced USB Override, and
`045e:028e` is its default. A configuration mode also exists, in which the board is a network
device and no pad, so it never reaches the tester.

What follows for the design:

- **"Presents as", not "is".** The Controller tab says, for example, that a board presents as a
  Razer Panthera, in PlayStation 4 mode, and that it is a GP2040-CE when the name gives it away. The
  engine can read the USB name; in Chrome it is usually in `Gamepad.id`.
- **Leverless unless the person says otherwise, remembered per device.** Nothing in a PS4-mode id
  says the board is leverless, but a board whose name says it is a GP2040-CE is drawn as the common
  all-button board, and the layout picker (see Controller drawings) offers the arcade stick, the
  fight pad and the pad for the rest. A board in XInput or Switch mode gives no such name, so it is
  drawn as a pad until the person chooses, and in XInput mode, GP2040-CE's default, What it is asks
  for the choice (see Details panel). The stage keeps its Layout and its notice as they are, and
  What it is always offers Change. The choice is kept for that device.
- **Missing buttons are "not seen yet", never "broken"** for a board presenting as a controller
  with more buttons than it has, such as a PS4-mode board with no touchpad.
- **Each mode gets the source that fits it:** HID modes get true report rates in the engine and in
  WebHID (whose picker lists them by their gamepad usage, and by product once a
  decoder reads their reports); XInput mode gets XInput's state-change counts; keyboard mode goes
  through the keyboard source.
- **The SOCD check** (what a board does when opposite directions are held together; see Details
  panel), in Games and on a leverless layout's card, is especially useful here, since these boards
  clean SOCD in firmware, by a setting that varies by mode and changes by hotkey. GP2040-CE's
  default mode, XInput, presents as an Xbox pad, so the check is offered for any pad with a d-pad,
  not only for the boards padbench can name.
- **To test with real boards,** since everything above comes from reading GP2040-CE's source. The
  developer owns a GP2040-CE board, tested through WebHID in its Generic HID, PS4 and Switch Pro
  modes in milestone 6, and through the engine mode by mode in milestone 12. It is
  a USB full-speed device and tops out at 1 kHz, so the 8 kHz paths are tested with an 8 kHz pad
  (see the test hardware table in milestone 12), or with synthetic data.

### Comparison view

The same controller through two sources, compared: the Gamepad API against WebHID in Chrome, or
what Chrome sees against the engine in the desktop app. It says what the standard API hides, rounds
or delays. It comes almost free once every source speaks the same contract.

- **Where:** in the Raw tab of a pad whose two readings are linked (see WebHID: opt-in, pad by
  pad, and Details panel, under The screen), whichever source is chosen for it, in words alone.
  The stage draws only the chosen reading: a second drawing of the same pad would show little the
  words do not, and take the room the cards need.
- **What it points out:** the controls one source does not report, each axis's resolution (the
  pad's 0 to 255 against the Gamepad API's fractions), the report rate one side counts and the
  other cannot, and the delay: for each press both sources saw, how much later the Gamepad API
  saw it, as the median of the latest 32 presses both saw. Both give page times, so the
  difference needs no clock offset. And once a Bluetooth Sony pad is switched to its full report
  while WebHID reads it, whether the Gamepad API keeps following it: of the presses WebHID saw
  since, how many the Gamepad API saw too within the quarter of a second it pairs presses in, and
  where it saw none, that it stopped following, as it may for a report Chrome cannot parse.
- **In the app** it compares the engine with the web view's Gamepad API (milestone 12).

### Keyboard source

A keyboard read as a controller: its keys mapped to controls, so a board in keyboard mode, or a
player on a keyboard, goes through the same tester. Among leverless boards and hitboxes, keyboard
mode is mostly GP2040-CE's, on the boards built on it; commercial ones present as gamepads. It is
built before the recording format, so a recording has its source kind from the start. Testing
keyboards and mice themselves (polling rate, rollover, chatter, a mouse's sensor) is another
feature (see Later).

- **Keys are physical:** `KeyboardEvent.code` (`KeyZ`, `ShiftLeft`, `ArrowUp`), so the layout
  does not matter, and the same names in the app, where the engine turns Raw Input's scan codes
  into them. The contract lists the keys that can be mapped (`KEY_CODES`): letters, digits and
  punctuation, the three extra keys of ISO and JIS boards, Space, Enter, Tab, Backspace, Shift,
  Control and Alt on either side, the arrows, the six keys above them, F1 to F12, and the numpad
  but Num Lock. Escape is left out, since it is the exit key, and so are the Windows and
  Command keys, Caps Lock, Num Lock, Scroll Lock, Pause and Print Screen, which the OS acts on or
  which lock rather than press.
- **The mapping:** each control a keyboard can stand for gets at most one key, and each key at
  most one control. The controls are the ones GP2040-CE's keyboard mode maps: the d-pad, the four
  face buttons, both shoulders and both triggers, `back`, `start`, both stick clicks, `guide` and
  `misc1`. Triggers are declared as axes from 0 to 1, as SDL's are, and a key moves one straight
  from end to end. The default is GP2040-CE's own keyboard mapping, from its board configs, so a
  board in keyboard mode works untouched: the arrows for the d-pad; Left Shift, Z, Left Control
  and Left Alt for south, east, west and north; C and Space for the shoulders; V and X for the
  left and right triggers; 5 and 1 for `back` and `start`; = and − for the stick clicks; 9 for
  `guide`; F2 for `misc1`.
- **Setting it:** the keyboard's Controller tab lists every control with its key and a "Change"
  button; the next key pressed becomes that control's, taken from any control that had it, and
  Escape cancels. A key outside `KEY_CODES` is refused with a note. "Clear" leaves a control
  unmapped, and "Use GP2040-CE's keys" puts the default back. A key shows as its layout's own label
  where the browser gives one (Chromium's `navigator.keyboard.getLayoutMap()`), otherwise as its
  code, which is a name like `ShiftLeft`, never translated.
- **Storing it:** in local storage, under `padbench.keyboard`, as the map from control id to key
  code, in this browser or the app's web view only. It moves behind the one async store if one
  comes (see Open decisions). A stored key or control this version does not know is dropped.
- **One device,** however many keyboards are plugged in: the source cannot tell them apart in a
  browser, and the engine reads them as one to match. Its `device` declares the mapped controls
  only, buttons in SDL's order and then the triggers, with no `raw` names and no name, ids or bus
  (`unknown`); `keyboard: true` says what it is, and the UI calls it "Keyboard". Its device key is
  `keyboard`, so a layout chosen for it is remembered like a pad's. Its capabilities: button
  changes `complete`, since every key event arrives, report rate `none`, since a keyboard sends
  only when a key changes, and no touch, motion or battery. A new mapping changes its controls, so
  the device is removed and declared again under a new id.
- **Keyboard mode** is switched on and off by a toggle at the end of the controller tabs (see The
  screen), and is off on every load and every launch.
  Until how it is offered is settled (see Open decisions), the toggle shows only with the debugging
  details. On, the keyboard is a controller like any other, with its tab, drawing and buttons, and
  its mapping in its Controller tab.

In a browser:

- **The source kind is `keyboard`,** beside `gamepad` and `webhid`: `keydown` and `keyup`, each
  timed by its event's `timeStamp`, which is on the page's clock. Key repeats are ignored.
- **Only inside a focused test area,** so it never fights keyboard navigation: a box in the
  keyboard's Controller tab, under what it is, and in its Raw tab, over its buttons live, which
  moves into the SOCD check's dialog or the check of every control's guide, beside their steps,
  while either runs, and into the fighting-game test's or the shoot 'em up test's dialog while
  either watches the keyboard, so each is played where it is read; there is one at a time. A click
  or Tab focuses it, and each check focuses it beside its steps as it starts, the SOCD check as its
  dialog opens and the check of every control at Start; where it has focus when a check ends, focus
  goes to the SOCD check's button, by the results, or to the first of the buttons the guide then
  offers. Inside it, a mapped key is the controller's, with `preventDefault`, and every other key
  does what it always does, so Tab leaves unless it is mapped. **Escape is the exit key:** it takes
  focus off the area, whatever is mapped. The area says whether it is reading, and how to leave.
- **Leaving the area releases every held key** at that time, since their `keyup` will not come
  to it. A gap from that time comes first, so none of those releases times a press, and the time
  until focus comes back is a gap too (`lost: 'all'`): the keys may have moved unseen.
- Browsers keep a few shortcuts for themselves, such as closing the tab, whatever the page does; the
  Controller tab says so, and the default map, mostly letters and modifiers pressed one at a time,
  rarely meets them.

In the app:

- **The engine captures keys** even while a game has focus. Windows uses Raw Input, which needs no
  permission. macOS needs the Input Monitoring permission, which the app must explain before
  asking. Linux uses evdev, which needs the user in the `input` group or a udev rule. The page
  reads no keys itself there: the keyboard reaches it through the `engine` source, like the pads.
- **The `keyboard` command** carries the map, `{type: 'keyboard', req, keys}`, with `keys` an
  object from control id to key code; an empty object turns capture off. The engine, and the host
  before it, reject a control or key outside the contract's lists, a key used twice, and anything
  else malformed, with `invalid_command`. An accepted one is answered, in order, by the old
  keyboard device's `removed` when there was one, a `keyboard` line saying whether capture is now
  on, the new device's `device` line when it is, and the `ack`; while detached, by the `keyboard`
  line and the `ack`. An engine that cannot capture (no keyboard reader on this OS, or Raw Input
  refused) turns capture off, and answers with a `log` line saying why, the `keyboard` line and
  an `ack` with `invalid_command`.
- **The `keyboard` line,** `{type: 'keyboard', seq, on}`, goes out in answer to every `keyboard`
  command the engine carries out, attached or not, refused captures included, and `hello`
  carries the same flag. It is for the host, which relays every
  line and so always knows whether the engine is capturing, even with no page attached.

Privacy: the engine is capturing keys system-wide, which is exactly what a keylogger does. So:

- capture runs only while the user has keyboard mode switched on, and is off at every launch;
- it is visibly indicated: on the page by the first of the stage's notices (see The screen),
  "Keyboard capture is on", which says padbench reads the mapped keys even while other apps have
  focus and no other keys, with a button that turns it off, and which "Not now" cannot hide; and by
  the tray. The tray comes with tray mode (milestone 12): its icon and tooltip change while the
  host's last `keyboard` line says on, and its menu gets "Stop keyboard capture", which the host
  writes as a `keyboard` command with no keys. Until then, closing the window ends the app and the
  engine with it, so capture never outlives the window and the page's notice;
- the `keyboard` command carries the mapped key set, and the Raw Input handler looks each key up
  in the map as it arrives and drops every other key there and then; it emits control ids only,
  never key codes, and Raw Input stays registered only while capture is on;
- key codes and typed text never appear anywhere else: not in `log` messages, the engine's stderr
  or the rolling log file, which never quote a command's keys; a recording of a keyboard session
  holds control ids only, like any other source's (see Recordings), since the keyboard's device
  declares no keys and its input names its controls by index.

### Recordings

A recording is what one source delivered about one pad, saved as a file, and played back later
through the recorded source as though the pad were read again. With recordings the tests run each
source's input through the screen with no controller, and a tester can attach how a pad behaved to
a report.

- **The format: a header line, then the engine's lines.** A recording is a UTF-8 JSON-lines file,
  `.jsonl`, whose first line is its header, such as
  `{"type":"recording","format":1,"protocol":"0.11","source":"webhid","t":1250}`: the recording
  format's version, a whole number; the protocol its lines follow, the contract's version when it
  was made; the source kind the pad was read through (`gamepad`, `webhid`, `keyboard` or
  `engine`); and `t`, when the recording began. Every line after it is a line of the engine's
  protocol (see Engine messages), `seq` counting from 1: a `device` line for each declaration,
  which carries the pad's capabilities as the wire does, so the header does not repeat them, then
  `batch`, `rate`, `gap` and `removed`. Times are whole microseconds from the recording's own
  zero. Nothing else goes in: `hello`, `ack`, `clock`, `log` and `keyboard` lines are about the
  engine's connection, not the pad. The header may also carry `details`, the pad's details as
  Copy details gives them as the recording is saved, for whoever it is sent to, and `map`, the
  map that named the pad's numbered controls where it was recorded (see Sending a pad's details),
  both of which an older padbench passes over.
- **What only a recording carries:** four optional fields the engine never sends, which the
  recorded source reads and the line parser passes over, as it does any field it does not know. A
  `device` line may carry `reported`, what the Gamepad API reported of the pad (its `id`,
  `mapping`, how many buttons and axes, and whether it was read as an XInput pad), which names it
  there, and `scale`: lines carry whole numbers, and the Gamepad API gives axes as fractions, so a
  recording of it declares each axis's range and centre, and gives its values, times 2^24,
  rounded, which keeps them to 2^-24, far finer than any pad's own steps, and the recorded source
  divides them back. A `gap` line may carry `lost: "all"`, where button changes may be lost too,
  and `cause`, `hidden` or `unfocused`, as the browser sources give them. They belong to the
  recording format, not the engine's protocol, so neither the engine nor the host knows them.
- **One serializer, for every source.** The recorder sits between the sources and what names
  their controls (see Model matching), and writes what the source of the pad being recorded
  delivers, in the contract's types, as lines: the browser sources' calls as the engine would
  have sent them, and the engine's as they reached the page, in page time, the clock offset taken
  out already. So each source's recording reads alike, and holds the controls as the source
  numbered them, which the page names again as it plays them. Every rule the line parser checks
  holds: a pad declared again with other controls, extras or details, as WebHID declares a
  Bluetooth Sony pad switched to its full report, is `removed` and declared under a new id, as the
  engine does; a WebHID batch, which carries every report, is split so that each batch line
  carries at most one report of each id, so a recording keeps every report's time, for the
  Polling rate card; a rate is rounded to whole hertz; and a browser source's device says `full` for
  its stream, since it thins nothing.
- **Recording a pad:** "Record" in the pad's Raw tab (see Details panel), or Check every control
  in its Controller tab (see Sending a pad's details), records that pad through the source that
  reads it: first its declaration and its state as of the latest input
  the page has had from it, then whatever its source delivers, until "Stop and save" in the
  stage's notice, which stays while it records, with how long it has run. The recorder keeps every
  pad's latest state as its input passes, so a recording can start at any moment. A pad that goes,
  or comes back under another id (the keyboard given a new map, an engine pad plugged in again),
  ends the recording there, and so does reaching 32 MB of lines, a few minutes of the fastest pad;
  the notice then keeps the recording, to save or discard. One pad at a time, and never a pad
  played back from a recording. The file is saved on the device, as a guided capture is, named
  `padbench-<source>-<date>-<time>.jsonl`. Each line is written as its call comes, in plain
  TypeScript with no DOM access, so it could move to a worker (see Performance), and none is
  needed: with the budget test's pad, at 1,000 reports a second, recorded while each tab was
  judged, padbench's own work stayed as it was without, 2.7 to 3.0 ms a frame at best, with no
  long task, and the recording grew by about 50 KB a second.
- **Playing one back:** "Open recording", in any pad's Raw tab, and before any pad with the
  debugging details (see Hidden things), beside their chip in the status bar and in a phone's menu
  while they are shown, opens the system's file picker, for a `.jsonl` file or one shared as
  `.txt` (see Sending a pad's details), and the recorded source reads the chosen file in the page.
  A header's `map` names the pad's numbered controls as it plays, after its record or its ids
  where they name them, and no map of this browser's does.
  Lines before the header's `t` play at once, so the pad starts as it was when the recording
  began, and the rest at the pace they were recorded, every time moved onto the page's clock, so
  each panel measures the pad as it did when it was read. Each line passes the same line parser
  the engine's do, after a `hello` the recorded source makes up from the header, then the
  recording's own checks, as it comes due, so a long recording costs no more than its pad did. A
  file that is not a recording, or one written in a newer format, or in a protocol major this
  padbench does not know, is refused, and a damaged line ends the playback there; the stage's
  notice says which, and when. A pad played back is, as far as the screen goes, a pad of the
  source it was recorded through, and shows every panel that source's pad would, marked as from a
  recording on its tab, at the stage's head and in its Controller tab. While a recording is open,
  whichever pad is chosen, a notice on the stage says which, and whether it plays or has ended,
  with "Close recording", which takes its pads away; until then they stay as they ended, to be
  looked at. Opening another closes the one before.
- **What a recording cannot do:** it takes no writes, so its pads say `none` for every write in
  their capabilities, and have no Vibrate, Light, Triggers or switch to the full report; it is never
  linked to a pad read now, which it shows beside as a pad of its own; and it has no source to
  choose, no Forget, no guided capture, no stream to change and, for the keyboard, no test
  area or mapping, since nothing is read from it.
- **In the tests:** recordings of real pads go in `shared/fixtures/recordings/`, beside the
  captures, since they hold what each part that reads pads saw, the engine's included, so no one
  part owns them; they are read in place: Vitest plays each one through the recorded source, and
  Playwright opens each through "Open recording" and checks what the screen shows of it.
  Playwright also records a faked pad from each source through "Record", and plays the saved file
  back through "Open recording", checking the screen shows it as it showed the pad, so a change to
  a source or to the serializer that breaks its recordings fails at once. No test reaches the
  recorded source another way. The engine's tests read no recordings: the page writes them all,
  the engine's included, and the engine never reads one.
- **Which tests move to recordings:** the end-to-end tests fake their sources in the page. Those
  that test a source itself keep their fakes: the fake engines in `controllers.test.ts` and
  `keyboard.test.ts` answer the engine's commands (attach, clock, `stream`, rumble, the lights,
  trigger effects, tones and keyboard capture), which a recording cannot; the budget test needs an
  engine that streams for as long as it measures, and answers the Polling rate card's `stream`; and
  the Gamepad API's, WebHID's and the keyboard's tests test how their sources read. The privacy test
  needs only a pad played through every part of the page, so it moves to a recording once one of a
  real pad through the Gamepad API, playing the sequence its fake plays now, is in
  `shared/fixtures/recordings/`; "Open recording" is then among what it checks sends nothing.

### WebHID: opt-in, pad by pad

The Gamepad API is the default. Any pad can be read through WebHID instead, report by report, once
the user approves it. The source is chosen for each pad, not for the screen: a pad is what the
player tests, and its source is a setting of it, so an Xbox pad read through the Gamepad API and a
DualSense read through WebHID sit side by side.

- **Each pad has its source,** "Gamepad API | WebHID", segments first among its pad tools (see Pad
  tools). Each pad shows once, through the source chosen for it, never once per source. The choice
  is remembered per device key in this browser, as the source a pad of that model starts in; with
  none remembered, a pad starts in the Gamepad API, and in WebHID once it is approved. Both of a
  pad's readings go by one key, that of the one with ids (see Model matching), and a pad whose
  readings were each chosen on before they linked takes the later choice, so the two always agree on
  the pad's source, and it never goes unseen through both. While two pads of one model are
  connected, each keeps the source chosen for it, for the visit, so choosing the Gamepad API on one
  DualSense leaves the other in WebHID. An XInput pad has the choice where the browser has WebHID,
  which reaches it on Windows through the device Windows makes for it (below). An Xbox pad the
  Gamepad API gives its own ids, over Bluetooth or on a Mac, where nothing shows WebHID can reach
  it, and the keyboard have no choice to make, so no segments. Not in the app, whose engine reads
  HID itself.
- **A pad's two readings are linked** before WebHID can be chosen on it, so the screen knows the
  Gamepad API pad and the WebHID device are one pad:
  - **What could be one pad:** a Gamepad API pad and a WebHID device with the same vendor and
    product id. Where the Gamepad API gives a pad no ids, as Chrome on a Mac gives none for the
    PlayStation pads it reads through Apple's Game Controller framework, the name it reports stands
    in for them: it could be any WebHID device of that name, and any other Gamepad API pad of that
    name with no ids is another pad of its model; a name stands in only where there is one. An
    XInput pad, which the Gamepad API gives neither, as Chrome on Windows reads a pad on either of
    Windows' Xbox drivers, could be the device Windows makes for such a pad, which WebHID opens in
    Chrome and Edge on Windows: any such device, while one is connected, and any other XInput pad
    is another of them. With none connected, an XInput pad could be nothing, and neither waits nor
    links, as before. Windows makes the device in two ways. For a pad on its Xbox One driver, a
    genuine Xbox pad's, it is `045e:02ff`, named "Controller (Xbox One For Windows)", whichever
    pad it is. For a pad on its Xbox 360 driver, which the XInput modes of most third-party pads
    use, it has the pad's own ids and the name the pad's maker registered: a GameSir G7 Pro 8K's
    is "Controller (Xbox 360 Controller for Windows)" at `3537:10b7`, a Tarantula Pro's
    "Controller (Xbox 360 for Windows Controller)" at `3537:1050`, and a Beitong's "Controller
    (BEITONG A1N2 XINPUT GAMEPAD )" at Microsoft's `045e:028e`. Neither ids nor name say such a
    device is one, so its report does (`web/src/lib/input/hid/xinput-report.ts`): Windows writes
    it itself, the same for every pad on either driver, in 14 bytes with no report id, X, Y, Rx,
    Ry and Z at 16 bits each, ten buttons, a hat and 18 bits of padding, with no guide button. A
    device whose descriptor declares exactly that, in a single gamepad collection, is taken as
    one, as is any at `045e:02ff`. Its controls are named by one map, whatever its ids, so a
    press links them as it links any pad's (see Model matching). Below, a reading's ids mean
    whichever of these it has.
  - **A Mac presents such a pad with its own report.** One that speaks the Xbox 360 protocol under
    Microsoft's ids, `045e:028e`, as a Beitong A1N2 does in its XInput mode, shows in Chrome on a
    Mac through the Gamepad API and as a WebHID device, both with those ids, so they link as any
    pad's readings do. A pad that speaks it under its maker's own ids, as GameSir's do, shows
    through neither there, in any browser, and is read in another of its modes. The device's
    descriptor declares the report the pad sends over USB, as it is: a byte that is always 0 and the report's length,
    the d-pad as Buttons 12 to 15, Start, Back and the stick clicks as 9, 10, 7 and 8, the
    shoulder buttons and Guide as 5, 6 and 11, and A, B, X and Y as 1 to 4, the triggers on Z and
    Rz at 8 bits, the sticks on X, Y, Rx and Ry at 16, their y running up, and six bytes of
    padding, in 20 bytes with no report id. The report comes without its first byte, in 19: the
    0 it opens with is taken for a report id on the way, and read as it came, every control would
    be read a byte early, a trigger as seven buttons. So where a device with no decoder of its
    own declares one input report, with no id, that opens with at least a byte of padding, the
    reader takes a report that comes exactly a byte short of it to have come without its first
    byte, and puts a 0 back before it (`web/src/lib/input/hid/reader.ts`, `opensWithPadding`):
    what it passes on, to the decoder, the raw report view, a guided capture and a recording, is
    the report the descriptor declares. A report of any other length is read as it came, as one
    a pad sends short at its end is. Its controls are named by one map, the override file's for
    `045e:028e`, which turns each stick's y round, whatever the pad (see Model matching).
  - **By ids:** vendor and product id at once, while the two are the only connected readings with
    them, one in each source.
  - **By a press:** a control pressed through exactly one Gamepad API pad and exactly one WebHID
    device with those ids, and through no other reading with them, links those two. The two presses
    are one where the Gamepad API's comes up to a quarter of a second after WebHID's, since the
    Gamepad API can see a press well after WebHID does, or up to 8 ms before it, as each stamps the
    press at its own moment; a Gamepad API press and a WebHID press well after it are two pads'.
    Another reading with the ids pressing the control through the same source, within a quarter of a
    second either way, links neither. It takes the same control, not just any input at once, so a
    stick resting at the edge of its travel on the other pad cannot spoil it. The link is decided
    once that quarter second and a poll have passed, so a press through two pads at once links
    neither, whichever the browser reads first. What the listing held links nothing until the pad
    changes: a Gamepad API pad whose only press of the control in the window is the one its listing
    delivered, and that has not changed since, leaves the press undecided, since it may be the PS
    button the Bluetooth device Windows keeps was listed holding, which never changes. The press is
    decided again as the pad first changes, so the press that listed a pad links it once the pad
    has let it go, however long it was held. A press records its link even where the ids already
    link the two, and the link lasts while both readings stay connected: no later press moves it,
    whatever other pads of the model come. A wrong one is undone by Forget, beside WebHID in the
    pad's What it is (see Details panel), which drops the WebHID reading and so its link.
  - **What Chrome lists:** no pad until a button on one is pressed on the page, and then every
    connected pad at once, the Bluetooth device Windows keeps for a pad among them (see Known
    limits). So a WebHID device approved on an earlier visit, which WebHID opens as the page loads,
    meets every pad with its ids at once, and waits for a press to say which is its own. Listed in
    one poll, the pads share the press that listed them as their latest input, and the one whose
    listing held a button other than PS is chosen over one listed holding PS alone, as the
    Bluetooth device Windows keeps is.
  - **The press asked for:** until it is linked, a pad that shares its ids with another shows
    through the Gamepad API, and choosing WebHID on it says "Two pads match. Press a button on this
    one."; where the only other reading with its ids is one held back (below), it says "Press a
    button on this pad to switch to WebHID." instead. Choosing WebHID on it again opens the picker
    for its model, since the picker cannot tell two pads of a model apart and may have approved the
    other, whose own press then links it. The request ends once the pad is linked, or once nothing
    is left to link: no WebHID reading with its ids waits unlinked, after one came, or none has
    come two seconds after asking, as when the picker approved a pad already linked, or the
    Bluetooth device Windows keeps, which never reports. Choosing the Gamepad API on the pad ends
    it too, and the pad stays in the Gamepad API.
  - **Held back, so a pad never shows twice:** a WebHID device whose ids match a Gamepad API pad not
    yet linked waits unseen until it is; one whose ids match none, as a pad the browser does not
    list as a gamepad, or one approved through "+" that the Gamepad API never reports, shows as a
    pad of its own, through WebHID alone. A Gamepad API pad that has not changed since the browser
    listed it waits unseen while another reading with its ids, through either source and not waiting
    itself, has changed: the Bluetooth device Windows keeps for a pad on its cable never changes,
    and an untouched second pad of the model shows once it is used. What the listing holds, such as
    the PS button a pad was turned off with, is no change, and a reading with neither ids nor a
    name never waits this way. A reading held back has no tab and takes no number: a pad's number
    counts only the readings of its name shown before it, so the pad beside one held back is named
    as if alone, and an untouched pad that shows once it is used moves up the number of one listed
    after it. A reading held back is not under "+N" or in All, and no test watches it, since a test
    watches only the pad shown that it was opened for.
    Screen readers still hear each reading come and go, by its source and by the name the screen
    gives it at that moment, since nothing says which will wait as the browser lists them.
  - **While WebHID is chosen,** the pad's Gamepad API reading goes on unseen, for the comparison in
    its Raw tab (see Comparison view).
- **The user must approve it.** `navigator.hid.requestDevice()` works only on the page itself, from
  a click or key press (a gamepad button does not count), and opens the browser's own device picker.
  **Where `navigator.hid` exists,** choosing WebHID on a pad not yet approved opens the picker from
  that click, for that pad's model alone, by the vendor and product id the Gamepad API gives; for a
  pad whose ids it does not give, by the model its name settles: the ids it presents as its own, not
  those it copies in another mode, that padbench decodes, where WebHID names the pad as the Gamepad
  API does, so its two readings link by that name (see above), as for a DualSense Chrome on a Mac
  lists by its name alone; for an XInput pad, whose device may have any ids, `045e:02ff` and every
  device whose top-level collection is a gamepad, so the pad is listed whichever of Windows' Xbox
  drivers it is on; failing that, for any controller. Cancelling it leaves the pad in the
  Gamepad API. **"+"** at the end of the controller tabs (see Top bar) opens the picker for any
  controller, for a pad the Gamepad API does not list: every model with a decoder of its own by
  vendor and product id, and anything whose top-level collection is a gamepad, joystick or
  multi-axis controller. Models are listed by product rather than by whole vendor, because Sony,
  Nintendo and Razer also make headsets, keyboards and mice. **Where it does not,** as in Safari,
  Firefox and Chrome on Android, WebHID on a pad, and Light and Triggers on a pad the Gamepad API
  reads (see Pad tools), open a dialog instead: what WebHID measures and sets, and to use Chrome or
  Edge on a computer; and there is no "+". That is decided by the feature, never by the browser's
  name.
- **Links to it:** a pad read through the Gamepad API, with a decoder of its own, by its ids or,
  where the Gamepad API gives none, by the model its name settles, as for the picker, links to
  WebHID where it would measure what the Gamepad API cannot: "Use WebHID" beside the source in What
  it is (see The screen), which chooses WebHID on that pad, as its segment does. A pad only the
  generic decoder would read gets no link: from the Gamepad API nothing says whether WebHID can
  reach it, and where it can, the generic reading adds the true report rate and every button change,
  but no control; its segment reaches it. An XInput pad is the exception: WebHID reaches it through
  the device Windows makes for it, which the generic decoder reads, and the report rate is what it
  would add to a pad the Gamepad API counts none for, so it gets the links, which open the picker as
  its segment does. On the PlayStation stage, Light and Triggers choose WebHID on the pad whatever
  would read it, since the Gamepad API sets nothing their panels set (see Pad tools).
- **Remembered afterwards.** On every visit the WebHID source opens the pads
  `navigator.hid.getDevices()` returns, with no picker, and follows `connect` and `disconnect` for
  them. The page keeps count of the approved controllers, asking again as approvals change, so a
  click knows at once whether it must open the picker. For some devices Chrome forgets the
  approval when they are unplugged. Forget, beside WebHID in a pad's What it is, calls
  `HIDDevice.forget()`, so undoing it needs no trip to site settings, and the pad goes back to the
  Gamepad API where the browser lists it.
- **What it adds:** every report, so button changes are complete and the report rate is a true
  count; the controls the Gamepad API leaves out, such as the DualSense's Mute; touchpad, motion
  and battery where the pad has them, the motion calibrated by the pad's own report (see Engine
  messages); a raw report view; and writes, through the output report of each pad whose report
  padbench knows, the same bytes the engine writes (both are checked against
  `shared/fixtures/hid/`): rumble and the light bar on a DualSense and a DualShock 4 (see Light
  test), and a DualSense's player lights and trigger effects (see Trigger test). Windows gives
  every output report of a Bluetooth Sony pad the length of the longest its descriptor declares,
  so each is written at that length with its CRC-32 where the report's own length puts it and
  zeros after, which is where the pad checks it and how the engine and SDL write it. It reads a
  DualSense's firmware version once, before its first rumble unless the switch to its full report
  read it already, to choose the older or the newer rumble, and stops a rumble it started when its
  time is up, when the pad goes, and when WebHID stops.
- **What the Gamepad API leaves out is said, not drawn.** Chrome's mappings drop some controls a pad
  has, such as the DualSense's Mute, so the pad's Controller tab says in a note that the browser
  cannot report them, and where WebHID can: over the connections whose reports carry them before any
  switch to a full report, which padbench makes only when asked, so over USB for a DualSense's Mute,
  and nowhere for a pad with no decoder of its own. Nothing is greyed or drawn as dead, which would
  read as a broken pad. The controls a model has beyond a standard pad's are its record's extras
  (see Model matching), and those the browser does not declare for it are the ones it leaves out,
  unless it numbers buttons past the standard ones, which could be them
  (`web/src/lib/model/unreported.ts`).
- **Every approved controller is opened,** decoded or not: what the pickers could have listed,
  since Chrome's approval can also cover a device's other interfaces, such as a keyboard's. A
  controller whose reports carry no control padbench can read, as one whose descriptor declares
  only vendor-defined data, shows its report rate, in What it is, and its raw reports, in its Raw
  tab, with no controls, and the stage says where each is in place of its drawing. A Switch 2 Pro
  Controller not yet set up, which sends nothing, has its stage say so instead, with Set it up (see
  The Switch 2 Pro Controller).
- **Decoders:** a model's own, which knows its reports byte by byte, and failing one the generic
  decoder its report descriptor makes. In this order:
  1. **The DualSense,** over USB and Bluetooth: the developer has one, and it has every extra. Its
     USB report (0x01) and its full Bluetooth report (0x31) share one 63-byte body; the Bluetooth
     one adds a byte before it and ends in a CRC-32, which the decoder checks. Until it is
     switched, a Bluetooth DualSense sends a reduced 0x01 of nine bytes: the sticks, the buttons
     without Mute, then the triggers. Windows may pad a short report to the length of the longest,
     so the bus comes from the descriptor, which declares 0x31 only over Bluetooth, never from a
     report's length.
  2. **Generic HID pads,** any controller with no decoder of its own, read through the report
     descriptor WebHID parses (`HIDDevice.collections`, whose top-level collections Chromium fills
     with the items of every collection inside them). From each gamepad, joystick or multi-axis
     top-level collection it reads the Button page's buttons; Generic Desktop's axes (X, Y, Z, Rx,
     Ry, Rz, sliders, dials and wheels) and Simulation's accelerator and brake, each over its
     logical range; and a hat switch, read as the d-pad's four buttons by the angle of each
     position. Items may sit at any bit, of any size up to 32 bits, in any report id. Constants
     and padding, arrays, relative items and vendor-defined pages are skipped, and a usage
     declared twice in one report is read once. Controls are numbered as Chrome numbers a HID pad
     on Windows and the Mac, so a pad reads alike there and through WebHID: `button0` is
     Button 1, the buttons Chrome adds from other pages (Generic Desktop's System Main Menu,
     Consumer's Power, Search, Home and Back) take the first free numbers, an axis's number is its
     usage's offset from X, and the rest take the first free slots, as Simulation's do. A map names them
     (see Model matching). A report id with the same controls as the one the pad was declared
     with is read as it, with nothing declared anew; one with others declares the pad anew. A
     controller whose reports carry none of these controls is still opened (below). This covers
     the GP2040-CE board's Generic HID mode and its PS3 mode's Gamepad Alt, which share
     `10c4:82c0` and are told apart by their names, each mode with its own map, and most
     third-party pads. Nintendo's vendor id is left to its own decoders, the boards that borrow it
     included, since its pads' descriptors do not describe the reports they send. The app's engine
     reads the same pads with the same decoder, by the items it rebuilds from what Windows gives
     (see Engine messages), but opens none whose reports carry none of these controls, which
     WebHID opens only because a person approved it.
  3. **The DualShock 4,** at Sony's two ids for it, `054c:05c4` and `054c:09cc`, which the pads
     copying it present too, such as the Tarantula Pro in its PS4 mode, and GP2040-CE's PS4 mode
     set to Sony's ids, whose sensors read zero. Over USB its report 0x01 carries the sticks,
     buttons and triggers, then the motion sensors and their clock, the battery and the
     touchpad's two contacts. Over Bluetooth it sends a reduced 0x01, those first nine bytes, as
     the DualSense's reduced report does, until it is switched to its full report, 0x11: two
     bytes before the same body, the touch reports after it, and a CRC-32, which the decoder
     checks. Windows pads every Bluetooth report of it to the length of the longest its
     descriptor declares, so the checksum is read where 0x11's own length puts it. Its battery
     byte says whether a cable is in, and only then reads charging, full or a fault. Pads at ids
     of their own that send its report, such as licensed PS4 pads and GP2040-CE's PS4 mode
     presenting as a Razer Panthera, stay with the generic decoder until milestone 10, reading what
     their descriptors declare: their buttons, the touchpad's click, the hat, sticks and triggers.
     Whether a touchpad, motion sensors and a battery stand behind the rest of their report, a
     third-party pad says only in a feature report (0x03) SDL reads to find out. The map the
     Razer Panthera's ids carry names them (see Model matching). A genuine DualShock 4 is on hand
     but not yet captured, so its Bluetooth reports are checked against reports built from Linux's
     and SDL's layouts alone, until it is.
  4. **The Switch Pro Controller,** at Nintendo's `057e:2009`, which copies present too, such as
     GameSir's G7 Pro 8K in its Switch mode and the GP2040-CE board in its Switch Pro mode, both
     over USB. It is the first that needs writes, a handshake, before it sends its full report,
     0x30 (see Nintendo's handshake). Its descriptor declares 0x3F, the simple report, only over
     Bluetooth, which gives the bus. Each report starts with a timer, the battery and the
     connection, three button bytes and the two sticks: Y X B A and R ZR in the first; −, +, the
     stick clicks, Home and Capture in the second; the d-pad and L ZL in the third. ZL and ZR are
     buttons, declared as triggers of one bit, fully pulled or let go. Each stick is two 12-bit
     values, up growing, declared with the pad's own calibration (see Nintendo's handshake). The
     full report goes on with three motion samples five milliseconds apart, each the
     accelerometer's x, y and z, then the gyroscope's, signed 16-bit. The latest, the third as
     Linux and dekuNukem's notes order them (SDL takes the first), is the report's motion row,
     turned into the DualSense's axes as SDL turns it, at full scales of 8 g and 2294 degrees a
     second, which a raw 32768 stands for at the sensor's 0.244 mg and 70 millidegrees a second a
     unit. The battery's high nibble gives its level from 0 to 4 and whether it is charging, and
     its low bit whether a cable powers the pad, read as Linux reads them: full at 4 on a cable
     once it stops charging. Its replies, 0x21, carry the same controls, but come only while
     something writes to the pad, so they are passed on raw. Over Bluetooth, until a handshake
     switches it, it sends the simple report: two button bytes, a hat and four 16-bit sticks,
     centred at 0x8000 and growing downward, with no extras.
  5. **The Switch 2 Pro Controller,** whose HID reports flow only once a second interface, which
     WebUSB reaches, sets it up, as WebHID's reader does: its report 0x09, checked against a
     genuine pad's capture, and 0x05, as SDL reads it (see The Switch 2 Pro Controller).

  The DualSense Edge shares the DualSense's reports, with two function buttons and two back
  paddles in the high bits of its third button byte, and joins in milestone 9, checked against
  reports built from that layout until one is on hand.
- **Sony pads over Bluetooth** start in a reduced mode. WebHID reads that mode as it is, changing
  nothing, and the pad's Controller tab offers "Switch to its full report" (touchpad, motion,
  battery), after the warning that it lasts until the pad is powered off and changes what a
  running game sees (see Dialogs). The switch reads the pad's calibration feature report, 0x05 on
  both pads over Bluetooth, which motion needs anyway and which published WebHID tools switch a
  DualSense with, though neither Linux's driver nor SDL shows that report alone doing so; then it
  waits a second for the full report. Should none come, it goes on as SDL does, a second for
  each: it reads a DualSense's firmware report (0x20) or a DualShock 4's USB calibration report
  (0x02), each of which SDL notes switches the pad over Bluetooth, and last writes an output
  report that sets nothing, which is how SDL switches either. Never the pairing report (a
  DualSense's 0x09, a DualShock 4's 0x12), which holds the pad's Bluetooth address. The switch
  answers whether the full report came, and after which report, so the Controller tab can say
  when it did not take, and the test details which report did it, for the hardware check. It is
  never automatic, even for a pad switched on an earlier visit, and a write that would switch a
  pad gets the same warning (see Pad tools). A pad already in its full report, whatever switched
  it, has its calibration read as that report comes, which then switches nothing. Chrome's
  Gamepad API may stop following a DualSense once it sends 0x31, or a DualShock 4 once it sends
  0x11, since Chrome has no parser for those reports on Windows; the hardware check finds out,
  and the comparison view says whether it keeps following (see Comparison view).
- **How it fits the contract.** A third source kind, `webhid`, with ids `webhid:<n>`, runs beside
  the Gamepad API source: the page runs several sources at once, each with its own status.
  - **Capabilities:** `buttonChanges: complete`, and a report rate of kind `reports`, counted from
    every input report and sent once a second. Touch, motion and battery are `read` where the
    pad's format carries them, `after_switch` in a Bluetooth Sony pad's reduced report, and `none`
    for a pad with no decoder of its own, and in a Switch Pro Controller's simple report, which its
    handshake failed to switch, so nothing is left to offer. The Gamepad API source says `none`
    for all three. What it can write, the rumble, the light bar, the player lights, the trigger
    effects, and a Switch Pro Controller's Home ring and the motor test's tones (`home` and
    `tones`), is `write` where the model's writes set it, `after_switch` in a Bluetooth Sony pad's
    reduced report, which the write switches, and `none` otherwise.
  - **Times:** a report's page time is its event's `timeStamp`, which is when the browser created
    the event on the thread that reads it, not when the pad sent the report; WebHID gives nothing
    earlier. Chrome rounds it to 100 µs, or to 5 µs once the page is cross-origin isolated. The
    count behind the rate is exact either way, since Chrome queues every report and drops none.
  - **Declared on its first report,** whose format sets the pad's controls and bus. A Bluetooth
    Sony pad's switch to its full report is a `changed` with the new controls, and a calibration
    read once the pad is declared makes its next report a `changed` too, its motion calibrated.
    Over USB the calibration is read before the first report, so the pad is declared calibrated.
    A Switch Pro Controller is declared on its first report after its handshake ends, its sticks
    and motion calibrated by what the handshake read. A generic pad's bus is `unknown`, since a
    descriptor that declares no model's reports says nothing of it.
  - **Gone when it goes silent.** A Bluetooth Sony pad turned off sends nothing more, but Windows
    keeps its device, so Chrome sends no `disconnect` and the engine's read never fails: the pad
    would stay, holding the PS button held to turn it off. Each report format says whether a pad
    sends it all the time, even at rest, and a pad in such a format is taken as disconnected after a
    second without a report, in WebHID and in the engine alike, which releases what it held; its
    device stays open, and its next report declares it anew, under a new id, which WebHID's
    disconnect names. Every report of the DualSense is one. Of the DualShock 4's, only the full
    Bluetooth report is, which Sony's own sends all the time, as SDL's PS4 driver and DS4Windows
    count on to notice one turned off: pads presenting its ids may send the reduced report only on a
    change, as SDL says 8BitDo's Zero 2 does, so a pad silent in it stays, and over USB unplugging a
    pad disconnects it. A DualShock 4 turned off in its reduced report therefore stays until
    padbench opens it afresh: in WebHID on a reload, in the app once it starts again. Nor is the
    Switch Pro Controller's full report one, which copies may send only on a change, as GP2040-CE
    does. The Gamepad API cannot do the same (see Known limits). A pad may also only have paused: a
    DualSense in Chrome on a Mac can send nothing for a second or more and go on, with no
    `disconnect`. So the page keeps a WebHID reading gone silent on the screen for two seconds more,
    what it held let go, and where the pad's next report comes within them, its new reading takes
    the old one's place, unannounced: in its tab, under its number and in its link, and chosen where
    the old one was, so the stage stays on the pad and its cards stay open (see Pad tools). What
    padbench set on the pad follows the new reading, and the trigger effects, which WebHID set off
    as the pad went, are set again, where the pad takes them with no warning first, and dropped
    otherwise. Where no report comes in time, the reading goes then. A `disconnect` from the
    browser, as when the pad is unplugged, takes the reading at once, and so does the engine's
    disconnect, which names no next id.
  - **Batches** go at once on a button change, otherwise when a batch spans 16 ms, checked on each
    report, with a timer for a pad that stops reporting. Every row is kept: nothing crosses a pipe,
    so nothing needs thinning.
  - **Raw reports** ride in the batches, every one, as `reports`: the raw report view shows the
    latest of each report id, and the guided capture keeps them all.
  - **Touch, motion and battery** ride in the batches as rows of their own, declared on the device
    like its axes, in the same form as the engine's (see Engine messages), every row kept. The Raw
    tab shows their latest values, so they can be checked on hardware.
- **Read in a dedicated worker.** Chromium exposes `navigator.hid` to dedicated workers, and a
  worker's `getDevices()` returns the devices the page approved. An event's `timeStamp` is taken
  when its thread handles it, so a worker keeps the times honest while the page is busy drawing. The
  page keeps only what must be on the page: `requestDevice()` on a click, WebHID's, and WebUSB's for
  a Switch 2 Pro Controller's setup, after which it tells the worker to look again; the worker runs
  that setup through its own WebUSB. Chrome keeps a device forgotten in the context that forgot it,
  and clears that only for the page's own objects, when its picker returns the device; so when the
  picker returns a model the worker forgot through Forget, the page starts a new worker instead,
  which reads every approved pad afresh, under new ids, while the source stays live. The worker
  converts its times to page time through the two time origins. A browser whose workers lack
  `navigator.hid` reads on the page instead, with the same code. The end-to-end tests cover both:
  most fake WebHID in the page and take workers away, one runs Chromium's own WebHID in the built
  site's worker, and one gives the real worker a fake WebHID with a pad in it.
- **One pad, two sources.** Once approved, a pad is read through both the Gamepad API and WebHID,
  whichever its segments show, so switching is instant and the Raw tab compares both readings of a
  linked pad (see Comparison view). The fighting-game test reads only the one its dialog was opened
  for (see The fighting-game test).
- **Shared decoders:** `shared/fixtures/hid/<vid-pid>-<bus>/` holds reports captured from real
  pads, each labelled with the control held while it was captured. The guided capture, at the end
  of the raw report view in the pad's Raw tab, records them for any pad WebHID reads, decoded or
  not: the pad at rest first, then every control a gamepad has and the buttons its model adds, those
  its record lists among them, so a capture names them on a pad that only numbers them, one at a
  time. The person holds what each step asks, with both hands on the pad: the capture notices
  the hold, records a second of it, keeping four reports of each report id from its second half,
  once the control has settled (the hold is noticed as a stick or trigger passes a quarter of its
  travel, still on its way to the end), and moves on once the pad is let go. The labels come from
  the person holding the pad, never from the decoder under test: the capture notices only that a
  report differs from the rest step in a bit that stayed still at rest, never which control it
  is. For a decoded pad, generic ones included, it watches only the bits its decoder reads
  controls from, so the motion sensors, counters and clocks that move whenever the pad is handled
  start nothing, and a stick or trigger counts only once it has moved a quarter of its travel,
  which no drifting stick does. A pad padbench decodes nothing of, such as a Nintendo pad with no
  decoder of its own, is watched where its descriptor declares controls, read as the generic
  decoder would read them, and in every bit only of a report that declares none, such as the
  vendor-defined 0x05 of the Switch 2's GameCube controller. Watched in every bit, a stick that
  comes to rest a few counts from where it rested at the start can flip bits that stayed still
  then, across a byte's boundary, and the pad at rest would read as held. "Record now" takes a
  second by hand, for a pad or a control it does not notice, and turns down one that did not
  change from rest. It saves a file on the
  device, which nothing sends; a person attaches it to an issue. The file keeps what the
  descriptor declares, each report's items among it, so a generic pad's capture is decoded as the
  pad was read; and the bus, which a generic pad's descriptor does not give, from the pad's
  record where recognition finds one. Vitest, and later the C# tests, decode every report and
  must give its labels, by the rules in `shared/fixtures/hid/README.md`, so the WebHID decoder and
  the engine's cannot drift apart. A generic pad's numbered controls are checked through the map
  that names them (see Model matching), its record's, its ids', or failing both
  SDL_GameControllerDB's, so the captures check the maps too; a capture of a pad with none waits,
  with only its folder checked, until its record gets the map the capture gives. A capture is made
  with the pad as it comes: a setting that swaps its buttons, such as a Nintendo layout, makes it
  report another pad's, which no map should be checked against.

### Nintendo's handshake

A Switch Pro Controller sends its full report only once a host has shaken hands with it, as a
Switch, SDL, Steam and Chrome's Gamepad API do. Over USB it sends nothing at all until then, and
over Bluetooth only its simple report. So WebHID and the engine shake hands with it as they open
it, with the same requests in the same order, and afterwards write to it through the same step
machine, which paces what Nintendo's stage asks of it. Both are checked against
`shared/fixtures/hid/switch-pro-handshake.json`, in each of whose cases a pad is played as the
sources describe a genuine one or as the copies behave, and padbench must write it the reports the
case gives, byte for byte, and against `switch-pro-output.json`, the writes that follow. Unlike a
Sony pad's switch, the handshake asks no warning first: over USB nothing reads the pad without it,
and Chrome runs a handshake of its own on any Switch Pro Controller its Gamepad API reads (below),
which leaves the pad in the same full report. So the engine, which sends nothing else to a pad
nobody asked it to write to, sends this. From Linux's hid-nintendo, SDL's Switch driver, Chromium's
`nintendo_controller.cc` and dekuNukem's Nintendo_Switch_Reverse_Engineering notes:

- **What it writes.** Over USB, first the commands of report 0x80, each answered in report 0x81 with
  its own number: the handshake (0x02), 3 Mbit/s (0x03), the handshake again, which the speed change
  allows, and no timeout (0x04), which keeps the pad from going back to Bluetooth and is not
  answered. Linux and SDL send them in this order. Then, on both buses, subcommands in output report
  0x01: a count of the reports from 0 to 15, the rumble's eight bytes at rest, the subcommand and
  its arguments, each answered in input report 0x21. First four reads of the pad's memory (0x10),
  which change nothing: the sticks' factory calibration at 0x603D (18 bytes) and the user's own at
  0x8010 (22), then the motion sensors' factory calibration at 0x6020 (24) and the user's own at
  0x8026 (26). Then motion on (0x40 0x01), and the full report (0x03 0x30). Then what only
  Nintendo's stage and the Controller tab need, after the full report, so that a copy ignoring two
  of them in a row, which ends the handshake, still sends it: vibration on (0x48 0x01), without
  which, a source says of Joy-Cons over Bluetooth, the pad ignores rumble, and which Chrome, SDL and
  Linux all send; two more reads, its colours at 0x6050 (12) and whether it stores them, at 0x601B
  (1); and last a read of its player lights (0x31), which changes nothing on a genuine pad (but see
  The player lights, below, for GP2040-CE). No rumble, player lights or Home light until the player
  asks for them (see The stage). Each report is written at the length the descriptor declares for
  it, 63 bytes after the id over USB and 48 over Bluetooth, zeros after.
- **What it reads.** A stick's calibration is three pairs of 12-bit values: the left stick's reach
  above its centre, its centre and its reach below, and the right's centre, reach below and reach
  above. The user's own is used where its first two bytes, B2 A1, say it is there, otherwise the
  factory's, each stick on its own, as Linux and SDL choose. One whose centre reads 0xFFF, blank
  memory, as SDL takes it, or whose ends do not fall either side of the centre within 12 bits, as
  Linux takes it, is not used, and the stick is declared as SDL treats one without: its centre at
  2048 and 1433 either way, assumed, so what it measures is an estimate (see The cards). The
  sticks are declared with what it gives: each axis's centre, and its
  ends at its reach either side. The motion calibration is each sensor's origin and coefficient,
  axis by axis in the sensors' own axes, the user's used where B2 A1 says, otherwise the factory's,
  as Linux chooses. It is applied as SDL applies it: the accelerometer scaled by 4 g over each
  axis's coefficient less its origin, and the gyroscope by 936 degrees a second over the same, its
  origin left in, as a Sony pad's bias is, so its drift at rest still shows; in the nominal units,
  and taken as wrong as a Sony pad's calibration is (see Engine messages). Its colours are its
  body's, its buttons', and its left and right grips', 24 bits each, which the Controller tab shows
  (see Details panel), since a genuine pad stores them and a copy may not: its body's and buttons'
  where 0x601B reads 1 or 2, its grips' too where it reads 2, as GP2040-CE stores; dekuNukem's notes
  give 1, and that 2 adds the grips, which firmware 5.0 brought, is for the hardware check to
  confirm on a genuine pad. Its player lights are the reply's first byte, as dekuNukem's notes give
  it: the lit ones in its low four bits, from player 1, and the flashing ones in its high four. A
  pad that does not answer has them unread.
- **Which reply is whose.** A reply answers a request only by what both a genuine pad and a copy
  keep: report 0x81 with the command's number, for a USB command; report 0x21 naming the
  request's subcommand, for a setting, whether its ACK byte takes it or refuses it; for a read of
  its memory, its ACK byte's top bit set and the address asked for; and for the player lights, its
  ACK byte's top bit set. Never the length, which copies change:
  GameSir's T3s answers a read of 18 bytes at 0x603D saying 25 (SDL issue 16434), which SDL,
  comparing all five bytes, refuses, and the pad does not open. The data is read from the reply's
  own place, for as many bytes as were asked.
- **How long it waits.** Before it writes anything, it watches the pad's reports for a tenth of a
  second. A reply it did not ask for means another program is shaking hands with the pad, as
  Chrome's Gamepad API does once a page reads gamepads, so it waits until three tenths of a second
  pass with none, at most three seconds from opening. A pad already sending its full report by
  then, whoever switched it, gets the rest without the USB commands and 0x03, which another
  handshake has sent. Each request waits a tenth of a second for its reply, as SDL's do, and is
  written up to three times; 0x80 0x04 is not answered, so nothing waits for it. A read not answered
  leaves its defaults, and a setting not taken shows in what the pad sends. Once two requests in a
  row go unanswered, the pad is not listening, and the handshake ends there. A pad that answers it
  takes a few tenths of a second.
- **What shows meanwhile.** The WebHID reading is declared on the pad's first report after the
  handshake ends, in whatever the pad sends then: its full report where this handshake or another
  took, and over Bluetooth its simple report where none did. Until then the pad shows through the
  Gamepad API where the browser lists it, as while a Sony pad's calibration is read over USB, and a
  pad added through "+" alone waits unseen. One that sent nothing through the whole handshake, as
  a USB pad that answered none of it, is declared with no controls as it ends, as a controller
  padbench cannot decode is, and its first report later declares it anew; one that answered but
  reports only on a change, as GP2040-CE, is declared on its first change. The engine, which opens
  only the pads it decodes, declares the pad on its first report after its handshake, and logs
  one that sent nothing through it.
- **Motion kept on.** Chrome's handshake turns the pad's motion off (0x40 0x00), since its Gamepad
  API reads none, and runs again whenever one of its steps times out. So once the full report's
  motion has run, three samples reading zero on every axis turn it on again (0x40 0x01), at most
  every three seconds, as SDL does. A pad whose motion never ran, as GP2040-CE's, which fills it
  with zeros, is left alone.
- **What it writes after.** Once the handshake has ended, the same step machine writes what the
  player asks for on Nintendo's stage (see The stage), so WebHID and the engine pace it alike:
  - **Rumble,** in report 0x10: the count, shared with the subcommands, then four bytes for the
    left actuator and four for the right (below). It is written again every 50 ms while it lasts,
    as SDL writes it, whose notes say the motors need it to keep running, and the rest bytes are
    written twice to stop it, 50 ms apart.
  - **The player lights** (0x30), in report 0x01, lit in the low four bits and flashing in the high
    four, followed by a read of them (0x31), so what the light card and the drawing show is what
    the pad reports, not what padbench asked for. A reply that names 0x30, another program setting
    them, as Chrome's handshake does, has them read again too. The read carries the player lights
    padbench last wrote, or 0 before it wrote any: a genuine pad's read takes nothing, but the
    GP2040-CE board in its Switch Pro mode takes a read's byte as its player lights and answers with
    it (its firmware's GET_PLAYER_LIGHTS), so there it keeps what padbench set, where a read with
    nothing would put them out. A read padbench did not cause, as the handshake ends or after
    another program set them, puts that board's lights as padbench last left them, or out. **The
    Home ring** (0x38) takes SDL's four bytes, one cycle held at a brightness from 0 to 15. It has
    no read, so it shows as padbench last left it, and as unknown before padbench has set it, since
    another program may have: Chrome's handshake never touches it, and SDL lights it by default.
  - **Spaced:** no write goes sooner than 30 ms after the one before, as SDL spaces its rumble
    and Linux every report, 25 ms apart or more; one asked for meanwhile waits, a newer one of its
    kind in its place.
  - **The rumble going on** rides in every subcommand report, as SDL and Linux carry theirs, rather
    than the rest bytes, so a light set mid-rumble does not stop it.
- **HD rumble.** Each actuator plays a low band, 41 to 626 Hz, and a high band, 82 to 1253 Hz, each
  at its own amplitude, in four bytes that the tables in dekuNukem's notes encode, as Linux's
  hid-nintendo encodes them: a frequency takes the table's first at or above it, and an amplitude,
  in thousandths of the safe most, the first at or above it, never past the codes 0xC8 and 0x72,
  beyond which dekuNukem warns the actuators can be harmed. Vibrate's two motors play as Linux plays
  them: the strong on the left actuator and the weak on the right, each on both bands, at 160 and
  320 Hz, at its magnitude's share of the safe most. The motor test plays a tone of one frequency on
  an actuator: on the low band below 320 Hz, and on the high band from 320 Hz, the other band at
  rest. At rest is 160 and 320 Hz at nothing.
- **Shared with Chrome.** Chrome's Gamepad API, from the moment a page first reads gamepads, opens
  every Switch Pro Controller connected then or plugged in after, holds it open, shared, until the
  browser exits, and shakes hands with it: over USB, 0x80's 0x01, 0x02, 0x03, 0x02 and 0x04 with
  subcommand 0x33; then the first player light (0x30 0x01), motion off, the sensors' ranges (0x41),
  reads at 0x6020 (24 bytes), 0x6080 (6), 0x603D (18) and 0x6086 (18), vibration on, and the full
  report. Each step waits up to three seconds and is tried three times, after which the whole
  handshake starts again, for good. It takes a reply by its subcommand, and a read by its address
  and length. So padbench reads at Chrome's addresses with Chrome's lengths, and a reply either
  takes holds what both asked for; Chrome refuses the replies to padbench's other reads; padbench
  matches by address, so Chrome's replies never fill its calibration; and it sets nothing Chrome's
  reading depends on, since the full report it sets is Chrome's own, and the motion it turns on
  Chrome does not read. Its subcommands carry the rumble padbench plays, at rest where it plays
  none, which stops a rumble Chrome plays at that moment: the handshake's once per pad, motion kept
  on at most every three seconds, and those the player asks for on Nintendo's stage. Chrome writes
  rumble alone after its handshake, in report 0x10, which no reply answers, and sets the first
  player light, so where Chrome reads the pad its player lights read so.
  In the app, WebView2's Gamepad API does the same wherever the page reads gamepads. The hardware
  check sees, in the Raw tab's comparison, whether both readings keep going through padbench's
  handshake, and whether Chrome's own ends on a copy or starts again every three seconds, as on one
  that never answers 0x33 or 0x41.
- **Copies** answer in their own ways. GP2040-CE answers 0x80 0x04 with a short 0x30, serves only
  its own memory, reading 0xFF elsewhere, fills its motion with zeros, and sends its full report
  only on a change; 8BitDo's pads leave 0x80 0x03 unanswered, as SDL notes. What the copies at hand
  do is the hardware check's to find (see milestone 6).

### The Switch 2 Pro Controller

WebHID and the app's engine each set it up, decode its reports, its battery and motion among them,
and rumble it (below); its lights and its stage come in milestone 9. On a PC it works over USB only:
over Bluetooth it uses Bluetooth LE, which Windows does not read as a pad, and SDL leaves Bluetooth
out. From SDL's `SDL_hidapi_switch2.c` (added in SDL's pull request 13327), ndeadly's
switch2_controller_research, Chromium's WebHID and WebUSB code, and projects that drive the pad from
Windows and from Chrome:

- **What it is over USB,** at `057e:2069`: USB 2.0 with no BOS descriptor, and so no Microsoft OS
  2.0 descriptors; interface 0, HID, with interrupt endpoints 0x81 and 0x01; interface 1, a vendor
  class (0xFF), with bulk endpoints 0x02 and 0x82, each of 64 bytes; and audio interfaces after
  them. It names itself "Switch 2 Pro Controller", though WebHID on Windows names it "If_Hid", its
  HID interface's own string; its record finds it by its ids.
- **It sends nothing until it is set up,** through interface 1's bulk endpoints, in requests of
  their own, not HID reports, each answered on 0x82. A request is an 8-byte header, then its data:
  the command, 0x91, 0x00 for USB, the subcommand, a 0, the data's length and two 0s; its reply
  has the same header with 0x01 in place of 0x91 (ndeadly's notes). SDL first reads its memory, 64
  bytes at an address, each reply giving the address at 12 to 15 and the bytes from 16: its serial
  number (0x13000), the motion sensors' biases (0x13040, 0x13100), each stick's factory calibration
  (the left's at 0x130A8, the right's at 0x130E8, in the blocks at 0x13080 and 0x130C0), and the
  user's own (0x1FC040 and 0x1FC080, behind B2 A1; ndeadly's notes put the right stick's at
  0x1FC060, inside the first block, which a pad calibrated on a Switch 2 settles). Then it sets the
  features it wants (buttons, sticks, motion and rumble), the charging grip's buttons, input report
  0x05, and last a command that starts the reports, given a host's Bluetooth address, which can be
  any (ff ff ff ff ff ff, so nothing pairs).
- **Its reports** come every 4 ms. Report 0x09, which it sends where nothing chose another, its
  descriptor describes: 21 buttons and 12-bit sticks, with its motion in a packed form nobody has
  decoded, and before them its power, whose bits 2 to 5 give the battery's level from 0 to 9
  (ndeadly's notes), though a pad on a cable read neither its power nor its charging in the bits
  the notes give them. Report 0x05, which SDL chooses, is 63 vendor-defined bytes: a counter, four
  button bytes with GL, GR and the C button among them, the 12-bit sticks, the battery in
  millivolts and its charging, and from 0x2A its motion: a clock, the temperature, then the
  accelerometer's x, y and z and the gyroscope's, each 16 bits signed, at 8 g and 2000 degrees a
  second full scale. ZL and ZR are buttons, as on the Switch Pro Controller. A genuine pad
  padbench captured, in `shared/fixtures/hid/057e-2069-usb/`, sent 0x09 every 4 ms, each control
  where ndeadly's notes put it.
- **Its decoder,** WebHID's (`switch2pro.ts`), reads both reports, with the same controls: the
  face buttons, the d-pad, L and R, ZL and ZR as triggers of one bit, − and +, Home and Capture
  (`misc1`), the stick clicks, GR and GL as the right and left paddles, C (`misc2`), and each
  stick's two 12-bit values, up growing. 0x09 is checked against the capture, and 0x05 against
  reports built from SDL's reading of it until one is captured. Each stick is declared with the
  calibration the setup reads from its memory, and failing one with a Switch Pro Controller's
  default, 615 to 3481 round 2048, assumed, so what the sticks measure reads as estimates: SDL's
  own, the whole 12 bits, takes a full push of the pad captured, some 1500 to 1700 from rest, three
  quarters of the way. Its battery is 0x09's power
  byte, read as ndeadly's notes give it, the level from 0 to 9 in bits 2 to 5 and charging in bit
  1, and full where it is not charging: every pad read here is on a cable, though bit 0, a cable's
  power in the notes, was clear on the pad captured on one. 0x05's battery is left unread: over
  USB the pad is always on its charge, which lifts its voltage, so no level follows from it. Its
  motion is 0x05's, turned into the DualSense's axes as SDL turns them, x the sensors' x, y their
  z and z their −y, and timed by its reports rather than by its clock, which counts microseconds
  on most pads but not on all. The gyroscope's biases, which the setup reads at 0x13040 and SDL
  takes off, stay in, as every pad's do, so its drift at rest still shows in the Motion card (see
  Engine messages). 0x09's motion stays undecoded, so a pad sending 0x09 shows its battery and no
  motion, and one sending 0x05 its motion and no battery.
- **Rumble** goes in HID output report 0x02 on interface 0, which the features the setup turns on
  include: each actuator's 16 bytes, the left's at 0 and the right's at 0x10 after the id (ndeadly's
  notes), each a header, 0x50 and a count of the reports from 0 to 15, then its two bands' five
  bytes as SDL's `EncodeHDRumble` packs them, a frequency of ten bits and the top ten bits of a
  16-bit amplitude for each. SDL plays the high band at 0x187 and the low at 0x112, in units of its
  own, writes the report again every 12 ms while it plays, and holds the amplitude under 29000 of
  65535, since full strength can harm the actuators. The pad's link (`switch2pro-link.ts`, and the
  engine's `Switch2ProLink.cs`) plays Vibrate so: the strong motor on the left actuator and the weak
  on the right, as on every pad padbench rumbles, each with both bands at the motor's share of
  29000; no write sooner than 12 ms after the one before, and its rest twice to stop it, as the
  Switch Pro Controller's link stops its own. The setup stands in for a handshake, so the link
  writes only what is asked of it. Both are checked against
  `shared/fixtures/hid/switch2-output.json`, written from SDL's source. A genuine pad plays it so in
  Chrome on Windows and on a Mac, and in the app. On Nintendo's stage, Vibrate opens the motor test,
  which plays the actuators by their strength alone and says so: its tones wait for SDL's units to
  be tied to hertz.
- **What the browser can reach.** WebHID alone opens interface 0, but the pad sends nothing until it
  is set up, and the setup is no HID report. Chrome's Gamepad API has no code for the pad, so gives
  it no vibration actuator, and lists it only once something has set it up, as a pad with no
  standard mapping in report 0x09, its 21 buttons and four axes numbered as the descriptor gives
  them, which its record's `hid` map names on Windows and macOS (see Model matching). Firefox lists
  it too once something has set it up, its `hid` map naming it on Windows and its `firefox-mac` one
  on the Mac, where Firefox numbers the sticks' axes 0 to 3; but Firefox has no WebUSB to set it up,
  so Chrome, Edge or another program sets it up first. Both browsers scale each stick over its whole
  12 bits, of which a full push reaches only 70 to 90% from the middle, so both maps give the sticks
  the Switch Pro Controller's default range, 0.15 to 0.85 of each axis, which the decoder takes
  failing a calibration, and a genuine pad so named in Firefox on a Mac reads past 100% at a full
  push; only WebHID reads the pad's own calibration, so through the Gamepad API the sticks'
  figures are estimates, marked so in the Sticks card, a stick's drift mostly how far it rests from
  the middle of its axis. Safari has no WebUSB either, and on a Mac it did not
  list the pad, nor does joypad.ai reach it there, so padbench leaves it unread in Safari: WebKit
  leaves a HID pad to Apple's Game Controller framework where the framework says it handles it, and
  reads it itself otherwise. WebUSB can claim interface 1: Chrome protects HID, audio and a few
  other classes from it, not a vendor class, and neither Chrome's WebUSB nor its WebHID blocklist
  names the pad. On Windows, Chrome claims an interface of a composite device only through WinUSB,
  and Windows most likely binds WinUSB to interface 1 by itself, by the pad's Microsoft OS 1.0
  descriptors: three unrelated projects find it under one interface GUID, which a driver installed
  by hand would make different on each machine, and one shows WinUSB on interface 1 beside Windows'
  HID driver on interface 0; one project still has users install WinUSB with Zadig. On the Mac,
  others have claimed it from Chrome and set the pad up; on Linux, WebUSB needs a udev rule, and a
  kernel driver claiming interface 1 would stop it. With both, WebUSB sets the pad up and WebHID
  reads interface 0 and writes its rumble: on Windows they open separate devices, and both hold the
  pad at once: a genuine pad is set up, read and rumbled in Chrome on Windows and on a Mac. So in
  Chrome the pad needs two approvals, each from a click of its own: WebHID's, through "+", since the
  Gamepad API does not list the pad before it is set up, then WebUSB's, through Set it up on its
  stage.
- **The setup through WebUSB.** WebHID's reader sets the pad up, in its worker, which has WebUSB
  from Chrome 70, or on the page where it reads there. As it opens a pad of the model, it watches it
  for a tenth of a second: one that reports is set up already, by an earlier visit or another
  program, and gets the setup's reads alone, which set nothing and find its sticks' calibration, its
  next report declaring it again with it; only while it is the one pad of the model the reader has
  open and WebUSB has approved one, so the two are the same pad, since WebHID gives nothing to tell
  which of two pads through WebUSB a pad is. Failing that, its sticks take the default, assumed,
  their figures estimates, and its lights cannot be set: where WebUSB has approved no pad of the
  model, the Sticks card's note and the light card each offer its approval, Allow through WebUSB,
  which opens WebUSB's picker for the model from the click, after which the reads run. Reads that
  fail at a call are written once more a second later before the failure shows, since what held the
  pad may have let it go by then, as another tab setting its lights does, or the pad coming back as
  the computer wakes; where they fail again, as while another program holds interface 1, both cards
  say so, with Try again, which writes them again with no picker. One that stays silent is set up
  through the first pad of the model WebUSB has approved that the reader has not set up or tried
  since it started, one setup at a time: opened, given its configuration where it has none,
  interface 1 claimed and its bulk endpoints found. Then SDL's seven reads and its ten commands, in
  SDL's order and with SDL's bytes, each written once and given a tenth of a second for its reply,
  as SDL gives it, and a read's reply part of which has come by then another tenth for the rest, as
  when the page was held up between its two transfers; the setup goes on whether or not one comes,
  as SDL's does, and a transfer that fails ends it. A reply answers a request by its command at 0,
  0x01 at 1 and its subcommand at 3, and a read's by the address at 12 too, its 80 bytes taken 64 at
  a time, as the endpoint gives them. Last, the pad is closed, which releases interface 1, so Steam
  or the app can reach it, and the setup stays with the pad until it is unplugged. The pad's first
  report through WebHID, while the setup runs or within a second of its last request, says the setup
  took, and after which request; none says it did not. The reads give each stick's calibration: the
  factory's, nine bytes 0x28 into each stick's block, or the user's own behind its magic, B2 A1, the
  left's at 0x1FC040 and the right's at 0x1FC060, where ndeadly's notes put it, or failing one there
  at 0x1FC080, where SDL reads it; each taken where its centre is not blank and its ends fall either
  side of it within 12 bits, as a Switch Pro Controller's are. The pad that reports is declared with
  it from its first report, which comes after the reads. The setup is a step machine the reader
  drives, as the Switch Pro Controller's link is, so the engine's takes the same steps, both checked
  against `shared/fixtures/hid/switch2-setup.json`, whose pads hold calibrations too. Its code loads
  as the reader opens the first pad of the model (see Performance).
- **What shows meanwhile.** WebHID declares the pad as it opens it, with no controls, and with
  its controls by its first report. Until it reports, its stage says in place of its
  drawing that it sends nothing until it is set up through WebUSB, with Set it up, which opens
  WebUSB's picker for the model from the click and sets the pad up as soon as the picker approves
  it; WebUSB keeps the approval, so on later visits the pad is set up by itself. While the setup
  runs, the stage says so; where it failed, that padbench could not reach the pad through WebUSB,
  which on Windows needs the WinUSB driver on interface 1 and fails while another program, such as
  Steam, holds it, or that the pad stopped answering; and where no report followed, that it was set
  up and still sends nothing; each with Try again, which sets up again the pads WebUSB has
  approved, with no picker. Where the browser has no WebUSB, or forbids it in the page, the stage
  says the pad cannot be set up there. With two of the model waiting, the setup under way shows on
  both, and its outcome stays with the one that reports, the other waiting for another approved
  pad. Once the pad reports, its stage draws it as itself (below), and it is read as any decoded
  pad is. Copy details and Feedback carry how the setup went, for the checks below: none needed,
  waiting for approval, under way, which call failed with the browser's own error, or how many
  requests the pad answered, which it did not, and after which request its reports came, or that
  none came.
- **What the app can reach.** Through `hid.dll` alone, nothing, unless something set the pad up
  since it was plugged in. Through `winusb.dll` on interface 1 as well, everything SDL does: the
  setup and the memory reads over bulk, its reports through `hid.dll`, and rumble through report
  0x02, with no libusb. WinUSB lets one program hold an interface at a time, so Steam, Chrome's
  WebUSB or the app holding it keeps out the others.
- **The setup through WinUSB.** The engine's HID reader opens the pad as any it decodes, and one
  that sends nothing for a tenth of a second is set up through `winusb.dll`, with no approval to
  wait for: its interface 1 found as Chrome finds it, the device node `USB\VID_057E&PID_2069&MI_01`
  in the container the pad's HID interface is in, the interface GUIDs Windows keeps in that node's
  Device Parameters once WinUSB is bound, and the device path SetupAPI gives the node under one of
  them, looked for again at every scan for ten seconds, since a pad plugged in for the first time
  may get its WinUSB driver after its HID one. The same step machine as WebHID's
  (`Switch2Setup.cs` beside `switch2-setup.ts`), checked against the same played pads, takes it
  through SDL's requests on a thread of its own, each read of a reply waiting 10 ms at a time;
  interface 1 is let go once every request is answered or given up on, and the pad is declared from
  its first report with the sticks' calibration its reads gave. A pad that reports was set up
  already, by another program, and gets the reads alone, through the second interface its own
  container holds, which find its sticks' calibration, its next report declaring it again under a
  new id, and which, failing at a call, are written once more a second later, as WebHID's are;
  where no WinUSB is bound, its sticks stay at the default, assumed. The log says how the setup
  went, in the words Copy details uses, or that no WinUSB is bound to interface 1, or that another
  program holds it. The engine's decoder (`Switch2Pro.cs`) reads both reports as WebHID's does, its
  battery and motion among them, checked against the same capture.
- **Report 0x05** is the one padbench sets the pad to, for its motion, which 0x09 packs in a form
  nobody has decoded. It changes what other programs reading interface 0 see, as SDL and Steam do,
  until the pad is unplugged.
- **To check first,** with the pad: whether Windows binds WinUSB to interface 1 on a clean PC, its
  interface GUID, and the Microsoft OS descriptors behind it; whether any report comes before the
  setup, with Steam closed; whether the memory reads are answered before the command that starts the
  reports, and the fewest commands that start them; whether the pad padbench sets up sends 0x05, as
  SDL's does, since the pad captured sent 0x09, and how often; whether the setup outlasts a reload
  of the page and a restart of the app, and goes when the pad is unplugged; whether Steam running
  keeps WebUSB or WebHID out; whether Firefox on Windows names it by its `hid` map; what Chrome's
  Gamepad API shows of the pad in 0x05; whether 0x09's power byte gives a cable's power and charging
  where ndeadly's notes put them, and its level as the pad charges; whether 0x05's clock counts
  microseconds on the pad, which decides its gyroscope's full scale, SDL taking some 2290 degrees a
  second where it does not; what, now and then in Chrome on a Mac, leaves a pad unplugged and
  plugged in again with its lights and its sticks' calibration out of reach until the browser
  restarts, Try again not mending it, and whether a reload of the page does; and, on a pad
  calibrated on a Switch 2, where the user's calibration of the right stick is. What the setup says
  in Copy details answers most of them in Chrome.
- **Its lights** are four player lights, set by a command of the setup's own, 0x09 0x07, on
  interface 1's bulk endpoints, its first data byte a bit for each light from the left: a pattern of
  the four, which SDL sends (ndeadly's notes give 0x09's others: a player's light alone, all on or
  all off, or a flash). It has no light bar, and no command is known for any other light. Nothing
  reads them back: 0x09 only sets, and SDL keeps what it set. Nintendo's stage's light card sets
  them as it sets a Switch Pro Controller's, by that command alone, written as the setup writes its
  requests and through the same interface: through WebUSB in the browser, after any setup under way,
  the latest asked of each pad, and only for a pad the reader set up or read the memory of alone,
  since only then does it know which pad through WebUSB the pad is; and through WinUSB in the app,
  once its setup or its reads reached it there. Until then the source declares no player lights it
  can set, and the light card offers WebUSB's approval, or to try again, as the setup through WebUSB
  says, or else says PadBench can't set them here. They stay as padbench left them, as every light
  no pad reports does (see Light test).
- **It is drawn as itself,** as the Switch Pro Controller is, from the same component and table (see
  Controller drawings), by its record or its ids, through every source: C low in the middle, GL and
  GR as tabs below the grips, as back buttons are, each labelled as the pad prints it, and no player
  lights or Home ring, which a front view does not show or the pad lacks. **Its stage** is
  Nintendo's (see The stage), with its player lights and its rumble by strength.

### The Steam Controller

Valve's Steam Controller of 2026 is read through WebHID and the app's engine, which turn off the
mouse and keyboard it acts as and turn on its motion, decode its reports, its trackpads, motion
and battery among them, and rumble it (below). None is on hand, so it is built against reports
made from SDL's reading of it, and checked against a player's pad, which recorded itself through
its Puck in Chrome on Windows (see Recordings). The first Steam Controller, of 2015, which Valve
stopped making in 2019, is not read: nothing decodes or draws it, and its ids keep only the family
SDL's list gives them. From SDL's `SDL_hidapi_steam_triton.c` (SDL calls the controller Triton),
the mapping `SDL_gamepad.c` gives it, and the player's pad:

- **What it presents:** `28de:1302` over USB and `28de:1303` over Bluetooth LE; through its
  wireless dongle, the Puck, the dongle's own ids, `28de:1304` or `28de:1305` (SDL's Proteus and
  Nereid dongles), on which SDL reads a controller through each of interfaces 2 to 5. SDL finds it
  by these ids, not by a gamepad usage, and so do padbench's pickers and the engine, the pickers
  listing it by product, as they list every pad padbench decodes. Chrome on Windows reached the
  player's through WebHID at `28de:1304`, and its Gamepad API showed none of it, nor a virtual pad
  of Steam's, `28de:11ff`, which Steam, while it runs, may show programs in its place. What a
  browser reaches of it over USB and Bluetooth, and with Steam running, is for a test with one to
  find, as are the paths Windows gives the Puck's interfaces, which the engine takes their numbers
  from.
- **It acts as a mouse and keyboard, and keeps its motion to itself, until told otherwise,** as
  Valve's pads do with nothing driving them. SDL turns the mouse and keyboard off with a feature
  report that sets them, and sends it again every 3 seconds while it reads the pad, since the pad
  turns them back on by itself when nothing does; while a program reads the pad's sensors, the same
  report turns its motion on, to the accelerometer's and the gyroscope's raw readings. The player's
  pad, with its mouse and keyboard turned off alone, took its motion sensors' readings only now and
  then, for a fraction of a second at a time, the readings in its reports standing still between.
  So WebHID's reader and the engine write both settings as SDL does, for as long as they read it,
  and nothing more as they close it, so the pad goes back to being a mouse within seconds.
- **Its reports** come about every 4 ms, about 263 a second on the player's pad, though its
  descriptor asks for every millisecond (SDL's note), and carry the face buttons, the d-pad, L and
  R, View and Menu, the Steam button and the Quick Access button, the stick clicks, both triggers'
  travel, the four back buttons, L4, L5, R4 and R5, both trackpads, each its touch, its place and
  its click, the touch sensors in both sticks and both grips, the motion sensors at 2000 degrees a
  second and 2 g full scale, 1 g reading about 16400, and its orientation; and in a report of its
  own, every 3.5 seconds, its battery and whether it charges. The player's Puck declared one
  vendor-defined collection, whose input reports, `0x42` and `0x45` its state, `0x43` its battery,
  `0x79`, which SDL reads to know whether a pad is on its slot, and `0x44` and `0x7b`, which SDL
  reads neither of, are each 53 bytes, the battery's 14 followed by bytes of earlier reports. It
  sent `0x7b` every half second and `0x44` now and then. padbench reads the state and the battery,
  the state's first 45 bytes as SDL does, and passes the rest on raw.
- **Its controls** are named as SDL's mapping names them: the Quick Access button `misc1`, R4
  `right_paddle1`, L4 `left_paddle1`, R5 `right_paddle2`, L5 `left_paddle2`, the left trackpad's
  click `touchpad` and the right's `misc2`, each labelled as the pad prints it. SDL's header names
  the bits of View and Menu the other way round from how SDL reads them; the player's pad, its View
  and then its Menu pressed, set the bit SDL reads Back from and then the one it reads Start from,
  so padbench reads them as SDL does. The player's pad set every bit SDL names, its triggers ran
  from 0 to 32767 and its sticks from −32767 to 32767; which of its buttons sets which other bit,
  and which way its sticks run, is for Check every control with one to show.
- **Its touch sensors,** the tops of its sticks and its grips, which tell a thumb or a hand resting
  on them, are read as SDL reads them, as capsense, its own kind of input beside the buttons:
  `left_stick`, `right_stick`, `left_grip` and `right_grip`, in SDL's order, each touched or
  not, from the bits SDL reads them from, the player's pad setting each as it was held. No button
  reads them, so they count in no card that counts presses and Check every control asks for none
  of them. WebHID and the engine declare them as an extra of the pad's, as its battery is (see
  Engine messages), with every change, and the drawing lights each while it is touched: a stick's
  top, its dish, lit as a finger on a trackpad is, and a grip's shell tinted, from below its
  trackpad to its tip. The Raw tab names those touched, "Left stick · Right grip", or says none
  is, and Copy details says the source reads them. A tap, touched and let go within one batch,
  which no frame would see, shows on both for 150 ms, while the pad's state stays as it says.
- **Two touch surfaces:** its trackpads are declared together as two surfaces (see Engine
  messages), one contact each, the left's then the right's, 65536 by 65536 from the top left, as
  SDL places a finger. The pad numbers no fingers, so each contact's id is its own, 0 on the left
  and 1 on the right, and −1 while no finger is on it. Each of the player's trackpads read from
  about −32767 to 32767 on each axis, about its middle, as SDL takes them; which way each axis runs
  is for a finger drawn along their edges to show.
- **It is drawn as itself,** traced from Valve's front render of it at its published width (see
  Controller drawings): each trackpad showing the fingers on it and lighting as it clicks, as the
  DualSense's touchpad does, and the back buttons as tabs below the grips, as the Elite's paddles
  are. Its record names it Valve's Steam Controller, a pad with Xbox's labels.
- **No stage of its own:** Vibrate plays the vibration test through its rumble, through WebHID and
  the engine, by SDL's command, sent again every 40 ms while a motor plays, since the pad stops a
  motor it hears nothing about for about 50 ms.

### Light test

A controller hardly ever reports what its lights show: the computer or the controller's own
firmware sets them, and nothing reads them back. The one exception padbench knows is the Switch Pro
Controller's player lights, which it reports when asked (subcommand 0x31). The DualSense and the
DualShock 4 report neither their light bar nor their player lights: no input or feature report
carries them; Linux's hid-playstation and hid-sony, SDL's PS4 and PS5 drivers, DS4Windows and
dualsensectl keep only what they set; and the one read the DualSense's factory test channel names,
action 15 of its LED device through feature reports 0x80 and 0x81, has no documented answer and no
tool that uses it. So padbench claims a light's state only on the Switch Pro Controller. Elsewhere
it shows which lights a pad has, and offers an opt-in test that sets them while the user looks.

- **What a pad has:** the Controller tab lists, under Light, the lights padbench can set on the pad:
  a light bar and player lights on a DualSense, a light bar on a DualShock 4, player lights and a
  Home ring on a Switch Pro Controller, and player lights on a Switch 2 Pro Controller, where the
  source reading the pad sets them, as the engine's device line says in the app and the model's
  capabilities in WebHID, or "through WebHID", with Use WebHID, where the Gamepad API reads it (see
  Details panel). For XInput pads it shows the player number (1 to 4), which is the quarter an Xbox
  360 pad's ring lights.
- **What a Switch Pro Controller reports:** its four player lights, which are lit and which flash,
  read as its handshake ends and after every write to them (see Nintendo's handshake). The
  Controller tab says them in words, "1 lit", and the drawing shows them so, a flashing one blinking
  where the system allows motion. Over USB the pad shows a flashing light as lit, as dekuNukem's
  notes say; the read still says it flashes. Where the pad does not answer the read, the tab says it
  does not report them. Its Home ring has no read, and shows as padbench last left it, and as
  unknown before.
- **The test:** a Test at the end of each light's row, level with what sets it, never automatic. The
  RGB light steps through red, green, blue and white, a second each; a DualSense's player lights
  count up from one to five as a PS5 numbers its players, from the middle out: the middle light, the
  inner pair, the outer pair with the middle, both pairs, then all five; a Switch Pro Controller's
  count up from one to four as a Switch numbers its players, one light more each time, as SDL and
  Linux light them; and its Home ring lights fully for a second, then dimly for a second, then goes
  out. While it runs, its button reads Stop with the seconds left, and pressed again it stops.
  Either way the light then goes back to what padbench knows the pad showed before it: what the
  player had set, or a Switch Pro Controller's player lights as the pad reported them; where it
  knows nothing, the light stays as the test's last step left it, since putting it out would leave
  dark what may have been lit. The player watches the pad as it runs, which is the test: nothing
  asks afterwards whether they saw it, so nothing of it goes into the test details.
- **A colour of the player's own:** on the PlayStation stage (see The stage), the light card, which
  Light in the pad tools opens, also sets the RGB light to a colour the player picks, as the picker
  moves, the picker itself showing the colour set, and a DualSense's player lights in the three
  groups it lights together, each on or off: the middle light, the inner pair and the outer pair,
  each a button that draws its group among the five lights. Each is held until the player sets it
  again or puts it out, and stays as set when the player leaves, closing the card, choosing another
  pad, or hiding or closing the page, and when the pad goes, WebHID stops or the engine exits (see
  Put back afterwards).
- **A Switch Pro Controller's own, on Nintendo's stage:** the light card there sets each of its four
  player lights on or off, a button for each drawn among the four, and its Home ring Off, Dim or
  Bright (a brightness of 0, 8 or 15 of 15), none of them pressed until padbench has set it, each
  held as the light bar is, and put back as Put back afterwards says: its player lights as the pad
  reported them before padbench first set them, and its Home ring kept as padbench left it, since
  nothing says how it was.
- **A Switch 2 Pro Controller's, on Nintendo's stage:** the light card sets each of its four
  player lights on or off as on a Switch Pro Controller, through its setup's interface (see The
  Switch 2 Pro Controller), with no Home ring part, since its Home button has no light. The pad
  cannot report them, so none is pressed until padbench has set it, each held as the light bar is,
  and they stay as padbench left them, as a DualSense's do: their test puts back what padbench had
  set, or where it had set nothing, leaves them as the test left them.
- **A DualSense's player lights in mirrored pairs:** its output report has a bit for each of the
  five lights, from the left, and the first DualSense boards light each on its own. From the
  fourth hardware generation, which the pad's feature report 0x20 gives, a bit lights its mirror
  with it, the first light with the fifth and the second with the fourth, so the pad shows only
  patterns that read the same from either side (SpecialK's notes and the controllers wiki;
  MissionControl changed its player lights for it in 2022). padbench sets only those eight
  patterns, among them a PS5's player numbers, which every DualSense shows as written, so the
  drawing matches the pad without reading its generation.
- **The drawing shows what padbench set:** a DualSense's or a DualShock 4's light bar is drawn in
  the colour the test or the player last set, with a glow, and a DualSense's player lights in their
  pattern on the bezel under its touchpad: unlit while padbench has set nothing, since the pad never
  says what they show, and as padbench left them once it has, the card closed and the page hidden
  included, since that is what the pad then shows, for as long as the page knows it. A DualSense's
  player lights are too small there to read at a glance, so while their test counts, a lens over the
  touchpad shows them larger, in their three groups, as the player compares them with the pad's. A
  Switch Pro Controller's player lights are drawn as the pad reports them, and its Home ring as
  padbench last left it, or as unknown before; a Switch 2 Pro Controller's are not drawn, being on
  its top edge, out of a front view.
- **Pads that present as a DualShock 4, a DualSense or a Switch Pro Controller,** such as GameSir's
  Tarantula Pro in its PS4 mode and its G7 Pro 8K in its Switch mode, take the same writes, and
  whether their own lights follow them is up to their firmware. They are offered the test like the
  pad they present as, and the player sees whether the lights follow; a Switch copy's read says
  what it claims.
- **Where:** in the app through the engine's `light` command, and on the website only in WebHID;
  each writes the pad's output report, a Switch Pro Controller's subcommands, or a Switch 2 Pro
  Controller's command through its setup's interface, the same bytes (see Engine messages). Chrome's
  Gamepad API has no lights, so on a pad it reads, Light chooses WebHID, and the card opens once
  WebHID reads the pad (see Pad tools).
- **Put back afterwards:** as the player leaves, by closing the card, choosing another pad, or
  hiding or closing the page, and as the pad goes, WebHID stops or the engine exits, padbench puts
  back what the pad reported before padbench set it, and keeps everything else as it left it, as
  joypad.ai does, since putting out a light nothing reported would leave dark what may have been
  lit. A Switch Pro Controller's player lights go back to what the pad reported before padbench
  first set them; where it never reported them, as a copy that does not answer, they stay. Every
  other light stays as padbench last set it: a DualSense's and a DualShock 4's light bar and a
  DualSense's and a Switch 2 Pro Controller's player lights, which no report carries, and a Switch
  Pro Controller's Home ring, which it has no read for. Trigger effects are not lights: they go off,
  since an effect left behind makes the next game's triggers feel wrong (see Known limits). The
  engine puts back what it can as it exits, should the page not have, as when the page goes away
  mid-test. Coming back to the page or the pad sets nothing again until the player does; the pad
  shows what padbench left, and the drawing with it.
- **What each pad's report takes:** a DualSense's light bar is handed over before the first colour
  padbench sets, by a report of its own that fades out the colour the pad keeps after connecting
  over Bluetooth, as Linux does, and padbench's colour then lights it. Player lights set alone go
  with nothing before them, over USB and Bluetooth alike, as dualsense-ts sets them, so the light
  bar stays as it is: the hand-over would leave it dark, and so would the release of the pad's
  lights that SDL sends first over Bluetooth (0x08 in byte 1), which puts every light out
  (DS4Windows). A DualShock 4's report sets its motors and its light bar together once padbench has
  set both, since some pads presenting its ids cancel one set alone (Linux).
- **Bluetooth Sony pads** get the same warning as rumble, since writing to one switches it to its
  full mode until it is powered off.
- **Not offered:** Xbox pads, whose guide light Windows runs, and RGB rings on third-party pads in
  their own modes, which only the maker's firmware or app controls.

### Trigger test

A DualSense's L2 and R2 each have a motor that pushes back against the finger: a resistance, a
click, a buzz. The test sets an effect on a trigger while the player presses it, and shows the
effect against the trigger's live reading, so a trigger whose motor is weak, dead or out of place
shows it.

- **Sony's effects,** the ones Sony's own games use, by the names and bytes Nielk1's
  TriggerEffectGenerator gives them: Off; Feedback, a resistance of one strength from a position to
  the end; Weapon, a resistance between a start and an end that gives way with a click, like a gun's
  trigger; Vibration, a buzz from a position, at an amplitude and a frequency; Slope feedback, a
  resistance rising or falling from a start to an end; Multi-position feedback and Multi-position
  vibration, a strength for each of the ten zones of the travel; and Bow, Galloping and Machine.
  Positions are in tenths of the travel, as the pad takes them, and shown as percentages; strengths
  as levels over their scale, "6 / 8", since most run from 1 to 8 and Machine's from 0 to 7. The
  older raw modes, which Sony's own games do not use, are left out.
- **One builder for the bytes:** `triggerEffect()` in the website builds each effect's eleven bytes,
  which WebHID writes and the app hands the engine (see Engine messages), checked against samples
  that TriggerEffectGenerator, at its revision 6, printed when run in .NET, in
  `shared/fixtures/hid/trigger-effects.json`. Its Slope feedback works in single-precision floats
  and rounds a half to the even neighbour, as .NET does, and the builder does the same. The effects
  go in the main output report that rumble uses, 0x02 over USB and 0x31 over Bluetooth:
  valid_flag0's 0x04 for R2 and 0x08 for L2, and each trigger's eleven bytes at 10 (R2) and 21 (L2)
  of the 47-byte body, from Linux's hid-playstation driver. Nothing else in the report is flagged,
  so an effect leaves the motors and the lights as they are.
- **What the pad says back:** the DualSense's input report carries, for each trigger, the effect
  it is running and its state, such as where the motor stopped the finger. Where those sit and
  what their values mean is confirmed from guided captures with each effect set, and only what a
  capture confirms is shown.
- **Never automatic:** nothing is written until the player picks an effect. Picking Off sets that
  trigger back to off, and both while R2 follows L2. Closing the test with Triggers, choosing
  another pad, the pad going, WebHID stopping and the page being hidden or closed (`pagehide`, as
  far as a closing page can still write) each set both triggers back to off, and in the app the
  engine does the same as it exits (see Known limits to design around). A pad that goes silent
  and reports again at once, as a DualSense on a Mac can, keeps the test open, and its effects are
  set again (see WebHID: opt-in, pad by pad).
- **Same on both:** R2's part of the test has "Same as L2", by the pad's labels. While it is on, R2
  follows L2: its settings give way to a line saying so, and L2's write both triggers. Turning it on
  gives R2 L2's effect at once, or sets both off where only R2 had one; turning it off leaves R2
  with that effect, to change on its own. Each pad keeps it for the visit.
- **Where:** in WebHID and the app, for a DualSense, whose report padbench knows, on the PlayStation
  stage (see The stage): while Triggers in the pad tools shows the test, one card among the stage's
  cards, Triggers, with a part for each trigger, L2 and R2 side by side with a line between them
  where the card is wide, L2 on the left as on the pad whatever the page's direction, or one over
  the other where it is narrow, as on a phone. The Gamepad API cannot: Chrome's `trigger-rumble` is
  the Xbox pads' impulse triggers, not these. Through it the stage keeps a DualSense's trigger
  meters live, and Triggers chooses WebHID, the test opening once WebHID reads the pad (see Pad
  tools). Where the source reading the pad cannot set them yet, the card says so in place of the two
  parts.
- **Bluetooth Sony pads** get the same warning as rumble, since the write switches a DualSense in
  its reduced mode to its full report until it is turned off.

### Vibration test

A pad says nothing of its motors: no report tells whether one turned. So Vibrate plays each motor
on its own while the player holds the pad, since with both running at once a dead motor hides
behind the other, and the player feels which one did.

- **One press** of Vibrate (see Pad tools) plays the left motor alone, then the right alone, then
  both, each at 80% for half a second, with a quarter of a second's pause between. The words
  beside Vibrate say which is playing, "Left motor", "Right motor" or "Both motors", and go once
  it ends; meanwhile the drawing shows the motors in its grips, the one playing shaking (see
  Controller drawings).
- **It ends** after both, or at once when a step fails, the pad goes, its source changes or
  another pad is chosen: no step after that starts, and the one playing runs out its half second,
  since every source stops a rumble when its time is up. In the app, a Bluetooth Sony pad in its
  reduced mode is switched by the first step and declared again under a new id (see Engine
  messages), so there the test ends after the left motor, and the next press plays it whole.
- **Left is strong, right is weak.** Every way padbench rumbles a pad sets the two motors apart,
  `strong` and `weak`, and on every pad it rumbles the strong drives the left motor and the weak
  the right; so a step is one rumble with the other side at 0, and the test asks nothing new of
  the sources or the engine's protocol. The Gamepad API's `dual-rumble` takes them as
  `strongMagnitude` and `weakMagnitude`, and resolves as the effect ends. WebHID's and the
  engine's `rumble` take `strong` and `weak` and resolve as soon as the rumble is under way:
  WebHID's once the pad takes the write, and the engine's once it has set an XInput pad's motors
  or handed a HID pad's report to its writer (see Engine messages). Both stop the motors
  themselves when the time is up, so the page waits out each step's half second from then. A
  later rumble would replace the one going on, with one stop at its end, but no step starts
  before the one before it has stopped and paused. The engine sets an XInput pad's left motor
  from `strong` and its right from `weak`.
- **What the player should feel,** which Help says too (see Help center). The words name the
  motor padbench asked for, never one the pad reports, so padbench never says a motor is dead: a
  pad with one motor or one actuator buzzes at every step, and an XInput arcade stick takes the
  write while nothing turns, and nothing tells either from a dead motor.
  - **A DualShock 4 or an Xbox pad:** a heavy, low rumble in the left grip, then a light, high one
    in the right, then both. Chrome on Windows rumbles XInput pads, Xbox pads and the G7 Pro 8K in
    its XInput mode among them, through Windows.Gaming.Input, strong on the left motor and weak on
    the right, and a DualShock 4 by its own report.
  - **A DualSense:** no spinning motors, but a voice coil in each grip, which its firmware drives
    as the two motors, the left from the strong and the right from the weak, so each grip buzzes
    alone, in its older rumble and its newer alike. Chrome on Windows cannot rumble one, so there
    Vibrate goes through WebHID or the app.
  - **In Chrome on a Mac,** which reads PlayStation and Xbox pads through Apple's GameController
    framework and rumbles them through Core Haptics: the strong on the left handle and the weak on
    the right where the framework reports both, so a DualSense should buzz each side alone through
    the Gamepad API there, which the hardware check confirms; and the two added together on one
    actuator where it reports neither, so every step feels alike.
  - **A Switch Pro Controller:** a linear actuator in each grip. Through WebHID and the app the
    strong plays on the left one and the weak on the right, each on both of its bands, at 160 and
    320 Hz, as Linux plays them, so each side buzzes alone at the same strength (see Nintendo's
    handshake). In Chrome, the strong drives the left at 141 Hz, at up to 0.9 of its strength, and
    the weak the right at 182 Hz, at up to 0.1, so the right alone is faint there. A pair of
    Joy-Cons takes the strong on the left one and the weak on the right.
- **On the PlayStation, Nintendo and Xbox stages,** Vibrate opens the stage's motor test in place
  of this one (see The stage): each motor on its own as here, at the strength the player sets, an
  Xbox pad's trigger motors among them, and at the frequency the player sets on the pads that take
  one, a Switch Pro Controller's actuators through WebHID and the engine, and a DualSense's voice
  coils over USB, through its audio (see The DualSense's haptics). Where Nintendo's cannot play,
  as in a browser with no WebHID, Vibrate plays this test there still, through the Gamepad API;
  the PlayStation's and Xbox's play their strengths through the Gamepad API too, where the browser
  rumbles the pad.
- **Motors it cannot reach yet:** the G7 Pro 8K's in its HID mode, once its output report is
  known. Chrome rumbles a HID pad only where it has code for that pad, the DualShock 4, Xbox and
  Switch pads and three more, and on Linux any pad whose driver offers force feedback, so the
  browser has no rumble for it, and padbench no output report yet.

### The DualSense's haptics

A DualSense has no spinning motors but a voice coil in each grip, which its output report drives as
two motors, one strength a side (see Vibration test). Over USB the pad is also a USB audio device:
four output channels at 48 kHz in 16 bits, the first two its headset jack's, the second of which its
speaker plays, and the third and fourth its left and right actuators, which play whatever wave they
are given. That is how a PS5 game plays its haptics, and how tools on Windows play theirs; Linux's
driver and SDL leave those channels alone. So over USB padbench plays the motor test's tones on
them, as sound: a sine at the frequency asked on the side's channel, or both, the others silent.

- **In the app,** the engine finds the pad's audio endpoint among the playback devices Windows
  lists, by the container id Windows gives every device node of one physical device, which the
  pad's HID interface and its audio endpoint share, and plays the tone through WASAPI in shared
  mode, at the format Windows mixes the endpoint in. That needs four channels, which Windows mixes
  only once the pad's speaker is set to Quadraphonic: in stereo it would fold the actuators'
  channels into the speaker. So the device line says `tones` `write` for a DualSense over USB
  whose endpoint the engine found at four channels, and `none` otherwise, looked at again at every
  scan, so setting Quadraphonic sends the pad's device line again, under the same id, with its
  tones (see Engine messages); and
  where it says `none` over USB, the motor test says how to set it, once under its cards: in
  Windows' Sound control panel, the pad's speakers under Playback, then Configure. The engine
  plays the tone on a thread of its own, which every call into Windows' audio is made on, and
  opens the pad's stream on its first tone, closing it once the tone has been silent a second, so
  it holds the pad's audio only while the test plays. Each side's level ramps over a few
  milliseconds as it starts, changes and stops, and the sine keeps its phase as a sweep moves it,
  since the actuators play a click as a knock.
- **In Chrome,** Web Audio plays the same tone, through an `AudioContext` set to the pad's output
  with `setSinkId` (Chrome 110 and later), its destination at four discrete channels and the tone
  on the third or the fourth, each side's level ramping as the engine's does. Chrome names output
  devices, and lets a page play to one that is not the default, only once the page may use the
  microphone. So a DualSense that WebHID reads over USB starts with its strengths, and a line under
  its cards says that Chrome can play its frequencies once it finds the pad's audio, why it will
  ask for the microphone, and that padbench opens it only to learn the devices' names, closes it
  at once and records nothing, with Find its audio, which asks. Then the pad's output is found by
  its name, "DualSense Wireless Controller" inside the speakers' name Windows gives it, or failing
  any so named, the older "Wireless Controller", leaving aside the outputs Windows picks, and the
  cards take a frequency. Where none is found, the line says why, with Look again: the microphone
  refused; no output so named; several, which the page cannot tell apart, so the others are to be
  unplugged; or one mixed in fewer than four channels, since Chrome mixes in shared mode too, so
  there it needs Quadraphonic as well. The context is suspended once the tone has been silent a
  second, and a tone falls silent by itself when not asked again within its second, as the
  engine's deadline does. Before a tone after a rumble, WebHID writes the report that sets
  nothing, as the engine does. Firefox and Safari have no `setSinkId` for Web Audio, and no
  WebHID, so there the cards keep the strength alone.
- **A rumble mutes them.** Once an output report sets the pad's rumble, the older rumble or the
  newer, the pad stops playing its audio on the actuators, until a report with no rumble flagged
  comes (SDL notes the bit). So before a tone after a rumble, padbench writes the report that sets
  nothing, which over USB switches nothing; and a rumble after a tone stops the tone, as a later
  tone or rumble always replaces the one going on.
- **Frequencies and strength.** The steps a Switch Pro Controller's slider takes (see Nintendo's
  handshake), from 41 Hz, the motor test's lowest, to 987 Hz, the last under 1000 Hz, so a step is
  the same frequency on both pads. Sony's own haptic streams are sampled at 3 kHz, the Bluetooth
  reports' and Remote Play's alike, and over USB the pad's response repeats every 3 kHz, so a tone
  above 1.5 kHz would come back felt as a lower one; and feeling falls away above about 1 kHz
  anyway, keenest near 250 Hz. The strength is thousandths of full scale, which games play, the
  test starting at half; Windows' volume for the pad's speaker scales it too, since the pad's only
  volume control is the whole device's.
- **Over Bluetooth** there is no audio device: the pad takes its haptics in output reports Sony
  never documented (0x32 carries two channels of 8-bit samples at 3 kHz), so padbench plays it
  there by strength alone, and the motor test says, once under its cards, that the frequencies need
  the cable.
- **Not chosen: exclusive mode,** which would need no setting changed, since it plays the pad's own
  four-channel format: it takes the pad's audio from every other program while it holds it, and
  Windows refuses it while one plays to the pad.
- **The DualSense Edge** has the same audio, under its own name, and joins with the Edge (see The
  stage).

### Stick calibration

A DualSense and a DualShock 4 each keep, in their own memory, where each stick rests and how far
it reaches, and their firmware applies both before a report leaves the pad. A centre that has
moved since the factory set it therefore reads as drift on every console, computer and game, and a
dead zone set in one of them mends nothing for the rest. The pad has commands that measure both
again, which the DualShock Calibration GUI (dualshock-tools, by the_al, under the MIT licence) runs
through WebHID. padbench runs the same ones, so a player who has measured a stick can correct it
and measure it again. It is the one thing padbench does that can change a pad for good, so it asks
more of the pad and of the player first than anything else here.

- **What it mends, and what it cannot.** A centre that sits off the middle, which the Sticks card
  shows as the same drift at every release, and a reach that falls short. Not a worn stick, whose
  drift comes and goes: a calibration measures that moment's wear in, and the tool's own notice
  says calibrating one may leave it worse, with no way back. Not the triggers or the motion
  sensors, which these commands leave alone. The dialog says all of it before anything else.
- **Which pads.** A DualSense (`054c:0ce6`) and a DualShock 4 (`054c:05c4`, `054c:09cc`) on a
  cable, read through WebHID or the engine. Over Bluetooth the dialog asks for the cable: the tool
  refuses Bluetooth too, and its notices say a link lost while a calibration is saved is how a pad
  is ruined. A pad of another maker that presents those ids, as GameSir's Tarantula Pro in its PS4
  mode or a GP2040-CE board, is refused, by its record where padbench knows it and by the check
  below otherwise, since nobody has written down how a copy answers these commands.
- **Not the DualSense Edge** (`054c:0df2`). Its calibration is kept in each stick module, behind a
  write protection that only 1.8 V on a test point inside the module lifts, so software alone
  saves nothing there, and none is on hand (see Later).
- **Two calibrations, each run on its own.**
  - **Centre:** the player pushes both sticks into a corner and lets go, four times, a corner
    each, and the pad samples once after each, when both sticks have come to rest as the Sticks
    card judges a release. In four steps, as the tool does by default and is all it offers a
    DualShock 4, rather than by sampling sticks left alone: a stick rests in a different place
    after each side, which is what its drift is.
  - **Range:** between its begin and its end the player turns both sticks slowly round their
    edges, both ways. Done is offered once each stick has gone four times round, by the sectors
    the Sticks card counts. A stick that then rests in a corner, both axes at their ends, had its
    range ended short of a full turn, as the tool's users found: the dialog says the calibration
    failed, and offers Undo alone.
- **The commands** are feature reports, the same over WebHID and from the engine. The bytes after
  the report's id are padded with zeros to the length the pad's descriptor gives it:

  | | DualSense | DualShock 4 |
  |---|---|---|
  | Command, and the reply read after it | `0x82`, then `0x83` | `0x90`, then `0x91` and `0x92`, 200 ms later |
  | Centre: begin, sample, end | `01 01 01`, `03 01 01`, `02 01 01` | the same |
  | Range: begin, end | `01 01 02`, `02 01 02` | the same |
  | Is the storage locked? | `0x80` `03 03`, then `0x81` | `0x08` `ff 00 0c`, then `0x11` |
  | Lock the storage | `0x80` `03 01` | `0xa0` `0a 01 00` |
  | Unlock it | `0x80` `03 02 65 32 40 0c` | `0xa0` `0a 02 3e 71 7f 89` |
  | Restart the pad | `0x80` `01 01` | `0xa0` `04 01 00` |

  The reply each step expects is in the fixture (below). After every command padbench reads the
  reply and compares it; at any other answer it stops, sends nothing more but the restart Undo
  asks for, and shows the reply's bytes, which Copy details then carries.
- **In the pad's memory first.** While the pad's storage is locked, a calibration lands in its
  memory alone, which a restart forgets. So the check asks whether the storage is locked, locks it
  where it is not, and asks again; unless the pad then says it is locked, nothing is calibrated.
  Saving is a step of its own, an unlock followed at once by a lock with no calibration between
  them, as the tool saves, at which the pad writes what its memory holds.
- **The check, before anything is written.** Nothing is sent to the pad until the player presses
  Check the pad. Each refusal names its reason:
  - a DualSense's firmware report (`0x20`, which padbench reads before its first write anyway)
    giving a build date in 2020 or 2021, which the tool refuses as too old for these commands, with
    how to update the pad; or one in a year still to come, which only a copy gives;
  - a DualSense that gives no valid answer when asked for its twelve fine-tuning values (`0x80`
    `0c 02`, then `0x81`), which every genuine one gives;
  - a DualShock 4 whose report `0xa3` is not 49 bytes long. Not its report `0x81`, which the tool
    also asks for: that one holds the pad's Bluetooth address, as Linux reads it there, and
    padbench never reads a pad's address (see WebHID: opt-in, pad by pad). A first begin the pad
    answers wrongly is taken for a copy's too;
  - a storage that will not lock, or a DualSense that says a restart is pending (`15 01 01 00`),
    which asks for the pad to be plugged in again;
  - for Save alone, a DualSense that reports its battery under 30%, since the cable coming out of
    a pad with an empty battery, or none, as the save is written is the tool's own account of how
    a pad is lost. A DualShock 4 is held to the same once its level over a cable is settled (see
    Later); until then its dialog asks for a charged pad in words.
- **Measured before and after.** The dialog has the two sticks' circles and the Sticks card's own
  figures, Drift and Edge, measured as the card measures them. Before a calibration it asks for
  three releases and a slow turn of each stick, and keeps those figures as Before; after one it
  asks again, and shows After beside them. Save is offered only once After is measured, so the
  player keeps a calibration they have seen the figures of. The Sticks card forgets its traces and
  releases as a calibration ends or is undone, since they measured the sticks as they were.
- **Undo** restarts the pad by its own command, which forgets what was not saved; the pad goes and
  comes back as one unplugged and plugged in again does (see WebHID: opt-in, pad by pad), and the
  dialog measures it again, to show Before's figures are back. Where the pad does not come back,
  the dialog says how to restart it by hand. Cancel in the middle of a calibration does the same,
  since one begun and not ended leaves the pad between the two. Until it is saved, turning the pad
  off undoes it too, which the dialog says.
- **Save** stands under a line that says what it does: the pad keeps this calibration on every
  device, nothing reads back what it held before, so there is no way to it again, and the cable
  must stay in until the dialog says it is done. A box to tick, "I understand it cannot be
  undone", comes before the button, which is how every language asks; typing a word, as other
  tools ask, would need a word in each. After the lock, padbench asks once more whether the
  storage is locked, and says saved only then.
- **A DualShock 4 may keep it at once.** The tool's author found that his own kept a calibration
  he had not saved. The hardware check finds out with the one on hand, calibrated and then
  restarted. Should it keep one, its dialog says that the pad keeps a calibration as it is made,
  asks for the tick before the calibration starts, and has neither Undo nor Save.
- **Nothing else writes meanwhile.** The dialog is modal, so no pad tool is in reach, and from its
  check until it closes padbench sends that pad no rumble, light or trigger effect; the engine
  refuses them between a begin and its end.
- **Where:** Calibrate, in the pad tools of the PlayStation stage (see Pad tools), opens the
  dialog, in WebHID and in the app. On a pad the Gamepad API reads it chooses WebHID first, as
  Light does. In the app the page asks the engine for each step by name, with `calibrate` (see
  Engine messages), so the engine holds the bytes and takes no feature report a page makes up.
- **One fixture for both:** `shared/fixtures/hid/sony-stick-calibration.json` holds each step's
  report, bytes and expected reply for each pad, with the answers the check refuses. The
  website's and the engine's tests read it in place, each against a made-up pad that answers as it
  says: a calibration run to its end, undone, and saved only after the tick; a copy, an old
  firmware, a pad on Bluetooth and a storage that will not lock, each refused with nothing
  written; and a wrong reply in the middle, which stops it.
- **Nothing is kept or sent.** The figures live in the dialog and go when it closes; padbench keeps
  no history of calibrations and reads no serial number or address for one.
- **Not chosen:** proposing a calibration when Drift reads High, since most drift is wear, which
  this cannot mend; and fine-tuning each stick's centre and edges by hand, which waits for what
  the hardware check shows of those values (see Later).

### Engine backends by platform

| Platform | Backends | Planned |
|---|---|---|
| **Windows** | XInput for Xbox and XInput-mode pads (max 4, counts state changes only; the guide button through the undocumented `XInputGetStateEx`). HID reads through Windows' HID parser for Sony, Switch, Steam, DirectInput sticks and generic pads, with the true rate up to 8 kHz. GameInput, if testing shows it gives Xbox pads a true rate. Raw Input for keyboards. WASAPI for a DualSense's haptics over USB, played as sound on its audio. The Xbox pads' trigger motors through the output report of the HID interface Windows gives them, since XInput sets only the grips' | Built together with the web |
| **macOS** | IOKit HID for raw reports. GameController for pads Apple's drivers own, such as wired Xbox (state snapshots only). Keyboards need Input Monitoring | Later |
| **Linux** | evdev for kernel-driven pads and keyboards, with kernel timestamps. hidraw for raw reports, which needs a udev rule | Later |
| **iOS, Android** | No app. The website covers them through the Gamepad API | — |

Rumble, the lights and the trigger effects are the engine's own too (see Engine messages), not
SDL's.

SDL3 wraps most of these and is used for device discovery and the identity facts model matching
needs. For HID pads the engine's own reader produces the stream, because it has the per-report
timestamps, naming controls through per-model usage maps that WebHID shares. The XInput reader
does the same for XInput pads.

**SDL3 from C#: `ppy.SDL3-CS`.** MIT, maintained by the osu! team, about 600K NuGet downloads,
versioned by release date. It ships SDL builds for Windows, macOS, Linux, Android and iOS.

- **Size:** the bindings compile down to tens of KB after NativeAOT drops
  every function we do not call. What ships is SDL3 itself: ppy's Windows x64 `SDL3.dll` is
  3.05 MB. The image, audio and font add-ons are separate packages we do not use.
- **A trimmed SDL build** without graphics, audio and camera might save 1.5–2 MB (an estimate). Not
  worth a custom build pipeline now; it can be done later without touching our code. Unused parts
  are never started, so they cost essentially no memory.
- **Read-only unless asked:** SDL's hints are set before `SDL_Init`: enhanced reports `auto`, player
  and home LEDs off. Nothing writes to a pad unless the user asked for that write, but for what a
  pad needs before it reports as a controller at all: the handshake a Switch Pro Controller needs
  (see Nintendo's handshake), the setup a Switch 2 Pro Controller needs (see The Switch 2 Pro
  Controller), and the setting that keeps a Steam Controller's mouse and keyboard off (see The
  Steam Controller).
  Milestone 12 confirms with a USB capture that the engine sends nothing else to an idle pad.
- **A GPU test,** if padbench ever has one, would not use SDL: the browser's WebGL or WebGPU runs
  the same test on the website and inside WebView2.

### Engine structure: a library first

The engine's core is a library, and the helper program is a thin front end over it that speaks
JSON lines on stdin and stdout. On the desktop, Tauri runs that front end as its helper.

This costs nothing now and keeps other platforms open. SDL3 runs on Windows, macOS, Linux (Steam
Deck included), iOS, iPadOS and Android, and .NET NativeAOT can compile the same C# for all of
them. But iOS forbids an app from launching a helper program, and Android makes it impractical.
There the core would be compiled as a native library and called in-process from a Tauri plugin.
Keeping the core a library, with the stdio front end as just one way in, means a mobile app would
be a new front end rather than a rewrite. Store apps are not planned (see Targets); this
only keeps the door open.

- **Projects:** `Engine.Core` (net10.0: message types and the source-generated JSON context, and
  the HID report decoders, no platform calls), `Engine.Windows` (net10.0, `[SupportedOSPlatform("windows")]`), `Engine.Cli`,
  the `padengine` exe (`PublishAot`, with the runtime identifier passed in by the build script),
  and `Engine.Tests` (MSTest on Microsoft.Testing.Platform, which `engine/global.json` selects).
  The libraries set `IsAotCompatible`, so the build warns of any code NativeAOT cannot compile
  ahead of time.
- **Exit and cleanup:** the engine exits when stdin closes, and the host puts it in a Windows Job
  Object with kill-on-close. Otherwise an engine could outlive a crashed host, keep keyboard
  capture running, and lock its own exe during `tauri dev`.

## The screen

On the website, every tester route (`/`, `/polling-rate-test`) shares one
scrollable website shell — adaptive top bar, above-the-fold workbench, below-the-fold
technical reference and FAQ sections, and a minimal 1-line website footer (`© 2026 PadBench` with
About, Privacy and Feedback, plus the language picker on mobile). Connecting a controller
replaces only the above-the-fold workbench with the live tester and optional docked details panel
(sized to one viewport below the header so the stage scales cleanly), keeping the header,
guide/FAQ content and footer intact; Focus mode hides the below-the-fold content and locks the
viewport. Inside the Windows app (`:root[data-app]`), website-only chrome, below-the-fold
reference sections and the website footer are hidden before first paint so the window stays a
locked `100dvh` app screen with its 30-pixel status bar.

### Layout

- **Website shell on web, locked app window in the desktop app (or Focus mode).** Inside the
  desktop app, or in Focus mode on the website, the screen locks to the viewport with no page
  scroll: a grid of the top bar, the stage (its heading, with the chosen pad's name and its tools,
  the drawing and the cards beside it and under it), the details panel beside the stage, and (in
  the app) the compact status bar. On the website outside Focus mode, disconnecting shows a clean
  `<h1>` banner ("Online Gamepad & Controller Tester") over a 12-column standby hardware workbench
  (auto-cycling real Xbox Series X|S, PS5 DualSense and Switch Pro Controller previews with
  click-to-highlight buttons on the left and four standby diagnostic cards on the right), and
  connecting swaps that top workbench to the live tester while keeping the below-the-fold guide,
  FAQs and 1-line website footer scrollable beneath. The dedicated `/polling-rate-test` page
  shares the same layout so connected controllers persist across navigation.
  A very small window, or zoom up to 400%, falls back to scrolling the page, as WCAG's reflow rule
  requires; in the app the top bar, its title bar, stays at the window's top as the page scrolls,
  so the window's buttons are always at hand. Nothing bounces past the page's edges, in a browser
  or the app. A phone has layouts of its own (below): held upright it scrolls as one page, so its
  browser can tuck its address bar away, and held sideways it fills one screen.
- **What the stage holds spans 100rem at most,** in its middle: on a very wide screen, such as a
  27-inch monitor's, its heading, the drawing and the cards stay together rather than spread to its
  ends, and the cards stand in one row under the drawing (see The cards). The top bar, the details
  panel and the status bar keep the window's width.
- **Still while it reads.** The drawing's size, and the scale the cards stand at, come from the
  stage's size and the cards the pad has, never from what the pad sends: beside the cards, as tall
  as Sticks over Buttons where Motion stands under it, or else about 55% of the stage's height;
  under them, the height they leave, never wider than they are, and never past 22rem where they
  stand one under another, so the cards, what the tester is for, have the room they need; both kept
  while a panel's card stands among them unless they then need more room (see The stage and The
  cards). A press or a moving stick never resizes or moves it. The cards are as tall as what they
  show, and a press never changes that: the Buttons card has a tile for every control from the
  start, and its tiles, the cards' cells and the stick circles keep their size whatever they say.
  Nor do the numbers flicker: a resting stick that drifts, as a DualSense's does, moves a little
  every frame, and numbers changing sixty times a second cannot be read. So the numbers that follow
  the sticks and triggers, in the Sticks card, the trigger meters and the Raw tab, and the
  touchpad's and the motion sensors' in the Motion card and the Raw tab, change at most ten times a
  second, while the dots, fills and traces follow every sample; and a stick within its drift and
  three times its typical wander of centre reads "At rest" in the Raw tab, its values in the Sticks
  card fade out, and its gate ring on the drawing stays unlit (see The stage).
- **Three widths,** on a computer, the app included, and on a tablet. From 45em the details panel
  is docked beside the stage, level with it, at the stage's end, or at its start once the button at
  the end of the panel's tabs moves it there, as an IDE's side panel can be moved, and back. Its own
  width follows the window, narrower below 75em; dragging its edge beside the stage sets another,
  from 16rem to as wide as leaves the stage 30rem, as the arrow keys do on the edge, in larger steps
  with Shift, with Home and End at either bound, and a double-click gives it back its own. Its side,
  and a width set so, are kept in this browser. The panel's button, at the top bar's end, hides it,
  giving the stage its column, and shows it again, its icon drawn with the panel on its side; the
  panel has no close button of its own. Narrower, as at 400% zoom, the screen keeps that layout,
  the status bar and all, and the stage the window's width: the panel shows over the stage's end, or
  its start, as wide as it is docked but leaving a strip of the stage beside it, with no edge to
  drag, only once its button or the pad's name asks, and its button hides it again; wider again, it
  is docked as its button left it there. All, which draws every controller and so no one pad's
  details, hides the panel and its button, and so does a screen with no controller, which has no
  details to show.
- **A phone's browser,** an iPhone's or an Android phone's, gets the phone's two layouts below, and
  no other does: the page's first script marks the page as a phone's before the first paint, from
  what the browser says of itself, an iPhone, or Android with Mobile, which a tablet's leaves out
  (see Mode and skins). So a tablet, an iPad among them, whose Safari says it is a Mac, keeps the
  computer's layout, and so does a narrow window on a computer, whose title bar in the app never
  scrolls away.
- **A phone held upright:** one column with no status bar and no panel beside the stage, which
  scroll as one page rather than inside the window, so the browser can tuck its address bar away as
  the page scrolls. The stage: its heading, the pad's name with its tools beside it where they
  fit (see Pad tools); the drawing, as tall as it is drawn across the stage and
  never taller than about a third of the screen; then Buttons, its tiles narrow enough that a
  standard pad's take two rows, and Sticks, each across the stage. So an iPhone 15 holds all three
  once Safari's bar is tucked away, and a smaller phone scrolls a little to Sticks. In All, the
  drawings stand one under another, each across the stage.
- **A phone held sideways,** in landscape: one screen, which nothing scrolls, with the top bar and
  its menu as upright and no status bar or panel: the stage's heading over the drawing, and beside
  them Sticks, as wide as its figures need to keep each to one line, its circles over them, then
  Buttons, three tiles a row, or four, five or six for a pad with more controls, each a column as
  tall as the stage, the tiles as tall as six rows leave; the drawing takes what the heading leaves
  of its column. The Opposite directions card stands in Sticks' place; it is as wide as two stick
  circles, smaller where the screen is narrower, each pair's name over what it does. A panel's card
  stands across Sticks' and Buttons' columns while it shows, so the drawing keeps its size. The page
  is as tall as the screen once the browser's bars are
  tucked away, so a swipe tucks them away and leaves nothing to scroll. The landing scrolls, its
  heading and its line over what to do beside the demo pad on the first screen, the four cards and
  what else padbench tests under them.
- **The phone's menu** (☰) ends its top bar, held upright or sideways, and opens a panel under
  the bar, over the stage, which stays the drawing and the cards, holding what the details panel
  and the status bar would. While the chosen controller's details can show, the panel has three
  tabs: Controller and Raw, the details panel's, and Settings, each an icon beside its name, of one
  width, the open one underlined in the accent and bold, staying at the panel's top as what it
  holds scrolls; with none, as with no controller or in All, it holds Settings alone, with no
  tabs. Settings holds the mode and the language, then Open recording while the
  debugging details are shown, Games, Help, Feedback, About and Privacy, in two columns where the screen
  is wider than it is tall. The panel is as tall as its tab: one taller than the screen leaves
  scrolls inside, and under a shorter one the stage shows. Its button is lit while it is open, and
  it closes on its button, on Escape, on a press beside it, on the stage under it, but in a dialog
  its tab opened, and once a link in Settings acts; it opens again at the tab last chosen. The
  pad's name opens it at Controller, as it opens the docked panel's. Upright, the top bar scrolls
  away with the page, so the stage keeps the screen.
- **Website header & footer vs. desktop app status bar.** On the website, the top bar holds
  the logo and name, page navigation (`Tester`, `Polling rate`, `Games`, `Help`), `+ Add a controller` where
  WebHID is available, the light/dark mode toggle, and (on desktop) the language picker; the compact
  web footer holds `© 2026 PadBench` and links to About, Privacy and Feedback, plus
  conditional source-attention and debugging chips when active. On a phone, the language picker and
  those links live in the phone menu's Settings and the footer. Inside the Windows app, the top bar
  is the window's title bar for the controllers, and the bottom status bar holds Private by default,
  source and debugging chips, mode, language, Help, About and Feedback. High contrast is not
  offered as an in-app toggle; the default light and dark modes (alongside OS forced-colors support)
  provide contrast.
- **Each setting sits where it applies:** the mode and the language in the website's top bar (and in
  the Windows app's bottom status bar); the dummy's settings in the fighting-game test; the look
  settings in the first-person shooter test; the settings in the racing test; Open recording in a
  pad's Raw tab, and with the debugging details. On a phone, the mode and the language are in its
  menu's Settings, each control there and every row of the menu 48 pixels high while its main
  pointer is a finger (`pointer: coarse`).
- **Right to left:** every margin, padding and position is a logical property, so Arabic and
  Hebrew mirror the screen. The drawing and the stick circles stay left to right (see Controller
  drawings), and so does the Sticks card, its left stick on the left in every language.
- **Controls are not selected as text.** Buttons, dropdowns, tabs, the top and bottom bars and
  the drawing with what is drawn on it are left out of a drag or Select All, so selecting never
  paints the pad's labels or the controls; the tables, the cards' figures and the readouts stay
  selectable, to be copied.
- **Choosing never moves the rest.** A label that turns bold when chosen (a tab, a segment, a menu
  item) is laid out at its bold width from the start, and the Buttons card's tiles keep their size,
  so a held control never shifts the others.
- **A menu stays on the screen.** Its list opens under its button, from the button's end towards
  the start for a button at a bar's end, as Layout and Games are, and where that would run past
  either side of the screen, as Games' list would on a phone with larger text, it moves along
  until it is 8 pixels clear of that side.

### Top bar

- **Steady website header, or app title bar.** On the website, the top bar stays consistent
  whether a controller is connected or not: logo and name, top-level navigation (`Tester`,
  `Polling rate`, `Games`, `Help` on desktop, collapsing to a single-row active-page dropdown beside the logo
  on mobile), `+ Add a controller` where the browser has WebHID, a single-button light/dark mode
  toggle (defaulting to the system theme and persisting the chosen state), and (on desktop) the
  language picker. Inside the desktop app, the website navigation and display controls stay hidden
  and the bar is the window's title bar with the controller tabs, Games, and pad controls.
- **The logo and the name** (see Logo and name), a little smaller on a phone and in a window
  narrower than 45em, set apart by a short divider from what follows — the website navigation links
  when disconnected, or the tabs, keyboard mode's toggle or "+" when connected. With none of them,
  as with a lone pad on a phone, there is nothing to set apart, and no divider. On a phone and in
  that window, while the tabs show, the logo stands alone beside them, the name kept for screen
  readers, which leaves the tabs room for their brands.
- **A tab for each controller,** only while more than one is connected: a lone one is named at the
  stage's head (see The stage), and has nothing to be told from. Each shows its number and its
  brand, the model's once recognising it names one (see Model matching) or, for ids that are its
  own, their maker's, and for a pad with neither, its short name: its name without the generic words
  at its end, "Wireless Controller" and the like, unless too little would be left. Where the tabs
  have no room for those, each shows only its number. Whatever a tab shows, its tooltip has the name
  the pad reports and screen readers hear its full name, "1 Sony DualSense". The chosen tab is lit
  from its top edge in the accent, as a lamp shines down it, and bold. The tabs go in the
  order the pads came, a pad read through both sources in the place of the first of its readings,
  so it keeps its tab and number whichever source reads it. A chip mark says
  WebHID reads it, another that it plays from a recording (see Recordings), and its lamp lights
  while any of its controls is held. Up to four tabs
  from 75em and two below, then "+N" for the rest, whose menu lists them and whose lamp lights when
  any of them is pressed, then All, which draws every controller at once: four squares, named with
  the count ("All 2") for screen readers and in its tooltip. The website shows up to four
  controllers, the most a browser reports; the app shows every one the engine finds. On a phone
  every controller has a tab, and the row scrolls where even their numbers do not fit.
- **What is shown follows input,** in every layout, and never goes into All: input on another
  controller chooses it only once the chosen one has had none for two seconds, so a pad in use
  keeps the screen. Input is a button pressed, or a stick or trigger pushed past about a quarter
  of its travel, a stick in any direction, counted as it goes past, so a drifting stick, or one
  resting past it, is never input. All is chosen only by hand, and stays until the player chooses
  one or one is left. When the chosen controller goes, the one with the latest input is chosen.
  Input counts through the source each pad is read by, so a pad's other reading never chooses it
  twice.
- **Keyboard mode's toggle** (see Keyboard source) ends the row of tabs, and for now shows only
  with the debugging details (see Open decisions). On, the keyboard is a controller like any other,
  chosen as it comes, with a tab of its own beside any other's; its key mapping, and in a browser
  its test area, are in its Controller tab.
- **"+",** on the website where the browser has WebHID, after the tabs: adds a controller the
  Gamepad API does not list, through the browser's picker straight from the click (see WebHID:
  opt-in, pad by pad), named "Add a controller through WebHID…" in its tooltip and for screen
  readers. It says so in words, "+ Add a controller", since "+" alone goes unnoticed; only on a
  phone, whose bar has no room for the words, is it "+" alone once a pad shows. Each pad's own source is
  chosen in its pad tools (see Pad tools). Not in the app.
- **Get the Windows app,** once the app's download exists (milestone 12), and hidden until then,
  though its dialog is built: on the website on Windows only, the bar's one main button, filled
  from the accent to the violet, at its end, since the app reads the pads better still, that opens
  a dialog with what the app adds, the Microsoft Store and the installer. Not in the app, and not
  on other systems or on phones.
- **The details panel's button** follows, showing and hiding the panel at every width, docked or
  over the stage (see Layout), its icon drawn with the panel on the side it stands on; docked, the
  stage takes its column. Not on a phone, where its menu opens the details, nor in All, nor with no
  controller, which hide the panel.
- **The phone's menu** (☰) follows on a phone, held upright or sideways (see Layout).
- **In the app, the window's buttons** end the bar, which is the window's title bar (see Desktop).

### Pad tools

The chosen pad's own tools, in a small bar at the end of the stage's heading, beside the pad's name,
or under it where the two do not fit on one line, and over the drawing they change (see The stage):
only as wide as what it holds, never across the stage, its tools wrapping onto a line of their own
where the stage is narrower than all it holds, as a narrow window on a computer is with the source's
segments. First, on the website, the pad's source, "Gamepad API | WebHID" as segments, on every pad
WebHID could read (see WebHID: opt-in, pad by pad), but never on a phone or tablet, Android, iPhone
or iPad, told from what the browser says of itself rather than the window's width, since none of
their browsers has WebHID; the tools after them stay there. The segments keep their words at every
width, since they name the sources the Sources dialog explains; their "?", after them and before the
line that sets them apart from the tools, says what the source chosen can measure of the pad, by the
contract's values rather than by the source (see Help center). The bar is one box, cut at its outer
corners as a row of segments is, 10 pixels, so with its padding the cut runs parallel to that of the
first or last segment or toggle while it is chosen or on; in it only what is chosen or on is boxed:
the chosen source's segment, in the accent for the Gamepad API and in violet for WebHID, and a
toggle while its card shows; the other segment and the tools are plain until pointed at, so the bar
reads as one group rather than a row of buttons. Then Layout, a button with its icon, whose tooltip
names how the pad is drawn ("Pad · PlayStation"), opens the choices: each layout, a leverless
board's two drawings as one (see Layout); the label sets are on the drawing itself (see The stage).
A pad drawn as itself, a DualSense, a DualShock 4, a Switch Pro Controller, one of the three Xbox
pads or the Steam Controller (see Controller drawings), has no Layout, since its drawing is the
pad.

Games lives in the top bar before Help (and in the phone menu's Settings before Help on mobile, as
well as the top bar in the desktop app and Focus mode), a button with an arcade stick's icon, which
opens the tests the chosen pad can take, each a game named by its game alone, beside an icon of its
own, and each opening in a dialog of its own:
Fighting game, by a fighter's high kick (see The fighting-game test), on a controller with a d-pad
or a left stick, and Shoot 'em up, by a plane seen from above (see The shoot 'em up test), on one
with a d-pad or a stick, the keyboard read as a controller included for both; First-person shooter,
by a crosshair (see The first-person shooter test), on one with both sticks; and Racing, by a
steering wheel (see The racing test), on one with a left stick, and triggers or shoulders. After a
line, under the heading Check, comes the one test that is no game, named by what it checks: Opposite
directions (SOCD), by two arrows pressed against each other (see Details panel), on one with a
d-pad's four directions, since a board that presents as an Xbox pad looks like one until it is
checked, though a lever or a rocker d-pad cannot press both. More join the list as they are built
(see Later). When no controller is connected, the menu stays reachable with a connect hint and the
games disabled.

Then the tools that write to the pad, after a line where Layout stands before them, as one
stands after the source's segments, so the bar holds the source, Layout and
those that write to it. First Vibrate, only where it can run, as the pad's Controller tab lists it
(see Details panel). One press plays the vibration test, each motor on its own and then both (see
Vibration test), with the motor playing named in words beside Vibrate, which screen
readers are told; a press while it plays does nothing. On the PlayStation, Nintendo and Xbox stages,
Vibrate opens the stage's motor test instead (below). Through the Gamepad API it plays where the
browser gives the pad an actuator that lists the dual rumble among its effects, taking a pad the
browser refuses to rumble as one it cannot, and a rumble cut short, `preempted`, as played only
where padbench's own next one cut it: Safari says the same when the pad's haptics fail to start and
when another page plays on the pad. Through WebHID and the app it plays through their writes, for
the pads padbench knows how to rumble: a DualSense and a DualShock 4, by their output reports, a
Switch Pro Controller by its HD rumble (see Nintendo's handshake), and in the app every XInput pad
too. Where the browser cannot rumble a pad that WebHID can, as Chrome cannot a DualSense on
Windows, the Controller tab lists Vibrate "through WebHID". A Bluetooth Sony pad in its reduced mode
gets the warning first (see Dialogs), since the first write switches it, and so does a DualShock 4
in Chrome on Windows until it has rumbled once: Chrome rumbles one on Bluetooth by the report that
switches it, and the page cannot tell Bluetooth from USB, so the warning says "if". A step the pad
did not take, from Vibrate or after the warning, ends the test and says so in words beside Vibrate,
in place of the motor's, and Vibrate asks again whether it can run: a pad the browser refused loses
Vibrate, and the words stay to say why it went.

Then, on the PlayStation stage (see The stage), Light, and Triggers on a pad presenting as a
DualSense, since a DualShock 4's triggers have no motors; on Nintendo's stage, Light; and on those
two stages and Xbox's, Vibrate opening the stage's motor test in place of the vibration test, which
plays each motor as that test would, at any strength, and on a pad that takes it at any frequency
besides. Each is a toggle, pressed while its card shows: Light opens and closes the stage's light
card, Triggers the trigger test's and Vibrate the motor test's, the last two showing in turn, each
closing the other; each card stands among the stage's cards, first, right under the drawing, or
beside it in Motion's place or Polling rate's (see The cards). They open cards on the stage rather
than a popover over it: the cards sit by what they act on, so the drawing, the meters and the effect
stay in view while the player presses the pad, and nothing closes when a click lands elsewhere. They
show wherever their stage does, whatever reads the pad, and stay open from one pad on that stage to
the next, for the visit. The Gamepad API sets neither the lights nor the effects, so on a pad it
reads, Light and Triggers are never pressed and open nothing there: each chooses WebHID on the pad,
as its segment does, and its card opens once WebHID reads it. Where WebHID reads the pad already,
that is at once; otherwise the picker opens, or a press is asked for (see WebHID: opt-in, pad by
pad), and a cancelled picker leaves both as they were. The motor test plays strengths, which the
Gamepad API rumbles too, so on all three stages Vibrate opens it through whatever reads the pad,
where that can rumble it, the Gamepad API playing strengths alone (see Nintendo's stage, under The
stage); on a pad the browser cannot rumble and WebHID can, as Chrome cannot a DualSense on Windows,
it chooses WebHID, as Light does; and on an Xbox pad WebHID reads through the device Windows makes
for it, which padbench writes nothing to, it chooses the Gamepad API, where the browser rumbles the
pad. Where the browser has no WebHID, Light and Triggers open the dialog that says where it runs.
Choosing the Gamepad API on a pad hides the cards it cannot set, which show again once WebHID reads
it. Each card is the pad's rather than its reading's: a WebHID reading that went silent and comes
back at once as another keeps it open as it was (see WebHID: opt-in, pad by pad). A pad on any other
stage has no Light, and its Controller tab lists none.

Last, on the PlayStation stage, after a line of its own, Calibrate, on a pad presenting as a
DualSense or a DualShock 4, unless its record knows it for another maker's: a button, not a toggle,
which opens the stick calibration's dialog (see Stick calibration), where the pad is checked before
anything is written to it. It stands apart from the tools before it since it alone can change the
pad for good. On a pad the Gamepad API reads it chooses WebHID first, as Light does, and the dialog
opens once WebHID reads the pad; where the browser has no WebHID, it opens the dialog that says
where it runs. A pad on Bluetooth keeps it, and its dialog asks for the cable. A DualSense Edge and
a pad played back have none.

On a narrow stage, as on a phone or beside the docked details panel on a small screen, Layout,
Games, Vibrate, Light, Triggers and Calibrate keep only their icons, with their names in their
tooltips and for screen readers, so the bar stays small beside the pad's name.

### The stage

- **With no controller,** the landing (below), on the website and in the app alike, so the two
  look the same. Where no source can read controllers, the stage says so instead, over an empty
  pad where one will be drawn, and the cards under it, each waiting with a dash, so the screen
  keeps its shape when a pad comes; a pad that comes before what only a pad shows has loaded gets
  the same, saying the stage is getting ready. The empty pad is the pad with Xbox labels drawn as
  the cards are: its outline solid and its controls dashed, on the cards' surface, with no labels
  or printed marks but the home button's and the d-pad's arrows, so it stands for any pad rather
  than one maker's.
- **The landing** is the page a first visit to the website lands on, so it says what padbench is
  too, in as few words as it can, and shows rather than tells the rest, with no screenshots, which
  go stale with every change and cost the first paint, and no carousel, which turns by itself and is
  seldom looked past. A heading, "Test everything in your browser", its last words running from the
  accent to the violet, and a line naming the pads, "For PlayStation, Xbox and Nintendo
  controllers.", the brands visitors search by. The app shows the landing too, its heading "Test
  everything" alone, plain, since it runs in no browser; the mark the page's first script puts on
  the app's page leaves those words out before the first paint (see Mode and skins). The heading is
  two messages, what padbench does (`landing_title_test`) and where (`landing_title_browser`), and
  each language sets them in its own order, as Chinese names the browser first: the whole heading,
  `landing_title`, which the link preview's alt text reads, says which comes first, the second
  takes the colours, and the app leaves out the browser's, wherever it stands. Under them the empty pad,
  smaller, plays a short demo in padbench's own parts, as an arcade cabinet does while it waits for
  a player: both thumbs at once, each doing one thing at a time, as hands on a pad do, the left
  turning its stick once round its gate and then pressing the d-pad round, while the right presses
  the four face buttons and then turns its stick the other way; the middle buttons follow, then a
  rest, on a six-second loop played three times, about twenty seconds, after which the pad stands
  at the loop's rest, so a page left waiting draws nothing (see Performance); the cards play along
  with it, and rest on what it showed them (see The cards). A "Demo" tag and a button that pauses it
  and plays it again stand at its corner, since it moves for longer than five seconds (WCAG 2.2.2),
  the button playing the three rounds over once they are done; with reduced motion it stands still,
  and they are not shown. It is drawn by CSS on the page's own drawing, the presses as fills and the
  sticks through the knobs' `--x` and `--y`, as a real pad's are, so it costs no image, and script
  only to see its rounds end and start them over. Under it, as an arcade's "press start", one line
  brings a pad onto the screen, "Connect a controller, then press any button", a lamp before it
  saying the page waits: an LED, blinking on and dim while the demo plays and lit while it stands
  still, so the demo's button stills the whole landing (see Performance). Beside the line, "Not
  showing up?" opens Help's article on a controller not detected (see Help center). Where the
  browser has WebHID, "+" in the top bar says "Add a controller" in words until a pad comes (see
  Top bar). There is no details panel, as with no controller anywhere. Where the stage is too short
  for the landing over the cards, as a short or a narrow window leaves it, the landing keeps the
  room its words, a smaller pad and what to do need, and the stage scrolls to the cards, which never
  run over them. On a phone the page scrolls through the landing and the cards; held sideways, the
  landing's heading and its line stand beside the demo pad on the first screen (see Layout).
- **The chosen pad's name heads the stage:** its model's once recognising it names one (see Model
  matching), or the name it reports, and under it only what warns of something: what a copied id
  presents it as, and that it plays from a recording. Nothing else is said twice: its connection
  shows on its drawing with its battery, and in What it is with its ids and "Which pad is this?".
  The name opens the pad's Controller tab, at what the pad is, and takes focus when the control a
  keyboard user was on goes away, as a pad's switch to its other reading does. Its tools (see Pad
  tools) are at the heading's end where the two fit on one line, and under the name, at its start,
  where they do not, so a long name is not cut short beside them. In All, each
  drawing has a heading of its own, its number and its name, which chooses that pad and brings the
  details panel back, and the stage has none.
- **The drawing** (see Controller drawings), its trigger meters just outside it, stands at the
  start of the cards for a pad with Polling rate or Motion where the stage is too short for them at
  its foot, Sticks over Buttons at its end, and over them elsewhere (see The cards): beside them, as
  tall as Sticks over Buttons for a pad with Motion, which stands under the drawing level with
  Polling rate under them, so the two rows line up, or else about 55% of the stage's height, never
  more than 30rem, in either case less where its column is narrower than that would need; over them,
  in one row, two to a row or one under another, as large as the height they and the heading leave,
  never more than 22rem one under another, since the cards are what the tester is for, and never
  wider than the cards under it, so it never stands over them as a head too large for its body;
  never less than a meter's readable height, 12rem, or on Nintendo's and Xbox's stages what keeps
  the connection and battery readable between the shoulders, 17rem, which it comes down to before
  the cards scale down rather than have the stage scroll; and never wider than its room. A panel's
  card that opens stands among the cards, first, right under the drawing, Polling rate and Motion
  stepping aside unless the stage has room for them all (see The cards), and the drawing keeps the
  size and place it had, unless the cards then need more room, where it grows smaller rather than
  have the stage scroll. On a phone held upright it is as tall as it is drawn across the stage, and
  never taller than about a third of the screen, 34% of its height with the browser's bars showing;
  held sideways, as large as its column and the height the heading leaves allow (see Layout). A
  **stick circle** for each stick of a pad with sticks is in the Sticks card, beside the figures it
  draws, never one at each side of the drawing or in a row of its own, so the circles stay in view
  whichever of the stage's panels shows. One circle per stick shows both axes at once: the gate as
  the stick is rotated along its edge, traced in 32 sectors of 11.25° centred on the axes, as other
  testers trace it, each coloured by how far it reached from full travel, either way, blue on the
  circle through green and yellow to red at 40% off, as joypad.ai colours its own; where it reads as
  at rest as a disc at the centre; and the live dot. Each axis's lowest and highest are in the Raw
  tab, not on the main screen.
- **A stick's rest and drift** are measured from its releases: the moments it springs back from a
  push and comes to rest, never a thumb holding it still near centre, or the way out of a push.
  Every hundredth of a second, the stick is judged over the quarter of a second before: it is still
  while it stays within a quarter of its travel of centre and within 6% of its travel on each axis,
  and does not creep, its latest eighth of a second resting within 1.2% of where it came to rest.
  Judged on that grid, the answer is the same however often the screen asks. A still stretch is a
  release when it began within a fifth of a second of the stick being past 30% of its travel, a
  reading counting as held until the next row, so a push held without a row still counts, and the
  state a pad connects or is declared anew with counting as a reading, so a push only that state
  shows counts too, as when `models.json` is read while a stick it names is pushed; one push makes
  one release, even if its stretch breaks and opens again. A release leaves out its latest
  eighth of a second, since the stick may already have begun to move, and counts once it keeps 150
  ms after that, the one still going on included, so a number shown is never withdrawn. A spring
  slower than about a tenth of a second from 30% to rest counts only sometimes; waiting longer would
  count a thumb that catches the stick as it comes back. Each release gives where the stick rested,
  the length of its average position, and how much it wandered there, the standard deviation of both
  axes, each reading counting for as long as it held, since every source sends a row only on a
  change. **Drift** is the furthest release, or the second furthest once there are three, so that
  one release onto a resting thumb stops deciding it once two others disagree. So it can fall: when
  a first release takes over from an untouched stick, when a third sets the furthest aside, and
  while the release going on settles. Within its drift and three times its typical wander, the
  median over its releases, the stick reads as at rest, and never past the quarter of its travel a
  still stick keeps within. The drawing, the Sticks card, its circles and its values, and the Raw
  tab ask one test, so they agree, and it counts a stick resting exactly at its drift, as a
  perfectly still one does, as within it, whatever the last bits of the sums the drift comes from.
  Once two releases agree on the drift, resting within 2% of it or past it, a drift past 10% of
  travel reads **High** in the Sticks card, in words, judged on the figure shown to a tenth of a
  percent, so one that reads 10% never does: a stick resting there reaches past the dead zone many
  games leave it (Microsoft's sample uses 10%, DS4Windows 8%). A browser or the pad itself may apply
  a dead zone of its own and hide drift, so a low figure is what reaches padbench, not a promise.
  The radius within which the stick reads as at rest, its drift and three times its typical
  wander, rounded up to a whole percent, is also the **dead zone** the Sticks card gives under
  Drift (see The cards): the smallest one, set in a game, that keeps the stick as it rests from
  moving anything. It is the rest turned into a setting, not a grade, and it comes from the one
  test the drawing, the card and the Raw tab ask, so it never disagrees with them.
  A stick whose range padbench assumed, the pad's own calibration unread, measures only estimates,
  and its drift never reads High, much of it being how far the pad's own centre sits from the
  middle the range assumes (see The cards). Nothing is graded good, and besides chatter,
  where it is counted, no other figure is graded: not the reach, the gate's roundness or the polling
  rate, since testers disagree on every line and a squarish gate is often meant; the gate's colours
  say only how far each direction is from full travel, never which way that is. Until its first
  release, a stick untouched since it connected, or since the Sticks card's Reset, which measures
  both again, stands in for one; and a stick that has only read centre has neither, since one that
  is not reading reads centre too: a dead axis, or one a browser declares and never fills. Readings
  are summed in 10 ms buckets, so a fast pad costs no more than a slow one, and rows that arrive
  late, after a stall, count from the latest time already judged. The engine's thinned stream keeps
  each 4 ms window's extremes, so above 250 Hz the wander reads somewhat larger than it is.
- **A trigger meter beside each trigger,** standing just off the pad's edge, from the top of its
  drawing's box down a third of its height, on every pad's stage but Nintendo's: in the margin the
  box leaves empty beside the pad there, which each drawing says, so the meters stand as close to
  the pad as its triggers' corner allows, and past it where the margin is narrower than a meter, the
  stage keeping that room on each side of the drawing at every width, a phone's too: the live fill
  from the bottom, with the percentage over it, bold while the trigger counts as pressed; a dashed
  line where it counts as released and a solid one where it counts as pressed, both 2px and reaching
  past the track on each side, so the two thresholds stand out; and the highest it reached, in the
  accent, so it is never taken for one. They carry no label, since each stands by the trigger it
  measures; to screen readers, which the drawing says nothing to, each is a meter named by its
  trigger's label, its value the pull now, with the lowest and highest it reached in words. A
  trigger that only clicks, as a Switch pad's ZL and ZR, has none (see The source contract): it
  lights on the drawing as a button does, and its presses are timed by it as a button's are.
- **Press times,** by each control on the drawing: how long each of its latest three presses was
  held, from a press to its release, both seen, stacked beside it with the newest nearest it and
  bold, each fading out over a second and a half from when it was let go, so a tap or a hold reads
  at a glance while the pad is used, and nothing is kept to clear. A stack stands above its control,
  and a down direction's below it, the way it points, unless another side, below or above it or
  beside it, covers less of the drawing's other controls, its meters and the toggles on it, worked
  out once for each drawing. A press time carries no verdict, since a turbo pulse, a direction cut
  short by SOCD cleaning or a short hop make short presses on purpose, and a short press is not
  counted as chatter either: every bounce already holds a release under 10 ms, so it would be
  counted twice. Through the Gamepad API, read once a frame, a press that starts and ends between
  two readings is missed, and the rest are timed by the browser's own clock, to the whole
  millisecond, which Chrome on Windows sets at its latest reading rather than at the press; WebHID
  and the engine time them to the tenth. An analog trigger has none, since its press is only how
  fast it is pulled; one that only clicks (see The source contract), as the keyboard's, a Switch
  pad's and those of the fight pad, arcade and leverless layouts are, is timed like the rest. From a
  second up they are in seconds. Only the single drawing has them, not All's. To screen readers,
  which the drawing says nothing to, the Buttons card says each control's latest press.
- **A family of pads can have a stage of its own,** laid out around what those pads do that others
  do not, in place of the shared one. The PlayStation stage is the first: for a pad that presents as
  a DualSense or a DualShock 4, by its ids, `054c:0ce6`, and `054c:05c4` or `054c:09cc`, whatever
  its maker, or failing ids by the model it is recognised as or its name presents it as, since it is
  what the pad's reports carry and its output report takes that the stage is built on, so GameSir's
  Tarantula Pro in its PS4 mode gets it too. The stage follows what the pad presents as; the drawing
  follows what it is (see Controller drawings), so a DualSense or a DualShock 4 is drawn as itself,
  as is the Tarantula Pro until its answer to "Which pad is this?" says what it is, when it gets its
  own drawing and Layout back. It keeps what every stage has, the heading and its tools, connection
  and battery, the notices and the cards, and arranges the rest itself, with Light, Triggers and
  Vibrate in its tools opening its panels' cards (see Pad tools):
  - **On a wide stage,** the drawing, with its trigger meters beside it as on every stage, and the
    cards, among which its panels' cards stand: the light test's while Light shows it, and the
    trigger test's or the motor test's while Triggers or Vibrate shows it, first among them, right
    under the drawing, Polling rate and Motion stepping aside unless the stage has room for them
    all (see The cards). On a DualSense, the
    effect the trigger test set is drawn over each meter's track in its ten zones, as each zone's
    strength, striped where it buzzes, under a fill light enough to show it where the finger is,
    with what the pad says of its effect.
  - **The trigger test,** which Triggers opens on a DualSense (see Trigger test): one card, cut as
    the stage's cards are, headed Triggers, with a part for each trigger, headed by its label, L2 or
    R2 as the pad's labels name it, side by side with a line between them where the card is wide, or
    one over the other. Each has the effect, a dropdown, and its settings as sliders that write as
    they move, in as many columns as its part has room for; R2's has "Same as L2". It needs room for
    its two parts, so it takes Motion's place, or where the cards stand two to a row, both columns.
    The meters beside the triggers stay, so the effect stays in view while the player presses. A
    DualShock 4's triggers have no motors, so it has no test.
  - **The motor test,** which Vibrate opens (see The motor test, under Stages share their parts), is
    a card in the trigger test's place, the two in turn. A DualShock 4's are spinning motors, the
    left heavy and the right light, whose pitch rises with their strength, so each takes a strength
    alone, and its Sweep climbs that. A DualSense's are voice coils, which its output report drives
    as those two motors, one strength a side, in its older rumble or its newer, so through the
    report they take a strength alone too; over USB, where padbench reaches the pad's audio, they
    take a frequency as well (see The DualSense's haptics), and the Sweep climbs that, as on
    Nintendo's stage. Where a DualSense plays no frequencies, a line at the card's foot says why:
    over Bluetooth, that they need its cable, and in the app over USB, how to set its speakers to
    Quadraphonic.
  - **The light card,** which Light opens: a part for the light bar, its colour, a picker that shows
    the colour set, and Off, and on a DualSense a part for its player lights, a button for each
    group it lights together, each part with its Test at the end of the row of what sets it, level
    with the picker or the buttons (see Light test), side by side with a line between them where the
    card is wide, or one over the other.
  - **Where the window is too short** for the drawing and the cards, panels' cards among them, the
    stage scrolls inside itself, rather than shrink the drawing below its least, and its meters with
    it, or the cards below 85%, or let its parts overlap.
  - **On a phone,** the panels' cards stand first under the drawing, over the other cards: the
    trigger test's or the motor test's, then the light test's, each across the stage, the trigger
    test's two parts one over the other; held sideways, across Sticks' and Buttons' columns, in
    their place (see Layout).
  - **What needs a report the Gamepad API does not give,** the polling rate and motion, has no card
    while the Gamepad API reads the pad, and comes under the drawing when WebHID reads it, the
    drawing keeping its size; the pad tools' source segment offers WebHID then (see Pad tools). What
    needs a write, the light card and the trigger test, does not show then, since Light and Triggers
    choose WebHID instead (see Pad tools); the motor test does, where the browser rumbles the pad,
    and Vibrate chooses WebHID where it does not. Where the source reading the pad cannot set what a
    card sets yet, the card says so in place of its controls.
  - **In All,** such a pad keeps its drawing but has no meters or panels' cards: the stage is for
    one pad.
- **Nintendo's stage** is the second, for a pad that presents as a Switch Pro Controller, by its
  ids, `057e:2009`, whoever made it, or failing ids by the model it is recognised as or its name
  presents it as, as Safari's "Pro Controller", since its reports and subcommands are what the stage
  is built on, so GameSir's G7 Pro 8K and GP2040-CE in their Switch modes get it too; and for the
  Switch 2 Pro Controller, by its ids, `057e:2069`, or failing them its record (see The Switch 2 Pro
  Controller). As on the PlayStation stage, the stage follows what the pad presents as and the
  drawing what it is, so a copy answered for keeps the stage and gets its own drawing and Layout
  back. It keeps what every stage has, and arranges the rest as the PlayStation stage does, with no
  trigger meters, since ZL and ZR only click, and with Light and Vibrate in its tools opening its
  panels' cards (see Pad tools):
  - **On a wide stage,** the drawing, as every stage sizes it, never too short to keep the
    connection and battery readable between its shoulders, and the cards, among which its panels'
    cards stand, as on the PlayStation stage: the motor test's while Vibrate shows it, and the light
    test's while Light shows it, first among them, right under the drawing. On a window too short
    for the drawing and the cards, the stage scrolls.
  - **The motor test,** which Vibrate opens there (see The motor test, under Stages share their
    parts): one card, with a row for each side's actuator, and a frequency, from 41 to 1253 Hz along
    the steps the pad takes, beside the strength, both shared by the two, so its Sweep climbs the
    frequency. Through the Gamepad API, where the browser rumbles the pad, the card plays strengths
    alone, by its dual rumble, which Chrome plays on the left actuator at 141 Hz and on the right at
    182 Hz, there at no more than a tenth of its strength, as its Nintendo driver stands the
    actuators in for a pad's strong and weak motors; the card says so in the frequency's place, and
    that WebHID plays any, and its Sweep climbs the strength. A Switch 2 Pro Controller's it plays
    by strength alone, wherever it plays them, since how the pad sets their frequencies is not yet
    known, and says so in the frequency's place.
  - **The light card,** which Light opens: a part for the four player lights, each a button that
    lights or puts out its light, drawn as the row of four, with what the pad reports of them, in
    words, under them; and a part for the Home ring, Off, Dim or Bright, none pressed until padbench
    has set it, over a line saying the pad cannot report it; each part with its Test at the end of
    its buttons' row (see Light test). A Switch 2 Pro Controller's has the player lights' part
    alone, since its Home button has no light, and says under them that the pad cannot report them.
  - **The pad drawn as itself,** in outlines as the DualSense is (see Controller drawings), and
    motion as on the PlayStation stage, in the Motion card.
  - **On a phone,** the panels' cards stand first under the drawing, over the other cards, as on the
    PlayStation stage.
  - **What needs a write,** the light card, does not show while the Gamepad API reads the pad, since
    Light chooses WebHID instead, and the motor test shows there only where the browser rumbles the
    pad, Vibrate choosing WebHID where it cannot (see Pad tools). Where the source reading the pad
    cannot set what a card sets, the card says so. In All, such a pad keeps its drawing but has no
    panels' cards.
- **Xbox's stage** is the third, for a pad that presents as one of Microsoft's pads with trigger
  motors: the Xbox One Wireless Controller, the Elite and the Elite Series 2, and the Xbox Wireless
  Controller. It goes by the ids Chrome offers `trigger-rumble` to, every connection's (`045e:02d1`,
  `02dd`, `02e3`, `02ea`, `02e0`, `02fd`, `0b06`, `0b20`, `0b00`, `0b05`, `0b22`, `0b12` and
  `0b13`), whoever made the pad; failing ids, by the model it is recognised as or its name presents
  it as; and where the browser gives no ids, by the pad's actuator listing `trigger-rumble`: Chrome
  on Windows reads a wired one as an XInput pad with no name or ids, as it reads a wired Xbox 360
  pad, which has no trigger motors and lists only the dual rumble, and Chrome on a Mac names one by
  its maker alone. WebHID's reading of a wired one, the device Windows makes for every pad on its
  Xbox driver, `045e:02ff`, which presents as the One (see WebHID: opt-in, pad by pad), takes it
  too. Each has four motors: one in each grip, as every Xbox pad has, and one in each trigger, the
  impulse triggers, all of them spinning motors, which take a strength alone. It keeps what every
  stage has, and arranges the rest as Nintendo's stage does, with Vibrate in its tools opening its
  motor test's card (see Pad tools), and no light card, since Windows runs the guide light (see
  Light test).
  - **On a wide stage,** the drawing, the pad drawn as itself where it is known, or a pad with Xbox
    labels (see Controller drawings), with its trigger meters beside it as on every stage.
  - **The motor test,** which Vibrate opens there (see The motor test, under Stages share their
    parts): one card, with a row for each grip's motor and each trigger's, the triggers named by the
    pad's labels, LT and RT, each with Play and Sweep, all four sharing the strength.
  - **Over Bluetooth on Windows** the trigger motors do not run: Windows drives them only over USB
    and the Xbox Wireless Adapter, though Chrome still offers `trigger-rumble` there, since its list
    holds the Bluetooth ids. So there the motor test's card says why they cannot run in place of
    their rows, and the grips' play as on a cable. The page tells the connection by the ids: Chrome
    on Windows reads every Xbox pad through Windows.Gaming.Input, and names a wired one "Xbox 360
    Controller (XInput STANDARD GAMEPAD)", with no ids, and a Bluetooth one by its name and ids,
    `045e:0b13` for the Xbox Wireless Controller, `045e:0b05` or `045e:0b22` for the Elite Series 2,
    and `045e:02e0`, `045e:02fd` or `045e:0b20` for an Xbox One S pad, which their records list as
    Bluetooth's; in the app, the ids XInput gives tell the engine the same, and its device line says
    so (see Engine messages). What Chrome names a pad on the adapter, and which ids XInput gives one
    there, its own or the adapter's, is for a check once an adapter is on hand; Chrome's list holds
    neither adapter's ids.
  - **Through the browser** the grips play through the Gamepad API's dual rumble and the triggers
    through its `trigger-rumble` (`leftTrigger`, `rightTrigger`, from 0 to 1, beside the grips'
    magnitudes), which Chrome has offered since version 126: on Windows to those ids alone, playing
    it through Windows.Gaming.Input, and on a Mac, from Chrome 148, wherever Apple's framework
    reports actuators in both triggers, which Chromium checked with a Series pad over Bluetooth.
    Safari keeps it behind a setting only its tests turn on, and Firefox has no effects at all, so
    there the card says the browser cannot play them, in place of their rows. padbench writes nothing to the
    device Windows makes for a wired pad, so where WebHID reads the pad through it, Vibrate chooses
    the pad's Gamepad API reading, where the browser rumbles it, and opens the test there (see Pad
    tools). In the app, the triggers play through the engine's `rumble`, which sets their motors
    beside the grips' (see Engine messages).
  - **On a phone,** the motor test's card stands first under the drawing, over the other cards, as
    on Nintendo's stage.
  - What the Elite's trigger locks, which shorten its triggers' travel, do to their readings is for
    a test with one to find. In All, such a pad keeps its drawing but has no motor test.
- **Stages share their parts.** Each part of a family's stage is a panel there because the pad has
  what it tests: the light card for lights padbench can set, and a test of what the triggers or the
  motors can do, each a card among the stage's cards. So Nintendo's stage reuses the PlayStation
  stage's arrangement, and Xbox's reuses Nintendo's, each adding a panel only for what is theirs
  alone, and the three share one motor test:
  - **The motor test,** which Vibrate opens on the PlayStation, Nintendo and Xbox stages in place of
    the vibration test, since it plays each motor on its own as that test does, at any strength, and
    on a pad that takes it at any frequency too (see Vibration test). It is one card, Vibrate, cut
    as the stage's cards are, among them: its strength, from nothing to full in twentieths, and
    where its source plays the grips' motors at a frequency, their frequency, along the steps they
    take, as sliders every motor shares; and a row for each motor, each grip's and on an Xbox pad
    each trigger's, two side by side where the card is wide. Each row has Play, which plays its
    motor for four seconds, counted again from each move of a slider, the sliders playing as they
    move while it plays, and reads Stop with the seconds left until it is pressed again or the time
    is up; and Sweep, which plays it alone and climbs in four seconds: a motor with a frequency
    climbs that, from its lowest to its highest at the strength set, the frequency slider following
    it, and one without climbs its strength, from nothing to full, its button showing the frequency
    or the strength reached, until it ends or is pressed again. A worn spinning motor starts late,
    so the strength at which a sweep is first felt shows its wear, and the button says it as it
    climbs; nothing asks the player what they felt. One motor plays at a time, the others resting,
    so each is felt alone, and the drawing shows the one playing (see Controller drawings). Nothing
    plays until the player asks, and closing the test, choosing another pad, or hiding or closing
    the page stops it. While it plays, the page asks for the motor again every half second, for a
    second each time, so a motor outlives no page that went away: WebHID stops it when that time is
    up, and the engine at its deadline, at most five seconds on, and as it exits. It plays through
    the source reading the pad, as the vibration test does (see Pad tools): the Gamepad API's dual
    rumble for the grips and a Switch Pro Controller's actuators, at frequencies the browser sets
    for those (see Nintendo's stage), and `trigger-rumble` for an Xbox pad's triggers, where the
    browser offers them; and WebHID's and the engine's writes, a Switch Pro Controller's tones
    through its HD rumble (see Nintendo's handshake) and a DualSense's through its audio (see The
    DualSense's haptics), on a Bluetooth Sony pad in its reduced mode only after the warning (see
    Dialogs), since the first write switches it. Motors its source cannot play are said in a line in
    place of their rows; where the source can play none of the pad's, the card says so in place of
    the sliders. A phone shows the same card, first under the drawing, or held sideways, in Sticks'
    and Buttons' place.
  - **No stage of their own:** the DualSense Edge, which takes the PlayStation stage as it joins
    (milestone 9); arcade sticks and leverless boards, which have nothing to set, and whose own
    checks, the SOCD check and the fighting-game test, padbench has already; third-party pads, which
    take the stage of the family they present as, as the Tarantula Pro takes the PlayStation stage,
    while what they claim beyond it, such as an 8 kHz rate or Hall effect sticks, is what the tester
    measures of any pad; and Valve's Steam Controller, drawn as itself (see Controller drawings),
    whose motors the vibration test plays (see The Steam Controller), and the Steam Deck's own
    controls, which padbench reads later (see Later).
- **Connection and battery,** together between the pad's shoulder buttons, L1 and R1 or LB and RB,
  centred above its top edge, like a phone's status bar (on a board, in its top left corner, level
  with its small buttons), wherever the source reports them: USB, Bluetooth or a dongle as its icon
  alone, its name in the icon's tooltip and for screen readers, so the line fits between the
  shoulders however small the drawing; and the pad's own battery, its icon with a bolt while it
  charges, and its level. A level is shown as the share of its most it reaches, except the lowest,
  which is under the first step rather than empty: "<10%" for a DualSense's 0, which means 0 to 9%.
  A battery reporting a fault, or a status padbench cannot read, has no level to show, and the
  Controller tab says which. The Gamepad API reports neither, so through it nothing shows, unless a
  model record tells the connection from ids that differ by it, as an Xbox pad's do over Bluetooth.
- **The directions' toggle,** on a leverless board's drawing alone, in its top right corner, level
  with its small buttons and as far in from its right edge as the connection stands from its left,
  clear of the notices, which sit over the drawing's foot: two segments, a round button and a key,
  each with an arrow on it, named in its tooltip and for screen readers, Round buttons and Keyboard
  keys, which draw the directions so. It sets the layout remembered for the device, Leverless or
  Leverless, keyboard keys, which Layout lists as one (see Layout), since nothing a board reports
  tells the two apart. Press times stand clear of it, as of every control.
- **The label sets,** Xbox, PlayStation and Nintendo, as a row of segments centred on the drawing's
  top edge, on every drawing but a pad's own, which prints its labels: on a pad or a fight pad above
  its body, between the shoulders and over the connection and battery, and on an arcade stick or a
  leverless board on its case's rim, above the small buttons; at the top, since the notices sit over
  the drawing's foot, and the layout notice asks after the labels. On a small drawing, as a phone's,
  PlayStation reads PS, so the row keeps between a pad's shoulders; its name for screen readers
  stays whole. A segment draws the pad with that set's labels, remembered for the device with its
  layout (see Layout), and Layout's tooltip names it.
- **Notices,** at the foot of the stage, one at a time, the most important first: in the app,
  "Keyboard capture is on" (see Keyboard source), which stays as long as capture does, with the
  button that turns it off; a recording being made (see Recordings), which stays as long as it
  records, with the pad it records, how long it has run and "Stop and save", and once it stopped by
  itself, why, with "Save" and "Discard"; the recording open, whether it plays, has ended or stopped
  at a damaged line, with "Close recording", and a file refused as no recording this padbench can
  play, until its X dismisses it; how long the browser passed on no input from a pad shown while its
  tab was hidden, minimised or covered for a second or more, or in WebKit its window was not in
  front, so nothing pressed or moved then is measured, with the advice to keep the tab in view,
  until its X dismisses it; a pad padbench names but cannot read (see Known limits), as a DualShock
  3, saying it is not supported, and why, "PadBench does not support the DualShock 3. It sends
  nothing until it is asked to, which PadBench does not do, so nothing pressed on it shows here.",
  alone of the notices about that pad, until the pad changes, as a copy that reports by itself
  would; a pad whose buttons are only numbered, since no map names them (see Model matching),
  with the way to what names them: the four presses that guess them, which it opens in their
  dialog, for a pad WebHID reads or the Gamepad API numbers as a HID pad, and Check every control
  for one it numbers otherwise, the notice saying too, where the browser does not number it as
  Chrome does on Windows and macOS, that the browser does not say which is which and Chrome or Edge
  on Windows or a Mac does; a pad whose
  buttons a guess names, which says some may be wrong, with Check every control, which names each
  control from what is pressed (see Sending a pad's details); a layout that may be drawn wrong
  ("Drawn as a pad with Xbox labels. Not right?"); a device the Gamepad API lists that the source
  set aside as no controller (see Reading the Gamepad API), as a headset, by its name, the last the
  browser lists where there are several, only while no controller is shown, on the landing, since
  beside a controller nobody wonders why nothing shows and the notice would cover its drawing, "HyperX Cloud III Wireless
  doesn't appear to be a controller, so PadBench doesn't show it.", or of one that gives no name,
  "A device this browser lists as a game controller doesn't appear to be one, so PadBench doesn't
  show it."; then the Windows app, where the browser falls
  short for this very pad: an Xbox pad, or any pad in a browser without WebHID. "+n more" says
  others wait, and "Not now" hides any but the first, remembered in local storage. "Not now" is an X
  at the far end of the message's line, named "Not now" for screen readers; the action to take sits
  under the message, at its start, so one is never pressed for the other.
- **Cut corners** mark the stage's cards and the notices, as they do the dialogs: the
  top's start and the bottom's end are cut, drawn on the card's pseudo-elements. Controls take
  them too, smaller: buttons a 6-pixel cut, and the bottom bar's small controls 2 to 4 pixels. A
  row of segments, such as the pad's source, is cut as one group, at its outer corners only, never
  segment by segment. Tabs, table rows, menu items, links, checkboxes, radio buttons, dropdowns
  and the player lights stay square: they are lines of text or cells rather than objects, and a
  dropdown can draw nothing past its box. The cards' outline is a ring on their pseudo-elements,
  so focus rings are never clipped, and forced colours swap it for a square border. Every browser
  draws them alike, Chrome, Safari and Firefox, at every pixel ratio, with nothing only one of
  them has: a control is clipped to its cut shape, with room left round its straight edges for a
  glow, and each cut edge is a band whose two sides are both clipped edges, never a thin line
  turned on its side, which a screen at 1.5 times draws broken. Its pseudo-elements fill the band
  in its border's colour and style, so whatever recolours its border, being chosen or disabled,
  recolours them too, a dashed border's band masked into dashes. Its focus ring lies over its
  edge, inside the shape, its cut edges taking the ring's colour, so the ring follows the cut.

### The cards

Beside the drawing and under it, the cards, cut as the stage's cards are, show what the pad does as
it is used, which is what the tester is for, and the details panel what the pad is and how its
source reports it:

- **Buttons,** for every controller: a tile for each control, in the screen's order and the label
  set it is drawn with, as many to a row as fit, all of one size, so they line up whatever their
  labels say and a press never moves them; a label too long for its tile is cut short, and said in
  full in its tooltip and to screen readers. A tile is dashed until its control is first pressed,
  since the pad connected, and solid, in a lighter line of the accent with its label in the accent,
  from then on, so the controls still to press stand out without a count; while its control is
  held it is lit as the control is on the drawing, filled in the drawing's lit colour, its label
  dark. The tiles are square, as cells are, uncut. Nothing is counted in words, and how long each
  press was held shows by its control on the drawing (see The stage). A table of a row per control,
  about 19 rows for a pad, could never fit under the drawing, and tiles can stand in a wide card or
  a tall one. The card is as tall as its tiles, whose number no press changes. A tile is a button: a
  click, or Enter or Space on it, rings its control on the drawing for two seconds, as the check of
  every control rings the one it asks for, so a label on the card is found on the pad; the tiles are
  one stop for Tab, and the arrow keys move between them as they are laid out, a row at a time up
  and down, with Home and End at either end. Its head holds only its title and its "?" (see Help
  center), which says what the tiles, chatter and the press times show, with Read more to Help's
  Buttons article, which says how each source's readings bound what it can see too, so the card
  carries no notes.
  Where each control sits in the pad's report shows only in the Raw tab (see Details panel).
  - **A held control's tile** is filled, bold and ringed, so the pressed state has a cue that is not
    colour, and the Buttons card is the screen reader's view of the drawing (see Accessibility):
    each tile says its control, whether it is held or not yet pressed, whether it chattered, and how
    long its latest press was held.
  - **A trigger the stage draws a meter beside** (see The stage) says how far it is pulled in its
    tile too, as a fill from the tile's foot and, while it reads above 0%, its percentage there, as
    its meter shows it, and is dashed until it is first pulled past where it counts as pressed.
  - **Chatter:** a bounce is a control released and pressed again within 10 ms. It is counted where
    the source reads every change, or reads more often than every 4 ms, as the engine reads an
    XInput pad, every millisecond. A control that chattered has its tile ringed in the bad colour,
    with a mark in its corner, so it is told by more than colour, and the card needs no line of its
    own on chatter; the Raw tab's "Every bounce" lists them, the latest first, each with its
    control, how long it was let go and how long ago, up to the latest 50 (see Details panel).
    Through the Gamepad API, read once a frame and never more often than its browser polls, every 4
    ms at best, a bounce falls between readings, every time at 60 Hz and often at any refresh rate,
    so a count there is no result, and no tile is ringed for one. The card says nothing of it, since
    the pad tools' source segment offers WebHID where it could read the pad (see Pad tools).
- **Sticks,** for a pad with sticks, but not one drawn as an arcade stick or a leverless board,
  whose drawing shows none, and whose lever or buttons, where they give a stick, give it only an end
  or its rest, which the figures cannot measure: the left stick's circle and its figures, the
  figures' names between them in small capitals, then the right stick's figures and circle, side by
  side where the cards stand one under another under the drawing; beside the drawing, two to a row
  under it and on
  a phone, the two circles stand over the figures, each stick's under its own, a little smaller
  beside the drawing and two to a row, so a column of cards keeps to a laptop's screen. The traced
  gate is what Edge and Average error measure, and the disc at its centre is Drift, so the circles
  and the figures explain each other. Under each circle, its X and Y while the stick is moved, as
  the drawing lights it (see Controller drawings), signed to two decimals, "+0.73", up counting as
  positive, as other testers show them; at rest they fade out, keeping their line, so nothing moves
  as they come and go, and screen readers hear "At rest" there. Each stick's figures are a column
  beside its circle, as wide as its longest figure and no wider, so the card takes no more room than
  they need, with a row for each of, Drift's, Dead zone's and Edge's names each with a "?" after
  it, Edge's saying what Average error above it is too (see Help center):
  - **Drift,** with High after it in words past 10% once two releases agree, unless it is an
    estimate (below; see The stage);
  - **Dead zone,** the smallest dead zone, set in a game, that keeps the stick's rest from moving
    anything (see The stage), shown as "≥ 9%", since a game's own may be larger. It shows once two
    releases agree on the drift, as High does, and a dash until then; an estimate carries its ≈.
    Screen readers hear "Dead zone to set in a game: 9% or more". Its "?" says that it is a
    setting for a game, or for Steam's or the maker's own software, and not the stick's own dead
    zone, the smallest push it reports, which the games under Games measure (see The first-person
    shooter test); that the larger it is set, the more of the stick's small movements a game
    loses; and that it hides drift without mending it, which on a DualSense or a DualShock 4 a
    calibration may (see Stick calibration);
  - **Average error,** named "Avg error", how far its reach is from full travel over the sectors it
    reached, which a round gate and a perfect stick make 0%: the root mean square, as joypad.ai and
    hardwaretester.com take it over the same 32 sectors, so a pad reads the same here as there,
    where a plain average would read lower and weigh the sectors furthest off less. Shown only once
    Edge, under it, shows the reach, since before a full turn flicks and part pushes fill sectors
    only part of the way, and the average would be mostly theirs. Screen readers hear its name in
    full;
  - **Edge,** the least and the most it reached along its edge, once it has reached into 90% of its
    sectors, and until then "Rotate slowly", last, since it is the longest. Where its least is
    under 100%, its "?" ends with the outer dead zone that makes up for it, 100% less the least,
    rounded up to a whole percent: in a sentence, "An outer dead zone of 7% lets every direction
    reach full", since games name and count that setting too differently for a bare figure on the
    card.

  A sector that reached less than both its neighbours, by more than 10% of the travel, is left out
  of both, as one a quick turn skipped, which keeps what a flick or a part push left in it: a worn
  stick falls short across a run of sectors, never in one alone, and a gate's own shape is lowest
  where it is flattest, as a square gate's is in the middle of each side, 4% under its neighbours. A
  squarish gate's corners raise the average, and reach past full travel on the diagonals is normal
  for one, so neither is graded (see The stage).

  A stick declared with a range padbench assumed, where the pad keeps a calibration that was not
  read (see Engine messages), measures only an estimate: each of its figures reads with ≈ before it,
  as "≈7.7%", and its drift is never High, much of it being how far the pad's own centre sits from
  the middle the range assumes, which the calibration would take away. A note across the card's
  foot, its ≈ hidden from screen readers, says why, and where the calibration is read: through
  WebHID in Chrome or Edge, or in the app, where the browser's Gamepad API gives none, as for a
  Switch 2 Pro Controller (see The Switch 2 Pro Controller); through WebUSB, for a Switch 2 Pro
  Controller WebHID reads set up already, with Allow through WebUSB, or Try again, under the note
  (see The Switch 2 Pro Controller); by plugging the pad in again, where WebHID or the app read none
  otherwise, as from a pad set up before it was opened; and, for a recording, that it was recorded
  without it. The figures of a stick declared with the pad's own calibration carry no mark and no
  note; the Controller tab says which it is, under Stick calibration (see Details panel).

  The values and figures change at most ten times a second, in cells that never resize with what
  they say, and the circles are sized from the stage alone (see Layout). Like the circles, the card
  keeps the left stick on the left in every language. Reset, at the head's end, forgets both
  sticks' traces and releases, and the axes' lowest and highest, which are measured again; the "?"
  beside the title says what the circles and their figures show, and the note on estimates has its
  own, each with Read more to its part of Help's Sticks article, so the card carries no other
  note. The circles are
  canvases, hidden from screen readers, so the card's text is the sticks' view for them.
- **Opposite directions,** for a pad drawn as a leverless board, or the keyboard, with a d-pad: in
  the Sticks card's place, which these have no sticks for, what the pad does with left and right,
  and with up and down, held together, as the Controller tab shows it (see Details panel), Not
  checked until the SOCD check or play says, with Check, which opens the check, and its "?", whose
  Read more opens Help's article on SOCD.
- **Polling rate,** where the source counts a rate, through WebHID and in the app, never through the
  Gamepad API: in Hz, the latest, and at the end of its line, in smaller type, the highest since the
  pad connected, and where it counts anything but every report, a word on what. Every report,
  through WebHID or the engine, needs none: the figure is the pad's polling rate. An Xbox pad in the
  app, whose state XInput passes on only when it changes, says "Rotate a stick to measure", since a
  moving stick changes in every report, so the rate then reaches the pad's; a count capped by the
  browser's polling says so. The highest is a rate the pad kept for two readings in a row, so a
  count that jumps for one second, as an XInput pad's packet number can, is not taken for one, and
  it never shows below the latest. Where every report's time is known, from the latest 2,000
  intervals between reports, the last two seconds at 1,000 Hz, the median, the jitter, named "Jitter
  (p99−median)", and the longest gap, each in milliseconds to a hundredth and set right, so their
  points line up, Jitter's name with a "?" after it, and a histogram of those intervals, which says
  how many were longer than it reaches, on a line it keeps while none were, so the card never
  changes its height as they come and go, and is named for screen readers by how many it counts and
  their median. Where the card is wide, the figures stand under the rate and the histogram beside
  them; where it is narrower, the figures beside the rate, the highest under it, and the histogram
  under both, so the card is no taller than it needs to be; and where it is as narrow as the cards
  in one row or two to a row, all one under another, the histogram low, so the card is as tall as
  the others there. The intervals need every report's time: WebHID passes each one on, and the
  engine's full stream does, so the card asks the engine for it while it shows, and gives the
  thinned stream back after. An XInput pad's state changes are not reports, so it has its rate
  alone. The "?" beside its title says what the polling rate is and what the source counts of it,
  every report, state changes or as often as the browser polls, by the contract's value (see Help
  center). Why there is no latency figure is Help's to say (see Known limits).
- **Motion,** where the source reads the motion sensors, through WebHID and in the app, never
  through the Gamepad API: what the sensors read rather than only the tilt they imply. A 3D pad,
  turned as the controller is, carries the accelerometer as an arrow from its centre, its direction
  and its length in g: a pad at rest points it straight down at 1 g, and moving the pad stretches or
  shrinks it. The gyroscope is three curved arrows round the pad's own axes, each sweeping further
  and brighter as that axis turns faster, in °/s. The six values scroll as traces over the last five
  seconds, the gyroscope's and the accelerometer's in a plot each, every axis in the colour of its
  turning arrow, with no legend, each plot's range growing and shrinking in steps with what it shows
  (±90 to ±2,000 °/s, ±2 to ±16 g): on the pad's right, one over the other, at any width off a
  phone, and under it on a phone, and in the Raw tab too (see Details panel). Under the drawing,
  beside Polling rate, the card is as wide as the drawing. Beside the traces, the pad is small,
  about a third of the card's width, in the proportion it is drawn to fit with a little room for its
  arrows, so in one row the card is as wide as the others and, two to a row, no taller than Polling
  rate beside it; on a phone, over the traces, its box is wider than tall, as a pad lying flat is.
  Recentre, at the card's head, turns its yaw back to zero. The tilt and the sensors' values are
  figures for the Raw tab, so the card keeps to what can be seen at a glance; the pad and the traces
  are canvases, hidden from screen readers, so the card keeps its pitch, roll and yaw for them
  alone.

  The 3D pad adds up the gyroscope's turns in all three axes at once, each row's over the time the
  sensors' own clock gives, or the rows' times for a pad with no clock, so a turn made while the
  pad is tilted is followed, and a pad put back where it was is drawn where it was. While the pad
  lies still, the gyroscope's drift is measured, and taken out of what is added up from then on.
  Gravity pulls the tilt back true whenever the accelerometer reads close to what it reads at rest,
  gently while the pad moves and within a second while it lies still, so a push or a shake never
  tips it. Yaw, the turn about gravity, has nothing to hold it, so it can still wander slowly;
  Recentre turns it back to zero, facing where the pad faces now, and leaves the tilt to gravity.
  Pitch is the nose's rise, roll the right grip's rise and yaw the turn about gravity, read off the
  pad as it is turned.

Each card has a "?" beside its title, which says what it shows, with Read more to Help's article on
it, and none opens anything else, so the cards carry no notes but the Sticks card's on estimates
(see Help center). Every card is cut at 12 pixels, the cut at
its top drawn a little heavier in the accent, as a notch, and its name is set in small capitals in
JetBrains Mono. Polling rate and Motion are marked in violet instead, a faint tint, a violet edge
and a violet notch, since they show what WebHID and the app add, which most testers cannot; the rate
itself stays in the accent's colour, as live input does.

For a pad with Polling rate or Motion, the cards stand at the stage's foot, under the drawing,
wherever the stage is tall enough that the drawing keeps at least the size it would have beside
them, as on a large monitor or a tall window: in one row where they fit side by side, in the stage's
middle and of one height, Sticks, its circles over its figures, Buttons, Polling rate and Motion,
its traces beside a small pad, each 19rem wide, or as little as 18rem where the row needs it,
whichever of the four the pad has; or else two to a row (below). The drawing stands in the stage's
middle over them. Where the stage is too short for that, as on a laptop, but wide enough for the
drawing to keep 30rem beside a column of 26rem, or for a pad with Motion, which stands under it,
32rem, the cards stand beside the drawing and under it, together in the stage's middle rather than
at its ends, as much room at either side of them as at the other, and over them, under the heading,
as under them: in that column at the drawing's end, from its top, Sticks, its circles over its
figures, over Buttons, and Polling rate under them; and Motion right under the drawing, level with
Polling rate and as tall, so the two rows line up, the drawing as tall as Sticks over Buttons, and
smaller where it would be taller. So at 1440 by 900 the stage needs no scrolling, and at 1366 by 768
or 1280 by 720 neither, with the cards scaled down a little (below); and where the stage at its foot
would leave the drawing less than its least, the cards stand beside it on a stage narrower than
those widths allow at their full size, scaled down as the column and the drawing's room need. For a
pad without Motion, the cards are a column of their own there, Polling rate under Buttons, and the
drawing keeps about 55% of the stage's height, however tall the cards grow beside it. The drawing's
column is as wide as the drawing with its meters, or 32rem for Motion under it, and Motion as wide
as that column. Sticks is over Buttons there, and comes before it for Tab and screen readers. A pad
with nothing in the Sticks card's place has Buttons there alone. Elsewhere, for a pad with only
Sticks and Buttons, which leave nothing to stand under the drawing, or where the stage is narrower,
as on a small laptop with the details panel docked or a tablet held upright, the cards stand under
the drawing, which is larger there: two to a row where two fit side by side, in a block of their own
at the stage's foot, in its middle, each card 19rem wide rather than stretched to the stage's ends,
Sticks, its circles over its figures as on a phone, beside Buttons, five tiles to a row, and Polling
rate beside Motion, as tall as each other, a card alone in its row, Buttons with nothing in the
Sticks card's place or Polling rate without Motion, across both. Narrower still, they stand one
under another, Buttons first, each as wide as the Sticks card, in the stage's middle rather than
stretched across it, the Polling rate's histogram beside its figures and the Motion card's traces
beside its pad, where they fit; where the stage is narrower than the Sticks card, as beside the
docked details panel in a small window, that card stands its circles over its figures across the
stage, as on a phone, rather than run past the stage's edge. Cards that share a row are one height.
On a phone held upright, where only the Gamepad API reads pads, Buttons and Sticks stand one under
another on the stage, which scrolls with the page, each across it, Buttons' tiles narrow enough that
a standard pad's take two rows; held sideways, Sticks and Buttons stand beside the drawing, each a
column as tall as the stage (see Layout). Each card is as tall as what it shows, with no room kept
for a card or a figure that might come. Choosing a pad's source, which brings Polling rate and
Motion or takes them away, moves the cards as they then stand.

The cards take the room they need, since they are what the tester is for, and the drawing takes the
room they leave. Under the drawing, in one row, two to a row or one under another, it is as large as
the height they and the heading leave, never more than 22rem one under another, and never wider than
the cards' block under it, so it never stands over them as a head too large for its body: two to a
row, a large drawing is held to the two cards' width; in one row, four cards are wider than any
drawing, but three, as for a pad without Motion, can be narrower; one under another, to the cards'
column. Where that leaves room to spare, as on a large monitor or a tall window, the cards grow,
scaled as a whole, their text, tiles and circles with them, up to 1.4 times, and no wider than the
stage, as long as the drawing, as wide as they are, still fits the height they leave; what is left
after that stands half over the drawing, which stands right over them, and half under them. Where
the stage is short, the drawing grows smaller first, down to its least, and only then do the cards
scale down as a whole, beside the drawing too, as little as keeps the stage from scrolling and never
under 85%; past that, the stage scrolls (see Layout). The scale, as the drawing's size, comes from
the stage's size and the cards' own sizes, never from what the pad sends, and the cards are laid out
as at their full size whatever they are scaled to, so a scale never sends a tile to another row.
Once made smaller, the cards never grow back to a scale they left until the stage's size, its pad,
the panels' cards that show or the heading change: their words wrap a little differently at each
scale, so how tall they stand moves with it, and a scale that grew back would move them back and
forth. A scale they have not stood at they grow to, as when they change arrangement and are first
weighed by how tall they stood before it, so a stage reached by resizing stands as one loaded at its
size.

The panels the PlayStation, Nintendo and Xbox stages open (see The stage), the light test, the
trigger test and the motor test, are cards too, cut and headed as the others are, each with its "?",
about as large as the card whose place it takes, so the cards keep their arrangement: while one
shows, Polling rate and Motion step aside, nothing in them being needed to test lights, triggers or
motors, and the panels' cards come first, right under the drawing, the cards the player opened them
for, and the first that Tab reaches after the pad's tools. Where the stage has room for them all,
under the drawing, the panels' cards still leaving the cards their full size and the drawing its
least, as on a large monitor or a tall window, nothing steps aside: the panels' cards stand in a row
of their own right under the drawing, over the others, in one row side by side in its middle, two to
a row over Sticks and Buttons, which keep their place, and one under another first. The stage tries
them so on how tall the cards stood without them and about how tall a row of them is; once laid out
so, they stay so while the cards fit even scaled down as far as they go, so a card that grows as it
is used moves nothing, and where they no longer do, Polling rate and Motion step aside until the
stage, its pad or its panels' cards change. Otherwise, in one row, they stand ahead of Sticks and
Buttons, the first 32rem wide and the second as Polling rate, or for a pad without Motion, the first
as Polling rate unless it needs more. Two to a row, they stand over Sticks and Buttons, one across
both columns or two side by side; where the first needs both columns, as the trigger test's two
parts side by side do, and a second comes, the two stand one under the other and Sticks and Buttons
step aside, so the block keeps two rows. Beside the drawing, the first stands under it in Motion's
place and the second under Buttons, the two of one height; for a pad without Motion, they stand
under Buttons. One under another, and on a phone held upright, they come first too, under the
drawing; on a phone held sideways, across Sticks' and Buttons' columns, in their place. A panel's
card that opens moves nothing that has room to stay: the cards keep their scale and the drawing its
size and place, and the room under the cards takes what the card changes; where the cards then need
more room than before, the drawing grows smaller, down to its least, and then the cards, rather than
have the stage scroll.

Before any pad, each card waits with a dash, the Sticks card with its circles empty, Buttons with a
standard pad's controls as dashed tiles; on the landing the four stand side by side
instead, two to a row in a window narrower than 45em, a phone's or a computer's, each up to 17rem,
wide enough for its line, and the row centred
under the pad, so the landing names what WebHID adds too, and the empty pad keeps its room above
them. Each says in a line what it will show ("Every press, and any that counts twice.", "Drift,
reach and roundness.", "How often, and how evenly, it reports.", "A 3D pad that moves with yours."),
over a small picture of it in its own parts, played in step with the empty pad's demo: the Buttons
card's tiles, dashed until the pad's buttons are pressed, then lit, then marked in a lighter line as
pressed so far; a dot going round each stick's dashed circle as it turns; a histogram's bars rising;
and two boxes of a solid hairline, as tall as the tiles' two rows, each with three traces in three
greys, mixed as a real pad's are and drifting slowly, a sketch of the Motion card's traces rather
than readings. The four are as tall as the tallest, so a line that runs to two in one leaves the row
even. They play the demo's three rounds with it and rest with it, on what it showed them: the tiles
it pressed marked and the histogram's bars up, their third round stopping a tenth short of its end,
before the loop would clear the marks and lower the bars. The demo's button pauses them with it, and
with reduced motion they stand still. Under the four, chips name what else padbench tests once a pad
comes: Vibration, Lights and PS5 adaptive triggers.

### Details panel

Which source reads a pad is said in its tools, by the segments where there is a choice (see Pad
tools), and in What it is, in its Controller tab, with what can be done about it: never under its
name or at the panel's head. The panel shows no name either, since the stage's heading names the
pad: its own heading, the pad's name, with the source where several read pads, is for screen
readers alone.

Its tabs, in order, each an icon over its name in small type, so the names fit the panel's width in
more languages; where the row has no room for them, as a language's long words can leave it, the
icons alone, each named in its tooltip and for screen readers; a phone has no details panel, its
menu holding the same tabs, before Settings (see Layout):

- **Controller:** the pad itself, one part under another, in this order. The pad's name on the stage
  opens it at the top.
  - **What it is,** under no heading but one for screen readers, since it starts the tab: its
    model, or failing one its maker, where its ids are its own, and its family; what it presents
    as, and in which mode; its name; its ids, with whose they are by name, as "054c:0ce6 (Sony
    DualSense)": the one pad whose record lists them as its own, or else the lists' name for them,
    or else the maker behind the vendor id (see Model matching); under the ids, the source reading
    a pad, as "Read through": WebHID, with Forget, which forgets the pad in WebHID, after which the
    Gamepad API reads it again where the browser lists it (see WebHID: opt-in, pad by pad); the
    Gamepad API, with Use WebHID where WebHID could read the pad, which chooses WebHID on it as its
    segment does; the engine, in the app; or for a pad played back, "Recorded through" its source,
    and from which recording. Under the source, for a Bluetooth Sony pad WebHID reads in its reduced
    report, "Switch to its full report", which says so when the pad did not switch; and where the
    Gamepad API reads a pad with controls it leaves out, a line naming them and where WebHID reads
    them instead. Then its connection; its report rate, wherever its source counts one, through
    WebHID and the app's engine, for an XInput pad in the app its state changes a second, and
    elsewhere "Not measurable here", but for the keyboard, which sends no reports, with a "?" that
    says what the source counts, by the contract's value (see Help center); its battery, lights,
    and the colours a Switch Pro Controller stores, in hexadecimal, which a copy may not; its Stick
    calibration, with its "?", where its stick axes say whose range they are measured against (see
    Engine messages): "Read from the pad", "None read, so the sticks' figures are estimates", as
    the Sticks card marks them, or read for one stick alone, which Copy details says too, and
    nothing for a pad whose reports fix its sticks' range; "Which pad is this?" or "Not this pad?"
    (see Model matching); its layout, on a pad that has a Layout (see Pad tools), as "Pad · Xbox"
    with Change, which opens the choices the stage's Layout does, whatever proposed the layout and
    whether or not the stage has a notice about it; for an XInput pad (`045e:028e`, or no ids and
    Chrome's name for an XInput pad) whose layout nobody has chosen, a line under it asks "A stick
    or a leverless board? Choose its layout.", which goes once one is chosen, Pad too, since a
    GP2040-CE board in its default mode says nothing of what it is; its spec sheet, with Load specs
    (see Spec sheets), or "No specs yet · Tell us", which opens Feedback; and what padbench can play
    or set on the pad, by what it presents as, each under its pad tool's name with what it is on
    that pad (see Pad tools): on a DualSense, Vibrate, "A voice coil in each grip", Light, "Light
    bar and player lights", Triggers, "Adaptive L2 and R2", and Calibrate, "Stick centre and
    range, kept in the pad"; on a DualShock 4, Vibrate, "A motor in each grip", Light, "Light
    bar", and the same Calibrate; on a Switch Pro Controller, Vibrate, "A linear actuator
    in each grip", and Light, "Player lights and Home ring"; on a Switch 2 Pro Controller, the same
    Vibrate, and Light, "Player lights"; on an Xbox pad with trigger motors, Vibrate alone, "A motor
    in each grip and in each trigger", since Windows runs its light (see Light test); and on any
    other pad, Vibrate alone, "Each motor on its own, then both". Each is listed where the source
    reading the pad plays or sets it, as the pad tools do, and where the Gamepad API reads the pad
    and WebHID would, "through WebHID", which the source's Use WebHID reaches, with no button of its
    own. What neither reaches is left out, with no reason given, and so is everything for a pad
    played back, since nothing can be sent to a recording. For the keyboard, its test area and key
    mapping follow (see Keyboard source), unless it plays from a recording. Its rows read as a
    table: each over a faint line, the label muted and in smaller type, the value heavier, in the
    text's colour.
  - **Its details, to send:** Copy details, and Check every control, which records the pad while it
    walks through each control in its guide, then shares or saves the file, the pad's details
    inside it (see Sending a pad's details).
  - **Opposite directions (SOCD),** once something is known of them: what the pad does with left and
    right, and with up and down, held together: both reported, neutral, last or first pressed wins,
    or one direction that always wins, with Check again, which opens the check; until then nothing,
    since Games has the check, and a leverless layout or the keyboard the Opposite directions card
    (see The cards). Watching alone proves only that both were reported, which is counted while the
    pad is used and stands until a later check. The rest takes the SOCD check, in a dialog of its
    own, which Games and the card open: a guided check of eight steps, each holding a direction,
    adding or letting go of its opposite, and pressing an attack button as a marker. The check is
    handed a report at a time, once all of its changes are in, since a source hands a report's
    changes over one by one, the attack buttons before the d-pad: a marker is read with the
    directions its report brought, and one direction swapped for the other in a report is never
    both. A step counts only if its first direction was pressed alone before it, reported on its own
    straight after neither or both, and the other not since, and each step that adds is followed by
    one that lets go of the first and keeps the other, which reads the other alone on every board if
    the player held it, so a direction never added is caught; both still reported there asks for the
    first to be let go. One let go too early cannot be caught, so any result but both reported and
    neutral is said to be read as the player held them. The check starts as its dialog opens and
    runs only while it is open: closing it stops it. A screen reader hears each step, why a press
    did not count, even the same reason again, and the results from one live region that is always
    there, and the dialog's one button keeps focus as it turns from Stop checking to Check again and
    back. The keyboard's test area moves into the dialog while the check runs (see Keyboard source).
    Neutral comes with a note that where a pad, or the way it is read, cannot report both at once,
    as a hat cannot (the DualSense's d-pad, Chrome's and Firefox's hat conversion, Apple's
    GameController), neither is what a game receives too. Results last for the connection.
- **Raw,** for every pad, a phone's included: the pad as its source reports it, before padbench
  reads it. In order: what the source reported (the id, the mapping, the buttons and axes; for a HID
  pad its product name and its collections, laid out to be read: each one's usage, as `0001:0005`,
  named where it is a controller's or its maker's own, the input reports it declares, as the raw
  report view captions them, and its items, folded away under their count, in a table of their
  report, size in bits, count, usages, logical range and the flags that set them apart, scrolling
  sideways where the panel is narrower; the device key and the model it is recognised as, whether
  button changes are complete or sampled, and what the polling rate counts, each with a "?" chosen
  by the source's value), the pad's touchpad and battery as read, and whether its motion is read,
  and calibrated by the pad's own calibration or so approximate, its values being in the tab's
  motion section, the first of the three not read, or read only once the pad is switched to its
  full report, with a "?" that says why, by that value (see Help center); for a pad with touch
  sensors, those touched, by name, or that none is; and for an engine pad the axis rows and the
  motion rows the page receives a second, beside "Send every sample (no thinning)" (see Engine
  messages), counts that through WebHID, where every row reaches the page, would only repeat the
  report rate; Record, which records the pad to a file, unless it plays from
  a recording, and Open recording, which plays one back (see Recordings); the buttons and axes live,
  as the source reports them, each control by its label beside where it sits in the pad's report
  ("B6", "[7].5", "A0", "sThumbLX"), which shows nowhere else, and under them, where the source
  counts chatter and a control bounced, "Every bounce" (see The cards); each axis live, with the
  lowest and highest it reached and its raw value, any axis that is no stick's or trigger's among
  them, a numbered one once it has moved, those that have not named on one line, "Not moved yet", as
  a browser lists slots a pad never moves (see Model matching); where the source reads the motion
  sensors, the motion as padbench reads it: the tilt, its pitch, roll and yaw, as the Motion card's
  pad is turned, the gyroscope's three values with its drift at rest once the pad has lain still,
  and the accelerometer's with the gravity they add up to, as figures alone, since the Motion card
  draws their traces; for a pad two sources read, how its two readings compare (see Comparison
  view); and where the source passes on raw reports, the raw report view, with the guided capture at
  its end (see WebHID: opt-in, pad by pad). None of it waits for A B X Y Y B A (see Hidden things).
  A line stands between each two of its sections.

### Status bar

Shown inside the Windows app (`:root[data-app]`) and hidden on the website, where the steady top bar
holds navigation, mode and language, and the web footer holds Help, About, Privacy, Feedback and
conditional source/debugging chips. The bar is set in JetBrains Mono, on
the shade the top bar has too, a step off the ground, as an editor's status bar is.

- **On the left,** "Private by default", in the accent, a link as the others are, which opens
  Privacy, then chips that show only when they have something to say: the input source when it
  needs attention (the app's engine starting, restarting or failed; the Gamepad API needs no
  label), and the debugging details, with Open recording, which opens the system's file picker
  for a recording to play back (see Recordings), and a button that hides them. The chip stays
  while they are shown, so a recording can be opened before any pad connects.
- **On the right,** what is about padbench rather than the pads, in three groups set apart by
  hairlines: the mode as three small icons (Auto, Light, Dark) in a row of slim segments, cut as one
  group as every row of segments is, the one chosen filled and ringed in the accent; the language, a globe and its name with an arrow,
  unboxed until pointed at, as wide as the chosen language's name rather than the longest, a
  dropdown of every language padbench is translated into, each named in itself, the open list
  naming Traditional Chinese 繁體（台灣正體） and the chosen one 繁體中文: the chosen name is drawn
  over the dropdown, which lies under it unseen but for its box, and a language no native speaker
  has reviewed says "AI-translated" in a small box after it, which opens Feedback (see Translations
  from day one); and Help, About and
  Feedback, plain words that light and take an accent underline under the pointer, as an editor's
  status bar has them. The version is in About.

### Dialogs

- **Native `<dialog>`,** opened with `showModal()`, so focus, Escape and the backdrop come from the
  browser. The app shows the same dialogs in its own window, never a new one.
- **A see-through pane** over the screen, which shows through it blurred, under a light scrim,
  with its corners cut and its outline drawn as a ring, so the fill alone tints it.
- **Like an old screen switching on and off:** a dialog opens in a quarter of a second, from a
  point to a bright line across and then to the whole pane, as scan lines fade; it closes the
  same way in reverse. Keyframes draw it, since the minimum browsers lack `@starting-style`, and
  where the system asks for less motion it only fades.
- **Addresses:** About and Privacy keep their own, padbench.com/about and /privacy, prerendered for
  search engines and the Microsoft Store listing, and open as dialogs over the tester, which stays
  as it was beneath them. The others use shallow routing, so Back closes them. The close button,
  Escape and the backdrop go back too; someone who arrived at /about directly goes on to the
  tester instead. A dialog's contents are in the page only while it is open, so the prerendered
  /about and /privacy carry their own text and the tester's page carries none; and their code comes
  with their own pages' first paint, and with the tester's later parts elsewhere (see
  Performance).
- **The set:** About, kept short (what padbench is in a line, the versions, contact@padbench.com,
  in a language no native speaker has reviewed a line saying AI translated it, the donation link
  once it is added, the third-party notices folded away, which name the
  open-source code the website and the app are built with and the lists `models.json` is written
  from, and in the app the update check); Privacy; Feedback (see Feedback); Get the Windows app,
  once its download exists (see Top bar); WebHID, where the browser has none (see WebHID); Input
  sources, the source's details, which a status bar chip opens; the check of every control's
  guide (see Sending a pad's details); the four presses that guess a generic pad's buttons (see
  Model matching); the shoot 'em up test (see The shoot 'em up test); the fighting-game test, the
  first-person shooter test and the racing test,
  larger than the rest, their views able to fill the screen (see The fighting-game test, The
  first-person shooter test and The racing test); the light test, for a pad off the PlayStation
  stage, whose light card holds it instead (see The stage); the stick calibration, which checks a
  DualSense or a DualShock 4, measures its sticks, calibrates them and measures them again, and
  saves only when asked (see Stick calibration); the warning before padbench switches a
  Bluetooth Sony pad to its full report, by the Controller tab's switch or by a write, which names
  the pad, says what changes, until when, and that a running game sees it too, or, for a DualShock 4
  the browser rumbles, that it changes only if the pad is on Bluetooth, which the page cannot tell,
  goes on only when asked, and closes by itself when the pad it names is gone, switched already or
  no longer chosen.
- **The "?"'s explanation is none of them:** a native `<dialog>` opened with `showModal()` too, for
  what that gives, but drawn as a popover by its "?", or a sheet on a phone, with no address, no
  close button and nothing behind it blurred (see Help center, From the tester).
- **In a window narrower than 45em,** a phone's or a computer's, a dialog fills the screen. On a
  phone, which has no status bar, the Settings of the menu at the top bar's end hold the mode, the
  language, Open recording while the debugging details are shown, Help, Feedback, About and Privacy
  (see Layout).

### Sending a pad's details

A player with a pad or a browser the developer has not got can check it from afar: padbench gathers
what it read of the pad, walks the player through every control, and on padbench.com automatically
uploads the check summary, controller details, and any map it produced to `/api/checks` once the
check ends. The local recording is still captured so the player can optionally save or share it on
their device, or copy the details themselves; off padbench.com (in the app or local builds), nothing
is sent anywhere. It is built on Recordings: the same recorder records the pad, the same file holds
it, and the same Open recording plays it back; what it adds is the guide, automatic upload on
padbench.com, optional sharing/saving, and the pad's details in the file.

- **Under what the pad is,** in its Controller tab, where anyone can find it: a line explaining
  that Check every control sends the result and controller details to padbench.com automatically
  (or records and gathers details locally off padbench.com), over Copy details and Check every
  control.
- **Copy details** copies the test details, as Feedback attaches them (see Feedback), with what the
  source reported, as the Raw tab lists it: the buttons and axes the Gamepad API counts, a HID pad's
  product name and its collections whole, as JSON, and whether its touchpad, motion and battery are
  read, with the battery's level but no finger's place, which changes with every report, and, for
  a pad with touch sensors, that they are read, but not which are touched; and what
  the source measures, as the Raw tab lists them, and the controls the drawing shows that have not
  been seen yet, so a button that never reached the page is named. After a check, they also say how
  many steps were done and which controls the friend skipped. The button says Copied for a moment.
- **Check every control opens its guide,** a dialog, full screen on a phone (see Dialogs). It first
  says what will happen and that the recording holds the pad's details, with Start. Then it records
  the pad (see Recordings) while it walks the friend through it, one step at a time: each control
  the drawing shows, in the screen's order, pressed, each trigger pulled until it counts as
  pressed, and then each stick rolled round to its edge, which counts once it has gone past halfway
  in each of eight directions. Each step shows the pad's drawing with the control to use ringed in
  the accent and tinted, pulsing where motion is welcome, a stick's gate for a stick; how far
  along the check is, as "Step 5 of 19" over a bar; and the step in words, the control by its label,
  which screen readers hear as it changes. A control used out of turn is ticked off all the same.
  Skip passes a control that does not respond; Back undoes the latest step done or skipped, which
  is asked for again, a stick rolled round starting afresh, and is disabled with nothing to undo;
  and Stop ends the check early. The check ends when
  every step is done or skipped, at Stop, when the guide is closed, or when the pad goes, and the
  recording stops with it.
- **A pad whose controls are only numbered is mapped,** as a browser numbers a pad it gives no
  standard layout, or the generic decoder one no map names: the guide says so before Start, then
  asks for each stick pushed right, then down, and each control the drawing shows that the pad does
  not name, ringed as above, and takes whichever numbered button or axis answers the step asked
  for, one that answered no step before. An axis answers once it has moved past halfway from where
  it rested as the check began; a trigger is its axis, the whole of it from the end it rested at,
  or the half it moved along where it rested in the middle, as Windows puts two triggers on one
  axis, or, where only a button answers it, that button once it is let go. A stick's axis that ran
  left or up is marked as running the other way. A wrong press takes that numbered button for the
  control asked for, so Back also frees what the undone answer took, the button, the axis or the
  half of one, to answer again. A button the pad has nothing left to answer, every numbered button
  and every whole numbered axis taken, is passed over rather than asked for, and the check's end
  and Copy details list it apart from what was skipped, as not on the controller as read there; a
  trigger and a stick are always asked for. The answers make a map (see Model matching):
  once the check ends, it names the pad's controls in this browser, kept as a guided capture's
  map is; Copy details and the recording's details give it as a record takes it, and list what a
  map cannot say, such as a d-pad on a hat's one axis, with the axis and where it went. A pad left
  with numbered controls after it maps only what is still unnamed, and adds what it maps to the
  map before. A pad named by a guess is mapped as one nothing names, the guide saying it only
  guessed: Start sets the guess aside, so every control the drawing shows is asked for, and the
  map, once it names anything, names the pad in the guess's place (see Model matching).
- **Uploading and optional file saving:** on padbench.com, as soon as the check finishes or stops
  (on any controller, mapped or unmapped), the page posts the check summary (`done`, `total`,
  `skipped`, `absent`), the plain-text details (same as Copy details), and any control map +
  numbering it produced to `/api/checks`, showing the upload status (`Sending…`, `Result sent to
  padbench.com.`, or a fallback note if offline). Done is the primary action once uploaded, while
  Share (where the browser shares files), Save the recording, and Copy details stay available as
  optional secondary actions. Off padbench.com, nothing is sent and Share/Save stays primary. The
  Controller tab keeps what the check found, its upload status, and Share/Save once the guide is
  closed. Browsers share only some kinds of file, Chrome text but not JSON lines, so where a
  `.jsonl` cannot be shared, the same lines go as a `.txt` file, which Open recording opens as
  well.
- **The details travel in the file:** every recording is saved with its pad's details in its
  header, as Copy details gives them at that moment, and with the map that names its numbered
  controls in this browser, where one does (see Recordings), from the check, from Record and from
  the stage's notice alike, so the file alone says which pad, browser and system it came from, how
  the check went, and which numbered control is which.
- **Reading it:** the developer opens the file with Open recording, in a pad's Raw tab or among the
  debugging details (see Hidden things), which plays the pad back as it was read, every panel
  measuring it as the friend's did (see Recordings); a recording saved with a map, from a check or a
  guided capture, plays back named by it; and the played-back pad's Controller tab shows the details
  it was saved with, under "Details sent with the recording".
- **Not offered** for a pad played back from a recording, which has nothing new to record; not
  started, with the reason, for a pad whose drawing shows nothing to ask for; and waiting, with the
  reason, while a recording is being made of another pad or of this one from its Raw tab, since
  one pad is recorded at a time.

### The fighting-game test

A small fighting game drawn in 2D: the player's fighter against a training dummy, as a fighting
game's training mode has one, beside the input history fighting games draw and the commands the
player works through. Every command performed comes out as one of the fighter's moves: 623P a
rising uppercut, 236P a blast of energy, 214K a spinning kick, 360P a command grab. The history
shows what the pad sent, input by input, so a d-pad or a stick that drops a direction shows it.
Like the other tests it is a measurement of the pad dressed as a game: there is no score, no count
of hits, combos or knockdowns, and no reaction time. It is opt-in: nothing watches for commands
until its dialog is open, and it watches only the pad it was opened for.

- **Where:** Games, in the pad tools (see Pad tools), lists Fighting game for a controller with a
  d-pad or a left stick, the keyboard read as a controller included, whose test area the dialog
  holds in a browser (see Keyboard source). The dialog names the pad it was opened for, as the
  stage's heading does. What was performed and the game stay while the page is open, for the pad
  they were played on, and start over for another pad; none of it is kept on the device.
- **The view is still, as every 2D test's is** (see The shoot 'em up test): one stage the width of
  the view, walled at both ends, with no camera to follow the fighters, no zoom and no shake. The
  dialog is laid out as Street Fighter 6's training mode is, and as wide as the first-person
  shooter test's: at its top, what the test is in one line, with the card every game has there
  beside it (see The first-person shooter test); then the dummy's settings on one line, then the
  controls, then the view at 16:9, as large as lets the dialog show everything without scrolling,
  with the commands beside it in a list as tall as the view that scrolls by itself, or under it on
  a narrow screen. Over the view, the dummy's health, the name of each special as it comes out,
  with its command, and down its left side the input history. A Fullscreen button puts the
  controls, the view with its history, and the commands on the whole screen until Escape. How the
  commands are read, the buttons and the dummy are explained in Help.
- **Drawn in detailed 2D,** on a canvas, all in code, with no image files. The fighter is padbench's
  own: a martial artist with a modern look, in a navy baseball cap worn backwards, a sleeveless
  jacket in padbench's teal hanging loose and unbelted over a dark undershirt, wrapped hands, cuffed
  trousers and white sneakers, built from layered vector shapes with outlines and two tones of
  shading, and eased between key poses. The dummy is a padded grey training mannequin with a target
  on its chest, on the same frame. Both jump as a body does: they crouch before they leave the
  floor, push off with the legs straight, draw the knees up over the top, the fighter somersaulting
  in a jump forward or back, reach the legs down, and land low, the knees taking the weight on the
  first frame down. Fast moves leave motion smears, a hit throws sparks and a block a ring, dust
  rises where feet land and slide, and every hit holds both still for a few frames, 6 to 11 by the
  attack's strength, as fighting games do. The stage is a dojo seen from the side at dusk, drawn in
  layers: the sky and mountains through its open back, its paper screens, pillars and lanterns, and
  its plank floor. Drawing reads only the game's state, where each fighter is, what it is doing and
  how many frames into it, so the art can be replaced without touching the game. Where the system
  asks for less motion there are no smears or dust, and the sparks are small.
- **The fighter** walks forward and back, crouches, and jumps straight up, forward and back, leaving
  the ground after 4 frames, in which a special still comes out instead, as a 360 ending upwards
  needs; dashes with 66 and back-dashes with 44; has six normals, light, medium and heavy punch and
  kick, each standing, crouching and jumping, one normal to a jump; throws; and has a special for
  each of the twelve motions. Any attack ends a motion with its special, a punch or a kick, so every
  command found comes out on the stage; the commands name each by the button players know it by, and
  the heaviest button pressed sets its strength, which changes how fast, how high or how far it
  goes. The doubles are supers, which always come out, with no meter to fill. Every move has
  startup, active and recovery frames, hitboxes and hurtboxes, hitstun, blockstun and pushback, in
  whole frames at 60 a second, which is the game's step. A special cancels a normal from its first
  active frame to the 4th frame of its recovery, whether or not the normal hit, and a command
  performed while the fighter cannot act waits for up to 8 frames, then goes. Nothing hits the
  fighter.
- **The throw,** as fighting games have it: light punch and light kick pressed together, or up to 2
  frames apart, the light normal the first began turning into the throw, from the floor and free. It
  takes the dummy 5 frames on, for 3 frames, close in, as it stands or crouches free, but never in
  the air, reeling or blocking a hit, and the dummy cannot block it. A throw tosses it ahead, and
  one with back held lifts it over the fighter's head to land behind, so the two switch sides;
  either knocks it down, for 120 of its health. One that takes nothing leaves the fighter reaching
  for 30 frames.
- **The moves,** each with padbench's own name, never one from Capcom's games or another's, while
  the notation, such as 623P, is the community's. Which command does which move is the fighter's
  move list, as a fighting game gives it, the one place each command is bound to its move and the
  button it is known by, and the throw to its two buttons: the fighter does, and the commands, the
  callouts and the legend name, whatever it says, so a move takes another command by changing its
  line there and nothing else:
  - Palm Flare, 236P: energy thrown from both palms, pushed out on straight arms from a low, wide
    half crouch, slow from a light attack and fast from a heavy one, one at a time, a new one
    taking the place of the last;
  - Updraft Fist, 623P: a lunge into a rising uppercut, the fist drawn down by the knee in a crouch
    and swung up past the chin as the fighter leaves the floor, never out first, to the arm straight
    up over the head, the other arm bent with its fist held up by the chest, the front knee tucked
    high and the back leg trailing straight, its toes pointed, at the top of a rise a little higher
    than a jump, higher the heavier; its lunge and its fist reach the dummy from further off than
    any normal, and it throws the dummy up;
  - Pinwheel Kick, 214K: a spinning kick carried through the air, further and with more hits the
    heavier;
  - Recoil Kick, 421K: a rising kick hopping back, further back the heavier;
  - Shoulder Ram, 41236P: a lunging shoulder charge, further the heavier;
  - Hammer Heel, 63214K: a heel brought down after a hop, an overhead, further the heavier;
  - Grand Flare, 236236P: a super, a long blast of several hits, from a lower crouch still;
  - Pinwheel Storm, 214214K: a super, a rising string of spinning kicks;
  - Turnstile Slam, 360P: a command grab, which spins round with the dummy and slams it down,
    the light one reaching furthest and the heavy one hitting hardest; it grabs the dummy only
    while it stands or crouches free;
  - Quake Fist, 22P: a punch to the floor whose shockwave runs out along it, a low, further the
    heavier;
  - Comet Roll, [4]6P: a tucked roll forward, which bounces off what it hits, faster and further
    the heavier;
  - Crescent Flip, [2]8K: a backflip kick against jumps, higher the heavier.
- **Sides:** the fighter is on the 1P side, the dummy's left, or the 2P side, its right, and the pad
  is read for that side, as fighting games read it, so forward is always towards the dummy and there
  is nothing to set. The side switches the moment the fighter passes the dummy, in the air too, and
  each direction is read for the side as it comes, so a motion begun coming down from a jump over
  the dummy is read for the side it lands on; the fighter itself turns to face the dummy once it is
  down and free to. The dummy swung round the fighter in a throw leaves the side as it was. The
  commands' arrows turn with the side.
- **The dummy,** a computer training dummy as in a fighting game's training mode, never fights back.
  Its settings, kept for the visit: Stand, Crouch or Jump, on the spot again and again; and Block:
  None, All, or After first hit, which blocks from the hit after the first until the dummy has stood
  free for half a second. It blocks each attack as it must be blocked, standing for an overhead and
  crouching for a low, but never a grab or a throw, nor in the air. It takes hits, hitstun and
  knockback; a launcher throws it up, to be hit up to three more times before it lands, and a
  launcher, a sweep, a slam or a throw knocks it down, to get up a moment later. Its health, a bar
  over the view, refills once it has stood free for a second, so it is never knocked out, and
  nothing counts its knockdowns, since that would be a score.
- **The commands, the test's readings:** which of the pad's buttons punch, which kick and which two
  throw, by its own labels, over the view; and beside it the fourteen commands, each shown first as
  players know it, by its arrows, turned for the side the fighter is on, and a common name with the
  button it is known by, such as "Quarter-circle forward + Punch", with its notation smaller beside
  it ("236P"), and the move's name. The motions' common
  names are never a game's own name for a move: 236 quarter-circle forward, 214 quarter-circle back,
  623 dragon punch, 421 reverse dragon punch, 41236 and 63214 the half-circles, 236236 and 214214
  the doubles, 360 the full circle, 22 down, down, the charges [4]6 and [2]8, and the dashes 66
  forward, forward and 44 back, back. A command performed is marked Performed, with the latest
  command and its frames ("236K, 4 frames"), and the heading counts how many of the fourteen are.
  Screen readers hear each one performed from the dialog's own live region.
- **The input history,** down the view's left side, one row per input on a dark strip, newest at
  the top, as many as the view has room for, the oldest fading out: how many frames it was held, as
  games count them, at least 1 and never past 99, the newest counting up while it is held; the
  direction as it was pushed, N for neutral; the punches and kicks held, each a P or a K coloured
  by strength as the games colour them, light blue, medium yellow and heavy red, bright on the
  input that pressed it and faint while it is only held; and the command it performed. It keeps
  the latest 20.
- **Punches and kicks** are read by position, as fighting games lay them out by default: the left
  face buttons and the right shoulder punch, light to heavy, the lower face buttons and the right
  trigger kick, and the left shoulder and trigger press a heavy or a medium punch and kick
  together. An attack of both is a PK, whose normal is the punch.
- **What counts,** as Street Fighter V and 6 count it, loosely, rather than as strictly as the older
  games: frames from the source's timestamps, at 60 a second. Directions come from the d-pad, or
  while it is at rest from the left stick pushed past half its travel, and those a report changes
  together are entered as one, so down and forward pressed at once on a d-pad are a 3 with no 2
  before it. A motion's directions come in order, others allowed between them: a dragon punch is any
  forward, forward or a diagonal beside it, then any down, then any forward, so 626, 323 and 6236
  are all 623, and a reverse dragon punch likewise; a half-circle may skip one of its diagonals but
  not both; the doubles need both their forwards or backs. Its window runs from the last frame its
  first direction was held to the frame its last came, so a walk forward into 23 is a 623: 11 frames
  for a quarter-circle or a dragon punch, 12 for a half-circle, 20 for the doubles, 32 for the full
  circle, every side of the gate and an up, and 22's down, neutral and down at most 8 apart; a
  charge is held for 40 frames. A motion counts only when an attack follows within 10 frames of its
  last direction, pressed with it or after it, the pad free to have moved on, even back to neutral,
  so turning a stick to test it never fires one. Where the directions make more than one motion, the
  one found is the first in the games' own order: the full circle, the doubles and the half-circles
  before the dragon punches, those before the charges, and those before the quarter-circles and
  down, down; so a 236236 is not taken for its last 236, and a walk forward into a 236 is a dragon
  punch, as in the games. An attack uses its motion up. The dashes need no attack: 66 and 44 are
  forward or back, neutral, and forward or back again, each at most 8 frames after the one before,
  found as the second comes, so a 236 or a 623, which never passes forward, neutral and forward,
  never dashes; each uses its directions up, so every dash takes two taps of its own.
- **The controls,** named in the dialog by the pad's own labels: the d-pad or the left stick moves,
  the punches and kicks attack, light punch and light kick together throw, Options pauses, and the
  button the pad has in place of Back, such as a DualSense's Create, puts the fighter and the dummy
  back in the middle.
- **Pausing:** the game stops while the page is hidden, while the dialog is closed and from
  Options, and goes on from where it was.
- **The source,** named in the card every game has at its top (see The first-person shooter
  test): through the Gamepad API a quick motion can fall between two readings, so the test can miss
  one there, never invent one; WebHID and the app read every report.
- **On a phone** the dialog is one column: the dummy's settings and the controls, the view with
  its history, then the commands by notation, name and Performed.
- **Its parts:** the game in plain TypeScript in `model/fight/`, the moves and their frame data, the
  move list, the fighter, the dummy and the game each a file of its own, with unit tests; the
  matcher in `model/motions.ts`; and the drawing in `ui/games/fight/`, the fighters' frame and
  poses, the fighter's, the dummy's and the stage's art, and the effects, on what every game drawn
  on a canvas shares, the loop stepping it 60 times a second (see The first-person shooter test).
  Its matcher and its game load with the dialog, the first time it opens (see Performance); from
  then on every pad's matcher follows its directions, starting from those it holds then, so a
  direction held as the dialog opens counts, and an attack held then counts from its next press.

### The shoot 'em up test

A plane to fly between bullets, as arcade shoot 'em ups ask, beside what the d-pad and the sticks
do as they fly it. It is a measurement of the pad dressed as a game: there is no score, no time
survived and no reaction time. Like the fighting-game test it is opt-in, and watches only the pad
it was opened for.

- **Where:** Games lists Shoot 'em up for a pad with a d-pad or a stick, the keyboard read as a
  controller included, whose test area the dialog holds in a browser (see Keyboard source). The
  readings stay while the page is open, for the pad they were taken on, and start over for another;
  none of them is kept on the device.
- **The view never moves, as no 2D test's does, so no one is made motion sick:** a flat, fixed
  field inside the dialog, never the whole screen, over a sea in the sun seen from straight above,
  which stays still: islands ringed by their shallows, their surf and their beaches, and wooded,
  one with a hill and a village on its bay, an atoll, rocks, a sailing boat, and two clouds with
  their shadows on the water. It never scrolls, as the arcade games' does; the plane, the enemy
  planes and their bullets are the only things that move, small against the field, and none of
  them is ever as fast as the plane at full speed, which crosses the field's width in two seconds,
  even at the hardest, whose fastest bullet goes 75 field units a second to the plane's 80. No
  camera, zoom, explosions, flashes, shake or sound, and never more than 32 bullets at once at
  first, nor 60 at the hardest. Where the system asks for less motion, the enemy planes and their
  bullets come at two thirds of their pace, less often, and never more than 24 at once.
- **Drawn in colour, as the other games are:** the sea in SVG, made once, in the field's own
  units, from seeded curves, as the dojo's mountains are, with the sun in the north-west, so every
  shadow falls to the south-east, the planes' on the water beneath them among them. It is a layer
  of its own, which the browser draws once and keeps. What moves is drawn over it on a 2D canvas,
  each frame straight from the game's state, as the fighting-game test draws its fighters, so none
  of it goes through the page's reactivity, and a busy stage costs the page no more than a quiet
  one; only the readings, and where the plane is for the page's tests, reach the page, ten times a
  second. Its colours are its own in either mode and in forced colours, as the other games' views
  are, and picked so that what moves stands out over all of it: the water deep and calm where the
  planes fly, the player's plane white with teal wings, the enemy planes red, and the bullets pink
  about a white middle, with a dark rim. Where the browser gives no 2D canvas, the field says so,
  and the readings still read the pad.
- **The game:** the player's plane starts at the foot of the field, larger than the enemy planes,
  with a dot in its middle that is all a bullet must miss. A second after it first moves, small
  enemy planes come in from the top, one every 1.6 seconds and at most four at once at first, each
  firing as it flies, never stopping: a gunship straight down, drifting a little towards the
  middle, firing shots aimed at the plane; a sweeper across the field from near one side, sloping
  down, firing fans downwards; or a weaver down, swaying from side to side, firing rings every way.
  Each fires a few volleys at most, and none once past the middle of the field, so no shot comes
  from close by the plane, then flies on and out. Touching a bullet or an enemy plane starts it
  over at once: the field clears, the plane goes back to its start, a still ring marks where it
  was hit until the next enemy comes, and the enemies begin again a moment later.
- **Busy from the start and harder quickly,** as an arcade game's later stages are, so a run is
  short and keeps asking the plane, and the pad with it, to be flown quicker and finer: a stage
  every 10 seconds unhit, up to the eighth, each bringing the enemies sooner, down to one every 0.6
  seconds, one more at once every other stage, up to seven, firing more often, up to twice as
  often, their bullets a tenth faster each, up to 70% faster, and their volleys fuller, fans of up
  to eleven, rings of up to twenty-six, aimed shots in threes from the third stage and in fives
  from the sixth. From the fourth, divers come too, small planes that fire nothing but, at a line
  of their own, turn and fly straight at where the plane was then. A hit starts it over from the
  first stage, and nothing says which stage it is at, since that would be a score.
- **The controls, all three at once:** the d-pad and both sticks fly the plane, and whichever moved
  last steers it, so there is nothing to choose: a d-pad press steers, and so does a stick pushed
  past a quarter of its travel, as padbench counts input. The d-pad flies at full speed in its four
  directions, and diagonally with two of them held together, at the same speed; a stick flies in
  any direction, its push the speed, with no dead zone of padbench's own, so the stick's own shows.
- **Its readings:**
  - **steering**, which of the three steers now, as context;
  - the **d-pad's diagonals**, of four: those it gave as two directions held together, and the
    ones not yet given, so a d-pad that cannot roll onto a diagonal, or drops to one direction on
    the way, shows it;
  - the **angles reached** by each stick, of 72 five-degree sectors, pushed past 10% of its travel,
    since a stick that cannot fly every way shows there;
  - the **dead zone** of each stick, the smallest push it reports past centre, under which the
    plane does not move at all; one within two of the stick's smallest steps between readings is
    none, since the stick then reports as fine a push as it reads at all.
- **The source,** named in the card every game has at its top (see The first-person shooter
  test): through the Gamepad API a quick roll across a diagonal can fall between two readings;
  WebHID and the app read every report.

### The first-person shooter test

A first-person shooter close to a real one, drawn in 3D: an arena of blocks, a rifle, and bots that
hunt the player in waves, beside what the right stick and the triggers report as they play it. Like
the shoot 'em up test it is a measurement of the pad dressed as a game: there is no score, no count
of bots downed, no wave number and no reaction time. It is opt-in, and watches only the pad it was
opened for.

- **Where:** Games lists First-person shooter for a pad with both sticks, since the left one moves
  and the right one looks. The readings and the game stay while the page is open, for the pad they
  were taken on, and start over for another; none of them is kept on the device.
- **The view moves as a shooter's does:** a first-person camera at eye height, which the right
  stick turns, recoil kicks and aiming down sights zooms. Keeping still is the 2D tests' rule (see
  The shoot 'em up test); a 3D game moves its view as its genre does, which whoever opens it
  expects. The dialog is larger than the others, up to 84rem across, with the view at 16:9 and the
  readings beside it, or under it on a narrow screen, and a Fullscreen button, where the browser
  has one, which puts the view and its readings on the whole screen until Escape.
- **The controls, laid out as console shooters lay them out,** and named in the dialog by the pad's
  own labels: the left stick moves and the right stick looks; R2 fires and L2 aims down sights,
  each pressed as padbench counts a trigger pressed (from 18% of its travel, released below 8%);
  Cross jumps, Square reloads, and a click of the left stick sprints for as long as the stick
  pushes forward; Options pauses. A pad without triggers fires and aims with its shoulders. The
  sticks have no dead zone of padbench's own and there is no aim assist, so the stick's own
  behaviour shows: a push it does not report turns nothing, and a stick that moves in jumps turns
  the view in jumps.
- **Look settings,** with the readings, remembered in this browser once changed (see Privacy): the
  look sensitivity, from 1 to 10, the right stick at full push turning the view 40° a second for
  each step, 200° at 5, the default, up and down at three quarters of that, and slower while aiming
  down sights; and the response curve, how a push becomes that speed: Linear, as pushed, the
  default; Exponential, the push squared, finer near the centre; and Dynamic, an S-curve, slow near
  the centre, quick through the middle and level near the edge. Defaults sets them back and forgets
  them.
- **The arena:** one walled square, 40 m across, with crates, low walls, pillars and two raised
  platforms to jump onto, every one a box in a flat colour, under a sky and a sun: shapes the game
  makes itself, with no models or textures to load. The player is a body 0.6 m across and 1.8 m
  tall, its eye at 1.6 m; it walks at 4.5 m a second, sprints at 6.8 and aims down sights at 2.6,
  jumps over a metre, and slides along whatever it runs into.
- **The rifle:** hitscan, so a shot lands the moment it is fired, where the crosshair points within
  its spread: 30 rounds, 10 a second while R2 is held, reloading in 1.8 seconds with Square, or by
  itself once empty. Each shot kicks the view up and a little to either side, which the right stick
  pulls back down, and widens the spread, which the crosshair's gap shows: tighter aiming down
  sights, wider on the move and in the air. A shot hits the first thing on its line, a block or a
  bot, a quarter of a bot's health in its body and half in its head, and a mark at the crosshair
  says it hit.
- **The bots:** low-poly figures that patrol the arena, chase the player once they see it or are
  shot, finding their way round the blocks over a grid of 1 m, and shoot back in bursts of three
  when their line to the player is clear, their aim a few degrees off, more while the player
  moves. Their muzzles flash, so the player sees who fires, and the edge of the view reddens when
  the player is hit.
- **Health and waves:** the player has 100 health, which comes back once it goes four seconds
  unhit. The first wave comes two seconds after the player first moves or looks, and each next one
  four seconds after the last bot of the one before is down, its bots coming in one by one at the
  arena's edge, away from the player. Each wave is harder than the one before, up to the eighth,
  which then comes again and again: from three bots to ten, a little faster each time, quicker to
  fire once they see the player, firing more often, harder hitting, and aiming from 6° off to
  2.5°. At no health the player is down, and two seconds later the game starts over from the first
  wave: the arena clears, health and the rifle are full, the player is back at the start, and the
  bots come once it moves again. Nothing says which wave it is, since that would be a score.
- **Its readings,** each of the pad, never of the player:
  - the right stick's **dead zone**, the smallest push it reports past centre, under which the view
    does not turn at all; one within two of the stick's smallest steps between readings is none;
  - **how far it reaches**, the furthest push it reports, as a share of its travel: a stick that
    falls short of its edge never turns the view at full speed;
  - its **smallest step**, the smallest change between two readings of an axis, and how many levels
    that makes across its travel;
  - each trigger's **press and release points**, where a pull first reads past rest and where a
    let-go last reads before it, at their least, so a trigger that jumps from rest to a third of
    its travel shows it, as does one that reads only fully pulled or let go, or one that comes back
    short of where it rested; within two of the trigger's smallest steps, each is none.
- **Gyro aim,** for a pad whose motion sensors are read, through WebHID and the app: a setting
  with the others, Off, While aiming down sights or Always, which adds the pad's turn to the right
  stick's, as Switch and PlayStation shooters can, a degree of the view for each degree the pad
  turns: its turn about gravity turns the view, and its nose rising looks up, as
  `model/orientation.ts` adds them up from the gyroscope and gravity, its drift taken out.
- **Pausing:** the game stops while the page is hidden, while the dialog is closed and from
  Options, and goes on from where it was.
- **The source,** named in the card every game has at its top (see below): through the Gamepad
  API a quick pull or let-go of a trigger can pass where it first or last reads between two
  readings, and only a slow one shows it; WebHID and the app read every report.
- **On the games' groundwork,** which the racing test builds on too (see The racing test). In
  `ui/games/`, what every game drawn on a canvas shares, the fighting-game test's 2D one among them
  (see The fighting-game test): its view, the canvas resized with it, at most two device pixels to
  each of the page's and at most about four million in all, what the game shows over it, and
  Fullscreen; a simulation stepped at a fixed rate whatever the screen's refresh, 120 times a
  second for the 3D games, drawn between its steps, which stops while the page is hidden; and the
  map from the pad's controls to the game's actions. In `ui/games/3d/`, the 3D games' own: the
  renderer set up in the view, which gives back its WebGL context as the game closes; the lights,
  the sky, the materials and the shapes its worlds are made of, strips laid along a curve among
  them, as a road is; and a chase camera, which follows what it is given from behind and above, a
  little late. A game reads the pad's sticks, buttons and presses from what the controllers store
  keeps of every pad, once a step; only its readings take every row, while it watches the pad,
  with nothing allocated, as the shoot 'em up's do, and a pad no game watches costs nothing more.
  Where the browser cannot draw in WebGL, the dialog says so, and the readings still read.
- **What every game says of its source,** in one card at its top, at the end of the line that
  says what the game is, or under it where the dialog is too narrow for both, so it takes no rows
  of its own: the pad, named as the stage's heading names it, and the source reading it, in a
  sentence or two, the same in every game. Through the Gamepad API, which the page reads once a
  frame, it says that a quick input can be missed, and that WebHID reads every input. Where WebHID
  would read the pad, the card stands out, marked in violet as the stage's Polling rate and
  Motion cards are, never as a warning, with Use WebHID, a standing accent button, which does what
  the pad's WebHID segment does (see Pad tools): where this browser has WebHID and it would read
  the pad, it chooses WebHID there, the game follows the pad to that reading, as the stage does,
  starting over there, and focus that was on the button moves to the card's words, which now name
  WebHID alone; where the browser has none, as Safari, Firefox and phones have none, for a pad
  padbench decodes that the segment offers WebHID on, it opens the dialog that says where WebHID
  runs, and closing that goes back to the game. Otherwise, as for a pad only the generic decoder
  would read, which no game can play, the card is plain and says that the Windows app reads every
  input. Through any other source, or played from a recording, it is plain and names the source
  alone. The racing test's card says too why the stick steers where it does (see The racing
  test). Each reading beside a view is only its name and its value; what each means is in Help's
  article on the games (see Help center).

### The racing test

A racing game close to a real one, drawn in 3D: a car on a circuit of real corners, steered by
turning the pad like a wheel, as Gran Turismo 7 lets a DualSense steer, with R2 the throttle and L2
the brake, beside what the pad reports as it is driven. Like the first-person shooter test it is a
measurement of the pad dressed as a game: there are no lap times, no laps counted, no other cars
and no position, so nothing to score. It is opt-in, and watches only the pad it was opened for.

- **Where:** Games lists Racing for a pad with a left stick, and triggers or shoulders, since the
  left stick steers where the pad's turn is not read. The readings and the game stay while the page
  is open, for the pad they were taken on, and start over for another; none of them is kept on the
  device.
- **The view moves as a racing game's does** (see The first-person shooter test): a chase camera
  behind and above the car, which follows it round a little late, so a slide shows the car
  sideways, or a bumper camera low at its nose, which pitches and rolls with the body. Triangle
  switches between them, the chase camera first. The dialog is laid out as the first-person shooter
  test's: as wide, the view at 16:9 with the readings and the settings beside it, or under it on a
  narrow screen, and Fullscreen. Over the view, in a bottom corner, clear of the car the chase
  camera keeps in the middle: a steering wheel turned as the pad is, or as the stick pushes, up to
  full lock, its top marked in gold, as a racing wheel's is; over it, a meter each way, left and
  right, of the steering the car takes, after the response curve; and beside it, as the pad has
  them, the brake on the left and the throttle on the right, each a bar named by its control. In
  the other corner, the speed. No time, no lap and no map.
- **Steering by turning the pad,** for a pad whose motion sensors are read, through WebHID and the
  app: its turn as a wheel, its roll about the axis towards the player, read once a step from the
  pad's turn in space, as the controllers store adds it up from the gyroscope (see Details panel,
  Motion), whose tilt gravity holds, so the angle never drifts however long the pad is turned. The
  angle is the rise of the pad's right grip, its nose's pitch left out, so the pad steers alike held
  flat, tilted towards the player or upright, and right round, past a quarter turn too; turned
  anticlockwise, as a wheel turned left, it steers left. Through the Gamepad API, which passes on no
  motion, and for a pad without motion sensors, such as an Xbox pad, the left stick steers instead,
  its push across the steering, and the card every game has at its top says why, after naming the
  source (see The first-person shooter test). Through the Gamepad API, where WebHID would read the
  pad, here or in Chrome or Edge, it says that WebHID reads every input and the pad's motion, so
  the pad can steer as it is turned, with Use WebHID, and the test follows the pad to that reading,
  which its turn steers, starting over there; on a pad with no motion sensors, that it has none;
  where the sensors are not read, that they are not; and for a Bluetooth Sony pad in its reduced
  report, standing out, that its motion comes once it is switched to its full report, from its
  Controller tab.
- **Settings,** with the readings, remembered in this browser once changed (see Privacy): full lock,
  how far the pad turns for the most the front wheels turn, from 30° to 180° in steps of 10°, 90°
  the default; the response curve, as the first-person shooter test's look settings have it, Linear,
  as turned, the default, Exponential, finer near the centre, or Dynamic, an S-curve, for the stick
  too; and the speed, in km/h or mph, starting in mph where the browser's language is US or UK
  English, en-US or en-GB, whose roads are signed in miles, and in km/h for every other language,
  Canadian English among them. Recentre, with them and on R3, takes how the pad is held now as
  straight ahead, for a player who holds it tilted; until then, level is straight ahead, as gravity
  says, and what Recentre took holds for the visit. Defaults sets the settings back and forgets
  them, leaving straight ahead as it is. Where the stick steers, full lock and Recentre are
  unavailable, and say why.
- **The controls,** named in the dialog by the pad's own labels: R2 the throttle and L2 the brake,
  each read for how far it is pulled, with no dead zone of padbench's own, so the trigger's own
  behaviour shows; held with the car stopped, L2 puts it in reverse, then drives it back while R2
  brakes, until it stops and R2 takes it forward again. A pad without triggers drives and brakes
  with its shoulders, fully or not at all. Square puts the car back on the road, stopped and facing
  the way round; Triangle switches the camera; R3 recentres; Options pauses.
- **The car:** an arcade-but-believable model in plain TypeScript, with no physics engine: a
  rear-driven sports car of 1,300 kg and about 180 kW, up to about 250 km/h, as its two axles,
  stepped four times in each of the game's steps. Each axle's tyres grip by their slip angle, the
  angle between where they point and where they go, up to a limit set by the load on them and the
  surface under them, a limit shared between cornering and driving or braking: pushed too hard, the
  front tyres give up and the car runs wide, or the rear do and its tail steps out, as a sudden lift
  or stab of the brakes mid-corner, or the rear wheels on the grass, can make them. Braking moves
  weight onto the front tyres and the throttle onto the rear, and cornering onto the outside ones,
  which grip a little less for it; the body pitches and rolls to show it. The rear tyres grip a
  little more than the front, as a rear-driven car's wider ones do. The front wheels turn up to 30°
  at walking pace, less as the speed rises, to about 5° at the top, as racing games ease their
  steering. As a racing game's assists are by default: the brakes have ABS, so the wheels never lock
  and still steer: braked fully, the car turns less sharply than rolling, but turns, the front
  tyres' grip shared between braking and most of the cornering their steering asks for; the rear
  brakes take only part of what grip cornering leaves the rear tyres, so braking into a corner too
  fast runs the car wide rather than round; and traction control gives the rear tyres no more push
  than cornering leaves them, so the throttle never spins them.
- **The circuit:** one closed circuit, a smooth curve of straights and corners joined by spirals,
  as roads are laid, about 2.4 km round: a 160° hairpin at the end of a 600-metre main straight; a
  left-hander whose camber falls away from it; fast esses; a tight right-hander; a chicane, its
  kerbs there to be ridden; a long right-hander banked at 10°; a flat-out kink; and a quick right
  onto the main straight. The road is 12 m wide, with red and white kerbs along both sides through
  every corner, grass past them, and a barrier past the grass, nearer along the straights and
  further out where a car leaving the road goes. Every corner but that left-hander leans into
  itself, a little, or the banked one a lot. The grass grips about half as well as the road and
  drags at the car, slowing it hard. The car starts on the main straight, stopped. Like the
  first-person shooter's arena, every part is a shape the game makes itself, under a sky and a sun,
  with no models or textures to load.
- **The barrier** stops a car that crosses the grass: the car bounces back off it with a little of
  the speed it hit with, sliding along it, and a blow off its middle turns it.
- **Feedback,** while the game plays, through whatever reads the pad, where that can set it, but
  never on a Bluetooth Sony pad in its reduced report, which a write would switch: on a DualSense,
  through WebHID and the app, its adaptive triggers (see Trigger test), L2 firming up as it is
  pressed, a slope of resistance from a tenth of its travel to four fifths, rising from 1 to 6 of
  8, which buzzes while the ABS holds the brakes at the grip's limit, and R2 a light resistance,
  which buzzes while traction control holds the rear tyres back; and its rumble, through the motors
  Vibrate plays (see Vibration test): the right, weak motor buzzes on the kerbs, harder with speed,
  and the left, strong one rumbles on the grass and thumps on a hit, harder the faster it was. The
  game sets both triggers back to off and stops its rumble whenever it stops: paused, its dialog
  closed, another pad chosen, the page hidden or closed, as the trigger test's panel does as it
  closes.
- **Its readings,** each of the pad, never of the player:
  - **steering by the pad's turn:** how many motion rows reach the page a second; the gyroscope's
    **drift and noise at rest**, its mean and its spread on its worst axis while the pad lies still
    for a second or more, still as the Motion card judges it; the **smallest change in steering
    angle** it reports, the accelerometer's smallest step across the pad as an angle of gravity,
    since gravity holds the angle; and **how steadily the angle holds** while a corner is held:
    each stretch of a second or more in which it stays within 3° of where the stretch began, at
    least 5° from straight ahead, gives its standard deviation, leaving out its first quarter of a
    second and its last eighth, which may be the turn into the corner or the turn out of it, and
    the median of them shows. The angle is taken as the game reads it, once for each motion row
    it reads, at that row's time, so a page that draws slowly, or takes the motion in lumps, reads
    a hold as a fast one does;
  - **steering by the stick:** the left stick's dead zone and how far it reaches, as the
    first-person shooter test reads its right stick;
  - **the throttle and the brake,** each by its label: its **range**, the lowest and highest it
    reads; its **levels**, how many readings its travel has, by its smallest step; its **press and
    release points**, as the first-person shooter test reads them; and how much it **wanders while
    held**: each stretch of a second or more in which it stays within 3% of its travel of where the
    stretch began, between 5% and 95% of it, gives its standard deviation, leaving out its first
    quarter of a second and its last eighth, which may be the pull into the hold or the let-go out
    of it, and the median of them shows.
- **Pausing:** the game stops while the page is hidden, while the dialog is closed and from
  Options, and goes on from where it was.
- **The source,** named in the card every game has at its top, which says too why the stick
  steers where it does (see The first-person shooter test): through the Gamepad API a quick pull or
  let-go of a trigger can pass where it first or last reads between two readings, and only a slow
  one shows it; WebHID and the app read every report.
- **Its parts:** the game in plain TypeScript in `model/racing/`, the circuit, the car, the
  steering, the game and the readings each a file of its own, with unit tests; the triggers'
  readings it shares with the first-person shooter test in `model/trigger-readings.ts`, beside the
  sticks' in `model/stick-readings.ts`; and the chase camera and the strips its roads are laid in on
  the 3D games' groundwork (see The first-person shooter test).

### Hidden things

- **A B X Y Y B A** (by position: south, east, west, north, north, east, south), pressed on the
  controller within four seconds, shows the debugging details: a chip in the status bar, with Open
  recording, which the menu holds on a phone, so a recording can be opened before any pad connects
  (see Recordings), and keyboard mode's toggle (see Top bar). The same sequence hides them. The Raw
  tab is not among them: it shows for every pad, the comparison of two readings included (see
  Details panel).

### Logo and name

- **The logo:** a classic pad, one solid shape, with the d-pad cut out and a lens over its four
  round buttons, which show larger through it; the lens's handle runs out past the grip. In the top
  bar it is filled from the accent to the violet, top left to bottom right. At 16 pixels the lens
  cannot be read, so there the favicon is the plain pad with its four round buttons.
  `shared/brand/logo.svg` and `logo-16.svg` are the sources, filled with the same gradient in a
  pair of colours halfway between light mode's and dark mode's, `#1fbcbc` to `#8366f2`. The app's
  icons and the website's PNG favicons are drawn from them, so they carry the gradient too, in
  colours that read on a light tab or taskbar and on a dark one alike.
- **The name:** "padbench" in lower case, in padbench's own letters: one stroke, 5 units wide,
  ending square, every corner cut at 45 degrees as the screen's are, the a with two storeys so it
  never reads as an o, and the a and the e mirroring each other as the d and the b do where the
  two words meet. Lower case keeps the name no taller than the logo, and colour tells the words
  apart: "pad" in the text colour, and "bench" a colour per letter, in five steps from the accent
  to the violet, which leaves room to light them one by one. `shared/brand/name.svg` is the source.
- **The lockup:** the logo, then the name, at one scale, the name's tall letters level with the
  top of the pad and its foot with the pad's foot, 8.5 units apart. The two sources have boxes of
  the same height on the same line, so set side by side they stand so. The top bar shows the
  lockup, smaller on a phone, in a window narrower than 45em and in the app's title bar, and on a
  phone and in that window, beside the controllers' tabs, the logo alone (see Top bar).
- **It powers on** as a pad's player lights do: the logo fills in under half a second, then each
  letter of "bench" flares and settles a tenth of a second after the one before. It plays as the
  page loads and again as the first pad comes to a screen that had none, never on a loop, which
  would hold the eye from the pad, and with reduced motion it stays still and lit.

## Styling

Our own small CSS framework, a design system rather than a library.

- **Two layers of tokens.** Seed tokens are a few raw colours per mode (`--cyan`, `--violet`,
  `--light-line`, `--light-fill`, `--light-violet`, the grounds and inks, the blue dark mode's edges
  are mixed from, and good, warning and bad). Meaning tokens are what components use, each mixed
  from the seeds with `light-dark()` and `color-mix(in oklab, ...)`, so changing a seed recolours
  its whole mode: `--bg`, `--bar`, `--surface`, `--text`, `--text-muted`, `--border`, `--accent`,
  `--accent-fill`, `--accent-text`, `--accent-glow`, `--extra` and its `-text`, `-soft` and `-line`,
  the brand's and the gradients' ends, the washes and the dots, `--good`, `--warn`, `--bad`, and for
  the controller drawing `--pad-body`, `--pad-edge`, `--pad-button`, `--pad-label`, `--pad-lit`,
  `--pad-lit-label`, `--pad-direction` and `--pad-direction-label`. Components use only meaning
  tokens, so no component knows skins exist.
- **Cascade layers** make precedence explicit: `@layer reset, tokens, base, components, utilities`.
  Svelte's scoped component styles sit outside every layer, and unlayered styles beat all layers,
  so component styles are wrapped in `@layer components`. Otherwise a utility could never override
  a component. A layer takes its place where a stylesheet first names it, so `index.css`, whose
  first line orders them, comes before every component's styles: the build links the root
  layout's styles first on every page, and in development, where each module's styles go in as the
  module runs, Vite starts every stylesheet with the order (`vite.config.ts`).
- **A handful of primitives:** panel, button, chip, stat row, table, notice, toggle. A few layout
  utilities: stack, cluster, grid, visually-hidden. Probably 300–500 lines. Most styling lives
  inside Svelte components, scoped automatically.
- **Two typefaces, served from padbench.com,** never from a font service: Space Grotesk for the
  interface and headings, and JetBrains Mono for figures, ids and the small labels, such as the
  cards' names, so the numbers read as an instrument's. Both are variable fonts from their
  Fontsource packages, under the SIL Open Font License, and fall back to the system's own fonts for
  scripts they lack. Space Grotesk's Latin file is preloaded, since the landing's headline, which
  Lighthouse times the first paint by, is set in it; a language in another script skips the
  preload, its letters coming from the system. JetBrains Mono comes once the browser is idle after
  the page has painted, whatever pads connect, since its figures are a pad's: so it is never among
  what the landing's largest paint waits on, and the landing's few labels in it take the system's
  monospace for the moment it takes to arrive. Measured on the built site, Space Grotesk costs the
  phone's Lighthouse score about a point (99 rather than 99 to 100 over HTTP/2, as padbench.com is
  served), desktop's stays at 100, and no layout shifts; preloading both fonts, or JetBrains Mono
  coming with the later parts, cost another, and not preloading Space Grotesk cost more.
- **Chinese in the system's fonts:** on a Chinese page each stack names, after its Latin face, a
  Chinese one for each system in the language's forms, PingFang SC or TC on the Mac, Microsoft
  YaHei or JhengHei on Windows and Noto Sans CJK SC or TC on Linux and Android, so none falls to a
  font that draws the characters in another's forms. The characters fill their whole square, where
  Latin capitals fill about seven tenths of it, so at one size they read smaller than the letters
  beside them: each face is named again in `tokens.css` for Chinese characters and punctuation
  alone, a tenth larger (`size-adjust`), and the letters keep their size. Chinese characters fill their whole height, so its lines are set further
  apart, at 1.6 rather than 1.4; and Chinese takes no letter-spacing, which would scatter the
  characters of the small labels, set in spaced capitals in Latin letters, and crowd the
  headline's. The headline breaks only between its two parts, as English does between words, where
  Chinese may break between any two characters.
- **Japanese the same way:** its stacks name each system's Japanese face, Hiragino Sans on the Mac,
  Yu Gothic UI on Windows and Noto Sans CJK JP on Linux and Android, never a Chinese one, since the
  same kanji are drawn in other forms there; the faces are named again a tenth larger for kanji,
  kana and punctuation; and it takes Chinese's taller line, no letter-spacing, and the headline
  that breaks only between its two parts. Its words run longer than Chinese's, so the screen is
  checked in it at every size too.
- **A still ground:** two soft washes of the two colours behind the screen, fixed in place, and a
  faint grid of dots behind the drawing. Nothing behind the pad moves, so a moving pad repaints
  only itself.
- **Scroll bars in padbench's look on Windows,** the app's and the website's, where the system's
  are wide and grey, with arrows, unlike anything else on the page. They are the browser's own,
  which scroll as they always do, styled in `base.css` rather than drawn by a script, which would
  have to redo wheel, keyboard, touch, dragging and what screen readers hear, and cost work on
  every scroll: thin, 10 pixels, with no arrows, a square thumb in `--border` that turns
  `--accent` under the pointer and while dragged, on a clear track, so they follow the mode and
  High contrast. Chromium's browsers, WebView2 among them, draw them from their parts, and Firefox
  takes only a thin bar in the same colours. Every other system keeps its own: a Mac's, an
  iPhone's and an iPad's, Android's and Linux's; and so does Windows where it forces its colours.
  CSS cannot tell systems apart, so the head script marks Windows before the first paint (see Mode
  and skins), from `navigator.platform`.

### Mode and skins

Two independent settings:

- **Mode:** light or dark, defaulting to the system's preference on first load and persisting the
  chosen state (with Auto, Light, Dark segments in the Windows app status bar). Each meaning token
  is written once with CSS's `light-dark()`, for example `--accent: light-dark(var(--light-line),
  var(--purple))`, and the mode only sets `color-scheme` to `light`, `dark` or `light dark`. That
  also themes scrollbars and form controls. Supported in Chrome 123+, Safari 17.5+ and Firefox 120+
  (see minimum browsers). High contrast is not offered as an in-app skin; the default light and dark
  modes plus OS forced-colors support handle contrast.
- **Pad colour,** optional: the drawn controller's colours (a black Xbox pad) through the
  `--pad-*` tokens, to match the one in your hands, on every drawing, the DualSense's and the
  DualShock 4's among them (see Controller drawings).

Details:

- **The canvas does not see CSS.** The main thread reads the token values when the theme changes
  and passes them to whatever draws the traces, since a worker has no computed style. The SVG
  controller follows automatically through its classes.
- **Keyframes name only registered colours.** A browser works out a colour a keyframe names once
  and keeps it, so a keyframe naming `light-dark()`, a system colour or a token holding either
  keeps the mode it was first worked out in once the mode changes, and Chromium mixes that with
  the new mode's into colours out of any gamut. So a keyframe names a colour that follows the mode
  only through a custom property registered as `<color>` in `base.css`, set from the tokens on the
  part that animates: a plain colour once computed, which changes as the mode does, and with it
  what the keyframe reads. A unit test reads every keyframe and holds it to this, and an
  end-to-end test changes the mode while the landing's demo plays.
- **No flash of the wrong theme:** a small script in `<head>` applies the saved choice before the
  first paint, and inside the app marks the page as the app's, so a page laid out and worded as
  the app is, as Help's are in their window, is so from its first paint, never the website's way
  until its scripts run; on Windows it marks the page as Windows', where the scroll bars are
  padbench's own (see Styling); and in a phone's browser, an iPhone's, or Android's where it says
  Mobile, it marks the page as a phone's, which the tester lays out as a phone's from its first
  paint (see Layout). It is a small same-origin file, together with the language
  script, so the security policy needs no hash for it. These scripts close the head, after
  the security policy's `<meta>`: Chromium looks no further ahead for the page's files until it
  has applied that tag, so a script before it would hold back every stylesheet and script by a
  round trip. `tests/head.test.ts` checks the order on every page.
- **Saved** in local storage, in the app too, because a `<head>` script cannot read a file before
  the first paint. The app draws its own title bar, so the mode needs nothing from the host.
- **The same in every window:** a mode or High contrast chosen in one of padbench's pages shows at
  once in its others open beside it, the app's two windows, the tester's and Help's, and the
  website's tabs, such as Help's beside the tester's: the `<head>` script puts the saved choice
  on the page again on the `storage` event another page's change fires, and the pickers follow.
  The language is in each page's address, so each window keeps its own until a link from the other
  names it.
- **Readable in every skin:** text needs 4.5:1 against what it sits on and other UI 3:1, in each
  skin and mode; good, warning and bad never rely on colour alone. A Playwright test measures
  the token pairs in each skin and mode.
- **Each colour has one job.** The accent, cyan, marks live input and what is on or chosen: the
  chosen tab, pressed controls, primary buttons, focus, traces, and the card whose tab is open.
  Violet marks what WebHID and the app add: the source's segment, the chip mark on a tab, the
  cards only they fill, and their tags. Card borders stay neutral, and links are underlined in the
  text's colour or the accent's. Neither colour is a setting.
- **No logos or copied artwork,** in the drawings and the labels alike, as Controller drawings sets
  out: real pads' shapes only in the eight pads drawn as themselves.

Default's dark mode is a blue-black ground (`#05060a`) with cyan (`#4df3ff`) and violet
(`#9d7bff`), the edges mixed from a soft blue, bright enough that a card's outline shows on the
ground. Its light mode is a cool white with the two deeper: teal in two tones, a line tone
(`#0a9a95`) for underlines, borders and traces and a much lighter fill (`#3fdcea`) for buttons and
pressed controls, which carry dark text, and violet (`#6a4fe0`); small accent text uses the line
tone darkened just enough for 4.5:1 on the ground. The one main button, and the landing's
headline, run from the one colour to the other. More skins later; the system costs the same with
two or ten.

### Controller drawings

The tester draws the controller in the player's hands, so every press shows where it happened.
The drawings are padbench's own, in one flat style with soft depth. A pad in the hands is curved, as
a pad is, its shoulder buttons and triggers standing behind its body; the boards keep straight edges
and small cut corners on their rectangles, to match the sharp corners of the rest of the UI.
Buttons, sticks and the lever's ball stay round, as the real parts are. They depend on nothing but
the named controls, so they are built ahead of the rest of the tester (see Milestones). Eight pads
are drawn as themselves instead, in their own shapes: the DualSense, the DualShock 4, the Switch Pro
Controller, the Switch 2 Pro Controller, three of Microsoft's, the Xbox One controller, the Xbox
Wireless Controller of the Series X|S and the Elite Series 2, and Valve's Steam Controller (below).

| Drawing | For | Shows |
|---|---|---|
| **Pad, Xbox labels** | Xbox-style pads, and pads with no known model | A compact, broad body, LB and RB wrapping its top corners over LT and RT, and short, full grips; offset sticks, a cross d-pad on a round disc, a large guide button at the top with back and start below it and a small `misc1` bar under them; and on every pad, four face buttons, shoulders and analog triggers |
| **Pad, Nintendo labels** | Switch Pro-style pads | A long, flat top under long L and R, ZL and ZR behind them, and long grips running nearly straight down; offset sticks, a cross d-pad, − and + at the top with capture below − and home below + |
| **DualSense** | A pad recognised as a DualSense, or presenting as one by its ids, `054c:0ce6` | The real pad's shape, measured from it: the long grips, flaring out to their widest near their tips, with the wide, nearly flat edge between them; the seams where its shell's parts meet, from beside the light bar down to each grip's tip; L1 and R1 as humps above the top edge, with L2 and R2 behind them as the deeper triggers whose travel the trigger test sets; the large touchpad, narrowing towards the bottom, its top arching a little above the body's top edge, in a bezel of one width round its sides and bottom that holds the light bar along each side, fading out round the lower corners into the clear lip, and the five player lights on that lip, as measured from photographs of the pad: the middle one, the inner pair close beside it and the outer pair far out; a d-pad of four separate buttons, the face buttons, Create and Options beside the touchpad's top corners with their icons, the speaker grille as a row of five holes over a row of four, the sticks, and a plain PS button between them with Mute as a slim bar under it |
| **DualShock 4** | A pad recognised as a DualShock 4, or presenting as one by its ids, `054c:05c4` or `054c:09cc` | The real pad's shape, traced from a front photograph of it: the shell rising under L1 and R1, which stand only a little above it, with the shorter triggers behind them; the shorter grips, and the bottom edge bulging under each stick; the d-pad and the face buttons each in a round well, the wide flat touchpad with the light bar's strip across its top, where the second model shows it, Share and Options upright beside the touchpad, the speaker grille under it, its holes in rows of five, four and three, the sticks, and a plain PS button level with them |
| **Switch Pro Controller** | A pad recognised as a Switch Pro Controller, or presenting as one by its ids, `057e:2009` | The real pad's shape, traced from a front photograph of it: the wide body with the near-flat top edge, the grips flaring out as they reach down, and the nearly flat edge between them, turning sharply into each grip; L and R as humps above the top edge, with ZL and ZR behind them, which only click and so have no fill; the left stick high on the left and the d-pad, a plain cross, below it and inward; the face buttons high on the right and the right stick below them and inward; − and + near the top, Capture, a square, under −, and Home under + in its ring; the four player lights in a row on the bottom edge between the grips; in outlines, as the DualSense |
| **Switch 2 Pro Controller** | A pad recognised as a Switch 2 Pro Controller, or presenting as one by its ids, `057e:2069` | The real pad's shape, traced from a front photograph of it at its published 148 × 105 mm: a body much like the Switch Pro Controller's, its grips running nearly straight down to rounder tips, and the face a plate of its own, its seam down each side and round under the face; L and R above the top edge, with ZL and ZR behind them, which only click; the sticks, d-pad and face buttons placed as on the Switch Pro Controller, the right stick right under +; − and +, Capture, a square, and Home, with no ring, as it has none that lights; C, a square, low in the middle between the d-pad and the right stick; GL and GR as tabs below the grips, as back buttons are; no player lights, which are on its top edge, out of a front view; each labelled as it prints them; in outlines, as the DualSense |
| **Xbox One controller** | A pad recognised as an Xbox One controller, the first model or the One S, or presenting as one by its ids, `045e:02d1`, `045e:02dd` or `045e:02ea` over USB, or `045e:02fd` or `045e:0b20` over Bluetooth | The real pad's shape, traced from a front photograph of the One S: large LB and RB standing above the top edge and wrapping over its corners, with LT and RT behind them; the grips flaring out low down; the face's top edge dipping under the large guide button; the left stick high on the left and the d-pad, a cross in a round well, below it and inward; the face buttons high on the right, and the right stick below them and inward; View and Menu between; in outlines, as the DualSense |
| **Xbox Wireless Controller** | A pad recognised as the Series X\|S's Xbox Wireless Controller, or presenting as one by its ids, `045e:0b12` or `045e:0b13` | The real pad's shape, traced from a front photograph of it: the One's layout under smaller bumpers, the face running flat up to the top edge with the guide button on it, Share under the guide button, and the d-pad a cross on a round plate; in outlines, as the DualSense |
| **Xbox Elite Series 2** | A pad recognised as one, or presenting as one by its ids, `045e:0b00`, `045e:0b05` or `045e:0b22` | The real pad's shape, traced from a front photograph of it: an outline and bumpers close to the One's, the edges of its rubber grips down each grip's outer side and across its handle, the face dipping under the guide button, the d-pad a dish on its plate with sixteen marks round it, the three profile lights beside it, the profile button under the guide button, and its four paddles, P1 to P4, as tabs below the grips; in outlines, as the DualSense |
| **Steam Controller** | A pad recognised as Valve's Steam Controller, or presenting as one by its ids, `28de:1302` over USB, `28de:1303` over Bluetooth, or `28de:1304` or `28de:1305` through its receivers | The real pad's shape, traced from Valve's straight front render of it at its published 159 mm wide: a broad body, its grips running down and out to round tips; LB and RB standing above the top edge, with LT and RT behind them; the d-pad, a cross, high on the left and the face buttons high on the right, View and Menu between them with the status light between those, and the Steam button under it; the sticks side by side over the edge of the tray that holds the two trackpads, rounded squares each turned so its outer top corner is the higher, with Quick Access, a pill with three dots, between them; L4, L5, R4 and R5 as tabs below the grips, as back buttons are; each labelled as it prints them; in outlines, as the DualSense |
| **Pad, PlayStation labels** | PlayStation-style pads | A flat top, wide round the touchpad, short L1 and R1 on its corners with L2 and R2 behind them, and long grips reaching down and out; sticks side by side below, a d-pad of four separate buttons pointing inward, a touchpad narrowing towards the bottom with create and options standing beside it as slim bars leaning with its edges, their icons printed above them, guide between the sticks with mute as a slim bar at their lower edge |
| **Fight pad** | Pads made for fighting games, such as HORI's Fighting Commander OCTA and Razer's Raion, in each label set | In the likeness of HORI's Fighting Commander OCTA: long, flat shoulder buttons along the top edge, a broad body and short grips, a large d-pad on an octagonal plate where a pad's left stick would be, one stick below it with no click, six face buttons in two rows with R1 and R2 among them, L1 and L2 on the right shoulder, the stick clicks on the left shoulder (L3 in front, R3 behind), and the direction in numpad notation. The PC one, for Xbox's labels and Nintendo's, is squarer, its d-pad and stick on one plate, the guide button at the top with the small buttons in a row under it; the PlayStation one is rounder, with the touchpad across the top, Create and Options beside it and the PS button under it |
| **Arcade stick** | Sticks with a lever | A lever in a square gate, a short bar on each side that lights for the direction the stick reports, the direction in numpad notation on the ball, eight buttons, back, guide, start, both stick clicks, and a touchpad's button where the stick has one |
| **Leverless** | All-button boards, in the common all-button layout | Left and down level, right lower and right beside the eight buttons, a larger up button below between the hands, and the rest as the arcade stick |
| **Leverless, keyboard keys** | Boards with the directions on keyboard switches, such as the Mixbox | The directions as arrow keys, up straight above down, the cluster turned slightly clockwise, and the rest as the arcade stick |

- **Layout and labels come separately.** The layout comes from recognising the pad, or from the
  layout picker (pad, fight pad, arcade stick, leverless), remembered per device. A known model
  gives its own; failing one, its ids do where the model list places them: SDL's list of arcade
  sticks, and the override file's fight pads and arcade sticks, which SDL calls only a pad; or a
  name that says so, such as one with "leverless" in it, which proposes leverless, as a GP2040-CE's
  does; or a family of pads, a pad (see Model matching). Others are picked by hand. Nothing a
  keyboard-key board reports sets it apart from other leverless boards, so the picker lists the two
  leverless layouts as one, Leverless, which chosen again keeps the drawing it has, and the
  drawing's own toggle chooses between them (see The stage), remembered as the layout is; the UI
  names the keys by what they are, not by any product. The labels come from the label set, Xbox,
  PlayStation or Nintendo, taken from the model or from the family the pad or its mode presents as.
  A leverless board in PS4 mode shows □ △ R1 L1 on its buttons. Until the model list is read, and
  for a pad nothing in it knows, the vendor id chooses the set, the same from every source: Sony's
  pads get PlayStation's, Nintendo's get Nintendo's, and every other pad Xbox's; a lone Joy-Con,
  which Chrome turns sideways, keeps Xbox's labels, since Nintendo's would name every button
  wrongly. The PlayStation set's words are the DualSense's, so a pad of the PS4's family keeps its
  Share, and one of the PS3's its Select and Start, whoever made it; a pad of the Switch 2's family
  keeps its GL and GR, where every set numbers back buttons as the Elite does, and its C, which no
  set names; a pad of the Steam family keeps its L4, L5, R4 and R5, its Steam and Quick Access
  buttons, and its trackpads, Left trackpad and Right trackpad, though Xbox's labels name the rest;
  a model's own family decides for a pad its record names, so a PS5 pad in PS4 mode keeps its
  Create.
- **A pad is drawn for its labels,** in its family's likeness, so a player tells an Xbox,
  PlayStation or Nintendo pad at a glance. Each label set's pad has its family's layout, where the
  sticks, d-pad and small buttons sit and the kind of d-pad, and an outline in its family's
  proportions: compact and broad with bumpers wrapping the corners and short grips for Xbox, a flat
  top round the touchpad and long grips reaching out for PlayStation, a long flat top and grips
  running nearly straight down for Nintendo. It copies no real pad's shape: the outline is
  padbench's own, simpler than any pad's, in neutral colours, with no logos and no coloured face
  buttons, so it holds for the many third-party pads that carry a family's labels in a body of their
  own, and the pads drawn as themselves (below) stay the real ones. Its shoulders and triggers stand
  behind the body, the triggers' fill rising from behind the shoulders, as on the pads drawn as
  themselves. The three are one component fed from two tables, their layouts in `pads.ts` and their
  outlines in `outlines.ts`. Fight pads are in their maker's likeness rather than a family's, HORI's
  Fighting Commander OCTA, the PC one for Xbox's labels and Nintendo's and the PlayStation one for
  PlayStation's. The 3D pad (see The cards) is the label set's pad's
  outline, curved as the drawing draws it, given thickness.
- **The DualSense, the DualShock 4, the two Switch Pro Controllers, the three Xbox pads and the
  Steam Controller are drawn as themselves,** as other pad testers draw them: their own parts are
  what the tester tests, and the PlayStation and Nintendo stages are built around their triggers,
  lights, touchpads, motors and motion, as Xbox's will be around its impulse triggers (see The
  stage). Each has the real pad's outline and parts. The DualSense's proportions are measured from
  the pad, and its outline runs through landmarks placed by hand; the others are traced from front
  photographs of the pads, the Steam Controller from Valve's straight front render of it, as from a
  photograph, each checked by laying the drawing over its image, and their outlines match the
  published sizes: the Switch Pro Controller's 152 by 106 mm, L and R included, the Switch 2 Pro
  Controller's 148 by 105 mm, so too, the DualShock 4's 162 by 98 mm, its body's, which L1 and R1
  stand about 3 mm above, the Xbox pads' 153 mm wide, the Series' body its published 102 mm deep,
  which the bumpers stand about 3 mm above, and the Steam Controller's 159 mm wide. The Elite's
  width is taken as the others', which its face buttons' spacing in its photograph, the same as
  theirs, bears out. The Steam Controller keeps its render's proportions, which make it 116 mm deep
  against the 111 mm Valve publishes, and its bumpers, which a front view shows only about 2 mm
  above the top edge, stand about 4 mm above it, enough to carry their labels. Their shoulders and
  triggers sit behind the body, so only what stands above its top edge shows, as on the pads. A
  trigger stands behind its shoulder too, so its fill rises from behind the shoulder, in the
  shoulder's shape, from the shoulder's top to the trigger's: all of the trigger that shows fills
  from the first pull. A front view hides the triggers of the Xbox pads and the Steam Controller
  behind their bumpers, so they are drawn standing above them as the Sony pads' are. They are drawn
  in the colours every drawing has, the same `--pad-*` tokens, so each follows the mode and the
  skin as the other drawings do, with no black parts. Only what the pads show of themselves has
  colours of its own: the light bar, drawn in the colour the light test set (see Light test) with
  a glow; a lit player light, white with its glow, ringed in the edge colour so it keeps 3:1
  against the bezel in every skin and mode. Their labels, the DualShock 4's symbols and the Xbox
  pads' letters included, are in the one label colour every drawing has, so they look like
  padbench rather than like the pads' own print. The lights are drawn unlit, in
  shades mixed from the shell's, while padbench has set none, since no Sony pad says what its
  lights show, and as padbench left them once it has (see Light test). In their shapes and these
  lights, these drawings are the exception to the style above. They keep the rule below, no logos
  or copied artwork: they are padbench's own SVG, and the PS button is drawn plain, Share and
  Options carry no words, and Home, an Xbox pad's guide button and the Steam button carry the house
  every drawing's guide button carries. A pressed control lights as on every drawing. While the
  light test counts a DualSense's player lights, a lens over the touchpad's lower half shows the
  five larger, in their three groups, lit as padbench set them, in a bezel of their own whose point
  marks the row under the touchpad, and it goes when the count ends (see Light test).

  A pad is drawn as one when it is recognised as one of them, or presents as one by its ids,
  `054c:0ce6`, `054c:05c4` or `054c:09cc`, `057e:2009`, Microsoft's for the Xbox pads and Valve's
  for the Steam Controller (see the table), whoever made it, since a pad that reports those ids
  sends those reports, and is most often the pad itself; or, where the browser gives no ids, by a
  name only that model could be, as Safari names a DualShock 4 "Wireless Controller" (see Model
  matching). The exception is a pad padbench knows is another model: by its answer to "Which pad is
  this?", as a Tarantula Pro's in its PS4 mode would be, by a name that settles it, as GP2040-CE's
  PS4 mode does, or by "None of these", which says it is none of the models offered, the DualShock 4
  among them. That pad gets the drawing of what it is, and Layout back. The One S's first Bluetooth
  id, `045e:02e0`, is not among the ids: genuine pads have moved off it with their firmware, and
  8BitDo's pads present it. Chrome on Windows gives a wired Xbox pad no ids, naming it "Xbox 360
  Controller (XInput STANDARD GAMEPAD)", so there it is drawn as a pad with Xbox labels until WebHID
  reads the device Windows makes for it, `045e:02ff`, which presents as the One: the pad is then
  drawn as the One through both readings until the player says which pad it is, as "Which pad is
  this?" offers the three, which share that device's id, and the answer holds for both readings (see
  Model matching). Without WebHID, a search answers it for this visit alone. Over Bluetooth, in
  other browsers and in the app, its ids tell. A pad drawn as itself has no Layout (see Pad tools),
  and a layout or label set chosen for its key waits, unused, until it is drawn otherwise. The two
  Sony pads are one component fed from one table, as the label sets' pads are, the Switch Pro
  Controller a component of its own, fed from a table of its own, which the Switch 2 Pro Controller
  shares, the three Xbox pads one component fed from a third, and the Steam Controller a component
  of its own, fed from a fourth. The Sony, Xbox and Steam pads share the part that draws their
  shoulders and analog triggers behind the body.
- **The Switch Pro Controller's lights.** It is drawn in outlines, as the DualSense is, though it
  stores its body's, buttons' and grips' colours, which the Controller tab shows instead (see
  Details panel). Its player lights are drawn as the pad reports them, lit in their own green with
  its glow, and a flashing one blinking twice a second where the system allows motion, half lit
  where it does not; unread, they are drawn unlit. Its Home ring lights blue, as the pad's does,
  with its glow: drawn as padbench last left it, unlit, dimly or brightly lit, and before padbench
  has set it, as unknown, a dashed ring, since the pad cannot report it. In forced colours the four
  differ by shape: unknown dashed, unlit a thin line, dim a heavier one, bright filled. ZL and ZR
  only click, so they stand behind L and R with no fill, and light as a button does.
- **The Xbox pads' own parts.** They are drawn in outlines, as the DualSense is, with the face's
  top edge as a line where the One's and the Elite's dip under the guide button, and the Elite's
  rubber grips' edges as lines too. Only the Series has Share. The Elite's profile button is drawn,
  but no source reports it, so it never lights; and its three profile lights are drawn unlit, in
  the shade of the Switch Pro Controller's unlit player lights, since padbench cannot read the
  profile. Its d-pad is drawn as the faceted dish in its photograph, a cross on a round plate, with
  the marks printed round it.
- **The Steam Controller's own parts.** It is drawn in outlines, as the DualSense is, with the edge
  of the tray its trackpads lie in as a line, from under the sticks round the trackpads and down the
  grips, where it fades out. Its trackpads are rounded squares that light when clicked, the left as
  `touchpad` and the right as `misc2`, as SDL names their clicks, each showing the finger on it
  where a source reads the trackpads (see The Steam Controller), its fingers turned with it; Quick
  Access is a pill with its three dots; its status light, between View and Menu, is drawn unlit,
  in the shade of the Elite's profile lights, since padbench cannot read it; and its touch sensors
  light while touched where a source reads them: a stick's top, its dish, filled and outlined as a
  finger's tip is, so a touch shows apart from a click, and a grip's shell tinted in a dome over
  its lower half, its edge the body's own; in forced colours the dish is filled and the grip
  shaded in the system's text colour.
- **The player chooses the layout,** on the website and in the app alike: the picker is part of the
  shared UI, so both have it, in the stage's Layout and in the pad's What it is (see Details panel).
  Recognition only proposes a layout, from the model list, and from the device type where the engine
  reports it (see Model matching); the player can always change it. For layouts drawn in more than
  one label set, the drawing offers the label sets, along its top edge (see The stage). The choice
  is remembered per device key, in local storage in both.
- **Back buttons and paddles** show on a pad or a fight pad only when the device has them: the
  Elite's paddles, the DualSense Edge's back buttons, the Switch 2 Pro Controller's GL and GR, the
  Steam Controller's L4, L5, R4 and R5.
  They are tabs below the grips along their inner edge, the upper above the lower, labelled P1 to
  P4 as the Elite prints them, or as the pad's family prints them, as the Switch 2's GL and GR and
  the Steam family's L4 to R5, as the list of controls labels them too. The Elite and the Steam
  Controller drawn as themselves always show their four so, behind the body, as they are on the
  pad's back; where its source does not report them, they
  never light. C, the button the Switch 2's pads add, shows likewise only when the device has it,
  on Nintendo's pad, low in the middle between the d-pad and the right stick, as on the Switch 2
  Pro Controller, and labelled as its family prints it, or blank; the other drawings have no place
  for it, and leave it to the list of controls.
- **A touchpad's button** shows on an arcade stick or a leverless board where the board has one,
  as PS4 and PS5 sticks do: where its source or its map names one, or its record lists one while
  its source only numbers some of its buttons, one of which may be it, so it is drawn, unlit,
  before anything names it, and the check of every control asks for it. It stands among the small
  buttons along the top, after back, with the touchpad's outline on it, the row making room for it
  to the left on an arcade stick, its end kept where it was, and on both sides on a leverless
  board. A source that names every button and none of them the touchpad's, as XInput does a stick
  in its XInput mode, reports none, so the board is drawn without one there. A pad and a fight pad
  show a touchpad by their labels, PlayStation's.
- **Not every device gets a drawing.** Wheels, flight sticks, throttles, guitars, drum kits and
  dance pads get only the list of controls, never a pad drawing. A pad with no sticks takes the pad,
  or the fight pad where it has six face buttons, as 8BitDo's M30 does, whose X Y Z over A B C are a
  fight stick's first three columns; the sticks drawn stay still. Left for later: the Japanese
  cabinets' button curves and the Neo Geo's four in a row, which map as the arcade stick does; the
  all-button controllers made for Smash (B0XX, Frame1), which fake analog values with modifier
  buttons; a single Joy-Con held sideways; and each PS VR2 Sense controller drawn as itself,
  rather than as a pad (below).
- **The PS VR2 Sense controllers are two devices,** one per hand, `054c:0e45` the left and
  `054c:0e46` the right, which none of the lists knows. Each has a record of its own, so each is
  named apart, and drawn as a pad with PlayStation's labels, the left one lighting the pad's left
  side and the right one its right, as its record's map names them: on the left, Square,
  Triangle, L1, L2, Create, the left stick and L3; on the right, Cross, Circle, R1, R2, Options,
  the right stick and R3; and PS on both. The two share one descriptor, Sony's, which declares
  for each a report of six axes, the stick on X and Y and the trigger on Z, and twenty buttons,
  each half setting the bits of its own controls, as Monado's driver (`pssense_driver.c`) reads
  them, so each half's map is in the same numbering, wherever padbench reads the descriptor or
  Chrome and Edge on Windows do. The other half's buttons stay numbered and never press, the
  trigger's click, at half its pull, repeats the trigger and is left out, and so the drawing and
  Check every control count only the half's own controls. Five of the twenty buttons are its
  touch sensors, a finger resting on the trigger, the upper face button, the lower face button,
  the stick or the shoulder, and its other axes their nearness, the trigger's on Rz and the
  shoulder's on Rx: they stay numbered, as no named control stands for them, and light in the
  Buttons card as they are touched. No one at padbench has a pair, so the map is checked by a
  player's Check every control, whose details say what it found.
- **The eight buttons** follow the common arcade layout on the arcade stick: a top row that curves
  with the fingers, and a bottom row set slightly left of it. The leverless boards use the common
  all-button layout, measured from a real board: closer together, with the bottom row almost
  straight under the top. Both map as fight sticks map them: `west` `north` `right_shoulder`
  `left_shoulder` on top, `south` `east` `right_trigger` `left_trigger` below. A fight pad keeps
  all eight under the right hand as HORI's and Razer's do: the first three columns as six face
  buttons in two rows rising to the right, and `left_shoulder` and `left_trigger` on the right
  shoulder. The stick clicks take the left shoulder, `left_stick` in front and `right_stick`
  behind. (Razer's Raion does this in its L3/R3 bumper mode; in its other mode it repeats R1 and
  R2 on the right shoulder, which the drawing shows on the face.)
- **No logos or copied artwork.** Every drawing and every label is padbench's own SVG, never traced
  from Sony's, Nintendo's, Microsoft's or Valve's artwork or from another tester's, and none carries
  a maker's logo or wordmark. Only the eight pads drawn as themselves (above) keep their real
  shapes; every other drawing stands for the many pads that carry a family's labels in a body of
  their own, so it keeps padbench's own outline. Every drawing's labels are in one neutral colour,
  never the coloured symbols or letters some pads print. The guide button carries a house, or
  PlayStation's "PS" in plain rounded letters, never a console logo. The other function buttons
  carry icons in the same spirit: Create three rays fanning up, Options three lines, Mute a
  microphone struck through, Share an arrow pointing up, Quick Access three dots in a row.
  PlayStation's symbols and the small function buttons' icons are drawn as shapes, so they look the
  same in every system font. So are they wherever a label is shown as text, in the details and on
  the cards: ✕ ○ □ △, the d-pad's arrows, Nintendo's − and +, the function buttons' icons (Create,
  Options, Mute, PS), Share's arrow wherever a pad prints Share (a DualShock 4's too, where the
  DualSense has Create), the house on a Steam pad's Steam button and the three dots on its Quick
  Access button, and the touchpad, which has nothing printed on it, as its outline, narrowing
  towards the bottom: each as the shape alone, with the text kept for screen readers, so the labels
  line up as squares. Letters (A, L1, ZL) stay text, and so does another word the set's icon does
  not stand for, such as a DualShock 3's Select and Start, or a Steam pad's trackpads. Every label
  shown as text is in the text colour.
- **Built once, changed through the DOM.** Inline SVG in Svelte components in
  `web/src/lib/ui/pad/`. Every control is an element with `data-control="south"` (and so on);
  live input sets the class `pressed` on it, `--x` and `--y` (−1 to 1) on the element with
  `data-stick` to move a stick or the lever, and `--value` (0 to 1) on a trigger to fill it. No
  transitions: the drawing shows the input as it is.
- **Fingers on the touchpad.** On a pad with a touchpad, each finger down shows as a dot where
  it is on the drawn touchpad, which narrows towards the bottom as the drawing does, and stays
  inside its outline at an edge or a rounded corner, with a short trail through where it was in
  the last 150 ms, so a swipe reads as a swipe. It shows wherever
  the source reads touch: WebHID and the app, not the Gamepad API. A click of the touchpad
  lights it as any button.
- **The motors, while Vibrate tests them** (see Vibration test). A drawing with grips, every pad and
  fight pad and every pad drawn as itself, shows a motor in each grip, where the pads hold theirs,
  from the press until the test ends, and while the motor test plays one: a small motor seen from
  its side, its can and the weight its shaft spins off centre, or on a DualSense, a Switch Pro
  Controller and the Steam Controller a round magnet in its ring, as their voice coil and linear
  actuators are. On Xbox's stage the drawing shows a motor on each trigger too, a smaller can, while
  the motor test plays that trigger's. The one playing is lit and shakes, the left, the heavier, in
  wider and slower strokes than the right; with both playing, both do, and between steps both rest.
  Where the system asks for less motion, the one playing is lit and keeps still. As with the lights,
  they show what padbench asked for, never what the pad did. The arcade stick and the leverless
  boards have no grips and show none; the words beside Vibrate say which is playing on every pad.
- **Moved is not clicked.** A stick or lever off centre takes the class `moved`: a stick past a
  tenth of its travel, or past its drift and three times its typical wander where that is
  further, since within them it reads as at rest (see The stage). It lights a stick's gate ring
  and leaves the knob unlit; a stick click lights the knob itself. Both can show at once. The
  Sticks card shows a stick's values only while it is moved by this rule (see The cards). The lever
  has no click, so moving it lights its ball's border.
- **The lever's directions are four bars around its gate,** each lit on its own, as the stick
  reports them: a diagonal lights two bars, and left and right held together light both, which
  the SOCD check needs to see.
- **Directions stand out** on arcade sticks and leverless boards, as they do on the boards
  themselves: the lever's ball, the direction buttons and the direction keys take the direction
  colour, red by default. Pads keep a plain d-pad. Pressed, a direction turns the lit colour like
  any control. The drawing never shows errors, so red there cannot be read as one.
- **Numpad notation** on the lever's ball, and in a small box beside a fight pad's d-pad: the
  direction as fighting-game players write it, 1 to 9 with 5 for neutral, for a player facing right,
  as a lever's eight directions round its rest are read. A leverless board's buttons show the
  directions held themselves, so it has none. Opposite directions held together cancel in the
  readout, while the bars or buttons show what was actually held. The digit comes from
  `numpad()` in `web/src/lib/model/notation.ts`, and it is the drawing's only text that live
  input changes.
- **Pressed without colour:** a pressed control is lit, pushed in, and outlined more heavily.
- **Readable when small:** the drawing is a size container, and when it is narrower than 480
  pixels, as in the phone layout, its stick labels grow, and the small buttons (back, start,
  guide, the stick clicks, the lever's lamps) grow whole, icon and all. They are spaced so the
  grown buttons never touch.
- **Colours only through the `--pad-*` tokens,** with every other shade mixed from them with
  `color-mix()`, the pads drawn as themselves included. Their only seed colours are a lit player
  light and its glow, Sony's white and Nintendo's green, a Switch Pro Controller's lit Home ring and
  its glow, blue, and the DualShock 4's symbols and the Xbox One's and the Series' letters, deeper
  in light mode so that each keeps 3:1 on its button; the light bar takes the colour padbench set.
  In forced-colors mode they all become system colours, and a light shows it is lit by its shape
  as well: the light bar is a thin line until it is lit and a full bar once it is, and a player
  light an outline until it is lit and filled once it is.
- **Outside the accessibility tree** (`aria-hidden`), since the Buttons card serves screen readers,
  and always left to right.
- **The named controls and label sets** live in `web/src/lib/model/controls.ts`, which the
  controller models (`models.ts`) build on. A test checks that every drawing carries each of its
  controls exactly once.

### Accessibility

The target is WCAG 2.2 AA. The Buttons card, a list that gives each control's name, whether it is
held or not yet pressed, whether it chattered and how long its latest press was held, in words,
serves screen readers in place of the drawing and the press times by it, the Sticks card's values
and figures in place of the stick circles, the Motion card's pitch, roll and yaw in place of its 3D
pad, the histogram's name, how many intervals it counts and their median, in place of its bars, and
each trigger meter's value, named by its trigger, in place of its fill; the pressed state has a cue
that is not colour (a filled, bold, ringed tile, and "pressed" in words), as has a control not yet
pressed (a dashed tile), and forced-colors mode (Windows' contrast themes) is checked by a
Playwright test: a pressed control is in the system's Highlight in the drawing and the Buttons card,
the chosen mode is highlighted, and the cut cards, whose outlines are backgrounds the system drops,
get real borders. A "?" is a 24-pixel target, heard by its question, and drawn filled while its
explanation is open, which is in Highlight in forced colours, and checked there, and in High
contrast in light and dark (see Help center).

## Performance

A requirement from the start: the tester must never stutter or lose input, and it
runs next to games.

- **The main thread only reads input and updates the page.** Anything heavier (drift and gate
  statistics, report-rate maths, the fighting-game test's matcher, recording and export, thinning
  a full stream) is plain TypeScript with no DOM access, so it can run in a **Web Worker** wherever
  a measurement shows the main thread is busy. Workers are loaded the Vite way,
  `new Worker(new URL('./x.ts', import.meta.url), { type: 'module' })`.
- **What cannot move off the main thread:** `navigator.getGamepads()` and keyboard events exist
  only there, and so does Tauri's IPC. So those read and forward, cheaply, and hand the rest to a
  worker with `postMessage`, transferring buffers rather than copying them.
- **Drawing:** the stick traces can render in a worker through `OffscreenCanvas` (Chrome, Firefox
  105+, Safari 16.4+). The SVG controller is built once and changes classes, never rebuilt.
- **WebHID** reads in a dedicated worker, which Chromium allows (see WebHID: opt-in, pad by
  pad).
- **Shared memory** (`SharedArrayBuffer` ring buffers between the page and a worker) needs
  cross-origin isolation: the `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`
  headers. Cloudflare sends them for static assets through `_headers` (the Worker sets them in code
  on its own responses), and Tauri 2 sets them on its own pages through `app.security.headers`.
  Use `postMessage` until shared memory is measured to be needed, and add those headers only after
  checking that nothing breaks. They would also make the page's times finer: `performance.now()`,
  and with it every Gamepad API time, is clamped to 1 ms in Firefox and Safari and 100 µs in
  Chrome, and to 20 µs and 5 µs in a page that is cross-origin isolated.
- **No allocation in the hot loop.** Per-frame code reuses buffers, so the garbage collector does
  not pause the page mid-test.
- **A moving part restyles only itself.** What a frame loop sets as often as a pad moves, a
  stick's knob's place or a trigger's pull, goes on the part it moves, never on a group around it.
  On the drawing it is a custom property registered with `@property` as a number not inherited:
  since custom properties are inherited by default, one set on a group would restyle every shape
  in it, every frame. A meter's fill, and a tile's, is scaled by its own transform, set on it,
  which restyles it more cheaply than a property it reads through `var()`. A part's other
  elements are found once, as it is drawn, not looked up each frame. What a frame loop writes,
  text or an attribute, it writes only when it changes: an attribute set again to what it is, as
  `hidden` can be, still counts as a change, and the browser restyles the page for it.
- **A number or a press lays out only what it changes.** A change to a grid's or a flexbox's item
  has Chromium lay the page out again from its root, through every grid on the way, so what changes
  as a pad is used is laid out on its own, in a box it never resizes: each number a frame loop
  writes, in a box one line high and as wide as the widest it says (`.live-figure`, in
  `utilities.css`), a touchpad contact's x and y each as wide as the touchpad's widest; a Raw tab
  cell's contents and a Buttons card tile's button, over the cell or the tile, with what a press
  makes bold inside them; the trigger meters; and the press times over the drawing. A box that
  itself changes still has what holds it laid out again, so a press makes what is in the box bold,
  never the box. One number left out would have the page laid out from its root, and with it every
  box written in that frame.
- **Canvases draw only what changed, at the screen's resolution.** A stick circle's gate, its
  sectors and rings, is drawn into a canvas of its own only when the stick reaches further, and
  copied under the rest and the stick now only in a frame where one of them moved by a quarter of
  a pixel or more, so a stick lying still draws nothing; a motion trace draws each pixel column's
  lowest and highest reading, so a pad reporting a thousand times a second costs no more to draw
  than one reporting sixty, and keeps its columns from frame to frame, fixed in time, so each frame
  takes in only the readings that came since the last, not the five seconds it shows; and the 3D
  pad is drawn again only once a turn moves it by half a pixel or more, or a control it shows
  lights or goes out, or the sensors' arrows change, so a pad lying still or turning slowly costs
  next to nothing, and one turned fast is drawn every frame. A canvas's
  size is kept as the page is laid out, by a `ResizeObserver`, and never read in its frame loop,
  which would lay the page out again mid-frame wherever a figure had just changed.
- **A page left waiting draws next to nothing.** An animation costs a frame for every frame it
  runs: one of a colour, a shadow, a border or a custom property has the main thread restyle and
  repaint it each frame, since only transforms and opacity run on the compositor alone, and anything
  that asks for the page's frames, as the Gamepad API's poll does while it reads a pad, has the main
  thread restyle even those. So nothing waiting for a pad moves every frame for long: the landing's
  demo plays three rounds and rests, and its lamp blinks in steps, on and dim, in opacity, rather
  than pulsing a ring of shadow, which the main thread repaints every frame, and only while the demo
  plays, whose frames are drawn anyway; and the poll, with no pad to read, looks for one ten times a
  second by a timer, rather than every frame (see Reading the Gamepad API). In headless Chromium on
  a machine without a GPU, the landing takes about 56% of a core while its demo plays, and 3% once
  it rests, where the poll reading every frame would take 9%; made to blink once the demo rests, the
  lamp would add about 4%, and a ring of shadow pulsing every frame 15%. A pad lying still draws
  nothing either, since its stick circles draw only a frame in which what they show has moved (see
  Canvases draw only what changed, above), and the Sticks card writes only what changed: in the same
  measurement, a DualSense's screen with its sticks still takes 9% of a core, the poll's frames,
  where drawing its circles every frame would take 19%.
- **Nothing over the stage casts a filter's shadow.** The browser may draw a filter again whenever
  anything near it is drawn: in headless Chromium, which composites without a GPU, a notice's
  `drop-shadow` took an Xbox pad's screen, a stick going round under it, from 52% of a core to 86%.
  So the notices over the drawing's foot cast a box's shadow instead, clipped at their cut corners
  along the cuts, a little sharper there than a filter's.
- **The first paint waits only on the landing.** The scripts and styles the home page names, which
  its first paint can wait on, are what the website shows before any pad: the top bar, the landing
  with the empty pad playing its demo, the pad with Xbox labels drawn alone in the frame every
  drawing shares, with the styles of them all, the cards waiting with their pictures, the notices
  but the three about the pad shown, the status bar, and the sources, which start in the root layout
  so no measurement misses its start. So are the box and the connection's place
  of each pad drawn as itself, which the stage lays it out by, but not its drawing's table. The
  tester's later parts, what only a pad shows (its live drawing, with every other controller
  drawing, the pads drawn as themselves and the boards, and their tables; the stick circles, the
  trigger meters, the trigger test, the light cards, PlayStation's and Nintendo's, the motor test,
  the pad's name, tools and notices, with which of those are due, how its stage fits the drawing and
  the cards to its size, the 3D pad and the details tabs, the "?"s among them, with what they say
  and the explanation they open), SDL_GameControllerDB's mappings and the guess, which name a pad no
  curated map names (see Model matching), and every dialog but the games, About and Privacy among
  them, are a chunk of their own with their styles, named by `ui/later-parts.ts`, which `ui/later.svelte.ts` loads:
  - **once the page has painted,** on the frame after it mounts, or at once in a hidden tab, which
    draws no frames. So a pad that comes finds them in, and the request is the same for every
    visitor whatever pads connect: it says nothing about a pad (see Privacy), as loading them when
    a pad came would;
  - **only in the browser:** the import is left out of the server's build, since SvelteKit links
    the styles of whatever the server's build can import into every prerendered page, ahead of
    its first paint;
  - **and waited for where needed:** a pad that comes before they are in finds the stage saying it
    is getting ready, over the empty pad's outline, and a dialog opened then opens as they arrive.
    Nothing is lost meanwhile, since the sources read and measure from the start. A load that
    failed goes to the error notice (see Feedback), and the next pad shown or dialog opened tries
    it again. In the app the chunk is a file inside it, so it is there at once.
- **What a pad with no standard layout gives beside its controls,** its hat and the axes resting
  at -1 (see Model matching), is read by a chunk of its own, `input/gamepad-shape.ts`, which the
  Gamepad API source imports once it has started, whatever pads connect, so the request says
  nothing about a pad either, and costs the first paint nothing. A pad read before it comes is
  declared anew as it does.
- **Each game loads as it opens.** The games, the fighting-game test, the shoot 'em up test, the
  first-person shooter test and the racing test now, and more to come, some of them large or drawn
  in 3D, are each a chunk of their own: the dialog with its engine, the fighting-game test's matcher
  (`model/motions.ts`) and game (`model/fight/`), the shoot 'em up's game (`model/dodge.ts`), the
  shooter's (`model/shooter/`) and the racing test's (`model/racing/`), with Three.js, which only
  the 3D games import, so it is a chunk the first of them brings; each loads as its dialog first
  opens, and is kept from then on. The dialog opens once its chunk is in. The page's own files keep
  only what a game needs before it opens: which pads can take it, and the motions and attacks
  (`model/fighting.ts`) the SOCD check and the test's count read. The input layer imports the
  engines' types alone, and each dialog hands its engine's classes over as it opens (see The
  fighting-game test); the first-person shooter's and the
  racing test's state, the pad each watches and its settings, comes with its dialog too, which makes
  it as it first opens, and the controllers store keeps it from then on. A game that writes to its
  pad or offers WebHID on it, as the racing test does, is handed the screen's writes and the way to
  WebHID as it is drawn, and says what it says in messages of its own, even where another part says
  the same: whatever the page's own files hold that a game imports, a message among it, the bundler
  splits into a file of its own, which the first paint then waits on too. A new game joins the table
  in `ui/dialogs/Dialogs.svelte`, its import written as the later parts' is, through
  `ui/on-demand.svelte.ts`, so it stays out of the server's build too.
- **A Switch 2 Pro Controller's setup loads as the pad opens.** The setup's step machine and what
  drives it through WebUSB (see The Switch 2 Pro Controller), which only that pad needs, are a chunk
  of their own, which WebHID's reader loads as it opens the first pad of the model, where it reads
  on the page; in the worker they come in the worker's own file, which no first paint waits on. A
  load that failed goes to the error notice, and the next such pad to open tries it again.
- **Budgets:** no long task over 50 ms while testing, and padbench's own work on the main thread,
  its script, style and layout, under 4 ms a frame at 60 fps. A Playwright test in `just verify`
  checks both while a fast pad streams in, its four cards drawing under it, as each details tab is
  opened and kept open (a `PerformanceObserver` for `longtask`, and Chromium's own counts of its
  main thread). It runs once the other tests are done, so none slows the page it measures, and
  judges what padbench does once running: the page warms up first, and each tab is judged by the
  best of three windows that each open it, since a busy machine only ever adds time. Painting is
  logged beside it but not judged: how long it holds the main thread depends on whether the browser
  has a GPU to draw canvases on, which a test machine may lack. A fake engine sends the stream,
  through the same line parser recordings pass: a DualSense at 1,000 reports a second, its sticks,
  triggers, gyroscope and touchpad moving and a button that changes every 100 ms, thinned as the
  engine thins it until the Polling rate card asks for every row. It stays a fake rather than a
  recording, since it streams for as long as the test measures and answers that request (see
  Recordings). The memory targets under Desktop are process numbers, measured in the go/no-go checks
  and again before each release.
- **Load budget:** what the home page's first paint can wait on, its HTML and the styles and scripts
  it names, comes to at most 174 KB gzipped, none of it the later parts', and the one font it
  preloads, Space Grotesk's Latin letters, to at most 24 KB more (see Styling). The lockup, its
  power-on and the landing's demo, all drawn in CSS and the page's own drawing, take it past the
  160 KB it held before, and keeping a menu's list on the screen and a phone's two layouts, held
  upright and sideways, past 168 KB, setting aside a headset the Gamepad API lists as a controller,
  past 170 KB, and reading the Steam Controller, whose decoder comes with the first paint as every
  pad's does, its trackpads included, past 172 KB, and its touch sensors past 173 KB; Lighthouse's
  scores, measured on the built site, are the check that the page still paints as fast. It takes in
  what Help costs every page, about 2.3 KB: SvelteKit's code for running a page's `load`, which
  every page carries once one route has one, as Help's articles do, and the chunks the bundler
  splits off from the tester's own for the logo and the pickers Help's pages share with it (see
  Help center). Gzip stands in for the compression Cloudflare chooses, so the number is the same on
  every machine. The scripts in
  `<head>`, `mode.js` and `language.js`, are served without their comments, which the build strips
  (`web/scripts/build.ts`), and each language's pages carry its own words alone (see Translations
  from day one). About and Privacy come with their own pages, which are prerendered with them open,
  and with the later parts, so the home page's first paint carries neither. English's and Simplified
  Chinese's home pages, which most visitors read, keep the budget: English's comes to 171.2 KB, and
  Chinese's, whose words weigh more and which preloads no font, to 173.0 KB; the other languages',
  with fewer readers, are not held to it. `tests/loading.test.ts` checks the two against the build,
  that no file an English page loads, then or later, holds a Chinese character, and that the later
  parts load once the page has painted, before any pad, and that a pad that comes first waits for
  them.

## Spec sheets

When padbench recognises a pad, it shows what the maker claims about it beside what padbench
measures, with links to the maker's pages. No other gamepad tester the developer knows of does
this. Databases such as Gamepadla list specs and test results to browse; padbench puts the maker's
claims beside its measurements of the pad in the player's hands.

- **Claimed against measured.** The maker's polling rate for each connection sits beside the report
  rate WebHID or the engine measures, and "Hall effect sticks" beside the measured drift. So the
  fields filled first are those padbench can check: the connections and the polling rate claimed
  for each, stick and trigger type, back buttons, gyro, touchpad and rumble. Claims are labelled as
  the maker's, with their source and the date they were checked, and never mixed with
  measurements.
- **What a pad shows,** once model matching has run (see Model matching):
  - one model: its spec sheet, links to the maker's product page and its support or firmware
    page, and "Not this pad?";
  - several: "Which pad is this?";
  - none: its brand and family, worded as what it presents as when its id is copied; a link to a
    DuckDuckGo search for its name, opened in a new tab and shown only when the name is specific
    (not "Controller", "USB Gamepad" or "Xbox 360 Controller"); and "Report this controller".
- **Looked up on the device.** The sheets are `web/static/specs.json`, beside `models.json` and
  keyed by the same model ids, written by `just models` from the records in `web/models/`. The page
  fetches the whole file when the player presses Load specs, the same file for every visitor, so the
  request says nothing about the pad; one file per pad would, through its address. Asking first
  keeps the page from sending anything after it loads unless the player asks (see Privacy). The app
  has the file inside `web/build`, so there a pad's sheet shows without asking. With made-up entries
  of about 750 bytes, 300 pads come to 24 KB gzipped and 1,000 to 76 KB. The website gets new
  entries with each deploy, the app with its updates.
- **Structured values, not prose,** so every word goes through Paraglide and every number through
  `Intl`. Brand and model names stay as printed, like controller labels.
- **Plain links only:** no images, favicons or embeds from makers' sites, which would be
  third-party requests and someone else's photos. DuckDuckGo fits the privacy promise, and the
  search runs only when the user follows the link.
- **Written by research agents, reviewed by the developer.** An agent drafts each record from the
  maker's pages and checks every claim against its source, as the plan's own facts were
  researched, and the developer reviews it before it ships. Every record names its sources and the
  date they were checked. `just verify` checks the records offline: the schema, unique ids, https
  links, sources and a date on every record, and a message for every value. `just check-links`
  checks that the links still answer; it needs the network, so it runs apart from `just verify`,
  and it reports rather than rewrites.
- **The first set:** the test hardware and about 20 of the most popular pads, arcade sticks and
  leverless boards, whose records hold their ids and names before their spec sheets: the
  DualSense, GP2040-CE and GameSir's pads; Microsoft's, Sony's and Nintendo's own pads; 8BitDo's,
  GameSir's, Logitech's and PowerA's popular ones; and HORI's, Razer's, Victrix's, Qanba's and Hit
  Box's fight pads, arcade sticks and leverless boards. A pad with no record says "No specs yet ·
  Tell us". More come from reports, and
  from pull requests if the repo is made public.
- **Reports make it grow.** "Report this controller", a form of its own beside Feedback, shows
  exactly what it will send before it sends it: the same report as Feedback's
  test details (see Feedback), with the answer to "Which pad is this?" or a name the user types. It
  posts to `/api/report` on the Worker, with the abuse protection under Hosting, into a review queue
  in D1. A report is a suggestion, never a record: nothing reaches `specs.json` without the review
  above. Collected data is published openly (see Privacy).
- **The same file feeds each pad's page in Help** (see Help center).

Not chosen:

- **A live web search, even as a fallback for pads with no record.** It would send the pad's
  identity to a search provider; the Free plan caps Cloudflare's bill, not a search provider's; and
  results are least reliable for the obscure pads a fallback would serve. The official search APIs
  are going too: Microsoft retired Bing's on 11 August 2025, and Google's Custom Search JSON API is
  closed to new customers and ends on 1 January 2027.
- **Saving search results for later visitors.** Anyone could call the endpoint with any name; for
  obscure pads, results are often shops and "driver download" sites, which would then carry
  padbench's name; and search APIs' terms often forbid it, Brave's among them without a plan that
  grants storage rights.
- **Fetching the file on its own when the first pad connects:** the whole file says nothing about
  the pad, but it would be the one request the page makes unasked.
- **Specs from other sites:** no open, structured database of them could be found. Gamepadla has
  no licence or API for reuse that could be found either, Wikipedia covers mostly the consoles' own
  pads under CC BY-SA, which would carry over to the data, and makers' pages are prose.

## Help center

Help, at padbench.com/help, explains in plain words how game controllers work, how padbench measures
them and what to do when a pad misbehaves, so a number on the screen can be understood and trusted.
It is a set of pages of its own, prerendered like every other, in the website and the app alike, and
the tester opens it where a number needs explaining.

- **It is called Help** wherever a reader sees it: the status bar, the phone's menu and its pages'
  titles. The plan calls it the help center and the code `help`, never "guide", which already names
  the Xbox, PS and Home button among the controls.
- **One tree,** `web/src/lib/help/content/tree.ts`, holds its sections, their articles in order and
  each article's anchors, the parts of it a link may open at. Help's navigation, its home and every
  link into Help come from it, through `tree.ts` beside `content/`, which gives the tree its shape,
  typed, so a link to an article or an anchor the tree lacks is a type error. A unit test checks
  that the tree, the articles' pages and the names of their messages agree, and an end-to-end test
  that every part an article lists is a heading on it.
- **Its names** are short noun phrases in sentence case, as a reader looks for them, such as
  "Controller not detected" or "Sticks", never a sentence; the questions are "Frequently asked
  questions". Help's tree shows each section's name in its own case, bold and as large as its pages'
  names, which stand indented under it, and an article's section shows above its name the same way.
- **Its sections:**
  - **Getting started:** the questions frequently asked, first (below); connecting a controller over
    USB, Bluetooth or a dongle, a Bluetooth pad the browser does not list, which WebHID reads
    instead, a pad in XInput mode on a Mac, which macOS reads only from macOS 15 Sequoia, and not
    every one then, a Switch 2 Pro Controller, connected by its cable alone, since neither Windows
    nor macOS pairs its Bluetooth, which is Nintendo's own, nor do iPhone and iPad support it, and
    set up through WebUSB in Chrome or Edge, or by the app, and pressing a button on it so the
    browser shows it; what works where, its three tables first, so whoever asks why a pad or a test
    does not show finds the answer at a glance: whether a pad shows on a computer, Windows, macOS
    and Linux each with Chromium's browsers, Firefox and Safari, by USB and by Bluetooth, and where
    WebHID reads it in full; whether it shows on a phone or tablet, Android and iPhone and iPad; and
    which tests and tools work in each browser, Vibrate, the motor test's frequencies, an Xbox pad's
    trigger motors, a DualSense's trigger effects, the lights, the polling rate and chatter, and
    motion, touchpad and battery. On the website, once the page runs, the reader's own system and
    browser are marked in each table, their row or column tinted and named Yours, as told on the
    device from what the browser says of itself, which the page says and sends nowhere; the app,
    which reads pads itself, marks none. A cell with more to it leads to where Help explains it;
    after the tables come a Bluetooth pad a Mac's browser leaves out, Xbox and XInput pads on a Mac,
    and the udev rule WebHID needs on Linux; the Windows app, what it adds, and installing and
    updating it; and the mini games, the four tests under Games in a pad's tools, on one page, a
    part each: the fighting-game test, its controls, numpad directions read for the side the fighter
    is on, the fourteen commands and the moves they do, frames at 60 a second, the throw and the
    dummy's settings; the shoot 'em up test; the first-person shooter test, its readings of the
    right stick and the triggers and its look settings; and the racing test, steering by turning the
    pad or by the stick, its settings, its readings and the feedback a DualSense gives.
  - **Measurements and tests:** the polling rate and timing, what the median interval, the jitter
    (p99 − median), the longest gap and the histogram's bars each say, under a heading of its own,
    the histogram read aloud, and why padbench shows no latency figure; buttons, how long each press
    is held, chatter, a switch bouncing, and debounce; opposite directions, beside the buttons a
    leverless board's directions are, what a board does with them, the firmware settings behind each
    result (GP2040-CE's Off, Neutral, Last Win, First Win and Up Priority, and that its 4-way mode
    reads as last pressed wins and its d-pad-as-stick modes show the check nothing) and the rules
    tournaments set; sticks, their rest and drift, the dead zone to set in a game for a stick's
    rest and the outer one for a short reach, how each differs from the stick's own dead zone,
    which the games measure, how far and how round they reach, and
    the estimates read without a pad's own calibration; stick calibration on a DualSense and a
    DualShock 4, what its centre and its range are, what it cannot mend, why it is tried in the
    pad's memory first, and what saving it risks (see Stick calibration);
    triggers, their range and the points where they count as pressed and released; vibration and
    lights, what each pad's motors should feel like in the vibration test, alone and together (see
    Vibration test), why padbench cannot tell a dead motor from a pad without one, and the lights it
    sets; the trigger effects and the motor test; and motion sensors, the gyroscope and the
    accelerometer, tilt, why yaw drifts, and which pads' calibration padbench applies, and where,
    the gyroscope's bias always left in.
  - **How it works:** reports and connections: how a pad talks to a computer, reports, the polling
    rate and the report interval, USB, Bluetooth and dongles and what each does to the rate, HID and
    XInput, and why the same pad can report differently on each connection; the input sources, the
    browser's Gamepad API, WebHID and the Windows app's engine, and what each can and cannot
    measure, as the Input sources dialog says in short, and WebUSB, which reaches a pad's interfaces
    that are not HID, through which a Switch 2 Pro Controller is set up, with an approval of its
    own; recognising controllers; and recordings.
  - **Troubleshooting:** a controller that is not detected, first; "Not measurable here"; Safari,
    iPhone and iPad; Firefox stopping reading a pad; and Sony pads on Bluetooth, whose report a
    write switches.
  - **Controllers:** a page for each curated pad (below).
  - **Privacy,** in a line, linking to /privacy, which stays the one full account.
- **Frequently asked questions:** the questions people ask first, each answered in two or three
  sentences with a link to the article that says more, at the top of Help's home, and in full at
  /help/faq, the first page of Getting started in Help's navigation: what padbench can test, every
  measurement in a line, and the mini games; a controller that is not detected; a pad paired over
  Bluetooth that does not show, which WebHID reads; which browsers work and what each misses;
  whether a stick drifts and how much is too much; whether calibrating a stick mends its drift;
  what Edge means under a stick; why one pad reads
  differently in another browser or on another connection; "Not measurable here"; why there is no
  latency figure; why Vibrate does not show for a pad; a pad shown as the wrong model; switching a
  pad's mode; what the Windows app adds; whether padbench sends anything; and whether it is free.
  The answers are on the page for people to read, never only in structured data, and none is on the
  tester's screen, which keeps to one screen with no page scroll.
- **Help explains what a source can measure, not the technology behind it,** as the screen does (see
  Input sources). Each value of the contract's closed lists of what a source can do has its section:
  the report rate's `reports`, `state_changes`, `capped` and `none`; button changes' `complete` and
  `sampled`; the touch surface's, the motion sensors' and the battery's `read`, `after_switch` and
  `none`; and the writes' `write`, `after_switch` and `none`. A "?" chooses its short answer and its
  Read more by that value, never by the source, so a new reader in the engine, such as GameInput or
  the Mac's and Linux's, changes Help only if it brings a new value, and a test fails on a value
  with no section. The technologies are named in one place, the Input sources article: the
  browser's, the Gamepad API, WebHID and WebUSB, and the app's, XInput, HID, WinUSB and Raw Input
  for the keyboard, with the Mac's and Linux's when their apps come.
- **Help says what is, and promises nothing:** what padbench does now, and of what has not been
  released, only that it has not, never when or whether it comes. What comes later is this plan's
  to say, not Help's.
- **Where the website and the app differ,** a paragraph has a message for each, as Privacy's do, and
  the page carries both, showing the one for where it is read from its first paint (see Mode and
  skins). On the website, what the app adds is said too, marked as the Windows app's; in the app,
  steps only a browser has, such as allowing a pad through WebHID, are left out.
- **Each article is a page and a file of its own:** one route, `src/routes/help/[article]/`,
  prerendered for every article in the tree, shows the article's component from
  `src/lib/help/content/articles/`, named after it, so the build splits each article into a chunk of
  its own, loaded as its page opens, and the route table every page loads, the tester's first paint
  among them, gains one entry however many articles there are. The sitemap lists each article from
  the tree. Its sentences are messages in `web/messages/help/`, named after their article, one file
  per language beside the screen's, which Paraglide reads as one set; each paragraph is a message,
  so a changed paragraph is translated again alone. Its figures are drawn to scale in the tokens'
  colours, with their words from the messages too.
- **Titles,** as every page's (see Search engines and link previews): an article's own name, worded
  as someone would search for it, then the site's, as in "Stick drift, dead zones and roundness ·
  PadBench"; Help's home is "Help · PadBench".
- **Help's pages** are laid out as where they are read. On the website, as a site's pages are: a top
  bar reaching a little past the page on each side, under a faint rule, with the logo and name as
  the page's heading, which lead back to the tester as "Open the tester" does, Help's name, the
  mode, High contrast and the language as the top bar's own icon buttons, the language with a globe
  before its name, then, past a rule, "Open the tester", outlined in the accent and as tall as they
  are; Help's tree beside the article, wide enough that no title in it wraps, starting level with
  the article and staying in view as the page scrolls, with a faint rule beside it from its first
  item to its last, which never meets the top bar, its sections' articles along a rule of their own
  that a highlight leaves clear; the page no wider than the tree and a line of the article's text,
  which stops at 68 characters, so nothing is left empty beyond it; and a footer as wide as the top
  bar, with no rule, the copyright, "© 2026 padbench.com", and plain links to Privacy and About at
  its end, under "Open the tester", and centred on a phone. The page scrolls as one. In the app, in
  Help's own window (below), as the app is, from its first paint: the top bar is the window's
  title bar, which drags the window and ends with the window's buttons, the bottom bar holds
  Privacy, the mode, High contrast, the language and About, as the tester's status bar does, and
  both stay while only the page between them scrolls, beside the tree, which scrolls on its own;
  the tree and the page fill the window from edge to edge, so the page's scroll bar is at the
  window's. There the logo and "Open the tester" bring the tester's window forward, and a link to
  Privacy or About, from the bottom bar or a page, opens it over Help's page. Both ways of laying
  out Help are in each page, the website's and the app's, as are both wordings of a paragraph
  that differs between them, and the mark the head script puts on the page in the app (see Mode
  and skins) shows one of each, so nothing waits on the page's scripts. On a phone, or in a window
  as narrow, the article is alone on the page, and the top bar is one row: the logo without the
  name, Help as a question mark and the tester as the pad icon, their words kept for screen
  readers, and a menu button. Its panel slides in from the window's end edge over the page, with
  the settings, on the website, and Help's tree. It opens by shallow routing, as About and Privacy
  do, so Back closes it, as do Escape and a press beside it; a page chosen from it takes its place
  in history, so Back from there returns to the page it was opened on. About and Privacy open over
  Help's page, as over the tester's, and Back closes them there.

**From the tester:**

- **A "?" beside what needs explaining:** a measurement, a result such as "Not measurable here", or
  a source; never every label, and once for each term in a view, the stage with its cards and the
  pad's tools, the Controller tab or the Raw tab, so the second stick's Drift has none, and where
  the Raw tab says the same of the touchpad, the motion and the battery, only the first has one.
  It opens two or three sentences in place, in a popover on a computer and in a sheet from the
  bottom on a phone, the tap-to-read explanation milestone 9 asks for, headed by its question and
  ending with Read more. It is drawn at 13 pixels, smaller than the words it follows and raised 3
  pixels beside them, as a mark is, and pressed across 24, WCAG's least target, over the lines
  beside its own, so it moves nothing; where terms stand one under another, as the Sticks card's
  figures do, no two "?"s come within 24 pixels of each other, so one says what the term between
  them is too. Screen readers hear its question, "What is drift?".
- **A card's way into Help is its "?",** beside its title, never inside it, so the heading stays
  the card's name: it says what the card shows, and its Read more opens the card's article, so the
  cards carry no notes of their own but the Sticks card's on estimates (see The cards), and no
  second mark like it.
- **The "?"s,** by view, each with the part of Help its Read more opens:

  | View | Beside | Read more |
  |---|---|---|
  | The pad's tools | The source's segments, "Gamepad API \| WebHID" | By the report rate's value |
  | The Buttons card | Its title: the tiles, chatter, and the press times by the drawing | `buttons` |
  | The Sticks card | Its title: the circles and what their figures measure | `sticks` |
  | | Drift | `sticks#drift` |
  | | Dead zone | `sticks#dead-zone` |
  | | Edge, which says what Avg error, above it, is too, and the outer dead zone for a short reach | `sticks#edge` |
  | | The note on estimates | `sticks#estimates` |
  | The Opposite directions card | Its title | `socd` |
  | The Polling rate card | Its title: what the polling rate is, and what the source counts | By the report rate's value |
  | | Jitter (p99−median) | `polling-rate#timing` |
  | The Motion card | Its title | `motion` |
  | The light cards | Their title | `vibration#lights` |
  | The trigger test's card | Its title | `trigger-test#effects` |
  | The motor test's card | Its title | `trigger-test#motors` |
  | The Controller tab | Report rate, State changes, or Not measurable here | By the report rate's value |
  | | Stick calibration | `sticks#estimates` |
  | The Raw tab | What it measures: button changes | By their value |
  | | What it measures: the polling rate | By the report rate's value |
  | | The first of the touchpad, motion and battery not read, or read only once switched | By its value |

  The median interval, the longest gap and the histogram's bars have none, their names saying what
  they are, and Jitter's opening their part. Nor have the writes, since the Controller tab lists
  what padbench can play or set on a pad, and through what (see Details panel).
- **A source's "?" says what its values say,** never which source it is: the report rate's,
  `reports`, `state_changes`, `capped` or `none`, and button changes', `complete` or `sampled`, a
  sentence each, and the touch surface's, the motion sensors' or the battery's, `after_switch` or
  `none`, where one is not read; its Read more opens the part `content/capabilities.ts` gives the
  value. The source's segments say the rate's sentence, then the buttons', and open the rate's
  part; the Polling rate card's first says what the polling rate is. So a new source in the engine
  changes what a "?" says only if it brings a new value.
- **How it opens and closes:** one at a time, in a native `<dialog>` opened with `showModal()`,
  which every minimum browser puts above the page (see minimum browsers), so no card's edge or the
  stage's scrolling clips it, and nothing behind it takes a press or focus while it is open. On a
  computer it is a popover by its "?", placed by script, since CSS anchor positioning is in neither
  Safari 17.5 nor Firefox 120, nor the Popover API in Firefox 120: under the "?" from its start, or
  over it where there is more room above, kept inside the window as the window changes, nothing
  behind it dimmed. On a phone (see Layout) it is a sheet across the screen's foot, rising over the
  page dimmed, or only appearing where the system asks for less motion, its Read more a finger's
  height. A press, Enter or Space opens it, and focus goes to it, so a screen reader reads its
  question and its sentences, and Tab reaches Read more; Escape, a press beside it, the "?"
  pressed again and Read more close it, as Escape and a press beside the phone's menu close the
  menu, and focus goes back to the "?". While its explanation is open, the "?" is drawn filled, its
  question mark cut out of the disc, so its state is told by more than colour; focus rings it as it
  rings every control; in forced colours it takes the system's colours, open in Highlight, and its
  explanation is edged and filled in them too.
- **Read more** opens the article at the part it names, as in `/help/sticks#drift`: on the website
  in a new tab, as every link from the tester into Help does, and in the app in Help's window, as
  every link into Help does there (below).
- **Every link from the tester into Help opens it in a new tab,** on the website: Help in the status
  bar and the phone's menu, the landing's link for a controller that does not show, the Controller
  tab's under what it lists, and every "?"'s Read more. Help is read beside the tester, which keeps
  reading its pads and keeps everything it has measured.
- **Help in the status bar,** before About, and in the phone's menu, opens Help's home: in a new tab
  on the website, and in Help's window in the app.
- **"Not showing up?"** beside the landing's line on connecting a pad (see The stage)
  opens Help's article on a controller not detected, which goes through what to try in order: a
  press, the cable or the pairing, apps that remap controllers, the browser, and "+" for a pad the
  browser does not list, with Set it up after it for a Switch 2 Pro Controller. The landing carries
  only the link, so nothing of Help comes with the first paint.
- **Under what the Controller tab lists** that padbench can play or set on a pad, a link to Help's
  table of which tests and tools work where, so what the tab leaves out can be looked up; not for
  the keyboard, nor a recording.
- **In the app,** Help opens beside the tester in a window of its own, since the app has no tabs,
  and the tester keeps its window, reading its pads all the while (see Desktop). There is only ever
  one Help window: every link into Help, whichever it is, opens it at the page it names, or, when
  it is open, takes it there and brings it to the front, restored if it was minimised. Its pages are
  laid out as the app is (see Help's pages above): its top bar is the window's title bar, with the
  window's buttons, and the logo and "Open the tester" bring the tester's window forward rather than
  load the tester there, so the window needs no Back button. Help's window reads no pad: its pages
  start no source and cannot reach the engine. The tester's window never shows Help; should it
  load a page of Help, Help's window opens at that page and the tester comes back. Closing the
  tester's window closes Help's too. A link out of Help to another site goes through the host,
  which opens the default browser by a key from a closed list (see Donations). Each article in the
  app ends with a link to its newest version on padbench.com, sent as the article's id, which the
  host opens only if the tree in its own build has it.

**How it is delivered, kept and updated:**

- **Nothing of Help comes with the tester's first paint.** The "?"s, their short answers and the
  explanation they open come with the tester's later parts, since only a pad's cards and tabs show
  them, the cards waiting before any pad having none; an article loads as its page or its Read
  more opens; and the search index, written
  per language by a prerendered endpoint, loads as the search box is first used. Each is the same
  file for every visitor, so none says anything about a pad (see Privacy). `tests/loading.test.ts`
  checks that no article's text is among what the home page's first paint waits on. What of Help
  every page carries is the router's, an entry in its route table for the articles' one route and
  the code that runs the `load` bringing each article's chunk, and the chunks the bundler splits off
  for the components Help's pages share with the tester, the logo and the pickers, all within the
  load budget (see Performance).
- **In the app** the same files are inside it, so Help works offline and loads nothing.
- **A change to Help** reaches the website with the next deploy, and the app with its next release,
  so the app's Help describes the app it is in.
- **Files in the repository, not a database or a CMS:** every change is reviewed, tested by
  `just verify`, kept in history and translated with the same checks as the screen's words, and Help
  needs no server, key or subscription. inlang's editors work on the same files: Sherlock, an
  extension for VS Code, shows each message in the code that uses it, and Fink is an editor for
  translators. Later the admin page (milestone 14) can edit Help's messages as it does the records,
  by pull request.
- **Its content apart from its code:** what Help says and how it is arranged, the tree, the
  questions, the articles, their figures, the part of an article each of a source's values points
  to, and what each of the tester's "?"s asks, says and opens, chosen by a source's values where it
  is a source's, is in `web/src/lib/help/content/`, and its words in `web/messages/help/`; the code
  that shows them, Help's pages, its navigation, an article's frame and the tree's shape, is beside
  `content/` and in `src/routes/help/`, and the "?" and its explanation, which the tester draws,
  in `src/lib/ui/`. The tester leads into Help by address, never through the tree, which would
  bring every article's words with it: a "?"'s part is typed by the tree, so one it lacks does not
  compile, and a unit test checks that each opens a part the tree has, as another does the
  tester's links. Writing, rewriting, adding, removing or rearranging
  articles and questions changes only the content and the messages, so such a change is reviewed as
  words, and the tests hold whatever the articles say: they find Help's pages from its messages,
  named after each page, and its articles from its navigation, and name Help's words by their
  messages' keys.
- **Public,** as the tester's pages are: Help's pages are in the sitemap, nothing asks search
  engines to leave them out, and the tester leads to them, from its status bar and the phone's
  menu, its landing, its cards and its Controller tab (above).

**Translations** follow the screen's (see Translations from day one). An article's address and
anchors stay English in every language, as in `/ja/help/sticks#drift`, since links and the "?" name
them, and only its headings are translated. Help comes to a language whole, once every message of
it is translated, so its pages never mix two languages: `HELP_LANGUAGES`, in
`web/src/lib/languages.ts`, lists the languages it is in, English and Simplified Chinese. In a
language it has yet to reach, its pages show in the first language that one falls back to that Help
is in, as Traditional Chinese's do in Simplified Chinese, or else in English, as Japanese's do, under a line in the
page's language saying so, in a frame in that language, say `noindex`, and are left out of the alternates and of that
language's sitemap. Search matches parts of words, so Japanese and Chinese need no word splitting,
and each article has search words of its own in each language, from its glossary. Help is
translated after the screen, and its longest English paragraphs are shortened first, as the
screen's were.

**Controller pages,** at /help/controllers/<model id>, one for each curated pad, generated from its
record and, from milestone 13, its spec sheet:

- **What each holds:** how the pad presents itself, its ids, name and family on each connection and
  in each mode, and how to switch modes where its maker says; what each source reads of it, from a
  table in `web/src/lib/help/` of what each family's capabilities are through each source, which a
  test checks against the engine's sample messages in `shared/protocol/messages/`; notes from
  padbench's own captures; its spec sheet beside what padbench measures (see Spec sheets); its model
  number, and plain links to its maker's product page, manual and support page; and "Test this pad",
  which opens the tester.
- **An index** at /help/controllers, searched by name and filtered by maker, layout, what a pad
  presents as and connection.
- **Not on them:** history, where to buy, affiliate links, or how often a pad is tested, which
  padbench never counts.
- **Kept out of search until it says something:** a page says `noindex` until its record has a spec
  sheet or a note, so a page of ids alone is never offered as an answer.
- **Linked from the tester without preloading,** since the page's address names the pad and the site
  preloads a link's page on hover (see Privacy).

**For developers,** later: what padbench learnt of each browser's Gamepad API, how each writes
`Gamepad.id`, what `Gamepad.timestamp` means in Chrome, Firefox and Safari, and how to read a pad
through WebHID.

Not chosen:

- **A wiki anyone can edit:** accounts, moderation and a store of its own, for pages that would skip
  the review every record goes through.
- **GitHub's wiki:** a separate repository, outside review, `just verify` and translation, which
  sends readers and search engines to github.com rather than padbench.com.
- **A CMS or a database for its text:** see above.
- **The newest Help fetched by the app:** the app loads nothing unasked (see Privacy), and newer
  Help could describe what the installed app cannot do.
- **A FAQ on the tester's screen:** it would break the one screen with no page scroll, and bring
  nothing in search, since Google has shown FAQ rich results only for well-known government and
  health sites since August 2023.
- **A tour of the screen, or of its layouts and labels:** the screen names its parts itself, and an
  article walking through them would change with every change to it. Help explains what the screen
  measures and why, and the "?" explains a part where it stands.
## Feedback

Built ahead of the rest of milestone 13, whose controller reports will share the Worker's code,
its abuse protection and D1.

- **A first-party form,** the Feedback dialog (see The screen), as short as it can be: one large
  box, "What would you like to tell us?", for a bug, an idea, a controller padbench missed or a
  translation alike; and **"Include the test details"**, ticked, whose words "test details" are a
  link that shows exactly what would be attached under it, and hides it again: the versions, the
  browser or app, the source and what it can measure, the controller's id, mapping and key, what
  was detected, and the measurements. The same report format as "Report this controller" (see Spec
  sheets). There is no field for an address: the box has a placeholder that asks for an email
  there, for anyone who wants a reply. The message is required, and the browser says so as it does
  for any required field; spaces alone count as nothing written.
- **Two ways to send it:** Send, at the dialog's foot, which posts it to padbench.com, or email, by
  the line under the form, "Or email us at contact@padbench.com", the public address, a link that
  opens the person's own email app. It is an iCloud+ custom email domain: its MX, SPF and DKIM
  records in padbench.com's DNS point at iCloud Mail, so mail to it arrives in the developer's
  iCloud mailbox, and replies go out from the same address. Send posts exactly what the dialog
  shows, as JSON: `message`, and `details` only when they are included. Beside Send, a status line
  says it is sending, that it was sent, which empties the box for the next, or that it could not
  be, which keeps what was written and says to try again in a minute or to email it.
- **A small Cloudflare Worker** at `/api/feedback` receives it: `worker/src/feedback.ts`, with
  Cloudflare's bindings in `worker/src/index.ts` (see Hosting). It, `/api/seen` for now (see
  Privacy), and later `/api/report` are the site's only server code, and they stay on
  padbench.com, so no third-party form service sees what they receive. It keeps each message in
  D1, Cloudflare's database, in the `feedback` table `worker/migrations/` creates: when it
  arrived, the message and the details, and nothing else. The developer reads them with
  `just feedback`, which prints the latest, or in the Cloudflare dashboard's D1 console, and from
  milestone 14 on the admin page. Whether the Worker also forwards each to the developer's email
  is open (see Open decisions); its address would be a Worker secret, never in `wrangler.jsonc` or
  source. Once the repo is public it could also open a GitHub issue.
- **What it takes:** POST, as JSON, from padbench.com's own pages or the app's, and nothing else.
  A request from any other origin is refused, so no other site's page can post. It refuses a body
  over 128 KB, an empty message or one over 10,000 characters, and test details over 30,000, keeps
  nothing it does not know of what it is sent, and answers 204 to what it keeps.
- **Spam:** per-address rate limiting first, three messages a minute, through Cloudflare's rate
  limiting binding, which counts at each of its locations, before the body is even read; then a
  hidden honeypot field, `website`, out of sight and hidden from screen readers, which only a bot
  fills in, and which is sent only when it is filled. The Worker answers a filled one as if it had
  kept the message, and keeps nothing. Turnstile, Cloudflare's CAPTCHA alternative, only if spam
  gets through, since it loads a script from a Cloudflare domain.
- **Privacy:** nothing is sent unless the user presses Send. padbench never stores the sender's IP
  address with feedback; Cloudflare holds it briefly for rate limiting and sees it as the host of
  every request, so the honeypot carries most of the spam load. The Worker's logs hold only its
  own errors, never what was sent, and no record of each request, whose headers carry the address.
  Each message is kept for a year, then deleted by the Worker's daily Cron Trigger, and anyone can
  ask by email for theirs to be deleted sooner. The privacy page says that feedback goes only when
  its sender presses Send, and that Cloudflare counts a sender's messages by their address for a
  minute.
- **In the desktop app** the same form posts to the same endpoint, by its full address, since the
  app's pages are not on padbench.com. That is an outbound connection, but only when the user
  sends, in keeping with "nothing unless you ask". Both security policies (`kit.csp` and
  `tauri.conf.json`) allow `https://padbench.com` in `connect-src`, and the Worker answers CORS for
  the app's origin, `http://tauri.localhost`, alone.
- **Also:** a link to GitHub Issues for people who prefer it, if the repo is made public.

Errors are reported without telemetry. A global error handler takes every error nothing else
caught: what a page threw as SvelteKit loaded or drew it, and what reached the window, thrown or
rejected and never handled. A notice over whatever page is open says something went wrong, with
"Copy details", what the details are (the version, the browser, the page's address, and each error
with where it was thrown and how often it came), and contact@padbench.com, the contact channel
About names too. Its X hides it until a new error comes. Nothing is sent.

## Donations

padbench is free and stays free. A donation link is the one way to give something back, and the
tester never asks for it.

- **Not until padbench has traffic.** The link is added once people use padbench regularly, not at
  a release; until then About has no link, and nothing is built for it: no host command, no
  `FUNDING.yml`. What follows is how it works when it comes.
- **One link, "Support padbench",** in About beside contact@padbench.com, with a sentence saying
  padbench has no ads and is built in the developer's spare time. Not in the status bar, a notice
  or a dialog of its own.
- **Where it goes:** a donation page on another site, chosen under Open decisions, and the link
  says which. GitHub Sponsors takes no fee from personal sponsors, and needs no public repo, since
  sponsors back the account; the developer's other public repos meet its open-source condition.
  Ko-fi takes no platform fee on one-off tips, only the payment processor's, and suits people
  without a GitHub account.
- **A plain link, never an embed:** no platform's button, widget or script, so nothing loads from
  the platform unless the link is clicked, and the privacy test still passes (see Privacy). It
  opens in a new tab with `rel="noopener noreferrer"`, so the platform is not told which page sent
  the visitor.
- **In the app** the web view has no opener plugin (see milestone 2's relay trust), so the host
  opens the page in the default browser, through a command that takes a key from a closed list of
  padbench's own external addresses, never a URL from the page.
- **On GitHub,** if the repo is made public, `.github/FUNDING.yml` points GitHub's Sponsor button at
  the same place.

## Source code

- **GitHub,** under the `aaronding` account. It is where recruiters look, and public repos get free,
  unlimited CI on the Windows, macOS and Windows ARM64 runners the builds need. GitLab's strengths
  (self-hosting, its own CI) do not matter here.
- **Open source, MIT.** Open code is the portfolio, it makes the privacy promise and the app's
  keyboard capture checkable by anyone, and it lets people contribute translations and controller
  mappings. MIT fits the dependencies (SDL is zlib, ppy.SDL3-CS is MIT, Tauri is MIT/Apache). Forks,
  including rebranded ones with ads, are the accepted cost. The licence covers the code, not the
  name: "padbench" and its logo stay the developer's.
- **AI credit lives in the README.** Its "How this is being built" section says how Claude is used
  for planning, research, review and code. Commits carry a Claude co-author line only when the
  developer asks for it on a particular commit, so the history is not a wall of AI avatars.
- **Commits use the GitHub noreply address** (`1701125+aaronding@users.noreply.github.com`), set in
  the repo's own git config, so no personal address goes public.
- **Private unless the open decision below makes it public,** and the history would carry over.
  Until then the repo can exist on GitHub as a private backup, or stay local.
- **Secrets never go in the repo:** the updater's signing key, code-signing certificates, Store,
  Cloudflare and email credentials. They live in GitHub Actions' encrypted secrets, and locally
  outside the working copy. `.gitignore` covers `.env*`, `.dev.vars*` (wrangler's local secrets),
  `*.key` and `*.pfx` as a backstop. Pull requests from forks cannot read the secrets, which is
  GitHub's default and stays that way.

## Privacy

- **Nothing about the controller leaves the device unless the user chooses to send it,** but for
  the count of controllers seen on padbench.com below, and the page says so: the status bar's
  "Private by default" opens Privacy, which begins "Your data stays on this device unless you
  choose to send it." After the page loads, nothing is sent unless the user asks: feedback and a
  controller report, each shown in full before it goes, loading specs, and the app's update check;
  the count is the one thing sent unasked. Loading specs says nothing about the pad, since every
  visitor fetches the same file (see Spec sheets); nor does `models.json`, which the page fetches
  from padbench.com as it loads, the same file whatever pads connect (see Model matching); nor do
  the tester's later parts, which it loads once it has painted, whatever pads connect (see
  Performance), nor a game's files, the same for every visitor, which it loads as the game first
  opens, nor Help's pages and articles, the same for every visitor too (see Help center). A
  recording, like a guided capture, is a file saved on the device only when asked, and opening one
  reads it in the page: neither sends anything (see Recordings). The microphone, which Chrome asks
  for before it names a DualSense's audio output, is asked for only when the player asks the motor
  test for the pad's frequencies, after the card says why: padbench opens it for a moment to learn
  the devices' names, closes it at once, and records nothing (see The DualSense's haptics).
  Developer tools show no requests to anyone but padbench.com. That covers padbench's own code; the
  WebView2 runtime the app runs in is Microsoft's, updates itself through Edge Update, and the
  installer fetches it from Microsoft when it is missing. /privacy says so.
- Fonts and scripts are served from padbench.com itself, so there are no third-party requests at
  all. A Playwright test enforces it against the built site: every request goes to the page's own
  origin, none is a POST or carries a body, no cookie is set or sent, and any
  `securitypolicyviolation` fails the test, all while a pad plays through every part of the page:
  each tab of the details, the debugging details, the dialogs, the mode, /about and /privacy loaded
  afresh, and Help's home, its questions and an article. The pad is a Gamepad API one faked in the
  page, playing a fixed sequence that shows the debugging details, then goes round every button,
  stick and trigger, until a recording of a real pad playing it is in `shared/fixtures/recordings/`;
  the test then opens that through "Open recording", which it checks too (see Recordings).
  A second test, with "Report this controller" (milestone 13), sends a controller report and checks
  that nothing goes before its confirmation, and that what goes after it is exactly what it showed.
- **For now, for testing, padbench.com records the controllers it sees,** so the developer learns
  whether anyone uses padbench, who, and what brings them: Cloudflare's analytics count requests,
  bots' among them, and cannot say whether anyone connected a pad. For each kind of controller that
  connects in a page load, through the Gamepad API or WebHID, the website posts to `/api/seen` what
  kind it is, the source reading it and how the page read it (`web/src/lib/input/seen.ts`): its
  vendor and product ids and its name, where its source gives them, as every pad of its model
  reports them, or that the browser read it as an XInput pad, which gives neither; the Gamepad API's
  `mapping`, `standard` or empty, as the browser gives it; how many buttons and axes its source
  lists, before any map names them, which makes two trigger buttons axes and leaves out a button
  that repeats another; and what named its controls as it was sent, its source, where a browser
  gives a pad the
  standard layout or a decoder reads it, the map that did, its record, its ids, a capture kept in
  that browser, SDL_GameControllerDB's mapping or a guess, or none, where the page could only number
  them. A pad nothing names is held back while the tester's screen loads what could name it, the
  models and the tester's later parts, which come after the page and so after a pad that was there
  already: it is sent as the map names it once one does, as numbered once both are in, or have
  failed to load, and none did, which a guess may still name later, after it was sent, and as it
  stands when the page is hidden or left first, the post kept alive past the page. On a page
  without the screen, as Help, or once the screen is gone, nothing is loading that would name it,
  and it is sent at once. A device the Gamepad API lists that the source set
  aside as no controller (see Reading the Gamepad API), a headset, a microphone or their dongle, is
  posted the same way, once for each kind in a page load, by the later part that names it for its
  notice (`web/src/lib/ui/others.svelte.ts`), whether or not that notice shows, with `headset`
  in place of what named its controls, so the developer learns which devices these are; its row
  goes with the rest after 90 days. Each of these says what kind of pad it is, as its
  ids do, and nothing of the person. With each goes the site whose link brought the visitor to
  padbench, by its host alone, as `cn.bing.com`, or an Android app's package, as
  `com.google.android.gm`, never the page it was or what was searched for there, and null where the
  browser names none, as for an address typed, a bookmark, or a link from a site or an app that
  withholds it; a referrer of padbench's own is none. Padbench's pages send each other no referrer
  (`Referrer-Policy: no-referrer`), so the page `static/language.js` goes to, and one the language
  picker reloads, would know none: the tab keeps the referrer it arrived with in its
  `sessionStorage`, as `padbench-referrer`, which `language.js` writes before it goes and the page
  reads where it has none of its own, and which is gone when the tab closes. The page sends nothing
  more. The Worker keeps each in D1's `seen` table with when it arrived, the sender's IP address, as
  Cloudflare gives it, the browser and the system its user agent names, as Chrome and Windows, which
  come with the request as they do with any, the country and the city Cloudflare places the address
  in, as CA and Toronto, and the network it says the address belongs to, by its owner's name, as
  Mozilla Corporation, all from its own properties of the request, with no lookup elsewhere; then
  its daily purge deletes it after 90 days, but a pad the page could only number, which padbench has
  yet to learn to name and may not see again: that row is kept for good as the kind of pad alone,
  with its source, how the page read it, when, and the browser and the system that read it so, since
  the same pad's layout differs by them, and the purge strips it of everything of the sender, the
  address, the country, the city, the network and the site that led there (`PURGE` in
  `worker/src/seen.ts`, which a test runs against the migrations' table in SQLite), and deletes with
  the rest a headset the page of the time took for such a pad, by the rule the source now sets one
  aside by (see Reading the Gamepad API). A referrer the page says there was none of is kept empty,
  apart from the null of a row from a page that did not send it yet. A city is the address's, so
  often its provider's nearest, and one behind a relay or a VPN, as Safari's through iCloud Private
  Relay or Firefox's through Mozilla's, is the relay's, which the network's name gives away. A pad
  that comes back, or a second one of its kind, is not sent again in that page load; the same pad
  through the other source is. A post that did not arrive, the request failing, as offline, or the
  Worker answering that it failed, with a status from 500, is sent again the next time its kind is
  seen, as when the pad comes back, half a minute later at the soonest and three times in all; any
  other answer is final, the Worker's count of too many posts among them. Cloudflare counts a
  sender's posts by their address for a minute,
  twenty at most, as it counts feedback. `just seen` groups the rows into the visitors that sent
  them, a visitor being the network its address is in, an IPv4 address or an IPv6 /64, which a home
  keeps while its devices' own addresses change (or with `--devices`, into devices, also split by
  browser and system): so one person reloading the page, coming back or trying another browser is
  one visitor, people behind one IPv4 address count as one, and someone whose relay changes its
  address as several. It counts how many visitors are new and how many returned—across all kept
  rows, one seen on more than one UTC day is returned, and within `--since`, one first seen before
  the window—and prints how many visitors each system, browser, country, referrer, controller,
  source and naming counts, a visitor's referrer being the first its retained rows name, even
  outside the requested dates, `none` where they say there was none, and a visitor seen only before
  it was sent counted for nothing there, a controller known by its ids, or where its browser gives
  only its name, as Safari, by the ids that name has elsewhere, and then the latest visitors, each
  marked new or returned, with its referrer and its controllers, each the page could not name by its
  source alone with how it read it, as `unmapped, 20 buttons and 6 axes` or `named by its record`;
  or it lists the rows, or writes them to a CSV file for a spreadsheet, each with its visitor's (or
  device's) number, a name a spreadsheet would read as a formula kept as text; or it shows the
  trend, each UTC day's or week's visitors, those first seen in it and those returned, its devices
  and its rows, or its visitors by referrer, country, system, browser, controller or source, a
  visitor back after the 90 days its rows are kept counting as new; or it lists the pads the page
  could only number or guessed at, by kind, with how many visitors showed each so, a row the purge
  kept without its sender being a visitor of its own. This view also counts rows whose naming status
  is unknown. Any view can be limited to the latest days asked for, or switched to devices with
  `--devices`. Only padbench.com's own pages send it,
  and the Worker refuses any other origin's: the app, `just dev`, a preview and the tests
  never send it, so the privacy test, which serves the site from localhost, still sees no POST, and
  `web/tests/seen.test.ts` serves the built site as padbench.com and checks that a pad is sent once,
  as its kind, its source and how the page read it, with the host of the site that led there, alone,
  and that a Chinese browser taken to `/zh-Hans` still sends that site. The website's Privacy says,
  in a line of its own, that padbench.com records each controller's type and source, the site whose
  link brought the visitor (by its domain alone), and when Check every control ends its result, the
  controller's details, and any map a check or guided capture made, for testing, deleting records
  after 90 days except unnamed controllers' types and maps, with their controller details,
  browser and system. The purge removes their IP, location and network information. Maps without
  an address do not count towards distinct visitor agreement. The line on Cloudflare says padbench
  stores the IP address only with the controllers and checks recorded for testing. `/api/checks`
  keeps each check result and player map in D1's `checks` table (rate-limited at ten per minute per
  address), and `just checks` prints usage counts, latest results with details, or `--maps` for
  unverified player maps. Once the question is answered, the page's code, the endpoints, `just seen`
  / `just checks` and Privacy's line go, and a migration drops the tables' other rows and sender
  columns, leaving the pads it could only number and their maps.
- **Cloudflare features that inject scripts or requests are off** on the padbench.com zone: Email
  Address Obfuscation, Speed Brain, Rocket Loader, bot JavaScript detections (including Bot Fight
  Mode), Web Analytics and Zaraz. Web Analytics auto-injection has been on by default for free
  zones since October 2025, so it has to be switched off. `just deploy-web` ends by fetching, as
  Chrome asks for a page, since Cloudflare may inject only into a page a browser reads, the home
  page, About, whose contact address is what Email Address Obfuscation rewrites, and once the site
  has other languages one non-English page; and it fails on any injected script
  (`cloudflareinsights`, `beacon.min.js`, `email-decode`, `rocket-loader`, `challenge-platform`,
  `zaraz`, or anything under `/cdn-cgi/`, which none of padbench's pages refer to), the
  `Speculation-Rules` header Speed Brain adds, any `Set-Cookie`, or any off-origin `<script src>`.
- **Analytics are server-side only:** Cloudflare's analytics for traffic through its network, with
  no analytics script on the page; the count of controllers seen, above, is padbench's own page
  posting to its own Worker.
- **The /privacy page is short,** a sentence or two a part, and says only what applies where it is
  read: on the website, for now, the controllers it records for testing, what the page loads and
  what Cloudflare sees; in the app, that it loads nothing, the update check, and what WebView2 is.
  The page is prerendered as the website's, and the app's shows once the page runs, which in the
  app is before Privacy can open. Each says what is kept on the device, grouped as the player knows
  it rather than item by item: their settings; what they told padbench about each controller, by
  its ids or its name; on the website, the controllers
  allowed through WebHID and the microphone, which the browser keeps among its permissions. It
  says where all of it is kept, in the browser's storage for padbench.com or the app's web view,
  until changed or erased, that none of it is sent, and how to erase all of it: by clearing the
  site's data, or in the app by deleting the `com.padbench.desktop` folder in `%LOCALAPPDATA%`,
  which the uninstaller leaves behind unless its "Delete the application data" box is ticked. A
  unit test fails when the page keeps an item in storage that no line of /privacy covers.
- **"Report this controller"** is opt-in and shows exactly what it will send before it sends it
  (see Spec sheets). Collected data is published openly, never sold.

## Known limits to design around

- **Xbox pads.** Through the Gamepad API a wired one on Windows has no model id and no name, and no
  measurable report rate. In Chrome and Edge on Windows WebHID reads the device Windows makes for
  the pad on its Xbox One driver, `045e:02ff`, the same for every Xbox pad, so it says no model
  either, which the player's answer gives (see Model matching); a pad on its Xbox 360 driver, as a
  third-party pad in its XInput mode, has the device at its own ids, with the same report and so
  no guide button, and padbench rumbles nothing through it
  there, where the Gamepad API plays the pad's four motors (see Xbox's stage under The stage),
  though the engine sets them through that device in the app (see Engine messages); whether its
  reports come at the pad's own rate is for a check with the pad. Natively, XInput's packet counter
  moves only on
  a state change, so it gives a state-change rate, not a report rate. Microsoft's GameInput API
  might give per-report timestamps; test it before claiming an Xbox report rate.
- **Chrome** samples controllers every 4 ms, so the web version cannot tell 250 Hz from 1000 Hz.
  WebHID, in Chromium browsers only, sees every report from Sony, Switch and most generic HID pads.
- **Safari** reports at most 17 buttons and about 120 updates a second, and hands them only to the
  page in the window in front. On the Mac as on iPhone and iPad it sees only the controllers
  Apple's GameController supports, less any Safari leaves out by a list its open source does not
  show, so most arcade sticks and generic pads are not seen. The first Xbox One controller, which
  has no Bluetooth, is seen on the Mac only by Chrome, which drives it over USB itself: Safari and
  Firefox do not list it. Apple's framework hands on a Switch Pro Controller's face buttons, and
  those of every pad it names "Pro Controller", by their labels, A first, where the standard
  layout goes by where they sit, so the Gamepad API source names those four by where their labels
  sit, A east, B south, X north and Y west, and a press lights the button pressed.
- **Firefox** on Windows stops reading a pad that is not XInput, with nothing to tell the page,
  while another app that reads controllers itself is in front, such as Chrome, Steam or a game.
  With resist fingerprinting on, as in Tor Browser and LibreWolf, it shows no pads at all.
- **What browsers do to readings** cannot be undone by the page. Chrome reads a button held since
  it first saw the pad as released until it is let go, and an axis as 0 until it has come near
  centre. Chrome and Firefox give Switch pads, and Chrome on Linux generic ones, a dead zone that
  reads exactly 0, which hides any drift inside it. Chrome on Windows reports the guide button of
  every XInput pad on the one in the lowest slot.
- **Sony pads over Bluetooth** start in a reduced mode. Switching them to the full mode (touchpad,
  gyro, battery) lasts until they are powered off and changes what a running game sees, so it must
  be opt-in with a warning. SDL3 does this by default to every pad it opens, so the engine sets
  `SDL_HINT_JOYSTICK_ENHANCED_REPORTS` to `auto` before `SDL_Init`. "Switch to its full report"
  opts one pad in through WebHID, and the `enhanced` command through the engine; rumble, trigger
  effects and the light test on a Bluetooth Sony pad get the same warning.
- **A DualSense keeps its trigger effects** until something sets them again or it is turned off,
  whatever wrote them, so an effect left behind makes the next game's triggers feel wrong.
- **A stick calibration saved to a Sony pad cannot be taken back.** Nothing reads what the pad
  held before, a DualShock 4's least of all, and the tool whose commands padbench runs warns that
  a pad losing power as it saves may not work again. So a calibration is made in the pad's memory,
  which a restart forgets, measured, and saved only when the player asks, on a cable, with the
  battery charged (see Stick calibration). A DualSense Edge's stick modules save nothing without a
  wire soldered inside them.
- **A DualSense's frequencies are sound on its USB audio.** Over Bluetooth the pad has no audio
  device, and its haptic reports are undocumented; over USB, Windows mixes the pad's speaker in
  stereo until it is set to Quadraphonic, which every tool that plays its haptics asks, and
  Chrome names its output only once the page may use the microphone (see The DualSense's
  haptics).
- **The Xbox pads' trigger motors** run only over USB and the Xbox Wireless Adapter on Windows:
  over Bluetooth Windows leaves them still, though Chrome still offers `trigger-rumble` there, and
  nothing tells the page they did not move. XInput sets only the grips' motors, so the engine sets
  the triggers' another way (see Engine messages).
- **A Bluetooth pad turned off stays in Chromium's Gamepad API,** in Chrome and Edge, holding
  whatever it last held, such as the PS button held to turn it off, even after a reload: Windows
  keeps the paired device, so Chromium never disconnects it, and gives a new page the pads it
  already has. Firefox shows it no more after a reload (checked on Windows with a DualSense), most
  likely because it hides pads from a new page until one of their buttons is pressed; whether it
  also drops the pad without a reload is not yet checked. Its `Gamepad.timestamp` stops, but it also
  stops while a pad lies perfectly still, since Chrome moves it only when an input changes (checked
  with a DualSense on Windows; other testers show the same), so nothing in the API tells the two
  apart. WebHID and the engine see every report and drop such a pad, where its report is one it
  sends all the time, as each of the DualSense's is and the DualShock 4's full Bluetooth report is
  (see WebHID: opt-in, pad by pad), so it goes through WebHID; one read through the Gamepad API
  stays, held as it was, until the browser lets it go. Chrome also
  lists that Bluetooth device beside the same pad plugged in by cable, as a second pad with its
  ids that never changes, which padbench holds back once the pad is used (see WebHID: opt-in, pad
  by pad).
- **Lights can be set, hardly ever read.** No API reports what a controller's lights show; only a
  Switch Pro Controller says what its player lights do, when asked, and never its Home ring. The
  DualSense and the DualShock 4 say nothing of theirs. So padbench puts back only what a pad
  reported, and keeps every other light as it left it, rather than put out what may have been lit;
  and its drawing knows a light only from what padbench set, until the page closes. RGB rings on
  third-party pads are out of reach entirely (see Light test).
- **Latency is out of software's reach.** A report says nothing of when its button was pressed:
  the switch's bounce and the firmware's debounce, the firmware's scan of its buttons, and a
  Bluetooth or dongle radio all come before it, unseen, so two pads that both report 1,000 times a
  second can be many milliseconds apart. Software knows only the polling's share, at most one
  report interval, which the polling rate already gives, and a figure built on it would read as
  the whole delay. So padbench shows no latency figure, and its games no reaction time, which the
  player's own reaction, around 200 ms and tens of milliseconds different from one try to the
  next, would swamp. The one delay it shows is between two of its own sources, both timed on the
  page's clock (see Comparison view). A pad's real figure needs a rig that presses its button and
  times the report's arrival: a measurement made once per model, not one a visitor's browser can
  make.
- **Old pads are named, not read.** Some pads need more than padbench's readers: the DualShock 3,
  which sends nothing until it is asked and needs another driver over Bluetooth; Nintendo's
  GameCube adapter, whose HID interface needs a handshake that only raw USB access (WinUSB) can
  send, while other makers' adapters in their PC mode read as ordinary pads; and the original
  Xbox controller, which is not HID and needs a driver of its own. They are listed by USB id
  beside the model data as recognised but not read (`web/src/lib/model/not-read.ts`), and when one
  is connected the page names it and says it is not supported, and why, in a notice on the stage
  (see The stage), rather than staying silent, which would read as a broken pad. Only what some source can see can be named: the app's engine lists the connected
  USB devices by id, beside its readers, so it can name all of them; a browser sees only what its
  Gamepad API lists or its pickers show, which is gamepads and joysticks, so it can name the
  DualShock 3, which presents as a joystick, and which Chrome on Windows lists through the Gamepad
  API as "PLAYSTATION(R)3 Controller" at `054c:0268`, with 19 buttons and 6 axes under no standard
  layout, none of which ever changes, but never Nintendo's adapter, whose top-level
  collection is neither, nor the original Xbox controller, which is not HID.

## Getting the word out

padbench is shown to each audience once the website is ready for what that audience will open it
on.

- **Beta 1, on the developer's social media,** with a screen recording of 15 to 30 seconds: a pad
  measured, its drawing lit as it is pressed, a stick's drift and the polling rate. The link preview
  carries the rest (see Search engines and link previews).
- **On Reddit, once milestone 9 is done,** since many of its readers open a link on an iPhone or in
  Safari, and a first impression there lasts. The developer posts as padbench's maker, asking for
  feedback, in one subreddit at a time and days apart, r/Controller and r/fightsticks first, each
  one's rules on self-promotion read beforehand: the same link posted again and again from a new
  account is what Reddit's spam filter catches. The post says how padbench is built, with Claude,
  as the README does, and whether its code is open (see Open decisions), before anyone asks.
- **A video on YouTube** that answers what people already search for: how to test stick drift, a
  controller's polling rate, a button that chatters. It is short, and measures a real fault on a
  real pad; short clips of a striking result go with it, such as a DualSense's polling rate over
  USB and over Bluetooth. Its footage serves the Reddit post and the social media too.
- **What reaches people** is read from Cloudflare's analytics for padbench.com, which need no
  script on the page (see Privacy), from what they send through Feedback, and for now from the
  controllers the website sees, which `just seen` prints (see Privacy).

Not chosen:

- **Links in the comments under other videos:** YouTube often holds a comment with a link for
  review, and readers take it for spam.
- **A video introducing padbench:** a new channel's finds few viewers, while one that answers a
  search keeps finding them.

## Milestones

### 1. Scaffold of both apps

The empty web app and the empty native app, set up and running locally, and nothing more: the page
is a hello world.

- [x] `docs/setup.md`: how to set up the Windows PC (git, Node LTS, pnpm, just, the .NET 10 SDK,
      Rust, the Tauri CLI, and the Visual Studio Build Tools with the C++ workload and ARM64 tools)
      and the Mac (git, Node, pnpm, just), plus Playwright's browsers (`just browsers`) on both,
      each step tried on the real machine. The README links to it.
- [x] SvelteKit with `adapter-static` using pnpm: TypeScript, Paraglide, Vitest, Playwright, ESLint
      and Prettier. The commands in the Tooling table, as recipes in the root `justfile`. One smoke
      test per runner (Vitest, Playwright, the C# tests), because each of them fails when it finds
      no tests.
- [x] A hello-world page, and a Tauri app that opens a window showing that same page.
- [x] The app identifier, `com.padbench.desktop`, with `useHttpsScheme` at its default (see
      Desktop).
- [x] The four C# engine projects, building, with a helper program that only says hello over
      stdout. `engine/build.cs`, called through `just engine-build` from Tauri's
      `beforeDevCommand` and `beforeBuildCommand`, publishes it and renames it to
      `padengine-<target-triple>.exe` in `desktop/binaries/`; `tauri.conf.json` bundles it as
      `externalBin`, and the Rust host spawns it at startup and logs its hello line.
- [x] Toolchain pins, the lockfile rules and `just verify`, as under Tooling, with the web side
      runnable and checkable on a Mac with only Node, pnpm and just (`just verify-web`, see
      Development machines).
- [x] `.gitignore` adds `.svelte-kit/`, `test-results/`, `playwright-report/`, `.wrangler/`,
      `TestResults/`, `desktop/binaries/`, `desktop/gen/schemas/`, and what `just gen` writes
      into the website: `web/src/lib/paraglide/`, `web/static/version.json`.
- [x] The README's Status section says what now runs, and how.
- [x] **Done when:** `just dev` serves the page on the PC and the Mac, `just app` opens it in
      a Tauri window with the hello-world engine running beside it, `just verify` passes on the
      PC, and `just verify-web` passes on the Mac.

### 2. Thin slice

One contract fed by both sources from the start. The slice goes through every
layer (engine, pipe, host, Channel, UI) so the contract is real before features are built on it.

- [x] Contract v0 in `web/src/lib/input/contract.ts`, including connection ids and `attach`.
- [x] A minimal Gamepad API source feeding it.
- [x] The engine reads through an XInput poll loop, with a fixed table from XInput bit to
      control id; SDL comes in a later engine step. The loop is paced by a high-resolution
      waitable timer, so it really polls every millisecond, as the pads' capabilities declare.
      It reads through `XInputGetStateEx` (xinput1_4's ordinal 100), as Chrome and SDL do,
      because `XInputGetState` hides the guide button; where that is missing, pads are
      declared without it.
- [x] Engine exit and stdout discipline: the engine exits when stdin closes, inside a Job Object
      with kill-on-close (see Engine structure); stdout carries the protocol only, through one
      writer thread; `ack {req, ok, code}` with the shared reason-code list; stdin line length
      capped (see Engine messages).
- [x] Relay trust: the web views get no shell, fs or http plugin permissions, and two capability
      files, one for each window, list only the app's own commands: the tester's window has the
      engine's two, its title bar's two and `help_open`, and Help's window its title bar's two and
      `tester_show`, and none of the engine's. The relay parses commands into a closed Rust enum
      and never forwards raw strings. The host starts the engine itself, without Tauri's shell
      plugin.
- [x] The line parser is separate from the Channel, so a recording file can feed it later.
- [x] Protocol tests: C# round-trips each `shared/protocol/` sample with
      `JsonUnmappedMemberHandling.Disallow` and required members; TypeScript runs a runtime guard.
      The TypeScript line parser, fed whole files so a `device` line precedes its batches, rejects
      `shared/protocol/invalid/messages/` (an unknown major version, a row whose length does not
      match the device); the engine's stdin parser rejects `shared/protocol/invalid/commands/`.
- [x] UI-side pipeline tests use `@tauri-apps/api/mocks` fed with recorded lines.
- [x] x64 only for now.
- [x] Work out the thinned rows per second and bytes per second for an 8 kHz pad under the
      thinning rule, and write the numbers into Engine messages and Message encoding.
- [x] The first `just deploy-web`, assets only: `worker/wrangler.jsonc` started with just `assets`
      (`main` and `run_worker_first` joined with Feedback), with padbench.com as its custom domain
      and `workers_dev` and `preview_urls` off from the first deploy, so no `*.workers.dev`
      address ever serves it. `worker/check-deploy.ts` runs after every deploy (see Privacy).
- [x] `just verify` checks the Worker too: `just worker-check` type-checks its TypeScript with
      its own `tsconfig.json`, checks its formatting with its own Prettier and lints it with its
      own ESLint, and `just worker-test` runs its tests, in `just verify-web` as well, since they
      need only Node.
- [x] The padbench.com zone gets the settings under Privacy, before the first release (#10).
- [x] The padbench.com zone redirects www.padbench.com to padbench.com: the proxied `www` record
      and the Redirect Rule under Hosting, which the check after each deploy tests.
- [x] A short /privacy page, deployed before the first release (#11).
- [x] **Done when:** one pad's presses show in the same component from Chrome and from the app; one
      `shared/protocol/` sample passes both a Vitest and a C# test; and `just build-app` produces an
      installer whose NativeAOT engine runs from the installed location.

### 3. Alpha 1 on padbench.com

The thin slice, deployed, so the developer and friends can try it on every device and platform
they have. The Windows app is tested locally and not released.

- [x] The page calls itself PadBench: its title, its heading and every message that names it.
- [x] The website's version is `0.1.0-alpha.1` in `web/package.json`, and the commit is tagged
      `web-v0.1.0-alpha.1`. Tags name the part they release, since the website and the app each
      have their own version.
- [x] `just deploy-web` to padbench.com, whose check after the deploy finds nothing injected. A
      preview address (`preview.padbench.com`, a second wrangler environment) waits until a
      release needs trying before it replaces the live site.
- [x] Problems found on other devices, browsers and pads are logged as issues. Safari, Firefox and
      phones are not blocking yet (see milestone 9).
- [x] Alpha 2, `web-v0.1.0-alpha.2`: the fixes from alpha 1's testing that were small, and
      debugging details a tester can show with A B X Y Y B A and copy into an issue.

### 4. WebHID

Moved ahead of the rest of the tester: no other web gamepad tester reads pads through WebHID, and
it shows in a browser what otherwise needs the app. See WebHID: opt-in, pad by pad.

In the order of work, which the decoders' order sets (see WebHID: opt-in, pad by pad):

- [x] The contract for several sources at once: `webhid` as a source kind, a status per source,
      raw reports in batches, and WebHID's own details line.
- [x] The DualSense decoder, over USB and over Bluetooth in both modes, tested first against
      reports built from its layout.
- [x] A WebHID source behind the same contract, reading in a dedicated worker, with the page as
      the fallback. Its capabilities say `buttonChanges: complete` and a report rate of kind
      `reports`.
- [x] The picker, from a click, in both forms, filtered as under WebHID; approved pads come back
      through `navigator.hid.getDevices()` on the next visit, and "Stop advanced mode" forgets
      one.
- [x] A raw report view.
- [x] Alpha 5, `web-v0.1.0-alpha.5`: advanced mode on padbench.com, so it can be tried on other
      machines and pads before the hardware checks below.
- [x] The guided capture on the raw report view, and the decoders checked against every capture
      in `shared/fixtures/hid/`.
- [x] **With the DualSense plugged in,** over USB and Bluetooth, in Chrome on Windows: the guided
      capture, which wrote the first `shared/fixtures/hid/` folders, and the decoders checked
      against them; and the report rates measured, 250 Hz over USB and 500 to 600 Hz in
      Bluetooth's reduced mode, through WebHID and the engine alike.
- [x] **Done when** a DualSense shows every control its reports carry and its true report rate
      through WebHID in Chrome, over USB and Bluetooth, and its captures over both are in
      `shared/fixtures/hid/`, where its decoder passes them.

### 5. Every source through the contract

Each way of reading a controller puts its own demands on the contract, so each gets a thin slice
before the UI grows around it: one device, enough to carry every kind of message its source
sends, tested end to end. More pads, and each source's other features, come later. See The source
contract and Engine messages.

- [x] Raw reports and the report descriptor over the engine's pipe: a `batch` can carry `r`, the
      latest report of each report id since the device's last batch, and a HID device's `device`
      line carries `hid`, what its descriptor declares, as WebHID's details do. The raw report
      view and the guided capture then work in the app as in the browser: captures made in the
      app over USB and Bluetooth are in `shared/fixtures/hid/`, where both decoders pass them.
- [x] A C# DualSense decoder in `Engine.Core`, checked against the same `shared/fixtures/hid/`
      captures as WebHID's by the same rules, and held with WebHID's to one declaration of the
      pad's controls, the device line in `shared/protocol/messages/hid.jsonl`.
- [x] The engine's HID reader on Windows, for the DualSense over USB and Bluetooth: devices found
      through SetupAPI and read through `hid.dll`, every report timestamped as it arrives, the
      true report rate, and the reports decoded as above; tested with a DualSense, whose rates
      match WebHID's.
- [x] Thinning on output, the `stream` command and the thinning fixture, so a pad at up to 8 kHz
      crosses the pipe within its budget; the debugging details turn it off per pad and count
      the samples received.
- [x] Touch, motion and battery in the contract, as rows declared on the device like its axes,
      read from the DualSense by WebHID and by the engine, both checked against the USB capture,
      with the capabilities saying `after_switch` in Bluetooth's reduced mode; checked with a
      DualSense through the debugging details, over USB and Bluetooth, in Chrome and the app.
      Their panels come in milestone 6.
- [x] The keyboard source (see Keyboard source): `keydown` and `keyup` on the website, then Raw
      Input in the engine, with its safeguards; tested with the GP2040-CE board in its keyboard
      mode, whose 18 buttons all reach the tester in Chrome's test area and in the app, once
      mapped to the keys the board sends.
- [x] The recording format (see Recordings): the engine's lines after a header line (format
      version, protocol, source kind), each device line carrying the pad's capabilities; one
      serializer, between the sources and what names their controls, for the browser sources and
      the engine alike, started by Record in the Debug tab; and the recorded source that plays a
      recording back, so tests run without a controller. Playwright records a faked pad from each
      source and opens the saved file through a user-visible "Open recording", with no test-only
      back door.
- [ ] **With the DualSense and a keyboard,** recordings in `shared/fixtures/recordings/`, which
      Vitest and Playwright play back: the DualSense over USB through the Gamepad API, playing the
      privacy test's sequence, which that test then plays in place of its fake pad, through
      WebHID, and through the engine; and a keyboard in Chrome's test area and in the app.
- [ ] **Done when** a DualSense's presses, report rate and raw reports reach the same components
      from WebHID and from the engine, and both pass the same captures; a keyboard's reach them
      from the browser and from the engine; and a recording from each source plays back through
      the same UI in the tests.

### 6. WebHID's extras

What WebHID and the engine's HID reader add beyond the controls, and the pads after the
DualSense. See WebHID: opt-in, pad by pad.

- [ ] **With the DualSense:** which feature report switches a Bluetooth DualSense to its full
      report, and whether the Gamepad API keeps following it after; and whether WebHID
      and the engine keep reading while a game has focus.
- [x] The Bluetooth Sony warning before WebHID switches a pad out of its reduced mode,
      and the panel saying so when the switch did not take.
- [x] The comparison view, with the two sources linked by vendor and product id.
- [x] Touchpad, motion and battery where The screen shows them: the Motion card and tab with the 3D
      pad, and the connection and battery on the drawing and in the Controller tab; motion
      calibrated from the pad's own calibration report, the DualSense's 0x05 and the DualShock
      4's 0x02 over USB and 0x05 over Bluetooth, read with the switch over Bluetooth and on
      opening over USB.
- [x] Generic HID pads through their report descriptors in WebHID: the generic decoder, its
      controls named by maps from the pads' records, the ids every pad presenting them reports
      alike, a person's own guided capture and SDL_GameControllerDB, and the notice that offers
      the capture where none names them; the descriptor's items in `hid` and in the captures, and
      generic captures checked through the maps. GP2040-CE's Generic HID mode has a map, from its
      descriptor and firmware source, and the Razer Panthera's ids one, from the DualShock 4's
      report and descriptor, which GP2040-CE's PS4 mode copies there.
- [x] Generic HID pads in the engine: each report's items rebuilt in order from
      `HidP_GetButtonCaps` and `HidP_GetValueCaps`, padding included, finding where each sits by
      setting it in a blank report with `HidP_SetUsages` and `HidP_SetUsageValue`, sent in `hid`
      at protocol 0.7, which for the HORI Fighting Stick α, in both its HID modes, are the items
      its captures through WebHID keep; and a C# generic decoder in `Engine.Core` that numbers
      controls as WebHID's does, the two held to the device lines in
      `shared/protocol/messages/generic.jsonl`, and checked against the same captures by the rules
      that need no map, since the maps are the page's. The HID reader opens through it every
      gamepad, joystick or multi-axis controller with no decoder of its own, but Nintendo's.
- [ ] **With the GP2040-CE board** in its Generic HID mode, and the GameSir Tarantula Pro in its
      HID mode over Bluetooth (`3537:1051`): a guided capture of each in `shared/fixtures/hid/`,
      where the generic decoder passes it through its record's map, the Tarantula Pro's taken from
      its capture.
- [x] The DualShock 4 in WebHID and the engine, with the GameSir Tarantula Pro in its PS4 mode
      (`054c:09cc`, copied) over USB: a guided capture of it in `shared/fixtures/hid/`, with its
      connection, battery and motion as its reports carry them; and reports built from its layout
      checking its Bluetooth reports, reduced and full.
- [ ] **With the GP2040-CE board** in its PS4 mode at Sony's ids, **and the genuine DualShock 4**
      over USB and Bluetooth: the DualShock 4's decoders tried with each through WebHID and the
      engine, and a guided capture of the genuine pad over each in `shared/fixtures/hid/`, beside
      the reports built from its layout.
- [x] The Switch Pro Controller in WebHID (see Nintendo's handshake): its decoder, checked against
      reports built from the sources in `shared/fixtures/hid/switch-pro-input.json`, and its
      handshake, checked against `switch-pro-handshake.json`: a genuine pad over USB and over
      Bluetooth, a pad already in its full report, another program's handshake under way, a copy
      that changes a read's length, and a pad that answers nothing; with its colours, vibration
      on and the read of its player lights.
- [x] The Switch Pro Controller in the engine: the same decoder and handshake in `Engine.Core`,
      checked against the same fixtures, and the HID backend writing the handshake through the
      pad's writer as it opens the pad.
- [x] What follows the handshake, in WebHID and the engine alike: HD rumble for Vibrate and the
      motor test's tones, the player lights and the Home ring, each followed by a read of the
      player lights, refreshed, spaced and carried in every subcommand as Nintendo's handshake
      says, all checked against `shared/fixtures/hid/switch-pro-output.json`; and protocol 0.9,
      the device line's `colours`, `playerLights`, `home` and `tones`, the batch's `l`, the
      `light` command's `home` and the `tone` command, through the host and into recordings.
- [x] The Switch Pro Controller drawn as itself (see Controller drawings), in outlines traced from a
      front photograph and laid over it, its player lights as it reports them and its Home ring,
      blue, as padbench last left it, or unknown before, with no Layout in its pad tools, and the
      colours it stores in its Controller tab; triggers that only click shown as buttons, with no
      meter, and their presses timed; and Nintendo's stage (see The stage), with its light card and
      motor test at each of the stage's widths, opened by Light and Vibrate in the pad tools, for a
      genuine pad, `057e:2009`'s ids and a copy answered for, drawn as itself with Layout after;
      reviewed in light and dark, in High contrast, pressed and at rest.
- [ ] **With a genuine Switch Pro Controller,** over USB and over Bluetooth, **and the G7 Pro 8K in
      its Switch mode and the GP2040-CE board in its Switch Pro mode,** both `057e:2009` over USB,
      in Chrome through WebHID and in the app: each shaken hands with, its controls, battery and
      motion as its reports carry them, and its sticks declared with the calibration it answered; a
      guided capture of each in `shared/fixtures/hid/057e-2009-usb/`, and the genuine pad's over
      Bluetooth in `057e-2009-bluetooth/`, and a recording of each, whose device lines keep that
      calibration; the Raw tab's comparison keeping the Gamepad API's reading beside WebHID's
      through the handshake, whether Chrome's own handshake ends or starts again every three
      seconds, and the motion kept on. On each, the motor test, which Vibrate opens there, felt in
      the left grip, then the right, at the frequency and strength set, and its Sweep felt to
      rise; the player lights set from the light card and the light test, the pad showing
      them and its read agreeing, flashing after Chrome's handshake included; the Home ring dim,
      bright and out, blue on the drawing as on the pad; what 0x601B and the colours read, as the
      Controller tab shows them, and whether 2 there brings the grips'; and how long one rumble
      report buzzes with no refresh after it. A genuine pad's Bluetooth simple report, before any
      handshake, waits for the copies that cannot send one, checked meanwhile against reports built
      from the sources.
- [x] Xbox pads through WebHID in Chrome and Edge on Windows, by the device Windows makes for
      every pad on its Xbox driver, `045e:02ff`: an XInput pad linked to it, one of each by the ids
      standing in, several by a press, and named by it through both; its controls named by
      SDL_GameControllerDB's Windows map for Microsoft's pads, both triggers on halves of Z, listed
      in the override file; the pad drawn as the One, and "Which pad is this?" offering the One,
      the Series and the Elite Series 2, which list it as shared, the answer drawing the pad as
      itself through either source; the "Gamepad API | WebHID" segments and "Use WebHID" on an
      XInput pad, its picker for that device and every gamepad.
- [x] Third-party pads' XInput modes through WebHID there, on Windows' Xbox 360 driver: the device
      known by the report Windows writes, whatever its ids and name, linked to its XInput reading
      and named by the same map, with no guess and no check; and in the check, Back, and a button
      the pad has nothing left to answer passed over.
- [ ] **With a genuine Xbox pad on Windows,** over USB and the Xbox Wireless Adapter, in Chrome:
      whether Windows makes the device for each, what its report holds against the map (both
      triggers on Z, no guide button), a guided capture of it in `shared/fixtures/hid/`, the two
      readings linked by a press with a second XInput pad connected, and whether its reports come
      at the pad's own rate.
- [x] The light test (see Light test) and the light card's own colour, written through WebHID, and
      through the engine's `light` command at protocol 0.8, both checked against the same
      `shared/fixtures/hid/` bytes; on every way out, a Switch Pro Controller's player lights put
      back as the pad reported them, and every other light kept as set, the drawing with it; and
      the player lights shown through a lens on the drawing while their test counts. A Switch Pro
      Controller's player lights counted and its Home ring lit, dimmed and put out, at protocol
      0.9.
- [ ] **With the DualSense, a DualShock 4 and a Switch Pro Controller,** over USB and Bluetooth, in
      Chrome and the app: the light test and the light card's colour seen on the DualSense and the
      DualShock 4; a DualSense's player lights set alone, its light bar left as it was, on a pad
      padbench set before the page was reloaded and on one just connected, whose lights nothing
      has set; the lights set from the light card still lit after closing the card, choosing
      another pad, hiding and closing the tab, letting the pad go and quitting the app, and the
      drawing showing them until the page closes; a Switch Pro Controller's player lights back as
      they were before, and its Home ring kept; and the trigger effects off after each.
- [x] The DualSense and the DualShock 4 drawn as themselves (see Controller drawings), the DualShock
      4 in outlines traced from a front photograph and laid over it, reviewed in light and dark, in
      High contrast and forced colours, pressed and at rest, and at phone width, with no Layout in
      their pad tools; and the PlayStation stage (see The stage), with its light card and trigger
      test at each of the stage's widths, opened by Light and Triggers in the pad tools, for a
      DualSense, a DualShock 4's ids and the Tarantula Pro in its PS4 mode, drawn as a DualShock 4
      until it is answered for and as itself, with Layout, after.
- [x] The trigger test (see Trigger test): `triggerEffect()` for Sony's effects, checked against
      samples from TriggerEffectGenerator; written through WebHID, and through the engine's
      `trigger` command at protocol 0.8, both checked against the same `shared/fixtures/hid/`
      bytes; set back to off on every way out.
- [ ] **With the DualSense,** over USB and Bluetooth, in Chrome and the app: each effect felt on
      both triggers; guided captures with each effect set, which confirm where the input report
      says what the effect is doing, before the meters show it; and the triggers off after
      choosing another pad, unplugging it, closing the tab and quitting the app.
- [ ] **Done when** a DualSense, a DualShock 4 and a Switch Pro Controller, genuine and copied,
      each show every control, their true report rate and their extras through WebHID in Chrome
      and through the engine, and the comparison view shows each beside its Gamepad API reading;
      a DualSense on the PlayStation stage takes each of Sony's trigger effects through both, and
      is left with none; a Switch Pro Controller on Nintendo's stage rumbles each side alone,
      plays its tones, and shows the player lights it reports as they are set; and the Tarantula
      Pro in its PS4 mode shows its connection, battery and motion there, and takes a light colour
      or says it did not.

### 7. Pad designs and the screen

- [x] The controller drawings (see Controller drawings), designed in another session and merged
      in: the drawings in `web/src/lib/ui/pad/`, the label sets in
      `web/src/lib/model/controls.ts`, and the test that each drawing carries its controls once.
- [x] The drawing on the tester page, driven by live input, beside the list of buttons, first as a
      pad with Xbox labels for every pad (alpha 3, and alpha 4, `web-v0.1.0-alpha.4`, which fixes
      the drawing coming out black in the production build).
- [x] More drawings (see Controller drawings): the fight pad, and back buttons on pads.
- [x] The label set chosen by vendor until milestone 8 matches models (see Controller drawings),
      in the list of controls, the axes readout and the drawing.
- [x] The drawings driven by live input on the tester page, with the layout picker (see Controller
      drawings) on the website and in the app alike, remembered per device, in the stage's Layout;
      reviewed in light and dark, pressed and at rest, and at phone width, where the stick labels
      and the small buttons grow.
- [x] The layout picker in What it is too, which asks an XInput pad whose layout nobody chose for
      it.
- [x] The Xbox One controller, the Series X|S's Xbox Wireless Controller and the Elite Series 2
      drawn as themselves (see Controller drawings), in outlines traced from front photographs and
      laid over them, for each one's ids and its model, with no Layout in their pad tools, and the
      Elite with its paddles; reviewed in light and dark, in High contrast and forced colours,
      pressed and at rest, and at phone width.
- [x] The pads drawn for their labels in their families' likeness, curved, their shoulders and
      triggers behind the body; the fight pads in the likeness of HORI's Fighting Commander OCTA,
      for PC and for PlayStation; and the 3D pad from the same outlines; reviewed in light and dark,
      in High contrast and forced colours, pressed and at rest, and at phone width.
- [x] The screen designed (see The screen): a clickable prototype, reviewed in light and dark, at
      desktop, tablet and phone widths and with each source; and the logo and the name drawn, in
      `shared/brand/`: `logo.svg`, `logo-16.svg` and `name.svg`.
- [x] The CSS framework they need: tokens mixed from seeds (see Mode and skins), layers, mode
      switching, the Default and High contrast skins in light and dark, RTL-safe from the first
      line, and the "browser too old" notice.
- [x] The screen's frame: the grid with no page scroll at its three widths, the top bar with the
      controller tabs, "+N", All and keyboard mode's toggle, the pad tools, the status bar, and the
      phone's layouts, held upright and sideways, with their menu at the top bar's end. It replaces
      the tester page's sections, one part at a time.
- [x] The app's own title bar: the top bar, with the window's buttons at its end (see Desktop).
- [x] The stage: the drawing with its stick circles, trigger meters, connection and battery, and
      notices; the tiles; and the details panel's tabs.
- [x] Fingers moving on a PlayStation pad's touchpad, with their trail (see Controller drawings).
- [x] The Timing tab's jitter, longest gap and histogram, from the report times the sources pass
      on: every report through WebHID, and the engine's full stream, which the tab asks for
      while it is open.
- [x] Cut corners on the controls (see The stage): buttons, the bottom bar's small controls, and
      segment groups cut as one, drawn alike in every browser.
- [x] The motion view in the Motion tab (see Details panel): the accelerometer's arrow and the
      gyroscope's turning arrows on the 3D pad, and five seconds of traces.
- [x] The dialogs, with About and Privacy at their own addresses and the others closed by Back;
      and the Debug tab behind A B X Y Y B A, which takes over the debugging details.
- [x] **Icons:** `just icons` generates the app's icons in `desktop/icons/` with `cargo tauri
      icon`, and the website's favicons (a `favicon.ico`, and 32, 180, 192 and 512 pixels) in
      `web/static/`, from `shared/brand/logo.svg`, with the 16-pixel sizes from `logo-16.svg`.
      Everything it writes is committed, so the app and the website each build from their own
      files.
- [x] The accessible controls table in the Controller tab, a pressed state that does not rely on
      colour, and a forced-colors check.

### 8. Device recognition and the tester: beta 1

The tester, recognising each pad and measuring it, with its tests and Help, on every source,
released as the first beta. The app keeps up with every step, tested locally and not released.

- [x] Device recognition in `web/src/lib/model/models.ts`, by named controls: `models.json` and
      the records in `web/models/`, with `just models` and its generator, which also takes names
      from SDL_GameControllerDB and makers from usb.ids (see Model matching). Until the engine
      pins ppy.SDL3-CS (milestone 12), the generator pins its SDL commit itself.
- [x] The first curated pads' records, with their ids per mode and connection and their name
      patterns; their spec sheets follow in milestone 13 (see Spec sheets).
- [x] Copied ids shown as what the pad presents as, and "Which pad is this?" when models fit and
      none is settled, remembered by device key, with a search box over every model for a pad that
      reports no name or ids (see Model matching).
- [ ] Pads a browser gives no standard layout (Firefox on the Mac and Chrome on Android did, in
      alpha 1): their records give each such browser's order of numbered buttons and axes, as maps
      like a generic HID pad's, beside the `hid` one, which names such a pad in Chrome on Windows
      and macOS and in Firefox on Windows already, as `firefox-mac` names the Switch 2 Pro
      Controller in Firefox on the Mac, taken from reports, a capture or a check's map, so the pad
      is named and drawn there with nothing asked of the player. With them, pads a browser calls
      standard though it scrambles them, as Firefox does Nintendo's pads read from their HID
      descriptor and generic pads on Linux.
- [x] A pad the Gamepad API reads with only numbered buttons, which no map names, keeps them, with
      a notice that offers Check every control, whose map names it, and that says, where the
      browser does not number it as Chrome does on Windows and macOS, that the browser does not say
      which is which and Chrome or Edge on Windows or a Mac does (see Model matching).
- [x] What such pads report beside their controls (see Model matching): a hat switch given as one
      axis resting outside -1..1, or on Linux as two axes of -1, 0 and 1, read as the d-pad's four
      buttons; triggers given as axes resting at -1, read from 0; and slots the browser lists that
      never move, left out of the Raw tab's readout of each axis until they do: checked with
      snapshots faked in each shape.
- [x] Pads Chromium on Android gives no standard layout read in the standard order it puts them in
      all the same (see Model matching), so each is named and drawn there with no record: checked
      with snapshots faked in its shape, as it gives a GameSir X5 Lite.
- [x] **A guess at a pad no map names** (see Model matching), a generic HID pad or one the
      Gamepad API numbers as a HID pad, in Chrome, Edge and Firefox on Windows and the Mac: its
      sticks and triggers from its descriptor or the order of its axes, its buttons from four
      presses and SDL_GameControllerDB's mappings of other pads, kept in this browser; the stage's
      notices that offer the presses and say the buttons are a guess, and the check of every
      control setting the guess aside, a later check's map added to an earlier one's. With it,
      SDL_GameControllerDB's mapping for a pad's ids naming such a Gamepad API pad too, as Firefox
      on the Mac reads the GameSir X5 Lite, and the guess placing the sticks and triggers a mapping
      names but cannot place, as Chrome on a Mac reads the X5 Lite's right stick. Checked against
      those mappings themselves by a unit test, and end to end with faked pads.
- [x] **The GameSir X5 Lite with the pad on hand,** through the Gamepad API: named in Chrome and
      Firefox on Windows and the Mac, by its mapping and, in Chrome on the Mac, its right stick by
      the guess. Safari on the Mac does not list it.
- [ ] **With pads on hand that no map names,** read through WebHID and through the Gamepad API in
      Chrome and in Firefox on the Mac: the guess at each checked against the pad, by the check of
      every control.
- [x] Vibration: the Gamepad API's `vibrationActuator`, WebHID's writes, and the engine's
      `rumble`, with the Bluetooth Sony warning (see Pad tools).
- [x] **Each motor on its own** (see Vibration test): one press of Vibrate plays the left motor,
      then the right, then both, through the Gamepad API, WebHID and the engine alike, each named
      beside Vibrate and shaking in the drawing's grip, with each motor alone checked byte for byte
      in `shared/fixtures/hid/` for the DualSense and the DualShock 4.
- [x] **With a DualSense and the G7 Pro 8K,** each motor on its own: the DualSense over USB and
      Bluetooth, in Chrome on Windows through WebHID and on a Mac through the Gamepad API, where
      each side should buzz alone, and in the app; and the G7 Pro 8K in its XInput mode, in Chrome
      on Windows and in the app.
- [x] **The motor test on the PlayStation stage** (see The stage), shared with Nintendo's: Vibrate
      opening it there in place of the vibration test; one card, a row for each grip's motor
      with Play, which plays it at the strength the card's slider sets for four seconds, counting
      them down, one motor at a time; and Sweep, from nothing to full in four seconds, showing the
      strength reached.
      Through WebHID's and the engine's output reports, a DualSense's older and newer rumble among
      them, each motor alone at the test's strengths checked byte for byte in
      `shared/fixtures/hid/`, with WebHID turning a strength into the report's byte as the engine
      does; through the Gamepad API where the browser rumbles the pad, on Nintendo's stage too, by
      strengths alone; and after the Bluetooth Sony warning where the first write switches the pad.
      Tested end to end with fake WebHID pads, a
      fake Gamepad API actuator and the fake engine.
- [x] **A DualSense's frequencies over USB** (see The DualSense's haptics): in the app first, the
      engine's `tone` played through WASAPI on channels 3 and 4 of the pad's audio endpoint, found
      by the container its HID interface shares, after the report that sets nothing where a rumble
      muted them, its device line's `tones` saying `write` while Windows mixes the endpoint at four
      channels, and the test saying how to set Quadraphonic where it does not; then in Chrome,
      through Web Audio and `setSinkId` once the player has let the page use the microphone. The
      cards' frequency from 41 to 987 Hz along the Switch Pro Controller's steps, and over
      Bluetooth the test saying the frequencies need the cable.
- [x] **Xbox's stage** (see The stage), for the Xbox Wireless Controller, the Elite Series 2 and
      Xbox One pads, at protocol 0.10: the motor test with the grips' motors and the triggers',
      each alone, with its Sweep, the trigger motors drawn as they play; in the browser through the
      Gamepad API's dual rumble and `trigger-rumble`, and in the app through the engine's
      `rumble`, which gains `leftTrigger` and `rightTrigger`, written with the grips' strengths in
      the output report of the pad's HID interface, paired with its XInput slot, and its device
      line's `triggerRumble`, which goes again under the same id once the pad is paired, as a
      DualSense's `tones` does once its audio is found (see Engine messages); over Bluetooth on
      Windows, each trigger saying why it cannot run, and in the app, until the pad is paired, that
      a press lets the engine find them; WebHID's reading of a wired pad, the device Windows makes
      for it, taking the stage too, its Vibrate choosing the pad's Gamepad API reading; and the
      trigger motors drawn on the three Xbox drawings' triggers. With samples and invalid samples
      in `shared/protocol/`, through the host and into recordings, and tested end to end with a
      fake Gamepad API actuator that offers `trigger-rumble`, a fake of that device, and the fake
      engine.
- [x] **With pads in hand,** in Chrome on Windows and in the app: each motor felt alone at each
      strength, and where the Sweep is first felt, on a DualSense over USB and Bluetooth, the
      genuine DualShock 4 over USB, an Xbox Wireless Controller and an Xbox One S pad, and
      Nintendo's motor test, now the shared one, on a genuine Switch Pro Controller; the
      DualSense's frequencies over USB, in the app and in Chrome once the microphone is allowed,
      whether Windows gives its audio four channels by itself or must be set so, and whether a
      tone plays after a rumble once the report that sets nothing went; the Xbox triggers on a
      cable, in Chrome and the app, whether Windows takes the HID report from the windowless engine
      while another program is in front, and the two Xbox pads paired by a press; and over
      Bluetooth, on both Xbox pads, the test saying why the triggers cannot run, and whether the
      report reaches them there.
- [x] Chatter detection, drift and gates, as components, in the tiles and tabs The screen lays
      out: each stick's rest and drift measured from its releases (see The stage), and each
      axis's lowest and highest marked in the Sticks tab.
- [x] The SOCD check and how long each press is held (see Details panel and The stage). There is
      no count of inputs seen: it would count different things on each source, and the Buttons
      card's tiles already show the pad is read.
- [x] The fighting-game test, from Games in the pad tools: the fighter's moves on a training dummy,
      drawn in 2D, beside the input history and the commands (see The fighting-game test).
- [x] The shoot 'em up test, from Games in the pad tools (see The shoot 'em up test).
- [x] The first-person shooter test, from Games in the pad tools, on the 3D games' groundwork, with
      gyro aim through WebHID and the app (see The first-person shooter test).
- [x] The racing test, from Games in the pad tools, on the 3D games' groundwork, steered by turning
      the pad through WebHID and the app and by the left stick elsewhere, with a DualSense's
      triggers and every pad's rumble played as it drives (see The racing test).
- [x] A steady axes readout (see Layout): the dots follow every sample, the numbers change at
      most ten times a second, and a stick within its drift and three times its typical wander
      reads as at rest, with the drift shown once as a number of its own (see The stage).
- [x] The rest of the Gamepad API source (see Input contract): each engine's quirks, read from
      Chromium's, Firefox's and WebKit's own source and tested with `getGamepads()` snapshots
      faked in each engine's shape; changes timed by `Gamepad.timestamp`; and the `buttonChanges`
      interval measured rather than assumed. The quirks that need a pad's own layout come with
      pads a browser gives no standard layout.
- [x] A notice when the browser stops reporting a pad because the tab is hidden (see The stage).
- [x] The stage headed by the chosen pad's name, with its connection, ids and "Which pad is
      this?" under it and its tools at the end, over three tiles; tabs only for several
      controllers, by number and brand; All without the details; and Vibrate only where it can
      run, with the reason, and the light test's, in the Controller tab (see The screen).
- [x] Standard and Advanced views, picked by one control in the top bar and remembered: each shows
      one source, so a pad never shows twice; Advanced opens the picker until a pad is approved,
      or where the browser has no WebHID a dialog, and its empty view offers to add one; the
      tiles link to it. What is shown follows input, a press or a stick or trigger past a quarter
      of its travel, unless the chosen pad was used in the last two seconds, and never goes into
      All (see Top bar and WebHID).
- [x] One Controller tab for what the pad is, its buttons, opposite directions and advanced mode,
      which the pad's name and the Buttons tile open at their parts; the details' tabs as icons over
      their names, the icons alone where the names have no room; and a Motion tile that shows the
      turning pad alone (see Details panel and The cards).
- [x] **The source chosen pad by pad,** in place of the Standard and Advanced views (see WebHID:
      opt-in, pad by pad): "Gamepad API | WebHID" in each pad's tools, kept per pad for the visit
      and remembered per device key; a pad's two readings linked by ids, or by a press of one
      control through both within a quarter of a second, decided once it has passed, where two
      pads share them, and a listed pad that never changes held back beside one in use, so each pad
      shows once; the picker from WebHID on a pad, for its model, again where a press was asked
      for, and "+" for a pad the Gamepad API does not list; "Use WebHID" in the tiles and tabs;
      Forget in WebHID in the Controller tab; and the comparison for any linked pad, two identical
      DualSenses included. Checked with two DualSenses, one over USB and one over Bluetooth, in
      Chrome on Windows.
- [x] The website's first screen says what padbench is: before any pad, a heading, a line on what
      it tests and one on connecting a pad, its lamp saying the page waits for one, over the empty
      pad, with the tiles and the details panel saying what they will show (see The stage).
- [x] The budget test (see Performance): no long task over 50 ms, and padbench's own main-thread
      work under 4 ms a frame, while a fast pad streams in with each tab that draws open.
- [x] The first paint waiting only on the landing (see Performance and Mode and skins): the head's
      scripts after the security policy, and the tester's later parts loaded once the page has
      painted, within the load budget.
- [x] **The cards in place of the tiles** (see The cards and Details panel): the cards beside the
      drawing and under it for a pad with Polling rate or Motion where the stage is wide enough,
      Sticks, its circles over its figures, over Buttons in a column at its end, and under them
      Motion, as wide as the drawing, beside Polling rate, fitting 1440 by 900, and elsewhere under
      a larger drawing, two to a row at the stage's foot, each 19rem wide, the Sticks card's circles
      over its figures, or one under another, each as wide as the Sticks card, cards in one row one
      height, the stage scrolling when they need more room; the Buttons card, a tile for each
      control, dashed until it is first pressed, ringed where it chattered, and a metered trigger's
      pull, with its "?", each press's time by its control on the drawing, and every bounce
      in the Raw tab, in place of the Controller tab's grid; the Sticks card, with the stick circles
      beside the figures they draw, Reset and its "?", in place of the Sticks tab, so the
      PlayStation, Nintendo and Xbox stages' panels no longer take the circles' place; Polling rate,
      with the intervals between reports and their histogram, and Motion, with the 3D pad and the
      sensors' traces, only where the source measures them, in place of the Timing and Motion tabs;
      the report rate and the source, with Forget or Use WebHID, in What it is; the Debug tab
      renamed Raw and shown for every pad, with the raw reports and the guided capture, each axis
      live and where each control sits in its report; the triggers' values on their meters for
      screen readers; the sticks' average error shown once Edge shows the reach, leaving out the
      sectors a quick turn skipped; and the SOCD check in Games, in a dialog of its own, with the
      Opposite directions card on a leverless layout or the keyboard, and in the Controller tab only
      once something is known.
- [x] **The cards looked at** in light and dark, at laptop and desktop sizes and a phone's, with a
      DualSense through the Gamepad API and through WebHID, an Xbox pad and a Switch Pro
      Controller.
- [x] **The stage's fit at every window size** (see The cards): the drawing as large as the room
      the cards leave it, down to its least, and never wider than the cards under it, in one row,
      two to a row or one under another; the cards scaled up as a whole where the stage has room to
      spare, and down, to 85% at least, where it is short, before the stage scrolls; and beside
      the drawing, the drawing and the cards in the stage's middle, as much room at either side of
      them, and over them as under them. Checked end to end at nine window sizes, from 1280 by 720
      to 2560 by 1440 and a tablet's either way up, with the details panel hidden, docked and
      widened, for a DualSense through WebHID, with its trigger test and its motor test open, and
      through the Gamepad API, an Xbox Wireless Controller, a Switch Pro Controller through WebHID,
      a leverless board and a pad with no sticks.
- [ ] **With pads in hand,** what the tests check only against fakes: in Chrome on Windows, a
      DualSense rumbled through WebHID over USB and Bluetooth, and a DualShock 4 rumbled through the
      Gamepad API over Bluetooth after the warning, and still read by Chrome after; each stick's
      rest and drift on the DualSense and the G7 Pro 8K; in Safari on the Mac and in Firefox, a
      short press timed by `Gamepad.timestamp`; in Safari, the pad named without its profile, and
      the notice after another window was in front; and in Chrome, the notice after a hidden tab.
- [x] Help's groundwork (see Help center): its tree, its messages beside the screen's, its pages'
      frame, its home and the questions frequently asked at /help/faq, and its first article,
      Sticks; with the tests that keep the tree, the articles' pages and their headings in step, and
      Help out of the tester's first paint.
- [x] Help's articles: the rest of Measurements and tests, Getting started with the mini games on
      one page, How it works and Troubleshooting, with a section for each value of the contract's
      closed lists of what a source can do, and the test that fails on a value with none.
      Installing and updating the Windows app join its article once the app ships (milestone 12).
- [x] Help in the status bar and the phone's menu, opening Help's pages, in a new tab on the
      website and in Help's own window in the app, one only, which every link into Help reuses and
      brings to the front, beside the tester's, which keeps reading; Help's pages laid out as a
      site's pages on the website, and as the app is in the app, where their way back brings the
      tester's window forward.
- [x] What works where, in Help: whether a pad shows, by system, browser and connection, and which
      tests and tools work in each browser; the landing's link to the article on a controller not
      detected; and the Controller tab's link to the tables.
- [x] Help's content apart from its code, in `content/` and its messages, with the tests finding
      Help's pages and words from its messages.
- [x] Help published: listed in the sitemap, open to search engines, and linked from the tester.
- [x] The "?" beside the tester's measurements, results and sources (see Help center, From the
      tester): each card's, beside its title, its way into Help, and its terms', once a view and
      never two within 24 pixels; two or three sentences in a popover placed by script, or a sheet
      on a phone, in a native dialog over the page; a source's chosen by the contract's values, the
      Controller tab saying Not measurable here where the source counts no rate; and Read more,
      which opens the article at its part in a new tab on the website and in Help's window in the
      app. Its words in Help's messages and the part each opens in Help's content, typed by the
      tree, with the unit tests that each opens a part the tree has and that a source's chooses by
      its values, and the end-to-end tests of opening and closing it by the mouse, the keyboard and
      on a phone, its question, Read more, one a term in each view, and its pressed state in High
      contrast and forced colours; all of it with the later parts, so the first paint keeps its
      budget.
- [ ] **The dead zone to set** (see The cards): the Sticks card's Dead zone row under Drift, the
      radius the stick rests within rounded up to a whole percent, shown once two releases agree,
      with its ≈ on an estimate and its "?"; and the outer dead zone at the end of Edge's "?".
      Unit tests of both figures from releases and reaches, the rounding and the dash before two
      releases agree, and an end-to-end test of the row and both "?"s with a faked pad whose
      stick rests off centre and falls short on one side.
- [ ] **The translations' groundwork** (see Translations from day one): each language built on its
      own, so its pages carry its words alone, and the scripts in `<head>` served without their
      comments; the check that flags missing or extra messages, mismatched variables and
      translations whose English changed, against the record `just translated` writes, run by
      `just verify-web`; the script in `<head>` that picks the language; the `hreflang`
      alternates and each language's pages in the sitemap; and each language's link preview. Built, and ticked with the language it came with once that is
      reviewed.
- [ ] **Simplified Chinese on the screen and in Help** (`zh-Hans`): its glossary,
      `web/messages/zh-Hans.glossary.md`; the screen's longest English notices shortened, then
      its messages translated with their context, translated back blind, and the changes of
      meaning fixed or listed for the developer, who reviews it, so it ships unmarked; the screen
      laid out with it in the system's Chinese fonts, at a taller line, without letter-spacing, and
      checked at every size, upright and sideways on a phone, in light and dark, its "?"s, menus
      and dialogs open, for text past its box and words left in English (`tests/translated.test.ts`);
      the "?"s' short answers too, since they show on the screen though their words are Help's; and
      then Help, its longest English paragraphs shortened, its messages translated and translated
      back the same way, its terms added to the glossary, and each of its pages checked at 1440 by
      900 and on a phone, so Help in Chinese has its alternates and its place in the sitemap.
      Built; ticked once the developer has reviewed the translation.
- [ ] **Traditional Chinese on the screen** (`zh-Hant`, as Taiwan writes it): its glossary,
      `web/messages/zh-Hant.glossary.md`, Taiwan's words beside Steam's Traditional Chinese
      strings; every screen message and the "?"s' short answers translated from the English with
      the Simplified Chinese beside it, Simplified Chinese's own wording improved where the two
      disagreed; Help in Simplified Chinese until it is translated, through the fallback
      (`web/src/lib/fallbacks.ts`); the system's Traditional Chinese fonts; Taiwan's and Hong
      Kong's browsers sent to it; its link preview; and the screen checked as Simplified Chinese's
      is. Built; ticked once the developer has reviewed the translation.
- [ ] **Japanese on the screen** (`ja`): its glossary, `web/messages/ja.glossary.md`, from Steam's
      and GP2040-CE's Japanese strings, with the makers' and players' words it could not fetch
      marked unconfirmed; every screen message and the "?"s' short answers translated by AI with
      their context, translated back blind, and the changes of meaning fixed; Help in English
      until it is translated; the system's Japanese fonts, at Chinese's line and spacing; Japan's
      browsers sent to it; its link preview; the screen checked as Simplified Chinese's is; and,
      since no native speaker has reviewed it, "AI-translated" beside the language, in the status bar and the phone's
      menu, and a line in About, each with a way into Feedback. Built; ticked, and the mark
      removed, once a native speaker has reviewed it.
- [x] What a public beta needs, first: `version.json`, which the build serves at
      padbench.com/version.json, and the version shown in About, both from `web/package.json`.
- [x] The global error handler with "Copy details", and the contact channel on /about.
- [x] The Playwright privacy test (see Privacy).
- [x] The security policy: `kit.csp` in hash mode, and `_headers` as under Build artifacts.
- [x] A canonical link to padbench.com on every page.
- [x] Search engines and link previews: each page's title, description and preview tags, the home
      page's title saying what padbench is, the preview image and `just link-preview`, the
      sitemap and `robots.txt`, and structured data on the home page (see Search engines and link
      previews).
- [x] /privacy in full, and /about.
- [x] Alpha 6, `web-v0.1.0-alpha.6`: the tester so far on padbench.com, with device recognition,
      the measurements, the new screen and its landing, and what search engines and link previews
      read, so it can be tried with real pads before beta 1.
- [x] Releases from GitHub Actions: the "Release the website" workflow, which checks, versions,
      deploys, tags and publishes each release with its notes (see Releases).
- [x] Beta 1, `web-v0.6.0-beta.1`: the tester on padbench.com with the "?"s that explain each
      measurement, a pad's controls named by SDL_GameControllerDB or by a guess, and the screen in
      Simplified and Traditional Chinese, released as a pre-release with the build zipped.
- [ ] **Done when** a checklist of Playwright tests covering everything the tester does,
      `web/tests/checklist.ts` (see Tooling), passes on every source.

### 9. Sony, Nintendo and Xbox pads in every browser

Sony's, Nintendo's and Microsoft's own pads, in each browser in the order of Targets: Chrome on
Windows and the Mac, Safari on the Mac, then Safari on iPhone and iPad and Chrome on Android, then
Firefox. The app keeps up with every step, tested locally and not released. On hand: a DualShock 4,
a DualSense, a Switch Pro Controller, a Switch 2 Pro Controller, an Xbox One pad and an Xbox
Wireless Controller, with a Windows PC, a Mac, an iPhone, an iPad and an Android phone. The
DualSense Edge and the Elite Series 2 are built against reports built from their layouts and fakes,
and checked once one is on hand.

- [ ] Browser quirks, and notices: Safari needs a click first, and reads pads only while its page
      has focus; iOS hides most arcade sticks and keeps the Home button for itself. Firefox on
      Windows stops reading a HID pad, such as the DualSense, while an app that reads raw input
      itself has focus (Chrome or Edge did, in testing, and many games do), though it keeps
      reading behind File Explorer; most likely it asks Windows for background input only when
      the app in front does not take it.
- [ ] The phone layout (see The screen) on real phones, with tap-to-read explanations instead of
      hover tooltips.
- [ ] Help's search (see Help center), over an index written per language.
- [ ] `just verify` runs `just test-e2e-all` from here on; WebKit and Firefox failures now block.
- [x] **Sending a pad's details** (see Sending a pad's details): Copy details and Check every
      control in the Controller tab, the check's guide ringing each control on the pad's drawing as
      it records the pad, and the file shared or saved with the pad's details in its header, as
      every recording now is, so friends check the pads and browsers not on hand; a pad whose
      controls are only numbered mapped by the check, which names it in that browser, and whose
      recording carries the map, which names it where it plays back; and Open recording moved
      among the debugging details. Tested end to end with faked pads, a standard one and one with
      no standard layout, the file opened again through Open recording, its details shown and its
      pad named.
- [ ] **Stick calibration** (see Stick calibration): Calibrate in the PlayStation stage's pad
      tools, its dialog, the check, Centre and Range, Before and After, Undo and Save, through
      WebHID and the engine's `calibrate`, both tested against
      `shared/fixtures/hid/sony-stick-calibration.json` with made-up pads. Then, with the DualSense
      and the DualShock 4 on hand, before the website offers it: that a calibration not saved is
      gone after the restart, on each pad; that the restart command brings the pad back, in WebHID
      and the app; what the sticks report between a range's begin and its end, which Done's count
      of turns reads; that a saved calibration is still there after the pad is turned off; and
      the DualSense's twelve fine-tuning values read before and after each, for Later.
- [x] **The Switch 2 Pro Controller's setup through WebUSB** (see The Switch 2 Pro Controller):
      WebHID's reader sets the pad up once WebUSB's picker approves it, and on later visits by
      itself, its stage and Copy details saying how it went, so its reports reach the tester and
      the checks below can be made with it. Tested against the pads played in
      `shared/fixtures/hid/switch2-setup.json`, and end to end with a faked pad.
- [x] **The Switch 2 Pro Controller's decoder in WebHID** (see The Switch 2 Pro Controller): its
      reports 0x09 and 0x05, each stick declared with the calibration its setup reads, its battery
      from 0x09 and its motion from 0x05, so the pad is drawn and read once it reports, its GL, GR
      and C drawn and labelled as it prints them. Tested against a genuine pad's capture of 0x09
      in `shared/fixtures/hid/057e-2069-usb/`, reports built from SDL's reading of 0x05, the
      calibrations in `switch2-setup.json`, and end to end with a faked pad.
- [x] **The Switch 2 Pro Controller drawn as itself** (see Controller drawings), traced from a
      front photograph at its published size, for its ids and its model, with C, GL and GR as it
      prints them; tested against the rules the Switch Pro Controller's drawing keeps, and end to
      end with a faked pad.
- [x] **The Switch 2 Pro Controller in the app** (see The Switch 2 Pro Controller): its setup
      through `winusb.dll` in the engine, the same steps as WebHID's, checked against the same
      played pads, and its decoder there, its battery and motion with it, checked against the same
      capture.
- [x] **The Switch 2 Pro Controller's rumble** (see The Switch 2 Pro Controller): Vibrate plays the
      vibration test on its actuators through WebHID and the app, as SDL rumbles the pad, checked
      against `shared/fixtures/hid/switch2-output.json`, end to end with a faked pad, and with a
      genuine pad in Chrome on Windows and on a Mac, and in the app.
- [x] **Estimates where a pad's calibration went unread** (see The cards): a stick declared
      with a range padbench assumed, a record's map's or a decoder's default, says so, `assumed` on
      its axes from the engine at protocol 0.11, and one declared with the pad's own calibration
      says that, `calibrated`; the Sticks card marks an estimate's figures with ≈, never marks its
      drift High, and says in a note where the calibration is read, and the Controller tab and Copy
      details say which the sticks are, under Stick calibration. Checked by unit tests, the protocol
      samples, the engine's tests, and end to end through the Gamepad API in Firefox on the Mac,
      WebHID with a calibration read and with none, the engine and a recording.
- [x] **A Switch 2 Pro Controller set up already, its player lights, and Nintendo's stage** (see The
      Switch 2 Pro Controller): the setup's reads alone, for its sticks' calibration, written to a
      pad that reports as it opens, through WebUSB while it is the one pad of the model, its
      approval offered by the Sticks card and the light card where none was given, and through
      WinUSB by its container, a read's reply cut in two waited out; its player lights, by the
      setup's command through the same interface; and Nintendo's stage, with its light card's player
      lights and its motor test by strength alone. Checked by the setup's played pads, unit tests of
      the WebUSB driver and the reader, the engine's tests, and end to end with a faked pad; and
      with a genuine pad, whose player lights the light card sets in Chrome on Windows, in Chrome on
      a Mac, where the pad came set up already and WebUSB's approval from the card let it, and in
      the app, and whose reads alone find its sticks' calibration in Chrome on a Mac, in a normal
      window and an Incognito one, the Sticks card's ≈ going once WebUSB is allowed.
- [ ] **The rest of the Switch 2 Pro Controller** (see The Switch 2 Pro Controller): the checks that
      section lists, with the pad, in Chrome and in the app, and a capture of 0x05.
- [x] **The PS VR2 Sense controllers named** (see Controller drawings): a record for each half,
      at `054c:0e45` and `054c:0e46`, each with the map Sony's descriptor and Monado's driver give,
      so each is drawn as a pad whose own side lights, and counts only its own controls. Checked by
      a unit test of each half as Chrome on Windows lists it, and end to end with a faked right one.
- [ ] **With a player's PS VR2 Sense pair,** through Check every control and Copy details, in
      Chrome on Windows: that each half's map holds, which bit each touch sensor sets, and what
      Chrome lists over Bluetooth and over USB, since one visitor's Edge listed twelve axes where
      others listed six.
- [ ] **The DualSense Edge** in WebHID and the engine, at `054c:0df2`: the DualSense's decoders
      with its function buttons and back paddles, its haptics' audio under its own name, and the
      PlayStation stage, checked against reports built from its layout, and with a pad once one is
      on hand.
- [ ] **The Xbox Wireless Adapter and the Elite Series 2,** once one is on hand: what Chrome and
      XInput name a pad on the adapter, and whether its triggers run there, and the Elite's ids and
      its trigger locks.
- [ ] **With the pads on hand, in each of those browsers:** each pad named, drawn and read in full
      as the browser gives it, and its stage's tests where the browser runs them; what each browser
      leaves out, such as Safari's buttons past 17 and iOS's Home button, said where it applies;
      and a pad a browser gives no standard layout named by its record's map (see milestone 8).
- [ ] **Done when** each pad on hand shows every control its browser gives, named and drawn, in
      Chrome on Windows and the Mac, Safari on the Mac, iPhone and iPad, and Chrome on Android, and
      the website says what a browser cannot show; and the Switch 2 Pro Controller, and the
      DualSense Edge against fakes, read in full through WebHID and the app.

### 10. Licensed pads

Pads made under Sony's, Nintendo's or Microsoft's licence, at ids of their own, in the browsers of
milestone 9. The app keeps up with every step, tested locally and not released. On hand: HORI's
Fighting Stick α, which presents `0f0d:01fa` in its PS4 mode, `0f0d:01f9` in its PS5 mode and
`0f0d:01fb` in its XInput mode, where SDL's lists give `0f0d:011c`, `0f0d:0184` and `0f0d:011e`.
Browsers and the app read it in all three of its modes, in its PS4 and PS5 modes through the
generic decoder (see Generic HID pads in the engine, milestone 6), its controls named by its
record's map.

- [ ] **Licensed PS4 and PS5 pads** at ids of their own, such as HORI's, Nacon's, PDP's and Razer's,
      and GP2040-CE's PS4 mode presenting as a Razer Panthera, which the generic decoder reads (see
      WebHID: opt-in, pad by pad): read instead by the DualShock 4's and the DualSense's decoders,
      in WebHID and the engine, where they answer feature report 0x03 as SDL asks for it, 48 bytes
      with 0x27 at 2 from a PS4 pad and 0x28 from a PS5 one. padbench asks the pads SDL asks: those
      its lists give as PS4 or PS5 pads, and every other pad of the makers it probes, HORI, Nacon,
      PDP and PowerA among them, whatever its product id, since a licensed pad can present ids no
      list has, as the HORI stick does; but no Logitech or Razer pad its lists leave out, some of
      which lock up or reset when asked, nor one whose ids give another kind. The answer says what
      the pad has, motion sensors, a light bar, rumble, a touchpad and, on a PS5 pad, player
      lights, and what it is: a pad, an arcade stick, a wheel or another. So what it has shows, and
      Light and Vibrate are offered only where it has what they set. SDL reads a PS5 pad that
      answers by another layout of the DualSense's body, which the HORI stick's capture bears out:
      a 16-bit sensor clock at 27, the battery at 29 and the touchpad's two contacts from 31 and
      35, a byte before the DualSense's own. A PS4 pad sends the DualShock 4's body as it is, as
      the stick's capture in its PS4 mode does.
- [x] **The HORI stick named in its PS4 and PS5 modes,** at `0f0d:01fa` and `0f0d:01f9`, by the map
      in its record that a guided capture of each mode through WebHID on Windows worked out, and
      checks from `shared/fixtures/hid/`, the same for both: the DualShock 4's and the DualSense's
      buttons in their order, L2 and R2 read from Rx and Ry, which Buttons 7 and 8 repeat, and the
      lever, set to the d-pad, as the hat. Its touchpad's button, which the captures could not ask
      for while only a number named it, is Button 14 in both, the bit the DualShock 4's and the
      DualSense's decoders read it from; drawn as an arcade stick, the stick shows it among its
      small buttons.
- [ ] **With the HORI stick,** in each browser of milestone 9 and the app: its answer to 0x03, a
      capture of each mode that holds its touchpad's button, which a capture now asks for, and the
      lever set to each stick, and what each browser shows of it.
- [ ] **Done when** the HORI stick is named, drawn as an arcade stick and read in full through WebHID
      and the app, offers only the tools it has, and shows in each browser what that browser gives.

### 11. Third-party pads

Pads of other makers, in the modes they present as, Nintendo's, PS4 and XInput among them, in the
browsers of milestone 9. The app keeps up with every step, tested locally and not released. On
hand: the Beitong A1N2, GameSir's G7 Pro 8K and Tarantula Pro, and the GP2040-CE board. Valve's
Steam Controller is not on hand: it is built against fakes and checked by a player who has one.

- [ ] A guided capture of a pad whose motion sensors read zero, as GP2040-CE's PS4 and Switch Pro
      modes send, accepted by the captures' check, in their README, `fixtures.ts` and
      `CaptureTests.cs` alike.
- [ ] **With the pads on hand,** each in each of its modes, in each browser of milestone 9 and the
      app: named as what it presents as, or as itself where its record knows the mode; drawn; read
      in full as the browser gives it; a guided capture of each HID mode in `shared/fixtures/hid/`;
      and a pad a browser gives no standard layout named by its record's map (see milestone 8),
      the Beitong A1N2's in Firefox on the Mac among them (#5), or in Chrome on Android by the
      standard order Chromium puts it in (#4).
- [ ] **The SOCD check on the GP2040-CE board** at each of its SOCD settings, as a pad and as a
      keyboard.
- [x] **Valve's Steam Controller drawn as itself** (see Controller drawings), traced from Valve's
      front render at its published width, for its ids and its model, with its trackpads, Quick
      Access, and L4, L5, R4 and R5 as it prints them; tested against the rules the Xbox pads'
      drawings keep, and end to end with a faked pad.
- [ ] **Valve's Steam Controller read** (see The Steam Controller), at `28de:1302`, `28de:1303` and
      through its Puck: its record; its ids in the pickers and the engine; its mouse and keyboard
      turned off, and kept off, and its motion turned on, while WebHID or the engine reads it; its
      decoder in both, with its back buttons, trackpads, motion, battery and touch sensors, these
      lit on its drawing and named in its Raw tab; a touch declaration of several surfaces, and
      touch sensors, in the contract and the engine's messages, and the fingers on its drawing's
      trackpads; and its rumble. Tested against reports made from SDL's reading, and end to end
      with a faked pad; then, with a player's pad, through Check every control and the file it
      shares (see Sending a pad's details), in Chrome on the website, and what the Gamepad API
      shows of it there.
- [ ] **Done when** each pad on hand, in each of its modes, is named, drawn and read in each browser
      of milestone 9 and the app, as far as that browser gives it; and the Steam Controller, against
      fakes, is named, drawn and read in full through WebHID and the app.

### 12. The Windows app, linked from the website

The app's own checks and features, then a download link on padbench.com, once the website works
in every browser with each round of pads (milestones 9 to 11). Each check has its fallback where
there is one.

- [ ] **ppy.SDL3-CS under NativeAOT** works, and `SDL3.dll` is placed through `bundle.resources`.
      Fallback: the engine reads vid:pid and the USB name without SDL; `models.json` still comes
      from SDL's lists at the generator's own pin, SDL_GameControllerDB, usb.ids and
      `web/models/`.
- [ ] `just models` reads the ppy.SDL3-CS version the engine pins, in place of its own pin in
      `web/scripts/models.ts`, and `just verify` fails when `models.json` was written at another
      (see Model matching).
- [ ] **Memory** measured with the tester's window open, with Help's window open beside it, and
      with the web views destroyed while the host and engine keep running. Fallback: publish the
      measured numbers; the architecture stays. Measured so far, on the Windows PC on 2026-10-06,
      in a release build reading one Bluetooth pad, each state left for 20 seconds: the tester's
      window alone, 326 MB private and 516 MB working set across nine processes; with Help's window
      open too, 411 MB and 635 MB across ten, its own renderer 37 MB and 81 MB of that, and
      WebView2's GPU process 26 MB more private; Help's window closed again, its renderer gone,
      358 MB and 561 MB.
- [ ] **Gamepad API inside WebView2.** Fallback: no "what Chrome sees" in the app, and no stand-in
      source while the engine is down.
- [ ] **Update and uninstall while the engine is running,** with an NSIS pre-install hook that ends
      `padengine.exe`.
- [ ] **A test hardware table:** device, vid:pid per mode, and what each verifies: GameSir's G7
      Pro 8K (`3537:10b7` in XInput mode over USB, up to 8 kHz in its 8K setting, `3537:10b8`
      in its HID mode, and `057e:2009`, copied, in its Switch mode over USB), GameSir's Tarantula
      Pro (`3537:1050` in XInput mode over USB, 1 kHz), the DualSense, the GP2040-CE board.
      Synthetic data covers what no device can.
- [ ] SDL3 for discovery and identity facts, read-only, with its hints set. A USB capture shows
      the engine sends nothing to an idle pad, beyond a Switch Pro Controller's handshake.
- [ ] Rumble on the hardware, each motor alone and both: `XInputSetState` from the windowless
      engine, and whether Windows zeroes it when focus changes; the DualSense's output report over
      USB and Bluetooth, and the DualShock 4's, at the length Windows asks for, with the DualSense's
      firmware read on the write handle, the switch and the new id that follows it, and its older
      and newer rumble; the stops at the deadline and on exit; and an XInput arcade stick with no
      motors, which takes the write.
- [ ] The device type (XInput's subtype, as SDL3's joystick type) sent with each `device`, so
      the app draws an XInput-mode arcade stick or fight pad as one, and gives a wheel or flight
      stick no drawing; the browsers give none (see Model matching).
- [x] On the website, a DualShock 3 the browser lists has a notice say it is not supported, and
      why, until it changes (see Known limits).
- [ ] Old pads recognised but not read (see Known limits): the engine lists the connected USB
      devices by id (through SetupAPI on Windows) and reports these, and the page names each one
      and says it is not supported.
- [ ] `enhanced`, with the Bluetooth Sony warning; and the motion calibration, read with
      `enhanced` over Bluetooth and on opening over USB, sent with `calibrated` (see Engine
      messages).
- [ ] GameInput: does Windows' built-in copy work without `GameInputRedist.msi`, and does it give
      Xbox pads a true rate? If not, the Known limits wording stands.
- [ ] Tray mode: `attach` on reopen, backfill through `replay`, the replay buffers and bounded
      queues.
- [ ] Host lifecycle: restart the engine with backoff, then report "failed" with the last log lines.
      The UI shows starting, live, restarting, failed or incompatible, and falls back to the web
      view's Gamepad API while the engine is down. `tauri-plugin-single-instance`, and a rolling
      log file that includes the engine's stderr.
- [ ] Tray and restart tests against a fake sidecar, run by `just host-test`.
- [ ] The opt-in update check. The updater key is generated once, kept outside the repo with an
      offline backup.
- [ ] The GP2040-CE board, mode by mode.
- [x] **Versions,** one per app. The desktop app's is in `desktop/tauri.conf.json`, as Tauri
      recommends; the engine ships only inside the app, so its build gets the same version through
      `-p:Version=`; no text prerelease tags, which Tauri's MSI target rejects.
- [ ] `tauri.conf.json` gets its own `csp` (not `null`), with the same `connect-src` as `kit.csp`,
      `'self' https://padbench.com ipc: http://ipc.localhost`, since the same prerendered `<meta>`
      ships inside the app, where the web view enforces both policies.
- [ ] **THIRD-PARTY-NOTICES,** generated at build time: Rust crates, npm packages, SDL3 and hidapi,
      ppy.SDL3-CS, .NET, `controller_list.h`, SDL_GameControllerDB, usb.ids.
- [ ] **The download, and `latest.json`, hosted at padbench.com,** because the updater URL is baked
      into every build, and linked from the website through Get the Windows app, whose button
      shows from then on (see Top bar). `just release`
      gathers the installers and `padbench-web-<version>.zip` into `dist/`. Signing is decided first
      (see Open decisions).
- [x] **Deploys:** `just deploy-web` from CI once the repo is on GitHub, the same command as
      locally.

### 13. Spec sheets, reports and feedback

The maker's claims beside padbench's measurements, and controller reports, which share the
Worker's code with feedback, built ahead of them. See Spec sheets and Feedback.

- [ ] Spec sheets for the first curated pads, the test hardware and about 20 of the most popular
      pads, arcade sticks and leverless boards: each drafted by a research agent from the maker's
      pages, every claim checked against its source, and reviewed by the developer.
- [ ] `web/static/specs.json` from `just models`, fetched whole on Load specs and packed into the
      app. `just verify` checks the records offline, and `just check-links` checks their links.
- [ ] The spec sheet on the tester: the maker's claims beside padbench's measurements, the maker's
      links and the date they were checked, beside "Not this pad?". A pad with no record shows its
      brand and family, the DuckDuckGo link and "Report this controller".
- [x] `/api/feedback` on the Worker, with `main` and `run_worker_first` in `wrangler.jsonc`, the
      abuse protection under Hosting, D1 and its daily purge, and `just feedback` to read it; and
      the Feedback dialog's Send, beside copying the details for contact@padbench.com. Playwright
      tests check that nothing goes before Send, and that what goes is exactly what the dialog
      shows (see Feedback).
- [ ] `/api/report` on the Worker beside it, with the same abuse protection, into the review
      queue in D1. Its form shows exactly what it will send before it sends it, and the
      Playwright test checks that nothing goes before its confirmation (see Privacy).
- [ ] The Worker's forwarding of feedback to the developer's email, if Open decisions settles on
      it (see Feedback).
- [ ] Controller pages in Help (see Help center): each curated pad's page from its record and its
      spec sheet, the index, and the table of what each source reads of each family, checked against
      the engine's sample messages.
- [ ] **Done when** a DualSense shows its spec sheet beside its measured report rate, in Chrome
      through WebHID and in the app, and a pad with no record offers the search link and a report
      that reaches the review queue only after its confirmation.

### 14. The admin page

A page for the developer to keep padbench's own records from a browser, rather than by editing
files: the names and the rest of the model records, and the controller reports and feedback that
milestone 13 queues. The records stay files in the repository, which remain the one source of
truth; the page edits them by pull request, so every change is reviewed, tested and deployed as
any other.

- [ ] **padbench.com/admin,** on the website only: not in the app's build, not linked from any
      page, not in the sitemap, `noindex`, and with no script from another origin. It is
      prerendered like every page and does its work through `/api/admin/*` on the Worker.
- [ ] **Sign-in by Cloudflare Access** in front of `/admin` and `/api/admin/*`, allowing the
      developer's own address only; the Worker also checks Access's signed token on every
      request, so a route left out of Access still refuses. padbench keeps no passwords.
- [ ] **The records:** each curated pad's names (its full name and the short one its tab shows,
      and the name a maker uses in another market, per language), its ids per mode and
      connection, its name patterns, family, layout and label set; the override file's
      corrections and copied ids; and from milestone 13, the spec sheets. The page shows what
      `models.json` makes of a pad as it is edited: which model its ids and name lead to, and
      how the tester would name and draw it.
- [ ] **Saving opens a pull request** with the changed records, through a GitHub App installed on
      the repository alone, whose key is a Worker secret. CI runs `just models` and `just verify`
      on it; merging and deploying publishes it, to the website at once and to the app with its
      next release.
- [ ] **The review queue:** controller reports and feedback from D1, each turned into a record
      change or dismissed, and purged on the schedule Open decisions sets.
- [ ] **Done when** a pad's name and brand, changed on the page, open a pull request that
      passes CI and, merged and deployed, show on the tester's tab and details, and a report in
      the queue becomes a record the same way.

### Later

- **The donation link,** once padbench has traffic (see Donations): the link in About, the host
  opening it in the default browser from a closed list of keys, and `FUNDING.yml`.
- **The Microsoft Store.** A Partner Center account and the name reserved; the MSIX bundle
  carrying x64 and ARM64, with the engine and `SDL3.dll` inside it (Tauri makes NSIS and MSI, not
  MSIX), signed with a self-signed test certificate for local installs, since the Store signs the
  real submission; the Store build dropping the updater through a config overlay; GameInput's
  redistributable, which an MSIX cannot install; then the submission. Fallback: submit a signed
  EXE/MSI (own certificate, an offline WebView2 installer of about 127 MB, self-updating).
- **More games in Games** (see Pad tools), each a measurement of the pad dressed as a small game,
  never a score of the player, and never a reaction time, since padbench shows no latency figure. A
  2D one is as still as the shoot 'em up and fighting-game tests; a 3D one moves its view as its
  genre does, as the first-person shooter and racing tests' do, on their groundwork. For open-world
  games, holding a steady walk on the stick shows how much the stick wanders while held, as the
  racing test shows of the triggers. For shooters, beyond the first-person shooter test's readings:
  how far the right stick overshoots when let go, and how fast a trigger repeats. For racing, beyond
  the racing test's: how evenly a trigger reads along its travel, the widest stretch of it a slow
  pull never reports.
- **An Xbox pad's trigger motors in the racing test,** under the fingers as Forza plays them, as the
  brakes reach the grip's limit and the rear tyres spin: through the Gamepad API's `trigger-rumble`
  where the browser plays it, and the engine's `rumble` in the app (see Engine messages).
- **A genuine DualShock 4's battery,** which read 100% here over USB on Windows, where joypad.ai
  read 40%. padbench and its engine read it as Linux and SDL do: the battery byte's low four bits
  are the level, from 0 to 10, and its bit 0x10 says a cable is in, when 11 means full. A guided
  capture of the pad on its cable and on its battery settles which reading is right, and is the
  first of a genuine DualShock 4 in `shared/fixtures/hid/`.
- **A DualSense's speaker and headset jack,** played as the motor test plays its actuators, through
  the pad's USB audio (see The DualSense's haptics): a tone on its first two channels, which the
  headset jack plays, and the speaker the second of, once the output report routes the pad's audio
  to the speaker and sets its volume.
- **An Xbox pad's four motors through WebHID,** by the report the engine writes to the device
  Windows makes for a wired pad (see Engine messages), the same bytes checked against the same
  fixture, once the hardware check shows Windows takes it from the engine: the motor test could then
  play on the pad's WebHID reading too, rather than choose its Gamepad API reading.
- **The GP2040-CE board's lights in its Switch Pro mode,** which takes a read's byte as its player
  lights: the read that ends the handshake asks with nothing, so opening the board puts its lights
  out (see Nintendo's handshake). A board that names itself GP2040-CE could go without that read,
  and keep its lights as they were.
- **The G7 Pro 8K's rumble in its HID mode,** through WebHID and the engine, once its output
  report is known (see Vibration test).
- **Fine-tuning a DualSense's sticks by hand** (see Stick calibration): its twelve values, each
  stick's left, top, right and bottom edge and its centre's x and y, which the pad gives and takes
  through `0x80` and the DualShock Calibration GUI lets a player nudge. What they are measured in
  is written down nowhere, so it waits for the hardware check's readings of them before and after
  a calibration, which also say whether writing the earlier ones back undoes a saved one.
- **A DualSense Edge's stick calibration,** in its memory alone, once one is on hand: its ends are
  sent twice and answered otherwise, and its modules save only with a wire soldered inside them,
  which padbench never asks for.
- **The Steam Deck's own controls,** at `28de:1205`, read as the Steam Controller is (see The Steam
  Controller), from SDL's `SDL_hidapi_steamdeck.c`: its mouse and keyboard turned off, and kept off
  as SDL keeps them, while WebHID or the engine reads it; its decoder, with its back buttons,
  trackpads, motion and battery; and its controls drawn as themselves.
- **For developers,** in Help (see Help center).
- **The other languages,** after milestone 9, one at a time in the order Translations from day one
  gives, each the screen's messages first and Help's after.
- Mac and Linux apps.
- **Keyboard and mouse testing,** if padbench ever grows to it: a keyboard's and a mouse's own
  polling rate, key rollover, chatter and sensor, measured in their own ways. Not the keyboard
  source, which reads a keyboard as a controller.

## Open decisions

- **Whether the repo goes public, and when:** with the app's download, at another time, or not at
  all, decided apart from the website's betas. The download is hosted on padbench.com, so it does
  not need a public repo.
- **Signing the app's download,** before milestone 12 links it: without the Store, nothing signs it
  for free, and an unsigned download shows SmartScreen's warning. Azure Artifact Signing (about
  $120 a year; identity validation takes days) or unsigned with SHA-256 checksums.
- **Where donations go,** before the link is added: GitHub Sponsors (if its review approves the
  account), Ko-fi, or both, as two links side by side in About.
- **Results history:** whether v1 keeps past results at all. Keyboard maps and any history would
  sit behind one async store.
- **Report retention:** how long controller report rows stay in D1 before the daily purge deletes
  them, as feedback's go after a year, and how a sender asks for theirs to be erased.
- **What's new:** a dated line on the website's landing naming padbench's latest change, such as a
  controller it newly recognises, linking to release notes; perhaps fed by the date each record
  joined `models.json`, so a short list of recently added controllers keeps itself current. Not
  general gamepad news, which goes stale without upkeep, and which fetched from other sites would
  break the privacy promise.
- **Whether the feedback Worker also emails each message** (milestone 13), which D1 keeps and
  `just feedback` reads either way: Cloudflare's email binding for Workers sends free only to
  addresses verified in Email Routing, which needs its own MX records, and padbench.com's are
  iCloud's. Either Email Routing on a subdomain alone, with the developer's address verified there,
  if Cloudflare allows it beside another provider's MX at the root; Email Sending onboarded on a
  subdomain, which sends to any address but needs the Workers Paid plan; or no email, the messages
  read with `just feedback` and on the admin page.
- **Whether the motor test's card stays in view** among the cards on the PlayStation, Nintendo and
  Xbox stages, wherever the pad's source rumbles it, the Gamepad API's included, with Vibrate gone
  from their pad tools; or opens from Vibrate, as it does now. Kept in view, it would stand where a
  panel's card stands, first, right under the drawing: where the stage has room for them all, in a
  row of its own over the others, and elsewhere, beside the drawing as on a laptop or on a short
  stage, with Polling rate and Motion stepping aside for it all the while, as they do while a
  panel's card shows there, unless it takes a place of its own among them. What that costs at each
  stage, window size and panel state, as measured, is in
  [motor-test-in-view.md](motor-test-in-view.md).
- **What the debugging details hide:** for now only Open recording's chip in the status bar, Open
  recording in a phone's menu, and keyboard mode's toggle; everything in the Raw tab shows for
  every pad, the comparison of two readings included. What else, if anything, goes back behind A B X
  Y Y B A is still to decide.
- **How keyboard mode is offered:** its toggle is hidden with the debugging details for now. A
  keyboard read as a controller suits leverless boards in keyboard mode and people testing their
  bindings, but in the tabs it sits beside the pads as if it were one, and a stray key press on a
  page that follows presses would choose it. Where it belongs (a tab of its own, the Controller tab,
  or a page of its own), and what starts it, is still to decide.
- **The admin page's reach** (milestone 14): pull requests only, or also a small set of live
  overrides, such as a name, served by the Worker between releases, which the website would read
  and the app would not.
