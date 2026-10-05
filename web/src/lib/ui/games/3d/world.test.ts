import { MeshBasicMaterial, Vector3, type DataTexture } from 'three';
import { describe, expect, it } from 'vitest';
import { strip, stripes } from './world';

/** A straight strip 2 m wide along -z, `sections` a metre apart, each from its left edge at
 * x = -1 to its right at x = 1, as a road is laid, so it faces up. */
function road(sections: number, closed = false) {
  const points: number[] = [];
  const along: number[] = [];
  for (let k = 0; k < sections; k++) {
    // Heading along -z, left is -x.
    points.push(-1, 0, -k, 1, 0, -k);
    along.push(k);
  }
  return strip(points, 2, along, new MeshBasicMaterial(), { closed, tile: 2, length: sections });
}

describe('a strip laid along a path', () => {
  it('has a quad between each two sections, and its faces face up', () => {
    const mesh = road(4);
    const { geometry } = mesh;
    expect(geometry.attributes.position.count).toBe(8);
    expect(geometry.index!.count).toBe(3 * 6);
    const normal = new Vector3().fromBufferAttribute(geometry.attributes.normal, 0);
    expect(normal.y).toBeCloseTo(1);
    expect(mesh.receiveShadow).toBe(true);
  });

  it('runs its texture a tile every so many metres, along it and across it', () => {
    const { geometry } = road(4);
    const uv = geometry.attributes.uv;
    // Across, 2 m at a tile every 2 m; along, the third section is 2 m along.
    expect(uv.getX(1)).toBeCloseTo(1);
    expect(uv.getY(4)).toBeCloseTo(1);
  });

  it('closed, joins its last section to its first, its texture running on across the join', () => {
    const { geometry } = road(4, true);
    expect(geometry.attributes.position.count).toBe(10);
    expect(geometry.index!.count).toBe(4 * 6);
    expect(geometry.attributes.position.getZ(8)).toBeCloseTo(0);
    expect(geometry.attributes.uv.getY(8)).toBeCloseTo(2);
  });
});

describe('a texture of stripes', () => {
  it('has a stripe of each colour, in turn, as they were given', () => {
    const { image } = stripes([0xff0000, 0xffffff]) as DataTexture;
    expect(image.width).toBe(1);
    expect(image.height).toBe(2);
    expect(Array.from(image.data as Uint8Array)).toEqual([255, 0, 0, 255, 255, 255, 255, 255]);
  });
});
