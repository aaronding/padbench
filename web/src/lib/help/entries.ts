// Where the tester leads into Help (docs/plan.md, Help center), by address rather than through
// Help's tree, which would bring every article's words with the tester; tree.test.ts checks Help
// has each. The landing, for a controller that doesn't show, points to the article on one not
// detected; the Controller tab, under what it lists padbench can play or set on a pad, to the
// table of which tests and tools work where; each of the stage's cards, the light, trigger and
// motor tests' among them, to the article that explains what it shows; and a known issue the tester
// shows, to the part of Known issues on its pad, by the pad's record's id; and the Controller tab,
// where Safari leaves out a pad's buttons past 17, to what Safari cannot do.
export const NOT_DETECTED = '/help/not-detected';
export const WHERE_TOOLS_WORK = '/help/compatibility#features';
export const BUTTONS_HELP = '/help/buttons';
export const STICKS_HELP = '/help/sticks';
export const RATE_HELP = '/help/polling-rate';
export const MOTION_HELP = '/help/motion';
export const SOCD_HELP = '/help/socd';
export const LIGHT_HELP = '/help/vibration#lights';
export const TRIGGERS_HELP = '/help/trigger-test#effects';
export const MOTORS_HELP = '/help/trigger-test#motors';
export const KNOWN_ISSUES = '/help/known-issues';
export const SAFARI_LIMITS = '/help/safari#limits';
