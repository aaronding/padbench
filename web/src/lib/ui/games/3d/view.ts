// A 3D game's view (docs/plan.md, The first-person shooter test): Three.js's renderer drawing into
// the game's canvas, with a scene and a camera, kept the canvas's size as it changes, at most two
// device pixels to each of the page's and about four million in all, so a large screen does not
// draw more than it shows. What the camera holds close, as a first-person view's rifle, is an
// overlay drawn over the scene, so it never sinks into a wall the player stands against. Disposed,
// the view lets go of everything it put on the GPU and gives its WebGL context back, since a
// browser keeps only a few at once.

import {
  PCFShadowMap,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
  type Object3D
} from 'three';
import { disposeAll } from './world';

/** At most this many device pixels to each of the page's, and this many in all. */
export const MOST_PIXEL_RATIO = 2;
export const MOST_PIXELS = 4_000_000;

/** The pixel ratio a view `width` by `height` of the page's pixels draws at, on a screen of
 * `device` pixels to each of them. */
export function pixelRatio(device: number, width: number, height: number): number {
  const ratio = Math.min(device, MOST_PIXEL_RATIO);
  const area = width * height;
  return area * ratio * ratio > MOST_PIXELS ? Math.sqrt(MOST_PIXELS / area) : ratio;
}

export interface ViewOptions {
  /** The camera's field of view, top to bottom, in degrees, and how near and far it sees. */
  fov?: number;
  near?: number;
  far?: number;
  /** Whether lights cast shadows. */
  shadows?: boolean;
}

export class View {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  /** Drawn over the scene, through the same camera, on top of whatever the scene drew. */
  readonly overlay = new Scene();
  readonly camera: PerspectiveCamera;
  readonly #observer: ResizeObserver;

  /** Draws into `canvas`; throws where the browser cannot draw in WebGL. */
  constructor(
    canvas: HTMLCanvasElement,
    { fov = 55, near = 0.05, far = 250, shadows = true }: ViewOptions = {}
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.shadowMap.enabled = shadows;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.camera = new PerspectiveCamera(fov, 16 / 9, near, far);
    this.#observer = new ResizeObserver(() => this.fit());
    this.#observer.observe(canvas);
    this.fit();
  }

  /** Fits the drawing to the canvas's size now. */
  fit(): void {
    const canvas = this.renderer.domElement;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    this.renderer.setPixelRatio(pixelRatio(devicePixelRatio, width, height));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Adds things to the scene. */
  add(...things: Object3D[]): void {
    this.scene.add(...things);
  }

  draw(): void {
    const { renderer } = this;
    renderer.autoClear = true;
    renderer.render(this.scene, this.camera);
    if (this.overlay.children.length === 0) return;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.overlay, this.camera);
  }

  /** Lets go of every geometry, material and texture in the scene, and of the WebGL context. */
  dispose(): void {
    this.#observer.disconnect();
    disposeAll(this.scene);
    disposeAll(this.overlay);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
