<!--
  Help's article on the input sources (docs/plan.md, Help center, and Input sources): the one place
  Help names the technologies, the browser's Gamepad API and WebHID, the app's engine and the
  keyboard, with what each reads, and WebUSB, through which a Switch 2 Pro Controller is set up; the touch surface's, the motion sensors' and the battery's
  `read`, `after_switch` and `none`; and the Raw tab, where the source's own report shows, with
  what the debugging details add. The steps only a browser has are left out in the app.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';
  import WebOrApp from '../../WebOrApp.svelte';

  const { anchors } = ARTICLES.sources;
</script>

<Article id="sources">
  <p class="lead">{m.help_sources_lead()}</p>

  <h2 id="gamepad-api">{anchors['gamepad-api']()}</h2>
  <p>{m.help_sources_gamepad_api_1()}</p>
  <p>{m.help_sources_gamepad_api_2()}</p>

  <h2 id="webhid">{anchors.webhid()}</h2>
  <p>{m.help_sources_webhid_1()}</p>
  <WebOrApp web={m.help_sources_webhid_2} app={m.help_sources_webhid_app} />
  <p>{m.help_sources_webhid_3()}</p>

  <h2 id="webusb">{anchors.webusb()}</h2>
  <p>{m.help_sources_webusb_1()}</p>
  <WebOrApp web={m.help_sources_webusb_2} app={m.help_sources_webusb_app} />
  <SeeAlso topic="connect#switch-2-pro" />

  <h2 id="engine">{anchors.engine()}</h2>
  <p>{m.help_sources_engine_1()}</p>

  <h2 id="keyboard">{anchors.keyboard()}</h2>
  <p>{m.help_sources_keyboard_1()}</p>
  <p>{m.help_sources_keyboard_2()}</p>
  <WebOrApp web={m.help_sources_keyboard_3} app={m.help_sources_keyboard_3_app} />
  <p>{m.help_sources_keyboard_4()}</p>

  <h2 id="extras">{anchors.extras()}</h2>
  <p>{m.help_sources_extras_1()}</p>
  <p>{m.help_sources_extras_2()}</p>
  <SeeAlso topic="full-report" />

  <h2 id="debug">{anchors.debug()}</h2>
  <p>{m.help_sources_debug_1()}</p>
  <p>{m.help_sources_debug_2()}</p>
</Article>
