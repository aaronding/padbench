// Where the tester leads into Help by a link of its own (docs/plan.md, Help center), by address
// rather than through Help's tree, which would bring every article's words with the tester;
// tree.test.ts checks Help has each. The landing, for a controller that doesn't show, points to the
// article on one not detected; and the Controller tab, under what it lists padbench can play or set
// on a pad, to the table of which tests and tools work where. The cards and what needs explaining
// lead into Help through their "?"s' Read more instead (explain.ts).
export const NOT_DETECTED = '/help/not-detected';
export const WHERE_TOOLS_WORK = '/help/compatibility#features';
export const POLLING_TIMING = '/help/polling-rate#timing';
export const STICKS_DRIFT = '/help/sticks#drift';
