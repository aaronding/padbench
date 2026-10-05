import { describe, expect, it } from 'vitest';
import {
  BUTTON_CHANGE_KINDS,
  EXTRA_SUPPORT,
  REPORT_RATES,
  WRITE_SUPPORT
} from '$lib/input/contract';
import {
  BUTTON_CHANGE_TOPICS,
  EXTRA_TOPICS,
  RATE_TOPICS,
  WRITE_TOPICS
} from './content/capabilities';
import { ARTICLES, type ArticleId, type Topic } from './tree';

// Every value of the contract's closed lists has its part in Help (docs/plan.md, Help center),
// one its article has, so a "?" chosen by the value always has somewhere to read more.

const LISTS: [string, readonly string[], Readonly<Record<string, Topic>>][] = [
  ['the report rate', REPORT_RATES, RATE_TOPICS],
  ['button changes', BUTTON_CHANGE_KINDS, BUTTON_CHANGE_TOPICS],
  ['touch, motion and battery', EXTRA_SUPPORT, EXTRA_TOPICS],
  ['writes', WRITE_SUPPORT, WRITE_TOPICS]
];

describe('Help on what a source can do', () => {
  it.each(LISTS)('explains each value %s can take, and no other', (_, values, topics) => {
    expect(Object.keys(topics).toSorted()).toEqual([...values].toSorted());
    for (const value of values) {
      const [article, anchor] = topics[value].split('#') as [ArticleId, string | undefined];
      expect(Object.keys(ARTICLES)).toContain(article);
      expect(anchor).toBeDefined();
      expect(Object.keys(ARTICLES[article].anchors)).toContain(anchor);
    }
  });
});
