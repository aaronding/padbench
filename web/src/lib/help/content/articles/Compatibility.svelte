<!--
  Help's article on what works where (docs/plan.md, Help center, Getting started): three tables
  first, whether a controller shows on a computer, by system, browser and connection, and where
  WebHID reads it in full; whether it shows on a phone or tablet; and which tests and tools work in
  each browser, from Vibrate to the light test. A cell with more to it, and a row or column with an
  article of its own, leads to where Help explains it. After them, a Bluetooth pad the Gamepad API
  leaves out, which + reads through WebHID; Xbox and XInput pads on a Mac; WebHID on Linux; and the
  Windows app. On the website, once the page runs, the reader's own system and browser are marked
  in each table, a row or a column, told on their device (where.ts); in the app, whose pads the
  app reads itself, none is.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES, helpHref, type Topic } from '../../tree';
  import WebOrApp from '../../WebOrApp.svelte';
  import { whereRead, type Browser, type System, type Where } from '../../where';

  const { anchors } = ARTICLES.compatibility;

  /** A message, as Paraglide compiles one. */
  type Message = () => string;
  /** A heading, a row's or a column's, and where Help explains what it names, if anywhere. */
  type Head = readonly [Message, Topic?];
  /** A cell: whether it works, which marks it, its words, and where Help says more, if it has
   * more to it. */
  type Cell = readonly ['yes' | 'partly' | 'no', Message, Topic?];
  /** A row: its heading, then a cell for each column. */
  type Row = readonly [Head, ...Cell[]];

  const YES: Cell = ['yes', m.help_compatibility_yes];
  const NO: Cell = ['no', m.help_compatibility_no];
  const WEBHID: Cell = ['partly', m.help_compatibility_with_webhid];
  const APPLE: Cell = ['partly', m.help_compatibility_apple_pads, 'safari#pads'];

  const CHROMIUM: Head = [m.help_compatibility_chromium];
  const FIREFOX: Head = [m.help_compatibility_firefox];
  const SAFARI: Head = [m.help_compatibility_safari];

  /** Whether a controller shows on a computer, each system with its browsers: by USB or dongle,
   * by Bluetooth, and in full, through WebHID. Each system and each of its rows is keyed by what it
   * names, to mark the reader's. */
  const COMPUTERS: readonly (readonly [System, Message, readonly (readonly [Browser, Row])[]])[] = [
    [
      'windows',
      m.help_compatibility_os_windows,
      [
        ['chromium', [CHROMIUM, YES, YES, YES]],
        ['firefox', [FIREFOX, YES, YES, NO]]
      ]
    ],
    [
      'macos',
      m.help_compatibility_os_macos,
      [
        [
          'chromium',
          [
            CHROMIUM,
            ['partly', m.help_compatibility_most, 'compatibility#mac-xinput'],
            ['partly', m.help_compatibility_some_with_plus, 'compatibility#bluetooth'],
            ['partly', m.help_compatibility_not_xbox, 'compatibility#mac-xinput']
          ]
        ],
        ['safari', [SAFARI, APPLE, APPLE, NO]],
        [
          'firefox',
          [
            FIREFOX,
            ['partly', m.help_compatibility_most, 'compatibility#mac-xinput'],
            ['partly', m.help_compatibility_most, 'compatibility#bluetooth'],
            NO
          ]
        ]
      ]
    ],
    [
      'linux',
      m.help_compatibility_os_linux,
      [
        [
          'chromium',
          [CHROMIUM, YES, YES, ['partly', m.help_compatibility_once_allowed, 'compatibility#linux']]
        ],
        ['firefox', [FIREFOX, YES, YES, NO]]
      ]
    ]
  ];

  /** Whether a controller shows on a phone or tablet, whatever the browser, keyed by system. */
  const PHONES: readonly (readonly [System, Row])[] = [
    ['android', [[m.help_compatibility_os_android], YES, YES, NO]],
    ['ios', [[m.help_compatibility_os_ios], ['partly', m.help_compatibility_some_usb_c], APPLE, NO]]
  ];

  /** The browsers the tests and tools are told apart by: on a computer by browser, and on a phone
   * or tablet by system, as the key each column is marked by. */
  const BROWSERS: readonly (readonly [Browser | System, Head])[] = [
    ['chromium', [m.help_compatibility_chrome_edge, 'sources#webhid']],
    ['firefox', [m.help_compatibility_firefox, 'firefox#limits']],
    ['safari', [m.help_compatibility_safari, 'safari#writes']],
    ['android', [m.help_compatibility_os_android]],
    ['ios', [m.help_compatibility_os_ios, 'safari']]
  ];

  /** Which tests and tools work in each of them, in BROWSERS' order. */
  const FEATURES: readonly Row[] = [
    [
      [m.help_compatibility_feature_vibrate, 'vibration#where'],
      ['partly', m.help_compatibility_most],
      NO,
      ['partly', m.help_compatibility_some_pads],
      ['partly', m.help_compatibility_some_pads],
      NO
    ],
    [
      [m.help_compatibility_feature_frequencies, 'trigger-test#motors'],
      ['partly', m.help_compatibility_some_pads],
      NO,
      NO,
      NO,
      NO
    ],
    [[m.help_compatibility_feature_trigger_motors, 'trigger-test#motors'], YES, NO, NO, NO, NO],
    [[m.help_compatibility_feature_effects, 'trigger-test#effects'], WEBHID, NO, NO, NO, NO],
    [[m.help_compatibility_feature_lights, 'vibration#lights'], WEBHID, NO, NO, NO, NO],
    [[m.help_compatibility_feature_rate, 'polling-rate'], WEBHID, NO, NO, NO, NO],
    [[m.help_compatibility_feature_extras, 'sources#extras'], WEBHID, NO, NO, NO, NO]
  ];

  /** Where the page is read, once it runs on the website; nowhere in the app, which reads pads
   * itself, nor where it is prerendered. As in WebOrApp, the app is asked about here itself, so
   * that ui/screen/window.ts stays out of Help's chunks. */
  let where: Where = $state({});
  onMount(() => {
    if (!('__TAURI_INTERNALS__' in window)) {
      where = whereRead(navigator.userAgent, navigator.maxTouchPoints);
    }
  });

  /** The tests-and-tools column marked as the reader's: on a phone or tablet its system's, and on
   * a computer its browser's; -1 for none. */
  const column = $derived(
    BROWSERS.findIndex(([key]) =>
      where.system === 'android' || where.system === 'ios'
        ? key === where.system
        : where.browser !== undefined && key === where.browser
    )
  );
</script>

{#snippet named([words, topic]: Head)}
  {#if topic}<a href={helpHref(topic)}>{words()}</a>{:else}{words()}{/if}
{/snippet}

{#snippet heading(name: Head, yours: boolean)}
  {@render named(name)}{#if yours}<span class="tag">{m.help_compatibility_yours()}</span>{/if}
{/snippet}

{#snippet head(columns: readonly Head[], yours = -1)}
  <thead>
    <tr>
      {#each columns as column, i (column[0])}
        <th scope="col" class:yours={i === yours}>{@render heading(column, i === yours)}</th>
      {/each}
    </tr>
  </thead>
{/snippet}

{#snippet row([name, ...cells]: Row, yours = false, column = -1)}
  <tr class:yours>
    <th scope="row">{@render heading(name, yours)}</th>
    {#each cells as [works, words, topic], i (i)}
      <td class={[works, i === column && 'yours']}>{@render named([words, topic])}</td>
    {/each}
  </tr>
{/snippet}

<Article id="compatibility">
  <p class="lead">{m.help_compatibility_lead()}</p>
  <WebOrApp web={m.help_compatibility_yours_note} />

  <h3 id="computers">{anchors.computers()}</h3>
  <div class="table">
    <table aria-labelledby="computers">
      {@render head([
        [m.help_compatibility_col_browser],
        [m.help_compatibility_col_usb],
        [m.help_compatibility_col_bluetooth],
        [m.help_compatibility_col_full]
      ])}
      {#each COMPUTERS as [system, name, rows] (system)}
        <tbody>
          <tr>
            <th scope="rowgroup" colspan="4">{name()}</th>
          </tr>
          {#each rows as [browser, cells] (browser)}
            {@render row(cells, where.system === system && where.browser === browser)}
          {/each}
        </tbody>
      {/each}
    </table>
  </div>
  <p>{m.help_compatibility_computers_1()}</p>
  <p>{m.help_compatibility_computers_2()}</p>
  <SeeAlso topic="not-detected" />

  <h3 id="phones">{anchors.phones()}</h3>
  <div class="table">
    <table aria-labelledby="phones">
      {@render head([
        [m.help_compatibility_col_system],
        [m.help_compatibility_col_usb],
        [m.help_compatibility_col_bluetooth],
        [m.help_compatibility_col_full]
      ])}
      <tbody>
        {#each PHONES as [system, cells] (system)}
          {@render row(cells, where.system === system)}
        {/each}
      </tbody>
    </table>
  </div>
  <p>{m.help_compatibility_phones_1()}</p>
  <p>{m.help_compatibility_phones_2()}</p>
  <p>{m.help_compatibility_phones_3()}</p>

  <h3 id="features">{anchors.features()}</h3>
  <div class="table">
    <table aria-labelledby="features" class="features">
      {@render head(
        [[m.help_compatibility_col_test], ...BROWSERS.map(([, browser]) => browser)],
        column < 0 ? -1 : column + 1
      )}
      <tbody>
        {#each FEATURES as feature (feature[0])}
          {@render row(feature, false, column)}
        {/each}
      </tbody>
    </table>
  </div>
  <p>{m.help_compatibility_features_1()}</p>
  <p>{m.help_compatibility_features_2()}</p>
  <p>{m.help_compatibility_features_3()}</p>
  <SeeAlso topic="sources" />

  <h3 id="bluetooth">{anchors.bluetooth()}</h3>
  <p>{m.help_compatibility_bluetooth_1()}</p>
  <p>{m.help_compatibility_bluetooth_2()}</p>

  <h3 id="mac-xinput">{anchors['mac-xinput']()}</h3>
  <p>{m.help_compatibility_mac_xinput_1()}</p>
  <SeeAlso topic="connect#mac" />

  <h3 id="linux">{anchors.linux()}</h3>
  <p>{m.help_compatibility_linux_1()}</p>

  <h3 id="app">{anchors.app()}</h3>
  <p>{m.help_compatibility_app_1()}</p>
  <SeeAlso topic="windows-app" />
</Article>
