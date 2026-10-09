<!--
  Help's article on known issues (docs/plan.md, Help center, Troubleshooting, and Known issues):
  the problems padbench's own tests found with particular pads, a part for each pad, named as its
  record names it, with each of its issues in the list's order: what happens and what to do
  instead, as the tester says it where the issue holds, then where it holds, the system, the
  browsers or the Windows app, the source where it holds through one alone, and the connections,
  and when it was last checked.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import { getLocale } from '$lib/paraglide/runtime';
  import Article from '../../Article.svelte';
  import { issuesOfModel, type BrowserSource, type Issue, type Place } from '../../issues';
  import { ARTICLES } from '../../tree';
  import type { System } from '../../where';

  const { anchors } = ARTICLES['known-issues'];

  /** Each pad's part, by its record's id, which is its anchor, in the tree's order. */
  const pads = Object.entries(anchors);

  const SYSTEMS: Record<System, () => string> = {
    windows: m.help_compatibility_os_windows,
    macos: m.help_compatibility_os_macos,
    linux: m.help_compatibility_os_linux,
    android: m.help_compatibility_os_android,
    ios: m.help_compatibility_os_ios
  };
  /** Each place by its names: Chromium's browsers as Chrome and Edge, as Help names them. */
  const PLACES: Record<Place, readonly (() => string)[]> = {
    chromium: [m.help_known_issues_chrome, m.help_known_issues_edge],
    firefox: [m.help_compatibility_firefox],
    safari: [m.help_compatibility_safari],
    app: [m.help_known_issues_app]
  };
  const SOURCES: Record<BrowserSource, () => string> = {
    gamepad: m.help_known_issues_gamepad,
    webhid: m.help_known_issues_webhid
  };
  const BUSES: Record<Issue['buses'][number], () => string> = {
    usb: m.bus_usb,
    bluetooth: m.bus_bluetooth,
    dongle: m.bus_dongle
  };

  const list = new Intl.ListFormat(getLocale(), { type: 'conjunction' });
  const date = new Intl.DateTimeFormat(getLocale(), { dateStyle: 'long', timeZone: 'UTC' });

  /** Where an issue holds, and when it was last checked, in a line. */
  function where(issue: Issue): string {
    const at = {
      system: SYSTEMS[issue.system](),
      places: list.format(issue.places.flatMap((place) => PLACES[place].map((name) => name()))),
      bus: list.format(issue.buses.map((bus) => BUSES[bus]())),
      date: date.format(new Date(issue.checked))
    };
    return issue.source
      ? m.help_known_issues_through({ ...at, source: SOURCES[issue.source]() })
      : m.help_known_issues_where(at);
  }
</script>

<Article id="known-issues">
  <p class="lead">{m.help_known_issues_lead()}</p>
  <p>{m.help_known_issues_lead_2()}</p>

  {#each pads as [model, name] (model)}
    <h3 id={model}>{name()}</h3>
    <ul>
      {#each issuesOfModel(model) as issue (issue.id)}
        <li data-issue={issue.id}>
          <p>{issue.says()}</p>
          <p class="where">{where(issue)}</p>
        </li>
      {/each}
    </ul>
  {/each}
</Article>

<style>
  @layer components {
    .where {
      font-size: 13px;
      color: var(--text-muted);
    }
  }
</style>
