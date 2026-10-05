// The first-person shooter test's readings (docs/plan.md, The first-person shooter test): what the
// right stick and the triggers report as the game is played, of the pad, never of the player. The
// right stick's dead zone, how far it reaches and its smallest step; each trigger's press and
// release points, where a pull first reads past rest and where a let-go last reads before it, at
// their least. Fed every row of the pad the test watches, so they allocate nothing.

import { StickReadings } from '../stick-readings';
import { TriggerPoints } from '../trigger-readings';

/** What the right stick and the triggers report while the test watches the pad. Not reactive. */
export class ShooterReadings {
  readonly right = new StickReadings();
  readonly leftTrigger = new TriggerPoints();
  readonly rightTrigger = new TriggerPoints();

  /** Takes a row's right stick and triggers, normalised, where the pad has them. */
  sample(
    rx: number | undefined,
    ry: number | undefined,
    lt: number | undefined,
    rt: number | undefined
  ): void {
    if (rx !== undefined && ry !== undefined) this.right.sample(rx, ry);
    if (lt !== undefined) this.leftTrigger.sample(lt);
    if (rt !== undefined) this.rightTrigger.sample(rt);
  }
}
