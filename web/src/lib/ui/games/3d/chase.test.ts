import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ChaseCamera, type Followed } from './chase';

/** Where `camera` looks, as a unit vector. */
function looking(camera: PerspectiveCamera): Vector3 {
  return camera.getWorldDirection(new Vector3());
}

describe('the chase camera', () => {
  it('sits behind and above what it follows, looking ahead of it', () => {
    const chase = new ChaseCamera({ behind: 6, above: 2 });
    const camera = new PerspectiveCamera();
    const car: Followed = { x: 10, y: 1, z: -40, heading: 0, vx: 0, vz: 0 };
    chase.snap(camera, car);
    expect(camera.position.x).toBeCloseTo(10);
    expect(camera.position.y).toBeCloseTo(3);
    expect(camera.position.z).toBeCloseTo(-34);
    const look = looking(camera);
    expect(look.z).toBeLessThan(-0.95);
    expect(look.y).toBeLessThan(0);
  });

  it('swings round after a turn a little late', () => {
    const chase = new ChaseCamera({ lag: 0.25 });
    const camera = new PerspectiveCamera();
    const car: Followed = { x: 0, y: 0, z: 0, heading: 0, vx: 0, vz: 0 };
    chase.snap(camera, car);
    // Turned a quarter left at once: a tenth of a second on, the camera has come part way.
    car.heading = Math.PI / 2;
    chase.follow(camera, car, 0.1);
    expect(chase.heading).toBeGreaterThan(0.2);
    expect(chase.heading).toBeLessThan(Math.PI / 2 - 0.2);
    for (let k = 0; k < 120; k++) chase.follow(camera, car, 1 / 60);
    expect(chase.heading).toBeCloseTo(Math.PI / 2, 2);
    // Facing -x now, the camera sits on its +x side.
    expect(camera.position.x).toBeGreaterThan(5);
  });

  it('looks along the way a sliding car goes, and the way it faces when slow or reversing', () => {
    const chase = new ChaseCamera({ lag: 0.001 });
    const camera = new PerspectiveCamera();
    // Facing -z, sliding towards -x as much as it goes ahead.
    const sliding: Followed = { x: 0, y: 0, z: 0, heading: 0, vx: -20, vz: -20 };
    chase.snap(camera, sliding);
    chase.follow(camera, sliding, 1);
    expect(chase.heading).toBeCloseTo(Math.PI / 4, 3);
    const slow: Followed = { ...sliding, vx: -1, vz: -1 };
    chase.follow(camera, slow, 1);
    expect(chase.heading).toBeCloseTo(0, 3);
    const reversing: Followed = { ...sliding, vx: 0, vz: 15 };
    chase.follow(camera, reversing, 1);
    expect(chase.heading).toBeCloseTo(0, 3);
  });

  it('goes round the short way across a half turn', () => {
    const chase = new ChaseCamera({ lag: 0.25 });
    const camera = new PerspectiveCamera();
    const car: Followed = { x: 0, y: 0, z: 0, heading: Math.PI - 0.1, vx: 0, vz: 0 };
    chase.snap(camera, car);
    car.heading = -Math.PI + 0.1;
    chase.follow(camera, car, 0.05);
    expect(chase.heading!).toBeGreaterThan(Math.PI - 0.1);
  });
});
