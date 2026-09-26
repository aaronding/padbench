import { describe, expect, it } from 'vitest';
import { m } from '$lib/paraglide/messages.js';

// A smoke test for the translation pipeline: messages/en.json compiles into typed functions,
// variables included.
describe('messages', () => {
  it('names the site in English', () => {
    expect(m.page_title({}, { locale: 'en' })).toBe('padbench');
  });

  it('fills in variables', () => {
    expect(m.controller_connected({ name: 'Wireless Controller' }, { locale: 'en' })).toBe(
      'Wireless Controller connected.'
    );
  });
});
