import { describe, expect, it } from 'vitest';
import {
  build,
  recordsDigest,
  parseControllerList,
  parseDeviceList,
  parseGameControllerDb,
  parseUsbIds,
  parseWindowsMappings,
  serialize,
  singleNames,
  tidyMaker,
  type Lists,
  type Overrides
} from './models';

// The generator's reading of SDL's lists, SDL_GameControllerDB and usb.ids, from lines in every
// form the pinned files hold, and what it makes of them with the records (docs/plan.md, Model
// matching).

describe('parseControllerList', () => {
  const text = [
    '#define MAKE_CONTROLLER_ID( nVID, nPID )\t(unsigned int)( (unsigned int)nVID << 16 | (unsigned int)nPID )',
    '\t{ MAKE_CONTROLLER_ID( 0x054c, 0x0268 ), k_eControllerType_PS3Controller, NULL },\t// Sony PS3 Controller',
    '\t{ MAKE_CONTROLLER_ID( 0x045e, 0x028e ), k_eControllerType_XBox360Controller, "Xbox 360 Controller" },  // Microsoft',
    '\t{ MAKE_CONTROLLER_ID( 0x1532, 0X0401 ), k_eControllerType_PS4Controller, NULL },\t// Razer Panthera PS4 Controller',
    '    { MAKE_CONTROLLER_ID (0x9886, 0x0024 ), k_eControllerType_XInputPS4Controller, NULL },  // Astro C40',
    '\t{ MAKE_CONTROLLER_ID( 0xf0d,\t0xed ), k_eControllerType_XBoxOneController, NULL },\t//',
    '\t{ MAKE_CONTROLLER_ID( 0x1BAD, 0x0004 ), k_eControllerType_XBox360Controller, NULL },',
    '\t//{ MAKE_CONTROLLER_ID( 0x046d, 0xc24f ), k_eControllerType_PS3Controller, NULL },\t// G29',
    '//\t{ MAKE_CONTROLLER_ID( 0x057e, 0x2017 ), k_eControllerType_SwitchProController, NULL },',
    '\t// A comment about MAKE_CONTROLLER_ID( 0x057e, 0x2009 ) spoofers {',
    ''
  ];

  it('reads every form of entry, in order, skipping those commented out', () => {
    expect(
      parseControllerList(text.filter((line) => !line.includes('spoofers')).join('\n'))
    ).toEqual([
      { key: '054c:0268', type: 'PS3Controller' },
      { key: '045e:028e', type: 'XBox360Controller', name: 'Xbox 360 Controller' },
      { key: '1532:0401', type: 'PS4Controller' },
      { key: '9886:0024', type: 'XInputPS4Controller' },
      { key: '0f0d:00ed', type: 'XBoxOneController' },
      { key: '1bad:0004', type: 'XBox360Controller' }
    ]);
  });

  it('fails on a line it cannot read, rather than drop it', () => {
    expect(() => parseControllerList(text.join('\n'))).toThrow(/cannot read/);
  });
});

describe('parseDeviceList', () => {
  const text = [
    'static Uint32 initial_gamecube_devices[] = {',
    '    MAKE_VIDPID(0x057e, 0x2073), // Nintendo Switch 2 NSO GameCube Controller',
    '    // MAKE_VIDPID(0x0079, 0x1843), // not this one',
    '\tMAKE_VIDPID(0x1BAD, 0xf705),',
    '};',
    'static Uint32 initial_wheel_devices[] = {',
    '    MAKE_VIDPID(0x044f, 0xb65d),',
    '};'
  ].join('\n');

  it('reads one list, and only that list', () => {
    expect(parseDeviceList(text, 'gamecube_devices')).toEqual(['057e:2073', '1bad:f705']);
    expect(() => parseDeviceList(text, 'arcadestick_devices')).toThrow(/no list/);
  });
});

describe('parseGameControllerDb', () => {
  const mapping = 'a:b0,b:b1,platform:Windows,';
  const text = [
    '# Game Controller DB for SDL in 2.0.16 format',
    '',
    // USB, then Bluetooth: bus, checksum, vendor, 0, product, 0, each little-endian.
    `030000004c050000e60c000000000000,PS5 Controller,${mapping}`,
    `050000004c050000e60c000000010000,PS5 Controller,${mapping}`,
    `03000000c82d00000631000000000000,8BitDo Ultimate,${mapping}`,
    // A checksum of the name, which the ids do not depend on.
    `0300004b4c0500005f0e000000010000,PS5 Access Controller,${mapping}`,
    // Skipped: a name for a GUID, a virtual device's ids, iOS's stand-ins, and XInput's
    // catch-all.
    `0500000047532047616d657061640000,GameStop Gamepad,${mapping}`,
    `060000005e040000120b000009050000,Xbox One Controller,${mapping}`,
    '05000000ac0500000400000000006d00,8BitDo Pro 2,a:b0,platform:iOS,',
    `xinput,XInput Controller,${mapping}`,
    // A placeholder vendor.
    `03000000adde0000efbe000000000000,Dead Beef,${mapping}`
  ].join('\n');

  it('reads the ids of USB and Bluetooth devices, and no others', () => {
    expect(Object.fromEntries(parseGameControllerDb(text, new Set(['dead'])))).toEqual({
      '054c:0ce6': ['PS5 Controller', 'PS5 Controller'],
      '2dc8:3106': ['8BitDo Ultimate'],
      '054c:0e5f': ['PS5 Access Controller']
    });
  });
});

describe('parseWindowsMappings', () => {
  const text = [
    // Every field padbench uses, in order; a hat's directions, a half axis, the platform and a
    // field SDL names that padbench does not are left out.
    '03000000c82d00000631000000000000,8BitDo Ultimate,a:b1,dpup:h0.1,leftx:a0,lefty:a1~,' +
      'lefttrigger:+a2,misc2:b14,start:b9,platform:Windows,',
    // Another mapping of the same ids, from macOS, and one from Linux: Windows' alone.
    '030000004c050000e60c000000000000,PS5 Controller,a:b1,platform:Mac OS X,',
    '030000004c050000e60c000000010000,PS5 Controller,a:b2,platform:Linux,',
    // Nothing padbench can use.
    '03000000c82d00000731000000000000,8BitDo Pad,dpup:h0.1,platform:Windows,'
  ].join('\n');

  it("keeps the fields of Windows' mappings that name a control from a button or an axis", () => {
    expect(Object.fromEntries(parseWindowsMappings(text))).toEqual({
      '2dc8:3106': ['a:b1,leftx:a0,lefty:a1~,start:b9']
    });
  });
});

describe('singleNames', () => {
  it('keeps an id given one name, however it is spaced or cased, as most often written', () => {
    const names = new Map([
      ['3537:1001', ['GameSir G5', 'Gamesir G5', 'GameSir  G5', 'Gamesir G5']],
      ['045e:028e', ['Xbox 360 Controller', 'Speedlink Torid']],
      ['054c:0ce6', ['PS5 Controller']]
    ]);
    expect(Object.fromEntries(singleNames(names))).toEqual({
      '3537:1001': 'Gamesir G5',
      '054c:0ce6': 'PS5 Controller'
    });
  });
});

describe('parseUsbIds', () => {
  it('reads the version and the vendors, and never the sections after them', () => {
    const text = [
      '#',
      '# Version: 2026.06.26',
      '#',
      '045e  Microsoft Corp.',
      '\t028e  Xbox360 Controller',
      '054c  Sony Corp.',
      '\t0ce6  DualSense wireless controller (PS5)',
      'C 00  (Defined at Interface level)',
      'HID 22  Crème'
    ].join('\n');
    // After the vendors, usb.ids holds bytes that are not UTF-8.
    const bytes = Buffer.concat([Buffer.from(text, 'utf8'), Buffer.from([0xb4, 0x0a])]);
    expect(parseUsbIds(new Uint8Array(bytes))).toEqual({
      version: '2026.06.26',
      vendors: new Map([
        ['045e', 'Microsoft Corp.'],
        ['054c', 'Sony Corp.']
      ])
    });
  });
});

describe('tidyMaker', () => {
  it.each([
    ['Microsoft Corp.', 'Microsoft'],
    ['Nintendo Co., Ltd', 'Nintendo'],
    ['ShenZhen ShanWan Technology Co., Ltd.', 'ShenZhen ShanWan Technology'],
    ['Mad Catz, Inc.', 'Mad Catz'],
    ['SteelSeries ApS', 'SteelSeries'],
    ['8BitDo', '8BitDo']
  ])('calls %j %j', (name, tidy) => {
    expect(tidyMaker(name)).toBe(tidy);
  });
});

describe('build', () => {
  const lists: Lists = {
    controllers: [
      { key: '045e:028e', type: 'XBox360Controller', name: 'Xbox 360 Controller' },
      { key: '054c:0ce6', type: 'PS5Controller' },
      { key: '0f0d:00ed', type: 'XInputPS4Controller' },
      // SDL looks up the first entry for an id, so the second is never used.
      { key: '0f0d:00ed', type: 'XBoxOneController' },
      { key: '0f0d:011c', type: 'PS4Controller' },
      { key: '2dc8:3106', type: '8BitDoController' },
      { key: '0000:6686', type: 'XBox360Controller' },
      { key: '28de:1205', type: 'SteamControllerNeptune', name: 'Steam Deck' },
      { key: '12ba:0200', type: 'PS3Controller' },
      { key: '0f0d:0162', type: 'PS4Controller' },
      { key: '0f0d:0092', type: 'SwitchInputOnlyController' },
      { key: '24c6:5510', type: 'XBox360Controller' }
    ],
    layouts: new Map([['0f0d:011c', 'arcade']]),
    kinds: new Map([['12ba:0200', 'guitar']]),
    names: new Map([
      ['054c:0ce6', ['PS5 Controller']],
      ['045e:028e', ['Microsoft Xbox 360 Controller']],
      ['10c4:82c0', ['KADE']],
      ['2dc8:3106', ['8BitDo Ultimate', '8BitDo Pro 2']],
      ['abcd:0001', ['Cheap Pad']],
      ['0e6f:02a4', ['PDP Wired Controller']],
      ['28de:1205', ['Steam Deck Controller']],
      ['12ba:0200', ['Rock Band Guitar']],
      ['0f0d:0162', ['Hori Fighting Commander Octa']],
      ['0f0d:0092', ['Hori Pokken Fighting Pad']]
    ]),
    mappings: new Map([
      ['abcd:0002', ['a:b1,leftx:a0']],
      ['2dc8:3106', ['a:b1', 'a:b0']],
      ['10c4:82c0', ['a:b1,righty:a5']]
    ]),
    usbids: {
      version: '2026.06.26',
      vendors: new Map([
        ['045e', 'Microsoft Corp.'],
        ['054c', 'Sony Corp.'],
        ['0e6f', 'Logic3'],
        ['0f0d', 'Hori Co., Ltd'],
        ['1234', 'Record Maker Inc.'],
        ['24c6', 'ThrustMaster, Inc.'],
        ['abcd', 'Someone Who Made No Pad']
      ])
    }
  };
  const overrides: Overrides = {
    makers: { '0e6f': 'PDP', '0f0d': 'HORI', '24c6': null, '3537': 'GameSir' },
    ignore: ['0000'],
    ids: {
      '045e:028e': { copied: true, note: 'Every XInput pad presents it.' },
      '10c4:82c0': { copied: true, name: null },
      '0f0d:00ed': { layout: 'arcade' },
      '0f0d:011c': { layout: null, family: null },
      '0f0d:0092': { copied: true },
      '054c:09cc': {
        copied: true,
        controls: { hid: { map: { south: 'button1' }, repeats: ['button6'] } }
      }
    },
    hints: [
      { pattern: 'leverless', layout: 'leverless' },
      { pattern: 'fight(ing)? ?pad|fighting commander', layout: 'fight-pad' },
      { pattern: 'guitar', layout: 'arcade' }
    ],
    generic: ['Controller'],
    prefixes: ['Sony Interactive Entertainment']
  };
  const models = {
    'gp2040-ce': {
      brand: 'Open Stick Community',
      name: 'GP2040-CE',
      ids: [
        { id: '0e6f:02a4', mode: 'xbox-one' as const, copied: true as const },
        { id: '1234:0001', mode: 'hid' as const }
      ],
      names: ['^GP2040-CE \\(Xbox One\\)$']
    }
  };

  const file = build(lists, overrides, models);

  it('gives each id SDL knows its family and name, from the first entry for it', () => {
    expect(file.ids['054c:0ce6']).toEqual({ family: 'ps5', name: 'PS5 Controller' });
    expect(file.ids['0f0d:00ed']).toEqual({ family: 'ps4', layout: 'arcade' });
    // 8BitDo's type says nothing of its family, and its two names in SDL_GameControllerDB leave
    // it with none.
    expect(file.ids['2dc8:3106']).toBeUndefined();
  });

  it('takes a name from SDL_GameControllerDB only where SDL has none and the id is not copied', () => {
    expect(file.ids['045e:028e']).toEqual({
      family: 'xinput',
      name: 'Xbox 360 Controller',
      copied: true
    });
    expect(file.ids['10c4:82c0']).toEqual({ copied: true });
    expect(file.ids['abcd:0001']).toEqual({ name: 'Cheap Pad' });
    // SDL's own name stands.
    expect(file.ids['28de:1205']).toEqual({ family: 'steam', name: 'Steam Deck' });
  });

  it('keeps SDL_GameControllerDB’s mapping where every one for an id agrees, and it is not copied', () => {
    expect(file.ids['abcd:0002']).toEqual({ sdl: 'a:b1,leftx:a0' });
    expect(file.ids['2dc8:3106']).toBeUndefined();
    expect(file.ids['10c4:82c0']?.sdl).toBeUndefined();
  });

  it('applies the override file, and marks copied the ids a record borrows', () => {
    expect(file.ids['0f0d:011c']).toBeUndefined();
    // A map for every pad presenting the ids, copies included.
    expect(file.ids['054c:09cc']).toEqual({
      copied: true,
      controls: { hid: { map: { south: 'button1' }, repeats: ['button6'] } }
    });
    // A record borrows it, so SDL_GameControllerDB's name for it is not its own.
    expect(file.ids['0e6f:02a4']).toEqual({ copied: true });
    expect(file.hints).toEqual(overrides.hints);
    expect(file.generic).toEqual(overrides.generic);
    expect(file.prefixes).toEqual(overrides.prefixes);
    expect(file.models).toEqual(models);
  });

  it('places a pad whose listed name says what it is, unless its ids are copied', () => {
    expect(file.ids['0f0d:0162']).toEqual({
      family: 'ps4',
      layout: 'fight-pad',
      name: 'Hori Fighting Commander Octa'
    });
    expect(file.ids['0f0d:0092']).toEqual({ family: 'switch', copied: true });
  });

  it('marks what SDL lists as no pad, which no name then places', () => {
    expect(file.ids['12ba:0200']).toEqual({
      family: 'ps3',
      kind: 'guitar',
      name: 'Rock Band Guitar'
    });
  });

  it('leaves out the placeholder vendors', () => {
    expect(file.ids['0000:6686']).toBeUndefined();
  });

  it('names the makers of the vendors in SDL’s list, the records and the override file', () => {
    // 24c6, which several makers' pads share, names none.
    expect(file.makers).toEqual({
      '045e': 'Microsoft',
      '054c': 'Sony',
      '0e6f': 'PDP',
      '0f0d': 'HORI',
      '1234': 'Record Maker',
      '3537': 'GameSir'
    });
    expect(file.ids['24c6:5510']).toEqual({ family: 'xinput' });
  });

  it('keeps a digest of the records, which their notes and formatting do not change', () => {
    expect(file.records).toBe(recordsDigest(overrides, models));
    const noted = {
      ...overrides,
      ids: { ...overrides.ids, '0f0d:00ed': { layout: 'arcade' as const, note: 'Why.' } }
    };
    expect(recordsDigest(noted, models)).toBe(file.records);
    const changed = {
      ...overrides,
      ids: { ...overrides.ids, '0f0d:00ed': { copied: true as const } }
    };
    expect(recordsDigest(changed, models)).not.toBe(file.records);
    expect(recordsDigest(overrides, {})).not.toBe(file.records);
  });

  it('fails on a controller type it does not know, so a new one is looked at', () => {
    const later = { ...lists, controllers: [{ key: '1234:5678', type: 'WiiController' }] };
    expect(() => build(later, overrides, {})).toThrow(/unknown type WiiController/);
  });

  it('fails on an id written otherwise than vvvv:pppp', () => {
    const bad = { ...overrides, ids: { '45e:28e': { copied: true as const } } };
    expect(() => build(lists, bad, {})).toThrow(/not vvvv:pppp/);
  });
});

describe('serialize', () => {
  it('writes one line per maker, id, hint and model, in order', () => {
    const file = build(
      {
        controllers: [
          { key: '1038:1430', type: 'XBox360Controller' },
          { key: '045e:028e', type: 'XBox360Controller' }
        ],
        layouts: new Map(),
        kinds: new Map(),
        names: new Map(),
        mappings: new Map(),
        usbids: {
          version: '1',
          vendors: new Map([
            ['1038', 'SteelSeries ApS'],
            ['045e', 'Microsoft Corp.']
          ])
        }
      },
      { makers: {}, ignore: [], ids: {}, hints: [], generic: [], prefixes: [] },
      {}
    );
    const text = serialize(file);
    expect(JSON.parse(text)).toEqual(file);
    // An object puts keys that read as numbers first; the file keeps them in order.
    expect(text).toContain('"makers": {\n    "045e": "Microsoft",\n    "1038": "SteelSeries"\n  }');
    expect(text).toContain(
      '    "045e:028e": {"family":"xinput"},\n    "1038:1430": {"family":"xinput"}\n'
    );
  });
});
