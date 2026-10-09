// The known issues (docs/plan.md, Help center, Known issues), in the order Help lists them under
// each pad: what padbench's own tests found with a pad, where, and when it was last seen. Part of
// Help's content, as tree.ts beside it is: finding, rewording or retiring an issue changes this
// file, the screen's messages it names, and the known-issues article's anchors in tree.ts, one per
// pad it lists, and none of the code that shows them. Its words are the screen's, since the tester
// shows them too, where the issue holds.

import { m } from '$lib/paraglide/messages.js';
import type { Issue } from '../issues';

export const ISSUES: readonly Issue[] = [
  {
    id: 'dualsense-firefox-mac-bluetooth',
    models: ['sony-dualsense'],
    system: 'macos',
    places: ['firefox'],
    buses: ['bluetooth'],
    affects: 'input',
    says: m.issue_dualsense_firefox_mac_bluetooth,
    checked: '2026-10-09'
  },
  {
    id: 'sony-mac-bluetooth-rate',
    models: ['sony-dualsense', 'sony-dualshock-4'],
    system: 'macos',
    places: ['chromium'],
    buses: ['bluetooth'],
    affects: 'rate',
    says: m.issue_sony_mac_bluetooth_rate,
    checked: '2026-10-09'
  },
  {
    id: 'dualsense-windows-bluetooth-motion',
    models: ['sony-dualsense'],
    system: 'windows',
    places: ['chromium', 'app'],
    buses: ['bluetooth'],
    affects: 'motion',
    says: m.issue_dualsense_windows_bluetooth_motion,
    checked: '2026-10-09'
  },
  {
    id: 'dualsense-app-frequencies',
    models: ['sony-dualsense'],
    system: 'windows',
    places: ['app'],
    buses: ['usb'],
    affects: 'frequencies',
    says: m.issue_dualsense_app_frequencies,
    checked: '2026-10-09'
  },
  {
    id: 'dualsense-android-usb-buttons',
    models: ['sony-dualsense'],
    system: 'android',
    places: ['chromium'],
    buses: ['usb'],
    affects: 'buttons',
    says: m.issue_dualsense_android_usb_buttons,
    checked: '2026-10-09'
  },
  {
    id: 'dualshock-4-firefox-mac-usb-slow',
    models: ['sony-dualshock-4'],
    system: 'macos',
    places: ['firefox'],
    buses: ['usb'],
    affects: 'input',
    says: m.issue_dualshock_4_firefox_mac_usb_slow,
    checked: '2026-10-09'
  },
  {
    id: 'dualshock-4-safari-touchpad',
    models: ['sony-dualshock-4'],
    system: 'macos',
    places: ['safari'],
    buses: ['usb', 'bluetooth'],
    affects: 'buttons',
    says: m.issue_dualshock_4_safari_touchpad,
    checked: '2026-10-09'
  },
  {
    id: 'dualshock-4-firefox-windows-bluetooth',
    models: ['sony-dualshock-4'],
    system: 'windows',
    places: ['firefox'],
    buses: ['bluetooth'],
    affects: 'input',
    says: m.issue_dualshock_4_firefox_windows_bluetooth,
    checked: '2026-10-09'
  },
  {
    id: 'xbox-one-mac-webhid',
    models: ['microsoft-xbox-one-controller'],
    system: 'macos',
    places: ['chromium'],
    buses: ['usb'],
    affects: 'source',
    says: m.issue_xbox_one_mac_webhid,
    checked: '2026-10-09'
  },
  {
    id: 'xbox-one-mac-safari-firefox-usb',
    models: ['microsoft-xbox-one-controller'],
    system: 'macos',
    places: ['safari', 'firefox'],
    buses: ['usb'],
    affects: 'detection',
    says: m.issue_xbox_one_mac_safari_firefox_usb,
    checked: '2026-10-09'
  },
  {
    id: 'xbox-one-firefox-windows-drawing',
    models: ['microsoft-xbox-one-controller'],
    system: 'windows',
    places: ['firefox'],
    buses: ['usb'],
    affects: 'recognition',
    says: m.issue_xbox_one_firefox_windows_drawing,
    checked: '2026-10-09'
  },
  {
    id: 'xbox-one-windows-webhid-buttons',
    models: ['microsoft-xbox-one-controller'],
    system: 'windows',
    places: ['chromium'],
    buses: ['usb'],
    source: 'webhid',
    affects: 'buttons',
    says: m.issue_xbox_one_windows_webhid_buttons,
    checked: '2026-10-09'
  },
  {
    id: 'switch-pro-firefox-windows-bluetooth-buttons',
    models: ['nintendo-switch-pro-controller'],
    system: 'windows',
    places: ['firefox'],
    buses: ['bluetooth'],
    affects: 'buttons',
    says: m.issue_switch_pro_firefox_windows_bluetooth_buttons,
    checked: '2026-10-09'
  },
  {
    id: 'switch-pro-firefox-windows-vibrate',
    models: ['nintendo-switch-pro-controller'],
    system: 'windows',
    places: ['firefox'],
    buses: ['usb'],
    affects: 'features',
    says: m.issue_switch_pro_firefox_windows_vibrate,
    checked: '2026-10-09'
  },
  {
    id: 'switch-pro-windows-usb-stick-edge',
    models: ['nintendo-switch-pro-controller'],
    system: 'windows',
    places: ['firefox', 'chromium'],
    buses: ['usb'],
    source: 'gamepad',
    affects: 'sticks',
    says: m.issue_switch_pro_windows_usb_stick_edge,
    checked: '2026-10-09'
  },
  {
    id: 'switch-pro-safari-mac-bluetooth-capture',
    models: ['nintendo-switch-pro-controller'],
    system: 'macos',
    places: ['safari'],
    buses: ['bluetooth'],
    affects: 'buttons',
    says: m.issue_switch_pro_safari_mac_bluetooth_capture,
    checked: '2026-10-09'
  },
  {
    id: 'switch-pro-firefox-mac-usb',
    models: ['nintendo-switch-pro-controller'],
    system: 'macos',
    places: ['firefox'],
    buses: ['usb'],
    affects: 'input',
    says: m.issue_switch_pro_firefox_mac_usb,
    checked: '2026-10-09'
  },
  {
    id: 'switch-pro-firefox-mac-bluetooth',
    models: ['nintendo-switch-pro-controller'],
    system: 'macos',
    places: ['firefox'],
    buses: ['bluetooth'],
    affects: 'detection',
    says: m.issue_switch_pro_firefox_mac_bluetooth,
    checked: '2026-10-09'
  },
  {
    id: 'switch-pro-chrome-mac-bluetooth',
    models: ['nintendo-switch-pro-controller'],
    system: 'macos',
    places: ['chromium'],
    buses: ['bluetooth'],
    source: 'gamepad',
    affects: 'detection',
    says: m.issue_switch_pro_chrome_mac_bluetooth,
    checked: '2026-10-09'
  }
];
