import { MathUtils } from 'three';

/** Closer to its target than this, a number has arrived: no eye could tell. */
const ARRIVED = 0.001;

/**
 * A row of numbers, each easing toward a target of its own. Once all of them
 * have arrived it costs nothing until one is sent somewhere new, so a tree at
 * rest has nothing to work out and nothing to send to the graphics chip.
 */
export class Fade {
  readonly values: Float32Array;
  private readonly targets: Float32Array;
  private resting = true;

  constructor(
    count: number,
    /** How quickly a number closes on its target; higher is quicker. */
    private readonly rate: number,
  ) {
    this.values = new Float32Array(count);
    this.targets = new Float32Array(count);
  }

  /** Puts a number somewhere at once, on its way to whatever its target is. */
  set(index: number, value: number): void {
    this.values[index] = value;
    this.resting = false;
  }

  aim(index: number, target: number): void {
    // The row keeps fewer digits than the number it is given.
    if (this.targets[index] === Math.fround(target)) return;
    this.targets[index] = target;
    this.resting = false;
  }

  /** Moves everything along by `delta` seconds. Returns whether anything changed. */
  step(delta: number): boolean {
    if (this.resting) return false;
    this.resting = true;
    for (let i = 0; i < this.values.length; i++) {
      const target = this.targets[i];
      const value = MathUtils.damp(this.values[i], target, this.rate, delta);
      if (Math.abs(target - value) < ARRIVED) {
        this.values[i] = target;
      } else {
        this.values[i] = value;
        this.resting = false;
      }
    }
    return true;
  }
}
