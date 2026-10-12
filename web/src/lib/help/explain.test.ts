import { describe, expect, it } from 'vitest';
import {
  BUTTON_CHANGE_KINDS,
  EXTRA_SUPPORT,
  REPORT_RATES,
  type Capabilities
} from '$lib/input/contract';
import { m } from '$lib/paraglide/messages.js';
import { BUTTON_CHANGE_TOPICS, EXTRA_TOPICS, RATE_TOPICS } from './content/capabilities';
import { CHANGES_SAYS, RATE_CARD_LEAD, RATE_SAYS, UNREAD_SAYS } from './content/explain';
import {
  EXPLAINED,
  changesExplained,
  rateExplained,
  sourceExplained,
  unreadExplained,
  type Explanation,
  type RatePlace
} from './explain';
import { ARTICLES, type ArticleId } from './tree';

// The tester's "?"s (docs/plan.md, Help center, From the tester): each opens a part of Help the
// tree has, as tree.test.ts checks the tester's links do; a source's chooses what it says, and the
// part it opens, by the contract's values and nothing else; and each says two or three sentences
// at most, in words of its own.

const PLACES: RatePlace[] = ['card', 'details', 'raw'];
const UNREAD = EXTRA_SUPPORT.filter((support) => support !== 'read');

/** Every "?" the tester can show: each that says the same wherever it stands, and each a source's
 * values choose, for every value. */
function everyOne(): (readonly [string, Explanation])[] {
  return [
    ...Object.entries(EXPLAINED),
    ...REPORT_RATES.flatMap((rate) =>
      PLACES.map((place) => [`rate ${rate} ${place}`, rateExplained(rate, place)] as const)
    ),
    ...BUTTON_CHANGE_KINDS.map((kind) => [`changes ${kind}`, changesExplained(kind)] as const),
    ...REPORT_RATES.flatMap((reportRate) =>
      BUTTON_CHANGE_KINDS.map(
        (kind) =>
          [
            `source ${reportRate} ${kind}`,
            sourceExplained({ reportRate, buttonChanges: { kind, intervalUs: 4000 } as never })
          ] as const
      )
    ),
    ...UNREAD.map((support) => [`unread ${support}`, unreadExplained(support)] as const)
  ];
}

describe('the tester\'s "?"s', () => {
  it.each(everyOne())('%s opens a part of Help the tree has', (_, explanation) => {
    const [article, anchor] = explanation.more.split('#') as [ArticleId, string | undefined];
    expect(Object.keys(ARTICLES)).toContain(article);
    if (anchor) expect(Object.keys(ARTICLES[article].anchors)).toContain(anchor);
  });

  it.each(everyOne())('%s asks a question and answers it in three sentences at most', (_, e) => {
    expect(e.question()).toMatch(/^\S.*\?$/);
    const said = e.says.map((says) => says()).join(' ');
    expect(said).not.toBe('');
    expect(said.split(/(?<=[.!?])\s+/).length).toBeLessThanOrEqual(3);
  });

  it('says what a report rate counts, and reads more there, by its value alone', () => {
    for (const rate of REPORT_RATES) {
      for (const place of PLACES) {
        const explained = rateExplained(rate, place);
        expect(explained.says.at(-1)).toBe(RATE_SAYS[rate]);
        expect(explained.more).toBe(RATE_TOPICS[rate]);
      }
      // The Polling rate card's first says what the polling rate is.
      expect(rateExplained(rate, 'card').says).toEqual([RATE_CARD_LEAD, RATE_SAYS[rate]]);
    }
    expect(new Set(REPORT_RATES.map((rate) => RATE_SAYS[rate]())).size).toBe(REPORT_RATES.length);
    expect(rateExplained('none', 'details').more).toBe('polling-rate#not-measurable');
    expect(rateExplained('capped', 'raw').more).toBe('polling-rate#capped');
  });

  it('says whether every press arrives by the value, whatever the source', () => {
    expect(changesExplained('complete').says).toEqual([CHANGES_SAYS.complete]);
    expect(changesExplained('sampled').says).toEqual([CHANGES_SAYS.sampled]);
    expect(changesExplained('sampled').more).toBe(BUTTON_CHANGE_TOPICS.sampled);
    expect(CHANGES_SAYS.complete()).not.toBe(CHANGES_SAYS.sampled());
  });

  it("says a source's rate, then its button changes, and reads more by the rate", () => {
    // The browser's Gamepad API, as Chrome reads a pad, and WebHID: told apart by their values.
    const gamepad: Pick<Capabilities, 'reportRate' | 'buttonChanges'> = {
      reportRate: 'none',
      buttonChanges: { kind: 'sampled', intervalUs: 4000 }
    };
    const webhid: Pick<Capabilities, 'reportRate' | 'buttonChanges'> = {
      reportRate: 'reports',
      buttonChanges: { kind: 'complete' }
    };
    expect(sourceExplained(gamepad)).toEqual({
      question: m.help_explain_source_q,
      says: [RATE_SAYS.none, CHANGES_SAYS.sampled],
      more: 'polling-rate#not-measurable'
    });
    expect(sourceExplained(webhid).says).toEqual([RATE_SAYS.reports, CHANGES_SAYS.complete]);
    expect(sourceExplained(webhid).more).toBe('polling-rate#every-report');
    // The keyboard counts no rate and sees every change: a third answer, from the same sentences.
    expect(
      sourceExplained({ reportRate: 'none', buttonChanges: { kind: 'complete' } }).says
    ).toEqual([RATE_SAYS.none, CHANGES_SAYS.complete]);
  });

  it('says why a touchpad, motion or battery is not read, by its value', () => {
    for (const support of UNREAD) {
      expect(unreadExplained(support).says).toEqual([UNREAD_SAYS[support].says]);
      expect(unreadExplained(support).question).toBe(UNREAD_SAYS[support].question);
      expect(unreadExplained(support).more).toBe(EXTRA_TOPICS[support]);
    }
    expect(unreadExplained('none').says[0]()).not.toBe(unreadExplained('after_switch').says[0]());
  });

  it('uses every one of Help\'s messages for the "?"s, and each question once', () => {
    const messages: Record<string, unknown> = m;
    const used = new Set(everyOne().flatMap(([, e]) => [e.question, ...e.says]));
    const keys = Object.keys(messages).filter(
      (key) => key.startsWith('help_explain_') && key !== 'help_explain_more'
    );
    expect(keys.filter((key) => !used.has(messages[key] as () => string))).toEqual([]);
    const questions = Object.values(EXPLAINED).map((e) => e.question);
    expect(new Set(questions).size).toBe(questions.length);
  });
});
