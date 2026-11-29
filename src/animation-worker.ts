import { animatedSvg } from './animated-svg.ts';
import type { PatternState } from './engine.ts';

self.onmessage = async ({ data }: MessageEvent<PatternState>) => {
  try {
    const blob = await animatedSvg(data, progress => self.postMessage({ progress }));
    self.postMessage({ blob });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Не удалось экспортировать анимацию.' });
  }
};
