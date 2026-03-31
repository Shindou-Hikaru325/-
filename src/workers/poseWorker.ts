import { Buffer } from 'buffer';

// Polyfill atob and Buffer for tfjs in case Vite resolves the Node.js bundle in the worker
if (typeof globalThis !== 'undefined') {
  (globalThis as any).Buffer = Buffer;
}

if (typeof atob === 'undefined') {
  (globalThis as any).atob = function (input: string) {
    return Buffer.from(input, 'base64').toString('binary');
  };
}

import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-webgl';
import * as poseDetection from '@tensorflow-models/pose-detection';

let detector: poseDetection.PoseDetector | null = null;

self.onmessage = async (e: MessageEvent) => {
  const { type } = e.data;

  if (type === 'init') {
    try {
      await tf.setBackend('webgl');
      await tf.ready();
      detector = await poseDetection.createDetector(
        poseDetection.SupportedModels.MoveNet,
        { modelType: poseDetection.movenet.modelType.SINGLEPOSE_LIGHTNING }
      );
      self.postMessage({ type: 'ready' });
    } catch (err) {
      console.error("Worker init error:", err);
      self.postMessage({ type: 'error', error: String(err) });
    }
  } else if (type === 'predict') {
    if (!detector) return;
    const { imageBitmap } = e.data;
    try {
      const poses = await detector.estimatePoses(imageBitmap);
      self.postMessage({ type: 'poses', poses });
    } catch (err) {
      console.error("Worker predict error:", err);
    } finally {
      // Crucial: Free the memory of the transferred ImageBitmap
      if (imageBitmap && typeof imageBitmap.close === 'function') {
        imageBitmap.close();
      }
    }
  }
};
