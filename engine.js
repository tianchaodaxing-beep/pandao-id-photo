/* 全球证件照工坊 · 核心图像处理与冲印排版引擎 (engine.js)
   特点：纯前端本地 Canvas 处理，零服务端上传，无外部重量级依赖；
   采用边缘连通泛洪抠图（保护衣物浅色/眼白不被误抠）＋边界羽化＋手动微调画笔＋4×6 寸冲印拼版
*/
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./specs.js'));
  } else {
    root.PhotoEngine = factory(root.PhotoSpecs);
  }
})(typeof self !== 'undefined' ? self : this, function (PhotoSpecs) {
  'use strict';

  function createEngineState() {
    return {
      rawImage: null,           // 原始 HTMLImageElement
      rawWidth: 0,
      rawHeight: 0,
      maskCanvas: null,         // 抠图遮罩 (与原图等大，alpha 0-255)
      maskCtx: null,
      hasMask: false,           // 是否已启用背景遮罩
      panX: 0,                  // 交互平移 X（目标像素坐标系）
      panY: 0,                  // 交互平移 Y（目标像素坐标系）
      scale: 1.0,               // 缩放比例
      rotateDeg: 0,             // 旋转角度 (-15 到 +15)
      selectedSpec: PhotoSpecs.SPECS.cn_passport,
      selectedBg: 'white',
      tolerance: 32,            // 抠图灵敏度 (10-80)
      featherRadius: 2,         // 边缘羽化半径 (0-6 px)
      guideVisible: true,       // 是否显示官方标定辅助线
      brushMode: 'off',         // 'off' | 'keep' | 'erase'
      brushSize: 24,            // 画笔半径 (目标像素)
      extraSeeds: []            // 额外背景种子点
    };
  }

  function loadImageFromFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('No file provided'));
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Failed to decode image'));
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  // 生成离线可试用的标准正面示例人像（带白衬衫领口，兼作抠图护前景核验样本）
  function createSamplePortraitCanvas() {
    const w = 800;
    const h = 1000;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    // 柔和室内墙面渐变背景
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#E4E8EF');
    bgGrad.addColorStop(1, '#D4DCE6');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    // 深色西装外套与肩部
    ctx.fillStyle = '#1E293B';
    ctx.beginPath();
    ctx.moveTo(w * 0.08, h);
    ctx.quadraticCurveTo(w * 0.16, h * 0.72, w * 0.37, h * 0.66);
    ctx.lineTo(w * 0.63, h * 0.66);
    ctx.quadraticCurveTo(w * 0.84, h * 0.72, w * 0.92, h);
    ctx.closePath();
    ctx.fill();

    // 白色衬衫领口（由深色西装驳领自然包边，测试边缘连通与梯度屏障护白领能力）
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(w * 0.425, h * 0.66);
    ctx.lineTo(w * 0.50, h * 0.84);
    ctx.lineTo(w * 0.575, h * 0.66);
    ctx.closePath();
    ctx.fill();

    // 领带
    ctx.fillStyle = '#1E40AF';
    ctx.beginPath();
    ctx.moveTo(w * 0.47, h * 0.70);
    ctx.lineTo(w * 0.53, h * 0.70);
    ctx.lineTo(w * 0.515, h * 0.88);
    ctx.lineTo(w * 0.50, h * 0.93);
    ctx.lineTo(w * 0.485, h * 0.88);
    ctx.closePath();
    ctx.fill();

    // 颈部
    ctx.fillStyle = '#ECC0A1';
    ctx.beginPath();
    ctx.roundRect(w * 0.425, h * 0.53, w * 0.15, h * 0.16, 18);
    ctx.fill();

    // 后层头发
    ctx.fillStyle = '#231F20';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.36, w * 0.215, h * 0.225, 0, 0, Math.PI * 2);
    ctx.fill();

    // 双耳
    ctx.fillStyle = '#EDBF9E';
    ctx.beginPath();
    ctx.ellipse(w * 0.305, h * 0.415, 20, 34, -0.06, 0, Math.PI * 2);
    ctx.ellipse(w * 0.695, h * 0.415, 20, 34, 0.06, 0, Math.PI * 2);
    ctx.fill();

    // 脸部轮廓（头顶约 14% 处，下巴约 61% 处）
    const faceGrad = ctx.createRadialGradient(w * 0.48, h * 0.36, 30, w * 0.5, h * 0.40, 230);
    faceGrad.addColorStop(0, '#FBE0CB');
    faceGrad.addColorStop(1, '#EFC2A3');
    ctx.fillStyle = faceGrad;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.405, w * 0.19, h * 0.205, 0, 0, Math.PI * 2);
    ctx.fill();

    // 前额发型
    ctx.fillStyle = '#231F20';
    ctx.beginPath();
    ctx.moveTo(w * 0.305, h * 0.365);
    ctx.bezierCurveTo(w * 0.30, h * 0.155, w * 0.70, h * 0.155, w * 0.695, h * 0.365);
    ctx.bezierCurveTo(w * 0.64, h * 0.285, w * 0.56, h * 0.27, w * 0.49, h * 0.275);
    ctx.bezierCurveTo(w * 0.41, h * 0.28, w * 0.34, h * 0.305, w * 0.305, h * 0.365);
    ctx.closePath();
    ctx.fill();

    // 眉毛
    ctx.strokeStyle = '#2B2422';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.38, h * 0.375);
    ctx.quadraticCurveTo(w * 0.425, h * 0.362, w * 0.468, h * 0.376);
    ctx.moveTo(w * 0.532, h * 0.376);
    ctx.quadraticCurveTo(w * 0.575, h * 0.362, w * 0.62, h * 0.375);
    ctx.stroke();

    // 双眼（含眼白，验证眼白不被误抠）
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.ellipse(w * 0.425, h * 0.412, 22, 11, 0, 0, Math.PI * 2);
    ctx.ellipse(w * 0.575, h * 0.412, 22, 11, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#221C1A';
    ctx.beginPath();
    ctx.arc(w * 0.425, h * 0.412, 8.5, 0, Math.PI * 2);
    ctx.arc(w * 0.575, h * 0.412, 8.5, 0, Math.PI * 2);
    ctx.fill();

    // 鼻子
    ctx.strokeStyle = '#D39E7C';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(w * 0.50, h * 0.415);
    ctx.lineTo(w * 0.492, h * 0.475);
    ctx.quadraticCurveTo(w * 0.50, h * 0.486, w * 0.514, h * 0.477);
    ctx.stroke();

    // 嘴唇（自然闭合）
    ctx.strokeStyle = '#BE6B63';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(w * 0.445, h * 0.53);
    ctx.quadraticCurveTo(w * 0.50, h * 0.545, w * 0.555, h * 0.53);
    ctx.stroke();

    ctx.restore();
    return canvas;
  }

  // 感知亮度＋色度距离（YCbCr 加权：高灵敏区分暖色肤色与冷/中性墙面，同时宽容墙面自然明暗渐变）
  function colorDist(r1, g1, b1, r2, g2, b2) {
    const dr = r1 - r2;
    const dg = g1 - g2;
    const db = b1 - b2;
    const dY = 0.299 * dr + 0.587 * dg + 0.114 * db;
    const dCr = dr - dY;
    const dCb = db - dY;
    return Math.sqrt(0.65 * dY * dY + 2.6 * (dCr * dCr + dCb * dCb));
  }

  // 纯数据层：边缘连通泛洪抠图 + 软边界羽化（可直接用于 Node 单元测试）
  function computeSmartCutoutAlpha(rgbaData, w, h, tolerance = 32, featherRadius = 2, extraSeeds = []) {
    const total = w * h;
    const seeds = [];

    // 1. 沿顶边与左右上半边缘采样背景代表色（避开底部衣肩区）
    const topStep = Math.max(4, Math.floor(w / 10));
    for (let x = 2; x < w - 2; x += topStep) {
      const idx = (2 * w + x) * 4;
      seeds.push([rgbaData[idx], rgbaData[idx + 1], rgbaData[idx + 2]]);
    }
    const sideMaxY = Math.max(4, Math.floor(h * 0.72));
    const sideStep = Math.max(4, Math.floor(sideMaxY / 6));
    for (let y = sideStep; y < sideMaxY; y += sideStep) {
      const idxL = (y * w + 2) * 4;
      const idxR = (y * w + (w - 3)) * 4;
      seeds.push([rgbaData[idxL], rgbaData[idxL + 1], rgbaData[idxL + 2]]);
      seeds.push([rgbaData[idxR], rgbaData[idxR + 1], rgbaData[idxR + 2]]);
    }
    for (const pt of (extraSeeds || [])) {
      const sx = Math.min(w - 1, Math.max(0, Math.round(pt.x)));
      const sy = Math.min(h - 1, Math.max(0, Math.round(pt.y)));
      const idx = (sy * w + sx) * 4;
      seeds.push([rgbaData[idx], rgbaData[idx + 1], rgbaData[idx + 2]]);
    }

    // 计算背景色中位数均值（剔除离群暗角/发梢点）
    const rs = seeds.map(s => s[0]).sort((a, b) => a - b);
    const gs = seeds.map(s => s[1]).sort((a, b) => a - b);
    const bs = seeds.map(s => s[2]).sort((a, b) => a - b);
    const mid = Math.floor(seeds.length / 2);
    const bgR = rs[mid] ?? 240;
    const bgG = gs[mid] ?? 240;
    const bgB = bs[mid] ?? 240;

    // 只保留靠近背景中位色的有效边界样本，形成适应光照渐变的种子池
    const tol = Math.max(6, Number(tolerance) || 32);
    const seedClusterTol = Math.max(24, tol * 1.1);
    const palette = [[bgR, bgG, bgB]];
    for (const s of seeds) {
      if (colorDist(s[0], s[1], s[2], bgR, bgG, bgB) <= seedClusterTol) {
        let tooClose = false;
        for (const p of palette) {
          if (colorDist(s[0], s[1], s[2], p[0], p[1], p[2]) < 8) {
            tooClose = true;
            break;
          }
        }
        if (!tooClose && palette.length < 12) palette.push(s);
      }
    }

    function minPaletteDist(r, g, b) {
      let best = 999;
      for (let i = 0; i < palette.length; i++) {
        const p = palette[i];
        const d = colorDist(r, g, b, p[0], p[1], p[2]);
        if (d < best) best = d;
      }
      return best;
    }

    // 2. 四邻域边界连通 BFS 泛洪：仅清除与图像外缘连通的背景区，严密保护内部浅色衣领/眼白
    const bgMask = new Uint8Array(total); // 1 = 背景, 0 = 前景
    const queue = new Int32Array(total);
    let qHead = 0;
    let qTail = 0;

    const strictTol = tol * 0.52;
    const hardTol = tol * 1.05;
    const gradTol = tol * 1.38;
    const hardStepCap = Math.max(11, tol * 0.45);
    const gradStepCap = Math.max(9, tol * 0.34);

    function trySeed(x, y) {
      const p = y * w + x;
      if (bgMask[p]) return;
      const o = p * 4;
      if (minPaletteDist(rgbaData[o], rgbaData[o + 1], rgbaData[o + 2]) <= hardTol) {
        bgMask[p] = 1;
        queue[qTail++] = p;
      }
    }

    // 顶边全部 + 左右边缘（含下角外侧 8% 区域）
    for (let x = 0; x < w; x++) trySeed(x, 0);
    for (let y = 1; y < h; y++) {
      trySeed(0, y);
      trySeed(w - 1, y);
    }
    const cornerSpan = Math.max(2, Math.floor(w * 0.08));
    for (let x = 1; x < cornerSpan; x++) trySeed(x, h - 1);
    for (let x = w - cornerSpan; x < w - 1; x++) trySeed(x, h - 1);

    // 用户额外点击的背景点
    for (const pt of (extraSeeds || [])) {
      const sx = Math.min(w - 1, Math.max(0, Math.round(pt.x)));
      const sy = Math.min(h - 1, Math.max(0, Math.round(pt.y)));
      const p = sy * w + sx;
      if (!bgMask[p]) {
        bgMask[p] = 1;
        queue[qTail++] = p;
      }
    }

    while (qHead < qTail) {
      const cur = queue[qHead++];
      const cx = cur % w;
      const cy = (cur - cx) / w;
      const co = cur * 4;
      const cr = rgbaData[co];
      const cg = rgbaData[co + 1];
      const cb = rgbaData[co + 2];

      // 检查上下左右四邻域（结合局部梯度屏障，防止穿入与墙面相邻的纯白衣领/浅色衬衫）
      const neighbors = [
        cx > 0 ? cur - 1 : -1,
        cx + 1 < w ? cur + 1 : -1,
        cy > 0 ? cur - w : -1,
        cy + 1 < h ? cur + w : -1
      ];
      for (let k = 0; k < 4; k++) {
        const np = neighbors[k];
        if (np < 0 || bgMask[np]) continue;
        const no = np * 4;
        const nr = rgbaData[no];
        const ng = rgbaData[no + 1];
        const nb = rgbaData[no + 2];
        const pDist = minPaletteDist(nr, ng, nb);
        if (pDist <= strictTol) {
          bgMask[np] = 1;
          queue[qTail++] = np;
        } else if (pDist <= hardTol) {
          const stepDist = colorDist(cr, cg, cb, nr, ng, nb);
          if (stepDist <= hardStepCap) {
            bgMask[np] = 1;
            queue[qTail++] = np;
          }
        } else if (pDist <= gradTol) {
          const stepDist = colorDist(cr, cg, cb, nr, ng, nb);
          if (stepDist <= gradStepCap) {
            bgMask[np] = 1;
            queue[qTail++] = np;
          }
        }
      }
    }

    // 3. 构造初始 Alpha 并对紧贴背景的 1-2px 抗锯齿边缘做色彩软融合
    const alpha = new Uint8Array(total);
    const isBoundary = new Uint8Array(total);
    const softLow = hardTol * 0.85;
    const softHigh = hardTol * 1.65;
    const softDenom = Math.max(1, softHigh - softLow);

    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const p = rowOff + x;
        if (bgMask[p]) {
          alpha[p] = 0;
          continue;
        }
        const touchesBg =
          (x > 0 && bgMask[p - 1]) ||
          (x + 1 < w && bgMask[p + 1]) ||
          (y > 0 && bgMask[p - w]) ||
          (y + 1 < h && bgMask[p + w]);
        if (touchesBg) {
          isBoundary[p] = 1;
          const o = p * 4;
          const d = minPaletteDist(rgbaData[o], rgbaData[o + 1], rgbaData[o + 2]);
          if (d < softHigh) {
            alpha[p] = Math.min(255, Math.max(0, Math.round(((d - softLow) / softDenom) * 255)));
          } else {
            alpha[p] = 255;
          }
        } else {
          alpha[p] = 255;
        }
      }
    }

    // 4. 仅在前景/背景交界带执行可分离平滑羽化（保持内部人像 100% 不透明、外部背景 100% 透明）
    const rad = Math.min(6, Math.max(0, Math.round(Number(featherRadius) || 0)));
    if (rad > 0) {
      // 扩张交界带掩码
      const band = new Uint8Array(total);
      for (let y = 0; y < h; y++) {
        const rowOff = y * w;
        for (let x = 0; x < w; x++) {
          const p = rowOff + x;
          if (!isBoundary[p]) continue;
          const y0 = Math.max(0, y - rad);
          const y1 = Math.min(h - 1, y + rad);
          const x0 = Math.max(0, x - rad);
          const x1 = Math.min(w - 1, x + rad);
          for (let yy = y0; yy <= y1; yy++) {
            const ro = yy * w;
            for (let xx = x0; xx <= x1; xx++) {
              band[ro + xx] = 1;
            }
          }
        }
      }

      const tmp = new Uint8Array(alpha);
      for (let y = 0; y < h; y++) {
        const rowOff = y * w;
        for (let x = 0; x < w; x++) {
          const p = rowOff + x;
          if (!band[p]) continue;
          let sum = 0;
          let cnt = 0;
          const x0 = Math.max(0, x - rad);
          const x1 = Math.min(w - 1, x + rad);
          for (let xx = x0; xx <= x1; xx++) {
            sum += alpha[rowOff + xx];
            cnt++;
          }
          tmp[p] = Math.round(sum / cnt);
        }
      }
      for (let y = 0; y < h; y++) {
        const rowOff = y * w;
        for (let x = 0; x < w; x++) {
          const p = rowOff + x;
          if (!band[p]) continue;
          let sum = 0;
          let cnt = 0;
          const y0 = Math.max(0, y - rad);
          const y1 = Math.min(h - 1, y + rad);
          for (let yy = y0; yy <= y1; yy++) {
            sum += tmp[yy * w + x];
            cnt++;
          }
          alpha[p] = Math.round(sum / cnt);
        }
      }
    }

    return alpha;
  }

  // 智能背景抠图遮罩计算（Canvas 封装）
  function computeSmartCutoutMask(imgCanvas, tolerance = 32, featherRadius = 2, extraSeeds = []) {
    const w = imgCanvas.width;
    const h = imgCanvas.height;
    const ctx = imgCanvas.getContext('2d', { willReadFrequently: true });
    const imgData = ctx.getImageData(0, 0, w, h);
    const alpha = computeSmartCutoutAlpha(imgData.data, w, h, tolerance, featherRadius, extraSeeds);

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = w;
    maskCanvas.height = h;
    const maskCtx = maskCanvas.getContext('2d');
    const maskImgData = maskCtx.createImageData(w, h);
    const maskData = maskImgData.data;

    for (let i = 0, o = 0; i < alpha.length; i++, o += 4) {
      const a = alpha[i];
      if (a > 0) {
        maskData[o] = 255;
        maskData[o + 1] = 255;
        maskData[o + 2] = 255;
        maskData[o + 3] = a;
      }
    }
    maskCtx.putImageData(maskImgData, 0, 0);
    return maskCanvas;
  }

  // 在原图遮罩上手动画笔涂抹（保留人像 / 擦除背景）
  function paintMaskBrush(maskCanvas, rawX, rawY, radius, mode) {
    if (!maskCanvas) return;
    const ctx = maskCanvas.getContext('2d');
    const r = Math.max(2, radius);
    ctx.save();
    ctx.globalCompositeOperation = mode === 'erase' ? 'destination-out' : 'source-over';
    const grad = ctx.createRadialGradient(rawX, rawY, r * 0.45, rawX, rawY, r);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(rawX, rawY, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 渲染单张证件照到目标规格尺寸
  function renderSinglePhoto(state, spec, bgKey) {
    if (!state.rawImage) return null;
    const targetW = spec.widthPx;
    const targetH = spec.heightPx;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = targetW;
    outCanvas.height = targetH;
    const ctx = outCanvas.getContext('2d');

    const bgColorObj = PhotoSpecs.BG_COLORS[bgKey] || PhotoSpecs.BG_COLORS.white;
    if (bgColorObj.hex !== 'transparent') {
      ctx.fillStyle = bgColorObj.hex;
      ctx.fillRect(0, 0, targetW, targetH);
    }

    ctx.save();
    ctx.translate(targetW / 2 + state.panX, targetH / 2 + state.panY);
    if (state.rotateDeg) {
      ctx.rotate((state.rotateDeg * Math.PI) / 180);
    }
    const drawW = state.rawWidth * state.scale;
    const drawH = state.rawHeight * state.scale;

    if (state.hasMask && state.maskCanvas) {
      const compCanvas = document.createElement('canvas');
      compCanvas.width = state.rawWidth;
      compCanvas.height = state.rawHeight;
      const compCtx = compCanvas.getContext('2d');
      compCtx.drawImage(state.rawImage, 0, 0);
      compCtx.globalCompositeOperation = 'destination-in';
      compCtx.drawImage(state.maskCanvas, 0, 0);
      ctx.drawImage(compCanvas, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
      ctx.drawImage(state.rawImage, -drawW / 2, -drawH / 2, drawW, drawH);
    }
    ctx.restore();

    return outCanvas;
  }

  // 辅助文字标签（带半透明浅底，任何底色与 RTL 语种清晰可读）
  function drawGuideLabel(ctx, text, x, y, color, targetW, isRtl) {
    ctx.save();
    ctx.direction = isRtl ? 'rtl' : 'ltr';
    ctx.textAlign = isRtl ? 'right' : 'left';
    ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif';
    const padX = 5;
    const tw = ctx.measureText(text).width;
    const boxW = tw + padX * 2;
    const boxH = 16;
    const boxX = isRtl ? Math.max(4, targetW - x - boxW) : x;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.fillRect(boxX, y - 12, boxW, boxH);
    ctx.fillStyle = color;
    ctx.fillText(text, isRtl ? (boxX + boxW - padX) : (boxX + padX), y);
    ctx.restore();
  }

  // 根据各国官方规格计算生物特征辅助线像素位置（纯函数，可供单测逐国核对）
  function computeBiometricGuides(spec, targetH) {
    const topMarginMm = (typeof spec.headTopMarginMm === 'number')
      ? spec.headTopMarginMm
      : (spec.heightMm - spec.headHeightMaxMm) * 0.35;
    const headTopY = (topMarginMm / spec.heightMm) * targetH;
    const chinMinY = headTopY + (spec.headHeightMinMm / spec.heightMm) * targetH;
    const chinMaxY = headTopY + (spec.headHeightMaxMm / spec.heightMm) * targetH;
    const hasEyeRule = typeof spec.eyeHeightMinMm === 'number' && typeof spec.eyeHeightMaxMm === 'number';
    const eyeTopY = hasEyeRule ? (1 - spec.eyeHeightMaxMm / spec.heightMm) * targetH : null;
    const eyeBottomY = hasEyeRule ? (1 - spec.eyeHeightMinMm / spec.heightMm) * targetH : null;
    const eyeMidY = hasEyeRule ? (eyeTopY + eyeBottomY) / 2 : null;
    return {
      topMarginMm,
      headTopY,
      chinMinY,
      chinMaxY,
      hasEyeRule,
      eyeTopY,
      eyeBottomY,
      eyeMidY,
    };
  }

  // 从抠图 alpha 遮罩向上扫描头顶（含头发）归一化 Y 坐标；若杂背景残留则诚实回退解剖学估算
  function estimateCrownYFromAlpha(alphaMask, imgW, imgH, faceMetrics) {
    const { foreheadY, chinY, faceCenterX, faceWidthNorm } = faceMetrics;
    const faceSpan = Math.max(0.04, chinY - foreheadY);
    const fallbackY = Math.max(0, foreheadY - 0.22 * faceSpan);
    if (!alphaMask || alphaMask.length < imgW * imgH || imgW <= 0 || imgH <= 0) {
      return { headTopY: fallbackY, crownSource: 'estimated' };
    }

    const halfW = Math.max(2, Math.round((faceWidthNorm || 0.25) * 0.24 * imgW));
    const cx = Math.round((faceCenterX ?? 0.5) * imgW);
    const x0 = Math.max(0, cx - halfW);
    const x1 = Math.min(imgW - 1, cx + halfW);
    const colW = x1 - x0 + 1;

    const rowFgRatio = (y) => {
      let fg = 0;
      const base = y * imgW;
      for (let x = x0; x <= x1; x++) {
        if (alphaMask[base + x] > 128) fg++;
      }
      return fg / colW;
    };

    // 检查头顶上方边缘是否确实被抠干净；若顶边仍大量不透明，说明杂背景未抠开
    const topCheckRows = Math.max(2, Math.floor(imgH * 0.02));
    let topFgSum = 0;
    for (let y = 0; y < topCheckRows; y++) topFgSum += rowFgRatio(y);
    if (topFgSum / topCheckRows >= 0.35) {
      return { headTopY: fallbackY, crownSource: 'estimated' };
    }

    const startY = Math.min(imgH - 1, Math.max(0, Math.round(foreheadY * imgH)));
    const minSearchY = Math.max(0, Math.round((foreheadY - 0.85 * faceSpan) * imgH));
    let bgStreak = 0;
    let foundTopPx = -1;

    for (let y = startY; y >= minSearchY; y--) {
      const ratio = rowFgRatio(y);
      if (ratio < 0.12) {
        bgStreak++;
        if (bgStreak >= 3) {
          foundTopPx = y + 3;
          break;
        }
      } else {
        bgStreak = 0;
      }
    }

    if (foundTopPx < 0) {
      return { headTopY: fallbackY, crownSource: 'estimated' };
    }

    const minAllowedY = Math.max(0, foreheadY - 0.85 * faceSpan);
    const maxAllowedY = Math.max(0, foreheadY - 0.08 * faceSpan);
    const headTopY = Math.max(minAllowedY, Math.min(maxAllowedY, foundTopPx / imgH));
    return { headTopY, crownSource: 'mask' };
  }

  // 在不抠图（如美/英护照保持原图素墙）的情况下，仅凭顶部素墙颜色对比定位头发最高点
  function estimateCrownYFromImageData(rgbaData, imgW, imgH, faceMetrics) {
    const { foreheadY, chinY, faceCenterX, faceWidthNorm } = faceMetrics;
    const faceSpan = Math.max(0.04, chinY - foreheadY);
    const fallbackY = Math.max(0, foreheadY - 0.22 * faceSpan);
    if (!rgbaData || rgbaData.length < imgW * imgH * 4 || imgW <= 0 || imgH <= 0) {
      return { headTopY: fallbackY, crownSource: 'estimated' };
    }

    const topRows = Math.max(4, Math.floor(imgH * 0.025));
    const sx0 = Math.floor(imgW * 0.1);
    const sx1 = Math.ceil(imgW * 0.9);
    let rSum = 0, gSum = 0, bSum = 0, cnt = 0;
    for (let y = 0; y < topRows; y++) {
      for (let x = sx0; x < sx1; x += 2) {
        const idx = (y * imgW + x) * 4;
        rSum += rgbaData[idx];
        gSum += rgbaData[idx + 1];
        bSum += rgbaData[idx + 2];
        cnt++;
      }
    }
    if (cnt === 0) return { headTopY: fallbackY, crownSource: 'estimated' };
    const bgR = rSum / cnt, bgG = gSum / cnt, bgB = bSum / cnt;

    let spreadSum = 0;
    for (let y = 0; y < topRows; y++) {
      for (let x = sx0; x < sx1; x += 2) {
        const idx = (y * imgW + x) * 4;
        const dr = rgbaData[idx] - bgR;
        const dg = rgbaData[idx + 1] - bgG;
        const db = rgbaData[idx + 2] - bgB;
        spreadSum += Math.sqrt(dr * dr + dg * dg + db * db);
      }
    }
    // 若顶部边缘色彩波动大（杂背景），诚实回退估算，不硬猜
    if (spreadSum / cnt >= 22) {
      return { headTopY: fallbackY, crownSource: 'estimated' };
    }

    const halfW = Math.max(2, Math.round((faceWidthNorm || 0.25) * 0.24 * imgW));
    const cx = Math.round((faceCenterX ?? 0.5) * imgW);
    const x0 = Math.max(0, cx - halfW);
    const x1 = Math.min(imgW - 1, cx + halfW);
    const colW = x1 - x0 + 1;

    const rowFgRatio = (y) => {
      let fg = 0;
      for (let x = x0; x <= x1; x++) {
        const idx = (y * imgW + x) * 4;
        const dr = rgbaData[idx] - bgR;
        const dg = rgbaData[idx + 1] - bgG;
        const db = rgbaData[idx + 2] - bgB;
        if (Math.sqrt(dr * dr + dg * dg + db * db) > 28) fg++;
      }
      return fg / colW;
    };

    let topFgSum = 0;
    for (let y = 0; y < Math.max(2, Math.floor(imgH * 0.015)); y++) topFgSum += rowFgRatio(y);
    if (topFgSum / Math.max(2, Math.floor(imgH * 0.015)) >= 0.35) {
      return { headTopY: fallbackY, crownSource: 'estimated' };
    }

    const startY = Math.min(imgH - 1, Math.max(0, Math.round(foreheadY * imgH)));
    const minSearchY = Math.max(0, Math.round((foreheadY - 0.85 * faceSpan) * imgH));
    let bgStreak = 0;
    let foundTopPx = -1;
    for (let y = startY; y >= minSearchY; y--) {
      if (rowFgRatio(y) < 0.12) {
        bgStreak++;
        if (bgStreak >= 3) {
          foundTopPx = y + 3;
          break;
        }
      } else {
        bgStreak = 0;
      }
    }

    if (foundTopPx < 0) return { headTopY: fallbackY, crownSource: 'estimated' };
    const minAllowedY = Math.max(0, foreheadY - 0.85 * faceSpan);
    const maxAllowedY = Math.max(0, foreheadY - 0.08 * faceSpan);
    const headTopY = Math.max(minAllowedY, Math.min(maxAllowedY, foundTopPx / imgH));
    return { headTopY, crownSource: 'wall-scan' };
  }

  // 在当前画布变换参数下，实时测量头顶到下巴的实际毫米数及达标状态（纯函数）
  function measureHeadOnCanvas(params) {
    const { imgH, spec, scale, panY, headTopY, chinY, eyeY = null } = params;
    const pxPerMm = spec.heightPx / spec.heightMm;
    const canvasHeadTopY = spec.heightPx / 2 + panY + (headTopY - 0.5) * imgH * scale;
    const canvasChinY = spec.heightPx / 2 + panY + (chinY - 0.5) * imgH * scale;
    const measuredHeadMm = (canvasChinY - canvasHeadTopY) / pxPerMm;
    const inSpec = measuredHeadMm >= spec.headHeightMinMm - 0.05 && measuredHeadMm <= spec.headHeightMaxMm + 0.05;
    const topMarginMm = canvasHeadTopY / pxPerMm;

    let canvasEyeY = null;
    let eyeFromBottomMm = null;
    let eyeInSpec = null;
    if (typeof eyeY === 'number') {
      canvasEyeY = spec.heightPx / 2 + panY + (eyeY - 0.5) * imgH * scale;
      eyeFromBottomMm = (spec.heightPx - canvasEyeY) / pxPerMm;
      if (typeof spec.eyeHeightMinMm === 'number' && typeof spec.eyeHeightMaxMm === 'number') {
        eyeInSpec = eyeFromBottomMm >= spec.eyeHeightMinMm - 0.05 && eyeFromBottomMm <= spec.eyeHeightMaxMm + 0.05;
      }
    }

    return {
      canvasHeadTopY,
      canvasChinY,
      measuredHeadMm: +measuredHeadMm.toFixed(2),
      topMarginMm: +topMarginMm.toFixed(2),
      inSpec,
      canvasEyeY,
      eyeFromBottomMm: eyeFromBottomMm !== null ? +eyeFromBottomMm.toFixed(2) : null,
      eyeInSpec,
    };
  }

  // 根据定位到的头顶（含头发）、下巴与人脸水平中心，精确计算缩放比例与平移量（纯函数）
  function computeHeadAlignment(params) {
    const { imgW, imgH, spec, headTopY, chinY, faceCenterX = 0.5, eyeY = null } = params;
    if (!imgW || !imgH || !spec || typeof headTopY !== 'number' || typeof chinY !== 'number') {
      return { ok: false, reason: 'invalid-params' };
    }
    const headSpanNorm = chinY - headTopY;
    if (headSpanNorm <= 0.03 || headTopY < 0 || chinY > 1) {
      return { ok: false, reason: 'invalid-head-span' };
    }

    const guides = computeBiometricGuides(spec, spec.heightPx);
    const pxPerMm = spec.heightPx / spec.heightMm;
    const targetHeadMm = (spec.headHeightMinMm + spec.headHeightMaxMm) / 2;
    const srcHeadPx = headSpanNorm * imgH;
    const rawScale = (targetHeadMm * pxPerMm) / srcHeadPx;
    const scale = Math.max(0.05, Math.min(8.0, rawScale));

    let targetTopY = guides.headTopY;
    // 美国护照等带双眼距底边要求的规格，若按默认头顶留白后眼高越界，则微调垂直位置让眼高同步落入标准带
    if (guides.hasEyeRule && typeof eyeY === 'number' && eyeY > headTopY && eyeY < chinY) {
      const projectedEyeY = targetTopY + (eyeY - headTopY) * imgH * scale;
      const eyeFromBottomMm = (spec.heightPx - projectedEyeY) / pxPerMm;
      if (eyeFromBottomMm < spec.eyeHeightMinMm || eyeFromBottomMm > spec.eyeHeightMaxMm) {
        const shiftedTopY = guides.eyeMidY - (eyeY - headTopY) * imgH * scale;
        targetTopY = Math.max(spec.heightPx * 0.04, Math.min(spec.heightPx * 0.25, shiftedTopY));
      }
    }

    const panX = (0.5 - faceCenterX) * imgW * scale;
    const panY = targetTopY - spec.heightPx / 2 - (headTopY - 0.5) * imgH * scale;
    const measured = measureHeadOnCanvas({ imgW, imgH, spec, scale, panX, panY, headTopY, chinY, eyeY });

    return {
      ok: true,
      scale,
      panX,
      panY,
      targetHeadMm: +targetHeadMm.toFixed(2),
      ...measured,
    };
  }

  // 绘制官方标定参考线 (Overlay Guides，全面国际化，按各国真实规格绘制)
  function drawBiometricGuides(ctx, targetW, targetH, spec, i18n = null, lang = 'zh', calibrationOverlay = null) {
    ctx.save();
    ctx.lineWidth = 1.5;

    // 垂直中心对称线
    ctx.strokeStyle = 'rgba(75, 85, 99, 0.45)';
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(targetW / 2, 0);
    ctx.lineTo(targetW / 2, targetH);
    ctx.stroke();

    const guides = computeBiometricGuides(spec, targetH);
    const { headTopY, chinMinY, chinMaxY, hasEyeRule, eyeTopY, eyeBottomY, eyeMidY } = guides;

    // 1. 合法下巴区间淡色提示带（min~max 毫米）
    ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
    ctx.fillRect(0, chinMinY, targetW, Math.max(2, chinMaxY - chinMinY));

    // 头顶标准线
    ctx.strokeStyle = '#DC2626';
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.moveTo(0, headTopY);
    ctx.lineTo(targetW, headTopY);
    ctx.stroke();

    // 下巴上限与下限线
    ctx.strokeStyle = '#D97706';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, chinMinY);
    ctx.lineTo(targetW, chinMinY);
    ctx.moveTo(0, chinMaxY);
    ctx.lineTo(targetW, chinMaxY);
    ctx.stroke();

    // 2. 仅在有明确官方双眼距底边规格时绘制双眼区（如美国护照 28.5-35mm），不再硬编码 0.43
    if (hasEyeRule) {
      ctx.fillStyle = 'rgba(5, 150, 105, 0.10)';
      ctx.fillRect(0, eyeTopY, targetW, Math.max(2, eyeBottomY - eyeTopY));
      ctx.strokeStyle = '#059669';
      ctx.setLineDash([8, 4]);
      ctx.beginPath();
      ctx.moveTo(0, eyeMidY);
      ctx.lineTo(targetW, eyeMidY);
      ctx.stroke();
    }

    // 国际化辅助标注
    ctx.setLineDash([]);
    const isRtl = Boolean(i18n && i18n.L && i18n.L[lang] && i18n.L[lang]._dir === 'rtl');
    const tHead = i18n ? i18n.t(lang, 'guideHeadTop') : 'Top';
    const tEyes = i18n ? i18n.t(lang, 'guideEyes') : 'Eyes';
    const tChin = i18n ? i18n.t(lang, 'guideChin') : 'Chin';
    drawGuideLabel(ctx, tHead, 6, Math.max(15, headTopY - 4), '#B91C1C', targetW, isRtl);
    if (hasEyeRule) {
      drawGuideLabel(ctx, tEyes, 6, Math.max(32, eyeMidY - 4), '#047857', targetW, isRtl);
    }
    drawGuideLabel(ctx, tChin, 6, Math.min(targetH - 6, chinMaxY + 14), '#B45309', targetW, isRtl);

    // 3. 若处于手动拖线校准模式，在画面上绘制可拖动的实测头顶/下巴校准手柄
    if (calibrationOverlay && calibrationOverlay.active) {
      const drawHandle = (yPos, color, label) => {
        const y = Math.max(4, Math.min(targetH - 4, yPos));
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(targetW, y);
        ctx.stroke();

        // 右侧（RTL 时左侧）圆角拖动手柄
        const pillW = 74, pillH = 20;
        const px = isRtl ? 8 : targetW - pillW - 8;
        const py = Math.max(2, Math.min(targetH - pillH - 2, y - pillH / 2));
        ctx.fillStyle = color;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(px, py, pillW, pillH, 10);
        else ctx.rect(px, py, pillW, pillH);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 11px -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, px + pillW / 2, py + pillH / 2 + 0.5);
        ctx.restore();
      };
      drawHandle(calibrationOverlay.canvasHeadTopY, '#EF4444', calibrationOverlay.topLabel || '↕ 头顶');
      drawHandle(calibrationOverlay.canvasChinY, '#EA580C', calibrationOverlay.chinLabel || '↕ 下巴');
    }

    ctx.restore();
  }

  // 4×6 寸冲印排版页脚所需的最小底部留白（裁切线 4+18=22px + 间距 10px + 14px 字高 + 底部 14px 安全边距 = 60px）
  const FOOTER_MIN_BOTTOM_MARGIN = 60;

  // 计算 4×6 寸冲印排版几何信息（可供单测校验）
  function computePrintSheetLayout(spec) {
    const sheetW = PhotoSpecs.PRINT_4X6.widthPx;   // 1800 px
    const sheetH = PhotoSpecs.PRINT_4X6.heightPx;  // 1200 px
    const cols = spec.printCols || 4;
    const rows = spec.printRows || 2;
    const count = cols * rows;
    const totalPhotosW = cols * spec.widthPx;
    const totalPhotosH = rows * spec.heightPx;
    const startX = Math.round((sheetW - totalPhotosW) / 2);
    const startY = Math.round((sheetH - totalPhotosH) / 2);
    const bottomMargin = sheetH - (startY + totalPhotosH);
    return {
      sheetW, sheetH, cols, rows, count,
      photoW: spec.widthPx, photoH: spec.heightPx,
      totalPhotosW, totalPhotosH, startX, startY,
      bottomMargin,
      canDrawFooter: bottomMargin >= FOOTER_MIN_BOTTOM_MARGIN
    };
  }

  // 渲染 4×6 寸标准相纸冲印拼版 (1800 × 1200 px @ 300 DPI)
  function renderPrintSheet(spec, singleCanvas, titleText = '') {
    const layout = computePrintSheetLayout(spec);
    const { sheetW, sheetH, cols, rows, count, photoW, photoH, totalPhotosW, totalPhotosH, startX, startY, canDrawFooter } = layout;

    const sheet = document.createElement('canvas');
    sheet.width = sheetW;
    sheet.height = sheetH;
    const ctx = sheet.getContext('2d');

    // 冲印底纸纯白
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, sheetW, sheetH);

    // 绘制每张照片及极细裁切虚线框
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = startX + c * photoW;
        const y = startY + r * photoH;
        ctx.drawImage(singleCanvas, x, y, photoW, photoH);

        ctx.strokeStyle = '#D1D5DB';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(x + 0.5, y + 0.5, photoW - 1, photoH - 1);
      }
    }

    // 仅在外留白充足时绘制外侧裁切十字标（严禁压到照片有效画面或顶到纸边）
    ctx.setLineDash([]);
    ctx.strokeStyle = '#9CA3AF';
    ctx.lineWidth = 1.2;
    const markLenX = Math.min(18, Math.max(6, startX - 8));
    const markLenY = Math.min(18, Math.max(6, startY - 8));

    if (startX >= 14) {
      for (let r = 0; r <= rows; r++) {
        const y = startY + r * photoH;
        ctx.beginPath();
        ctx.moveTo(startX - markLenX - 4, y);
        ctx.lineTo(startX - 4, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(startX + totalPhotosW + 4, y);
        ctx.lineTo(startX + totalPhotosW + markLenX + 4, y);
        ctx.stroke();
      }
    }
    if (startY >= 14) {
      for (let c = 0; c <= cols; c++) {
        const x = startX + c * photoW;
        ctx.beginPath();
        ctx.moveTo(x, startY - markLenY - 4);
        ctx.lineTo(x, startY - 4);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, startY + totalPhotosH + 4);
        ctx.lineTo(x, startY + totalPhotosH + markLenY + 4);
        ctx.stroke();
      }
    }

    // 仅在底部留白 ≥ 60px 时写页脚规格说明，居中放在裁切线下方安全区内，放不下绝不画、绝不裁字
    if (canDrawFooter) {
      const clearTop = startY + totalPhotosH + markLenY + 8;
      const clearBottom = sheetH - 12;
      const footerY = Math.round((clearTop + clearBottom) / 2);
      ctx.fillStyle = '#6B7280';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = `${spec.widthMm}×${spec.heightMm}mm (${spec.widthPx}×${spec.heightPx}px @ 300 DPI) · 4×6" Print Sheet (${count}-Up)`;
      ctx.fillText(titleText ? `${titleText} · ${label}` : label, sheetW / 2, footerY);
    }

    return sheet;
  }

  function downloadCanvasAsImage(canvas, filename, format = 'image/jpeg', quality = 0.95) {
    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        if (!blob) return resolve(false);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        resolve(true);
      }, format, quality);
    });
  }

  return {
    createEngineState,
    loadImageFromFile,
    createSamplePortraitCanvas,
    computeSmartCutoutAlpha,
    computeSmartCutoutMask,
    paintMaskBrush,
    renderSinglePhoto,
    computeBiometricGuides,
    estimateCrownYFromAlpha,
    estimateCrownYFromImageData,
    measureHeadOnCanvas,
    computeHeadAlignment,
    drawBiometricGuides,
    FOOTER_MIN_BOTTOM_MARGIN,
    computePrintSheetLayout,
    renderPrintSheet,
    downloadCanvasAsImage
  };
});
