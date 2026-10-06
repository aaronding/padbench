// The fighting-game test's view (docs/plan.md, The fighting-game test): a 2D canvas kept the size
// it is shown at, at the pixel ratio every game's view draws at (pixels.ts), the stage scaled to
// fill it, and the stage itself drawn once into a canvas of its own at that size, to be copied
// under each frame. Where the browser gives no 2D canvas, making it throws, which the view says.

import { pixelRatio } from '../pixels';
import { drawStage, VIEW } from './stage';

export class FightView {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
  /** The stage, drawn at the canvas's size. */
  readonly stage: HTMLCanvasElement;
  /** The canvas's pixels to each of the stage's units. */
  scale = 1;
  readonly #observer: ResizeObserver;

  constructor(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    const stage = document.createElement('canvas');
    if (!ctx || !stage.getContext('2d')) throw new Error('This browser gives no 2D canvas.');
    this.canvas = canvas;
    this.ctx = ctx;
    this.stage = stage;
    this.#observer = new ResizeObserver(() => this.fit());
    this.#observer.observe(canvas);
    this.fit();
  }

  /** Fits the drawing to the canvas's size now, drawing the stage again at it. */
  fit(): void {
    const { canvas } = this;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width === 0 || height === 0) return;
    const ratio = pixelRatio(devicePixelRatio, width, height);
    const pixels = Math.round(width * ratio);
    if (pixels === canvas.width && Math.round(height * ratio) === canvas.height) return;
    canvas.width = pixels;
    canvas.height = Math.round(height * ratio);
    this.scale = canvas.width / VIEW.width;
    this.stage.width = canvas.width;
    this.stage.height = canvas.height;
    drawStage(this.stage.getContext('2d')!, this.scale);
  }

  dispose(): void {
    this.#observer.disconnect();
  }
}
