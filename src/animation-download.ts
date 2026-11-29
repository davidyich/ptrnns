import { animatedSvg } from './animated-svg.ts';
import type { PatternState } from './engine.ts';

export const MOTION_FORMATS = { svg: 'Анимированный SVG', mp4: 'MP4', webm: 'WebM', lottie: 'dotLottie (.lottie)', json: 'Lottie JSON' } as const;
export type MotionFormat = keyof typeof MOTION_FORMATS;

export async function exportAnimation(state: PatternState, format: MotionFormat, progress: (percent: number) => void, signal: AbortSignal): Promise<Blob> {
  signal.throwIfAborted();
  if (format === 'mp4' || format === 'webm') {
    const { exportVideo } = await import('./video-export.ts');
    return exportVideo(state, format, progress, signal);
  }
  const fallback = async () => format === 'svg' ? animatedSvg(state, progress, signal)
    : (await import('./lottie-export.ts')).exportLottie(state, format === 'lottie', progress, signal);
  let worker: Worker;
  try { worker = format === 'svg' ? new Worker(new URL('./animation-worker.ts', import.meta.url), { type: 'module' })
    : new Worker(new URL('./lottie-worker.ts', import.meta.url), { type: 'module' }); }
  catch { return fallback(); }
  try {
    return await new Promise<Blob>((resolve, reject) => {
      const abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      worker.onmessage = ({ data }) => {
        if (data.progress !== undefined) { progress(data.progress); return; }
        signal.removeEventListener('abort', abort);
        if (data.error) reject(new Error(data.error));
        else resolve(data.blob);
      };
      worker.onerror = event => {
        event.preventDefault();
        signal.removeEventListener('abort', abort);
        worker.terminate();
        resolve(fallback());
      };
      worker.postMessage(format === 'svg' ? state : { state, format });
    });
  } finally { worker.terminate(); }
}
