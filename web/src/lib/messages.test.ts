import { describe, expect, it } from 'vitest';
import { m } from '$lib/paraglide/messages.js';

// A smoke test for the translation pipeline: messages/en.json compiles into typed functions.
describe('messages', () => {
  it('says hello in English', () => {
    expect(m.hello_world({}, { locale: 'en' })).toBe('Hello, world');
  });
});
