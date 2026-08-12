declare module 'gifenc' {
  interface Encoder {
    writeFrame(
      index: Uint8Array,
      width: number,
      height: number,
      opts?: { palette?: number[][]; delay?: number; transparent?: boolean; repeat?: number },
    ): void
    finish(): void
    bytesView(): Uint8Array<ArrayBuffer>
  }
  export function GIFEncoder(opts?: { auto?: boolean }): Encoder
  export function quantize(data: Uint8Array | Uint8ClampedArray, maxColors: number): number[][]
  export function applyPalette(
    data: Uint8Array | Uint8ClampedArray,
    palette: number[][],
    format?: string,
  ): Uint8Array
}
