/**
 * 本地浏览器人脸关键点检测桥接模块
 * 使用本地打包的 Apache-2.0 @mediapipe/tasks-vision (FaceLandmarker) + face_landmarker.task
 * 100% 本地 WASM 离线推理，零外部网络请求，零照片上传。
 * 若以 file:// 直接打开（浏览器 CORS 限制 WASM 加载）或未检测到人脸，诚实返回失败原因并由调用方提示手动拖线校准。
 */
(function (root) {
  'use strict';

  let landmarkerPromise = null;

  function canUseLocalWasm() {
    if (typeof window === 'undefined' || !window.location) return false;
    return window.location.protocol === 'http:' || window.location.protocol === 'https:';
  }

  async function initLandmarker() {
    if (!canUseLocalWasm()) {
      return { ok: false, reason: 'file-protocol' };
    }
    if (!landmarkerPromise) {
      landmarkerPromise = (async () => {
        const origErr = console.error;
        console.error = function (...args) {
          const first = typeof args[0] === 'string' ? args[0] : '';
          if (first.startsWith('INFO:')) {
            console.info.apply(console, args);
            return;
          }
          return origErr.apply(console, args);
        };
        try {
          const mod = await import('./vendor/mediapipe/vision_bundle.mjs');
          const vision = await mod.FilesetResolver.forVisionTasks('./vendor/mediapipe/wasm');
          const landmarker = await mod.FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: './vendor/mediapipe/face_landmarker.task',
              delegate: 'CPU',
            },
            runningMode: 'IMAGE',
            numFaces: 1,
            minFaceDetectionConfidence: 0.2,
            minFacePresenceConfidence: 0.2,
          });
          return { ok: true, landmarker };
        } catch (err) {
          return { ok: false, reason: 'init-error', detail: String(err && err.message || err) };
        } finally {
          console.error = origErr;
        }
      })();
    }
    return landmarkerPromise;
  }

  function extractFaceMetrics(lm, mapFn) {
    const forehead = mapFn(lm[10]);
    const chin = mapFn(lm[152]);
    const leftEyeOuter = mapFn(lm[33]);
    const leftEyeInner = mapFn(lm[133]);
    const rightEyeInner = mapFn(lm[362]);
    const rightEyeOuter = mapFn(lm[263]);
    const leftTemple = mapFn(lm[234]);
    const rightTemple = mapFn(lm[454]);

    const eyeY = (leftEyeOuter.y + leftEyeInner.y + rightEyeInner.y + rightEyeOuter.y) / 4;
    const faceCenterX = (leftTemple.x + rightTemple.x) / 2;
    const faceWidthNorm = Math.abs(rightTemple.x - leftTemple.x);
    const dx = rightEyeOuter.x - leftEyeOuter.x;
    const dy = rightEyeOuter.y - leftEyeOuter.y;
    const rollDeg = dx !== 0 ? (Math.atan2(dy, dx) * 180) / Math.PI : 0;

    return {
      ok: true,
      foreheadY: Math.max(0, Math.min(1, forehead.y)),
      chinY: Math.max(0, Math.min(1, chin.y)),
      eyeY: Math.max(0, Math.min(1, eyeY)),
      faceCenterX: Math.max(0, Math.min(1, faceCenterX)),
      faceWidthNorm: Math.max(0.05, Math.min(0.95, faceWidthNorm)),
      rollDeg,
    };
  }

  async function detectFace(imageSource) {
    const init = await initLandmarker();
    if (!init.ok) {
      return { ok: false, reason: init.reason, detail: init.detail || null };
    }
    const landmarker = init.landmarker;
    const w = imageSource.naturalWidth || imageSource.width || 0;
    const h = imageSource.naturalHeight || imageSource.height || 0;
    if (!w || !h) {
      return { ok: false, reason: 'invalid-image' };
    }

    try {
      let out = landmarker.detect(imageSource);
      if (out && out.faceLandmarks && out.faceLandmarks.length > 0) {
        return extractFaceMetrics(out.faceLandmarks[0], (p) => p);
      }

      // 半身照/远景照人脸占比较小时，自动裁取中上部 70%×60% 区域再检一次并映射回原图坐标
      const cw = Math.max(64, Math.round(w * 0.7));
      const ch = Math.max(64, Math.round(h * 0.6));
      const sx = Math.round((w - cw) / 2);
      const sy = 0;
      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = cw;
      cropCanvas.height = ch;
      cropCanvas.getContext('2d').drawImage(imageSource, sx, sy, cw, ch, 0, 0, cw, ch);

      out = landmarker.detect(cropCanvas);
      if (out && out.faceLandmarks && out.faceLandmarks.length > 0) {
        return extractFaceMetrics(out.faceLandmarks[0], (p) => ({
          x: (sx + p.x * cw) / w,
          y: (sy + p.y * ch) / h,
        }));
      }

      return { ok: false, reason: 'no-face' };
    } catch (err) {
      return { ok: false, reason: 'detect-error', detail: String(err && err.message || err) };
    }
  }

  root.IdPhotoFaceDetector = {
    canUseLocalWasm,
    initLandmarker,
    detectFace,
  };
})(typeof window !== 'undefined' ? window : globalThis);
