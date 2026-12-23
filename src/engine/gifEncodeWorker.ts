import {applyPalette, quantize, type PaletteFormat} from 'gifenc';

export interface GifWorkerRequest {
  id: number;
  width: number;
  height: number;
  format: PaletteFormat;
  pixels: ArrayBuffer;
}

export interface GifWorkerResponse {
  id: number;
  palette: number[][];
  index: Uint8Array;
}

self.onmessage = (event: MessageEvent<GifWorkerRequest>) => {
  const {id, format, pixels} = event.data;
  const data = new Uint8ClampedArray(pixels);
  const palette = quantize(data, 256, {format});
  const index = applyPalette(data, palette, format);
  const response: GifWorkerResponse = {id, palette, index};
  (self as unknown as Worker).postMessage(response, [index.buffer]);
};
