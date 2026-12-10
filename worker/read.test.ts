import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { csv } from './read.ts';

// The CSV format shared by the readers.

describe('csv', () => {
  it('writes a header and rows, each line ended by CR LF, null as nothing', () => {
    assert.equal(
      csv(
        ['when', 'name', 'xinput'],
        [
          ['2026-11-17T02:14:00.000Z', 'DualSense', 0],
          ['2026-11-17T02:15:00.000Z', null, 1]
        ]
      ),
      'when,name,xinput\r\n2026-11-17T02:14:00.000Z,DualSense,0\r\n2026-11-17T02:15:00.000Z,,1\r\n'
    );
  });

  it('quotes a field holding a comma, a quote or a line break, its quotes doubled', () => {
    assert.equal(
      csv(['name'], [['Pad, Pro'], ['The "Pro"'], ['two\nlines'], ['plain']]),
      'name\r\n"Pad, Pro"\r\n"The ""Pro"""\r\n"two\nlines"\r\nplain\r\n'
    );
  });

  it('keeps a spreadsheet from reading a name as a formula', () => {
    assert.equal(
      csv(
        ['name'],
        [['=HYPERLINK("https://example.com")'], ['+1'], ['-2'], ['@SUM(A1)'], ['8BitDo']]
      ),
      'name\r\n"\'=HYPERLINK(""https://example.com"")"\r\n\'+1\r\n\'-2\r\n\'@SUM(A1)\r\n8BitDo\r\n'
    );
  });
});
