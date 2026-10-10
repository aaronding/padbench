<!--
  Help's article on connecting a controller (docs/plan.md, Help center, Getting started): by USB,
  Bluetooth or a dongle, and on the website, a Bluetooth pad the browser does not list, read
  through WebHID; pads in XInput mode on a Mac; a Switch 2 Pro Controller, by its cable alone, and
  set up through WebUSB or by the app; the press a browser waits for before it shows a pad; and
  several pads at once, in their tabs.
-->
<script lang="ts">
  import { m } from '$lib/paraglide/messages.js';
  import Article from '../../Article.svelte';
  import SeeAlso from '../../SeeAlso.svelte';
  import { ARTICLES } from '../../tree';
  import WebOrApp from '../../WebOrApp.svelte';

  const { anchors } = ARTICLES.connect;
</script>

<Article id="connect">
  <p class="lead">{m.help_connect_lead()}</p>

  <h3 id="usb">{anchors.usb()}</h3>
  <p>{m.help_connect_usb_1()}</p>

  <h3 id="bluetooth">{anchors.bluetooth()}</h3>
  <p>{m.help_connect_bluetooth_1()}</p>
  <WebOrApp web={m.help_connect_bluetooth_2} />
  <SeeAlso topic="full-report" />

  <h3 id="dongle">{anchors.dongle()}</h3>
  <p>{m.help_connect_dongle_1()}</p>

  <h3 id="mac">{anchors.mac()}</h3>
  <p>{m.help_connect_mac_1()}</p>
  <p>{m.help_connect_mac_2()}</p>
  <SeeAlso topic="reports#hid-xinput" />

  <h3 id="switch-2-pro">{anchors['switch-2-pro']()}</h3>
  <p>{m.help_connect_switch_2_pro_1()}</p>
  <WebOrApp web={m.help_connect_switch_2_pro_2} app={m.help_connect_switch_2_pro_2_app} />
  <SeeAlso topic="sources#webusb" />

  <h3 id="press">{anchors.press()}</h3>
  <WebOrApp web={m.help_connect_press_1} app={m.help_connect_press_1_app} />
  <SeeAlso topic="not-detected" />

  <h3 id="several">{anchors.several()}</h3>
  <p>{m.help_connect_several_1()}</p>
  <p>{m.help_connect_several_2()}</p>
</Article>
