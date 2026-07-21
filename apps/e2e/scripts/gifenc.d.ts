/**
 * gifenc ships no types and there's no @types/gifenc package — this covers
 * only the surface `scripts/record-gif.ts` actually calls.
 * https://github.com/mattdesl/gifenc
 */
declare module "gifenc" {
  export type RgbColor = [number, number, number];
  export type RgbaColor = [number, number, number, number];

  export function quantize(
    rgba: Uint8Array | Uint8ClampedArray,
    maxColors: number,
    options?: { format?: "rgb565" | "rgb444" | "rgba4444" },
  ): (RgbColor | RgbaColor)[];

  export function applyPalette(
    rgba: Uint8Array | Uint8ClampedArray,
    palette: (RgbColor | RgbaColor)[],
    format?: "rgb565" | "rgb444" | "rgba4444",
  ): Uint8Array;

  export interface GIFEncoderInstance {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      opts?: {
        palette?: (RgbColor | RgbaColor)[];
        delay?: number;
        transparent?: boolean;
        transparentIndex?: number;
        repeat?: number;
        dispose?: number;
        first?: boolean;
      },
    ): void;
    finish(): void;
    bytes(): Uint8Array;
  }

  export function GIFEncoder(opts?: {
    auto?: boolean;
    initialCapacity?: number;
  }): GIFEncoderInstance;
}
