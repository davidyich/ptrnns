import { BufferTarget, CanvasSource, Quality, canEncodeVideo, EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output, WebMOutputFormat, type VideoCodec, Input, BufferSource, MP4, EncodedPacketSink } from 'mediabunny';
import softwareLibrary from 'h264-mp4-encoder/embuild/dist/h264-mp4-encoder.web.js?url';
import { activeTracks, cycleSeconds, frameCount, sampleFrame } from './animation.ts';
import type { PatternState } from './engine.ts';
import { MotionFrames } from './motion-frames.ts';
import { RenderQueue } from './renderer.ts';

// WebP's lossy image stream is a VP8 keyframe. This path preserves explicit
// video timestamps on browsers without a WebCodecs VP8 encoder.
async function vp8Frame(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.94));
  if (blob?.type !== 'image/webp') throw new Error('Браузер не поддерживает кодирование WebM.');
  const data = new Uint8Array(await blob.arrayBuffer()), view = new DataView(data.buffer);
  for (let at = 12; at + 8 <= data.length;) {
    const size = view.getUint32(at + 4, true);
    if (String.fromCharCode(...data.subarray(at, at + 4)) === 'VP8 ') return data.subarray(at + 8, at + 8 + size);
    at += 8 + size + (size % 2);
  }
  throw new Error('Браузер не поддерживает кодирование WebM.');
}

function softwareEncoder(signal: AbortSignal) {
  const worker = new Worker(new URL('./software-video-worker.ts', import.meta.url));
  let rejectPending: ((reason: unknown) => void) | undefined;
  const abort = () => { worker.terminate(); rejectPending?.(signal.reason); };
  signal.addEventListener('abort', abort, { once: true });
  return {
    request(message: object, buffers: Transferable[] = []) {
      signal.throwIfAborted();
      return new Promise<ArrayBuffer | undefined>((resolve, reject) => {
        rejectPending = reject;
        worker.onmessage = ({ data }) => { rejectPending = undefined; data.error ? reject(new Error(data.error)) : resolve(data.bytes); };
        worker.onerror = event => reject(new Error(event.message));
        worker.postMessage(message, buffers);
      });
    },
    close() { signal.removeEventListener('abort', abort); worker.terminate(); },
  };
}

async function retimeMp4(bytes: ArrayBuffer, step: number, signal: AbortSignal) {
  const input = new Input({ formats: [MP4], source: new BufferSource(bytes) });
  try {
    const track = (await input.getPrimaryVideoTrack())!;
    const decoderConfig = (await track.getDecoderConfig())!;
    const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
    const source = new EncodedVideoPacketSource('avc');
    output.addVideoTrack(source);
    await output.start();
    let index = 0;
    for await (const packet of new EncodedPacketSink(track).packets()) {
      signal.throwIfAborted();
      await source.add(packet.clone({ timestamp: index++ * step, duration: step }), { decoderConfig });
    }
    await output.finalize();
    return output.target.buffer!;
  } finally { input.dispose(); }
}

export async function exportVideo(base: PatternState, format: 'mp4' | 'webm', progress: (value: number) => void, signal: AbortSignal) {
  signal.throwIfAborted();
  const keys = activeTracks(base);
  if (!keys.length) throw new Error('Добавьте параметр с ненулевым смещением.');
  const count = frameCount(base.animation), step = cycleSeconds(base.animation) / count;
  const canvas = document.createElement('canvas');
  // H.264 encodes 2×2 chroma blocks. Pad odd edges in the paper colour.
  const width = base.width + (format === 'mp4' ? base.width % 2 : 0);
  const height = base.height + (format === 'mp4' ? base.height % 2 : 0);
  if (width * height > 16_777_216) throw new Error('Для видео уменьшите холст до 16 мегапикселей.');
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Не удалось создать холст для видео.');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  const supersample = Math.max(1, Math.min(2, Math.sqrt(12_000_000 / (width * height))));
  const rw = Math.round(base.width * supersample), rh = Math.round(base.height * supersample);
  const frames = new MotionFrames();
  const renderer = new RenderQueue();
  const stop = () => { frames.reset(); renderer.cancel('video'); renderer.setPaused(true); };
  signal.addEventListener('abort', stop, { once: true });
  let software: ReturnType<typeof softwareEncoder> | undefined;
  const output = new Output({ format: format === 'mp4' ? new Mp4OutputFormat() : new WebMOutputFormat(), target: new BufferTarget() });
  try {
    let codec: VideoCodec | undefined;
    const bitrate = Math.round(Math.max(3_000_000, Math.min(160_000_000, width * height / step * 0.65)));
    const quality = new Quality({ quantizer: format === 'mp4' ? 14 : 16, bitrate });
    for (const candidate of (format === 'mp4' ? ['avc'] : ['vp9', 'vp8']) as VideoCodec[]) {
      if (await canEncodeVideo(candidate, { width, height, frameRate: 1 / step, quality })) { codec = candidate; break; }
    }
    const native = codec ? new CanvasSource(canvas, { codec, quality, latencyMode: 'quality' }) : undefined;
    const vp8 = !native && format === 'webm' ? new EncodedVideoPacketSource('vp8') : undefined;
    const source = native ?? vp8;
    if (source) { output.addVideoTrack(source, { frameRate: 1 / step }); await output.start(); }
    else {
      software = softwareEncoder(signal);
      await software.request({ library: new URL(softwareLibrary, document.baseURI).href, width, height, fps: Math.round(1 / step) });
    }
    let previous = '';
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted();
      const frame = sampleFrame(base, i, count, keys), key = keys.map(k => frame[k]).join('/');
      if (key !== previous) {
        const bitmap = await frames.render(base, i / count, rw, rh);
        if (signal.aborted) { bitmap?.close(); signal.throwIfAborted(); }
        ctx.fillStyle = base.background; ctx.fillRect(0, 0, width, height);
        if (bitmap) {
          try { ctx.drawImage(bitmap, 0, 0, base.width, base.height); } finally { bitmap.close(); }
        } else {
          const result = await renderer.request('video', frame);
          signal.throwIfAborted();
          if (!result) throw new Error('Не удалось построить рисунок.');
          const url = URL.createObjectURL(new Blob([result.svg], { type: 'image/svg+xml' }));
          try {
            const image = new Image(); image.src = url; await image.decode();
            ctx.drawImage(image, 0, 0, base.width, base.height);
          } finally { URL.revokeObjectURL(url); }
        }
        previous = key;
      }
      if (native) await native.add(i * step, step);
      else if (vp8) await vp8.add(new EncodedPacket(await vp8Frame(canvas), 'key', i * step, step),
        i === 0 ? { decoderConfig: { codec: 'vp8', codedWidth: width, codedHeight: height } } : undefined);
      else {
        const rgba = ctx.getImageData(0, 0, width, height).data.buffer;
        await software!.request({ rgba }, [rgba]);
      }
      progress(Math.round(95 * (i + 1) / count));
    }
    signal.throwIfAborted();
    let data: ArrayBuffer;
    if (software) {
      const bytes = (await software.request({ finish: true }))!;
      data = Math.abs(1 / step - Math.round(1 / step)) > 1e-8 ? await retimeMp4(bytes, step, signal) : bytes;
    } else { await output.finalize(); data = output.target.buffer!; }
    progress(100);
    return new Blob([data], { type: 'video/' + format });
  } finally {
    software?.close(); stop(); signal.removeEventListener('abort', stop);
    if (output.state === 'started') await output.cancel();
    canvas.width = canvas.height = 1;
  }
}
