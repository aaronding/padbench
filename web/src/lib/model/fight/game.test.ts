import { describe, expect, it } from 'vitest';
import { attackKind, type Motion, type Press } from '../motions';
import { DEFAULT_DUMMY, MAX_HEALTH, type DummySettings } from './dummy';
import { CALLOUT_FRAMES, FightGame, noControls, START, WALL } from './game';
import { MOVE_LIST, type MoveList } from './move-list';

/** Light, medium and heavy punch, and kick. */
const PUNCHES = ['west', 'north', 'right_shoulder'];
const KICKS = ['south', 'east', 'right_trigger'];

/** An attack of `controls`, ending `motion` where given. */
function press(controls: string[], motion?: Motion): Press {
  if (!motion) return { t: 0, controls };
  const attack = controls.length > 0 ? attackKind(controls) : undefined;
  return { t: 0, controls, found: { motion, attack, controls, t: 0, frames: 8 } };
}

/** Plays `frames` frames with `direction` held, the presses taken on the first. */
function play(
  game: FightGame,
  frames: number,
  direction = 5,
  presses: Press[] = [],
  settings: DummySettings = DEFAULT_DUMMY
): void {
  const controls = noControls();
  for (let i = 0; i < frames; i++) {
    controls.direction = direction;
    controls.presses = i === 0 ? presses : [];
    game.step(controls, settings);
  }
}

/** A game with the fighter `gap` from the dummy, both standing still. */
function close(gap = 70): FightGame {
  const game = new FightGame();
  game.fighter.place(game.dummy.x - gap, 1);
  return game;
}

describe("the fighting-game test's game", () => {
  it('starts with the fighter on the left facing the dummy, which faces it back', () => {
    const game = new FightGame();
    expect(game.fighter.x).toBe(-START);
    expect(game.dummy.x).toBe(START);
    expect(game.fighter.facing).toBe(1);
    expect(game.dummy.facing).toBe(-1);
  });

  it('strikes the dummy with a normal in reach, and holds both still for its hit-stop', () => {
    const game = close();
    play(game, 4, 5, [press(['west'])]);
    expect(game.dummy.action).toBe('hit');
    expect(game.dummy.health).toBe(MAX_HEALTH - 30);
    expect(game.hitStop).toBe(7);
    expect(game.effects.some((effect) => effect.alive && effect.kind === 'hit')).toBe(true);
    const x = game.fighter.x;
    play(game, 7);
    expect(game.fighter.x).toBe(x);
    expect(game.fighter.frame).toBe(4);
  });

  it('cancels a normal that struck into a special pressed during its hit-stop', () => {
    const game = close();
    play(game, 8, 2, [press(['east'])]);
    expect(game.dummy.action).toBe('hit');
    play(game, 1, 5, [press(['west'], '236')]);
    play(game, game.hitStop + 1);
    expect(game.fighter.move?.id).toBe('palm-flare');
    expect(game.callout).toMatchObject({ move: 'palm-flare', command: '236P' });
  });

  it('throws a Palm Flare that flies to the dummy and strikes it, one at a time', () => {
    const game = new FightGame();
    play(game, 12, 5, [press(['right_shoulder'], '236')]);
    const [flare] = game.shots;
    expect(flare.alive).toBe(true);
    const from = flare.x;
    play(game, 5);
    expect(flare.x).toBeGreaterThan(from);
    let frames = 0;
    while (flare.alive && frames++ < 100) play(game, 1);
    expect(game.dummy.action).toBe('hit');
    expect(game.callout && game.frame - game.callout.at).toBeLessThan(CALLOUT_FRAMES);
  });

  it("runs a Quake Fist's shockwave along the floor, which a dummy blocking all crouches for", () => {
    const game = new FightGame();
    const all: DummySettings = { stance: 'stand', block: 'all' };
    play(game, 16, 5, [press(['west'], '22')], all);
    const wave = game.shots[1];
    expect(wave.alive).toBe(true);
    let frames = 0;
    while (wave.alive && frames++ < 100) play(game, 1, 5, [], all);
    expect(game.dummy.action).toBe('block');
    expect(game.dummy.low).toBe(true);
  });

  it('switches sides when the fighter jumps over the dummy, and turns it as it lands', () => {
    const game = close(110);
    play(game, 5, 9);
    // The side switches as the fighter passes the dummy, while it still faces the way it jumped.
    while (game.fighter.x <= game.dummy.x) play(game, 1);
    expect(game.fighter.airborne).toBe(true);
    expect(game.side).toBe(-1);
    expect(game.fighter.facing).toBe(1);
    play(game, 40);
    expect(game.fighter.facing).toBe(-1);
    expect(game.dummy.facing).toBe(1);
    // Back in the middle, it is on the 1P side again.
    game.reset();
    expect(game.side).toBe(1);
  });

  it('keeps the bodies apart, and both inside the walls', () => {
    const game = close(60);
    play(game, 120, 6);
    expect(game.dummy.x).toBeLessThanOrEqual(WALL);
    expect(game.dummy.x - game.fighter.x).toBeGreaterThanOrEqual(55);
    play(game, 400, 4);
    expect(game.fighter.x).toBe(-WALL);
  });

  it('pushes the fighter back off a dummy in the corner', () => {
    const game = new FightGame();
    game.dummy.place(WALL, -1, DEFAULT_DUMMY);
    game.fighter.place(WALL - 70, 1);
    play(game, 30, 5, [press(['right_shoulder'])]);
    expect(game.dummy.x).toBe(WALL);
    expect(game.fighter.x).toBeLessThan(WALL - 80);
  });

  it('grabs a standing dummy within reach with Turnstile Slam, and slams it down', () => {
    const game = close(80);
    play(game, 6, 5, [press(['west'], '360')]);
    expect(game.fighter.action).toBe('throw');
    expect(game.dummy.action).toBe('held');
    // Swung round behind the fighter, the dummy leaves the side as it was.
    for (let f = 0; f < 60; f++) {
      play(game, 1);
      expect(game.side).toBe(1);
    }
    expect(game.dummy.action).toBe('down');
    expect(game.dummy.health).toBe(MAX_HEALTH - 120);
  });

  it('grabs nothing in its own jump, nor out of reach', () => {
    const jumping: DummySettings = { stance: 'jump', block: 'none' };
    const game = close(80);
    play(game, 30, 5, [], jumping);
    expect(game.dummy.airborne).toBe(true);
    play(game, 6, 5, [press(['west'], '360')], jumping);
    expect(game.fighter.action).toBe('move');
    const far = close(200);
    play(far, 6, 5, [press(['west'], '360')]);
    expect(far.fighter.action).toBe('move');
  });

  it('throws a dummy close by ahead, to be knocked down; held back, over its head to land behind', () => {
    const game = close(60);
    play(game, 6, 5, [press(['west', 'south'])]);
    expect(game.fighter.action).toBe('throw');
    expect(game.dummy.action).toBe('held');
    play(game, 54);
    expect(['down', 'getup']).toContain(game.dummy.action);
    expect(game.dummy.health).toBe(MAX_HEALTH - 120);
    expect(game.dummy.x - game.fighter.x).toBeGreaterThan(80);
    expect(game.side).toBe(1);

    const back = close(60);
    play(back, 6, 4, [press(['west', 'south'])]);
    expect(back.fighter.move?.id).toBe('back-throw');
    expect(back.dummy.action).toBe('held');
    play(back, 60);
    expect(back.dummy.health).toBe(MAX_HEALTH - 120);
    expect(back.dummy.x).toBeLessThan(back.fighter.x);
    // On the other side now, the fighter turns to it once the throw is over.
    expect(back.side).toBe(-1);
    expect(back.fighter.facing).toBe(-1);
  });

  it('throws nothing out of reach, in the air or reeling, while blocking stops no throw', () => {
    const far = close(140);
    play(far, 40, 5, [press(['west', 'south'])]);
    expect(far.dummy.health).toBe(MAX_HEALTH);
    expect(far.fighter.action).toBe('stand');

    const jumping: DummySettings = { stance: 'jump', block: 'none' };
    const leaping = close(60);
    play(leaping, 30, 5, [], jumping);
    expect(leaping.dummy.airborne).toBe(true);
    play(leaping, 8, 5, [press(['west', 'south'])], jumping);
    expect(leaping.fighter.action).toBe('move');

    const reeling = close(60);
    play(reeling, 8, 5, [press(['north'])]);
    expect(reeling.dummy.action).toBe('hit');
    play(reeling, 8, 5, [press(['west', 'south'])]);
    expect(reeling.dummy.action).not.toBe('held');

    const blocking: DummySettings = { stance: 'stand', block: 'all' };
    const guarded = close(60);
    play(guarded, 6, 5, [press(['west', 'south'])], blocking);
    expect(guarded.dummy.action).toBe('held');
  });

  it('raises the Updraft Fist a little higher than a jump, and reaches the dummy from further off', () => {
    const peak = (game: FightGame) => {
      let top = 0;
      for (let f = 0; f < 90; f++) {
        play(game, 1);
        top = Math.max(top, game.fighter.y);
      }
      return top;
    };
    const jump = new FightGame();
    jump.fighter.place(-300, 1);
    play(jump, 2, 8);
    const jumped = peak(jump);
    for (const control of PUNCHES) {
      const rising = new FightGame();
      rising.fighter.place(-300, 1);
      play(rising, 1, 5, [press([control], '623')]);
      expect(peak(rising), control).toBeGreaterThan(jumped);
      // From 120 away, which no normal reaches, it strikes the dummy.
      const far = close(120);
      play(far, 1, 5, [press([control], '623')]);
      play(far, 12);
      expect(far.dummy.health, control).toBeLessThan(MAX_HEALTH);
    }
  });

  it('launches with an Updraft Fist, and the dummy comes down to be knocked down', () => {
    const game = close(70);
    play(game, 6, 5, [press(['right_shoulder'], '623')]);
    expect(game.dummy.action).toBe('air');
    play(game, 80);
    expect(['down', 'getup', 'stand']).toContain(game.dummy.action);
  });

  it('strikes the dummy with every special at every strength, from close by', () => {
    for (const { motion, button } of MOVE_LIST) {
      if (!button) continue;
      for (const control of button === 'P' ? PUNCHES : KICKS) {
        const game = close(70);
        play(game, 1, 5, [press([control], motion)]);
        let frames = 0;
        while (game.dummy.health === MAX_HEALTH && frames++ < 120) play(game, 1);
        expect(game.dummy.health, `${motion} ${control}`).toBeLessThan(MAX_HEALTH);
      }
    }
  });

  it('plays what its move list says, so a move takes another command with nothing else changed', () => {
    const swapped: MoveList = MOVE_LIST.map((command) =>
      command.motion === '236'
        ? { ...command, motion: '623' }
        : command.motion === '623'
          ? { ...command, motion: '236' }
          : command
    );
    const game = new FightGame(DEFAULT_DUMMY, swapped);
    play(game, 2, 5, [press(['west'], '623')]);
    expect(game.fighter.move?.id).toBe('palm-flare');
    expect(game.callout).toMatchObject({ move: 'palm-flare', command: '623P' });
    play(game, 60);
    play(game, 2, 5, [press(['west'], '236')]);
    expect(game.fighter.move?.id).toBe('updraft-fist');
    // The game played by default goes by the fighter's own list.
    const usual = new FightGame();
    play(usual, 2, 5, [press(['west'], '623')]);
    expect(usual.fighter.move?.id).toBe('updraft-fist');
  });

  it('puts both back in the middle when asked', () => {
    const game = close(70);
    play(game, 30, 6);
    const controls = noControls();
    controls.reset = true;
    game.step(controls, DEFAULT_DUMMY);
    expect(game.fighter.x).toBe(-START);
    expect(game.dummy.x).toBe(START);
  });
});
