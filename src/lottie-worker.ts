import { exportLottie } from './lottie-export.ts';
self.onmessage = async ({ data }) => {
  try { self.postMessage({ blob: await exportLottie(data.state, data.format === 'lottie', progress => self.postMessage({ progress })) }); }
  catch (error) { self.postMessage({ error: error instanceof Error ? error.message : String(error) }); }
};
