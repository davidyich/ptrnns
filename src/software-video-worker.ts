import type { H264MP4Encoder } from 'h264-mp4-encoder';

declare const HME: typeof import('h264-mp4-encoder');
declare function importScripts(url: string): void;
let encoder: H264MP4Encoder;
self.onmessage = async ({ data }) => {
  try {
    if (data.library) {
      importScripts(data.library);
      encoder = await HME.createH264MP4Encoder();
      encoder.width = data.width; encoder.height = data.height;
      encoder.frameRate = data.fps; encoder.speed = 2; encoder.quantizationParameter = 13;
      encoder.initialize();
    } else if (data.rgba) encoder.addFrameRgba(new Uint8Array(data.rgba));
    else {
      encoder.finalize();
      const bytes = new Uint8Array(encoder.FS.readFile(encoder.outputFilename, { encoding: 'binary' })).buffer;
      encoder.delete();
      self.postMessage({ bytes }, { transfer: [bytes] });
      return;
    }
    self.postMessage({});
  } catch (error) { self.postMessage({ error: String(error) }); }
};
