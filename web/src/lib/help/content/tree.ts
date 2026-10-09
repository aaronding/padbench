// Help's content (docs/plan.md, Help center): its sections in the order Help lists them, each with
// its articles in order, and each article's name, what it explains, its page's title and
// description, and its parts, the headings a link may open at. Writing, rewriting or rearranging
// Help changes this file, the articles' components in articles/, their figures and Help's
// messages, and none of the code that shows them. An article's component and its messages are
// named after its id, as ../tree.test.ts checks.

import { m } from '$lib/paraglide/messages.js';
import type { Article, Section } from '../tree';

export const ARTICLES = {
  buttons: {
    title: m.help_buttons_title,
    about: m.help_buttons_about,
    pageTitle: m.help_buttons_page_title,
    pageDescription: m.help_buttons_page_description,
    anchors: {
      seen: m.help_buttons_seen,
      'press-times': m.help_buttons_press_times,
      chatter: m.help_buttons_chatter,
      readings: m.help_buttons_readings,
      debounce: m.help_buttons_debounce
    }
  },
  'polling-rate': {
    title: m.help_polling_rate_title,
    about: m.help_polling_rate_about,
    pageTitle: m.help_polling_rate_page_title,
    pageDescription: m.help_polling_rate_page_description,
    anchors: {
      rate: m.help_polling_rate_rate,
      'every-report': m.help_polling_rate_every_report,
      'state-changes': m.help_polling_rate_state_changes,
      capped: m.help_polling_rate_capped,
      'not-measurable': m.help_polling_rate_not_measurable,
      timing: m.help_polling_rate_timing,
      latency: m.help_polling_rate_latency
    }
  },
  sticks: {
    title: m.help_sticks_title,
    about: m.help_sticks_about,
    pageTitle: m.help_sticks_page_title,
    pageDescription: m.help_sticks_page_description,
    anchors: {
      drift: m.help_sticks_drift,
      'dead-zone': m.help_sticks_dead_zone,
      edge: m.help_sticks_edge,
      estimates: m.help_sticks_estimates,
      axes: m.help_sticks_axes
    }
  },
  triggers: {
    title: m.help_triggers_title,
    about: m.help_triggers_about,
    pageTitle: m.help_triggers_page_title,
    pageDescription: m.help_triggers_page_description,
    anchors: {
      range: m.help_triggers_range,
      'press-points': m.help_triggers_press_points,
      clicks: m.help_triggers_clicks
    }
  },
  motion: {
    title: m.help_motion_title,
    about: m.help_motion_about,
    pageTitle: m.help_motion_page_title,
    pageDescription: m.help_motion_page_description,
    anchors: {
      sensors: m.help_motion_sensors,
      reading: m.help_motion_reading,
      tilt: m.help_motion_tilt,
      'gyro-drift': m.help_motion_gyro_drift
    }
  },
  socd: {
    title: m.help_socd_title,
    about: m.help_socd_about,
    pageTitle: m.help_socd_page_title,
    pageDescription: m.help_socd_page_description,
    anchors: {
      results: m.help_socd_results,
      check: m.help_socd_check,
      'gp2040-ce': m.help_socd_gp2040_ce,
      tournaments: m.help_socd_tournaments
    }
  },
  vibration: {
    title: m.help_vibration_title,
    about: m.help_vibration_about,
    pageTitle: m.help_vibration_page_title,
    pageDescription: m.help_vibration_page_description,
    anchors: {
      motors: m.help_vibration_motors,
      feel: m.help_vibration_feel,
      where: m.help_vibration_where,
      lights: m.help_vibration_lights
    }
  },
  reports: {
    title: m.help_reports_title,
    about: m.help_reports_about,
    pageTitle: m.help_reports_page_title,
    pageDescription: m.help_reports_page_description,
    anchors: {
      reports: m.help_reports_reports,
      connections: m.help_reports_connections,
      'hid-xinput': m.help_reports_hid_xinput,
      'same-pad': m.help_reports_same_pad
    }
  },
  sources: {
    title: m.help_sources_title,
    about: m.help_sources_about,
    pageTitle: m.help_sources_page_title,
    pageDescription: m.help_sources_page_description,
    anchors: {
      'gamepad-api': m.help_sources_gamepad_api,
      webhid: m.help_sources_webhid,
      engine: m.help_sources_engine,
      keyboard: m.help_sources_keyboard,
      extras: m.help_sources_extras,
      debug: m.help_sources_debug
    }
  },
  recognition: {
    title: m.help_recognition_title,
    about: m.help_recognition_about,
    pageTitle: m.help_recognition_page_title,
    pageDescription: m.help_recognition_page_description,
    anchors: {
      ids: m.help_recognition_ids,
      'presents-as': m.help_recognition_presents_as,
      'which-pad': m.help_recognition_which_pad,
      numbered: m.help_recognition_numbered
    }
  },
  recordings: {
    title: m.help_recordings_title,
    about: m.help_recordings_about,
    pageTitle: m.help_recordings_page_title,
    pageDescription: m.help_recordings_page_description,
    anchors: {
      record: m.help_recordings_record,
      open: m.help_recordings_open,
      limits: m.help_recordings_limits,
      capture: m.help_recordings_capture
    }
  },
  connect: {
    title: m.help_connect_title,
    about: m.help_connect_about,
    pageTitle: m.help_connect_page_title,
    pageDescription: m.help_connect_page_description,
    anchors: {
      usb: m.help_connect_usb,
      bluetooth: m.help_connect_bluetooth,
      dongle: m.help_connect_dongle,
      mac: m.help_connect_mac,
      press: m.help_connect_press,
      several: m.help_connect_several
    }
  },
  compatibility: {
    title: m.help_compatibility_title,
    about: m.help_compatibility_about,
    pageTitle: m.help_compatibility_page_title,
    pageDescription: m.help_compatibility_page_description,
    anchors: {
      computers: m.help_compatibility_computers,
      phones: m.help_compatibility_phones,
      features: m.help_compatibility_features,
      bluetooth: m.help_compatibility_bluetooth,
      'mac-xinput': m.help_compatibility_mac_xinput,
      linux: m.help_compatibility_linux,
      app: m.help_compatibility_app
    }
  },
  'windows-app': {
    title: m.help_windows_app_title,
    about: m.help_windows_app_about,
    pageTitle: m.help_windows_app_page_title,
    pageDescription: m.help_windows_app_page_description,
    anchors: {
      adds: m.help_windows_app_adds,
      needs: m.help_windows_app_needs
    }
  },
  games: {
    title: m.help_games_title,
    about: m.help_games_about,
    pageTitle: m.help_games_page_title,
    pageDescription: m.help_games_page_description,
    anchors: {
      fighting: m.help_games_fighting,
      shmup: m.help_games_shmup,
      shooter: m.help_games_shooter,
      racing: m.help_games_racing
    }
  },
  'trigger-test': {
    title: m.help_trigger_test_title,
    about: m.help_trigger_test_about,
    pageTitle: m.help_trigger_test_page_title,
    pageDescription: m.help_trigger_test_page_description,
    anchors: {
      effects: m.help_trigger_test_effects,
      off: m.help_trigger_test_effects_off,
      motors: m.help_trigger_test_motors
    }
  },
  'not-detected': {
    title: m.help_not_detected_title,
    about: m.help_not_detected_about,
    pageTitle: m.help_not_detected_page_title,
    pageDescription: m.help_not_detected_page_description,
    anchors: {
      press: m.help_not_detected_press,
      connection: m.help_not_detected_connection,
      'other-apps': m.help_not_detected_other_apps,
      browser: m.help_not_detected_browser,
      webhid: m.help_not_detected_webhid,
      ghost: m.help_not_detected_ghost
    }
  },
  'known-issues': {
    title: m.help_known_issues_title,
    about: m.help_known_issues_about,
    pageTitle: m.help_known_issues_page_title,
    pageDescription: m.help_known_issues_page_description,
    // A part for each pad the known issues name (content/issues.ts), by its record's id, named as
    // its record names it.
    anchors: {
      'sony-dualsense': m.help_known_issues_sony_dualsense,
      'sony-dualshock-4': m.help_known_issues_sony_dualshock_4,
      'microsoft-xbox-one-controller': m.help_known_issues_microsoft_xbox_one_controller,
      'nintendo-switch-pro-controller': m.help_known_issues_nintendo_switch_pro_controller
    }
  },
  'not-measurable': {
    title: m.help_not_measurable_title,
    about: m.help_not_measurable_about,
    pageTitle: m.help_not_measurable_page_title,
    pageDescription: m.help_not_measurable_page_description,
    anchors: {
      rate: m.help_not_measurable_rate,
      extras: m.help_not_measurable_extras,
      buttons: m.help_not_measurable_buttons,
      where: m.help_not_measurable_where
    }
  },
  safari: {
    title: m.help_safari_title,
    about: m.help_safari_about,
    pageTitle: m.help_safari_page_title,
    pageDescription: m.help_safari_page_description,
    anchors: {
      pads: m.help_safari_pads,
      limits: m.help_safari_limits,
      writes: m.help_safari_writes
    }
  },
  firefox: {
    title: m.help_firefox_title,
    about: m.help_firefox_about,
    pageTitle: m.help_firefox_page_title,
    pageDescription: m.help_firefox_page_description,
    anchors: {
      stops: m.help_firefox_stops,
      'no-pads': m.help_firefox_no_pads,
      limits: m.help_firefox_limits
    }
  },
  'full-report': {
    title: m.help_full_report_title,
    about: m.help_full_report_about,
    pageTitle: m.help_full_report_page_title,
    pageDescription: m.help_full_report_page_description,
    anchors: {
      switches: m.help_full_report_switches,
      asks: m.help_full_report_asks,
      afterwards: m.help_full_report_afterwards,
      back: m.help_full_report_back
    }
  }
} as const satisfies Record<string, Article>;

/** The sections, in the order Help lists them, each with its articles in order. The questions
 * frequently asked open the first. */
export const SECTIONS: readonly Section[] = [
  {
    id: 'start',
    title: m.help_section_start,
    about: m.help_section_start_about,
    questions: true,
    articles: ['connect', 'compatibility', 'windows-app', 'games']
  },
  {
    id: 'measurements',
    title: m.help_section_measurements,
    about: m.help_section_measurements_about,
    articles: [
      'polling-rate',
      'buttons',
      'socd',
      'sticks',
      'triggers',
      'vibration',
      'trigger-test',
      'motion'
    ]
  },
  {
    id: 'reading',
    title: m.help_section_reading,
    about: m.help_section_reading_about,
    articles: ['reports', 'sources', 'recognition', 'recordings']
  },
  {
    id: 'troubleshooting',
    title: m.help_section_troubleshooting,
    about: m.help_section_troubleshooting_about,
    articles: ['not-detected', 'known-issues', 'not-measurable', 'safari', 'firefox', 'full-report']
  }
];
