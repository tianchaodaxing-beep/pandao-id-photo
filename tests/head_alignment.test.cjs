"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Specs = require("../specs.js");
const Engine = require("../engine.js");

test("各国生物特征辅助线计算准确：不硬编码双眼线，仅美国护照启用官方眼高带", () => {
  for (const spec of Specs.SPEC_LIST) {
    const g = Engine.computeBiometricGuides(spec, spec.heightPx);
    assert.ok(g.headTopY > 0 && g.headTopY < spec.heightPx * 0.25, `${spec.id} 头顶线位置异常`);
    assert.ok(g.chinMinY > g.headTopY && g.chinMaxY > g.chinMinY && g.chinMaxY < spec.heightPx, `${spec.id} 下巴区间线异常`);

    const pxPerMm = spec.heightPx / spec.heightMm;
    const minMm = (g.chinMinY - g.headTopY) / pxPerMm;
    const maxMm = (g.chinMaxY - g.headTopY) / pxPerMm;
    assert.ok(Math.abs(minMm - spec.headHeightMinMm) < 0.05, `${spec.id} 最小头高线偏差过大`);
    assert.ok(Math.abs(maxMm - spec.headHeightMaxMm) < 0.05, `${spec.id} 最大头高线偏差过大`);

    if (spec.id === "us_passport") {
      assert.equal(g.hasEyeRule, true);
      const eyeFromBottomMax = (spec.heightPx - g.eyeTopY) / pxPerMm;
      const eyeFromBottomMin = (spec.heightPx - g.eyeBottomY) / pxPerMm;
      assert.ok(Math.abs(eyeFromBottomMax - 35.0) < 0.05);
      assert.ok(Math.abs(eyeFromBottomMin - 28.5) < 0.05);
    } else {
      assert.equal(g.hasEyeRule, false, `${spec.id} 无官方眼高带规定时不应用硬编码双眼线`);
    }
  }
});

test("头高自动对齐算法：所有 9 种规格均将真实头顶和下巴精确对齐至规格中值区间", () => {
  for (const spec of Specs.SPEC_LIST) {
    const res = Engine.computeHeadAlignment({
      imgW: 1000,
      imgH: 1400,
      spec,
      headTopY: 0.14,
      chinY: 0.56,
      faceCenterX: 0.48,
      eyeY: 0.35,
    });
    assert.equal(res.ok, true, `${spec.id} 对齐失败`);
    assert.equal(res.inSpec, true, `${spec.id} 实测头高 ${res.measuredHeadMm}mm 应在 ${spec.headHeightMinMm}-${spec.headHeightMaxMm}mm 内`);
    const midMm = (spec.headHeightMinMm + spec.headHeightMaxMm) / 2;
    assert.ok(Math.abs(res.measuredHeadMm - midMm) < 0.1, `${spec.id} 实测头高 ${res.measuredHeadMm} 应贴近中值 ${midMm}`);
    if (spec.id === "us_passport") {
      assert.equal(res.eyeInSpec, true, `美国护照眼高 ${res.eyeFromBottomMm}mm 应落入 28.5-35mm`);
    }
  }
});

test("高分辨率原图（4000x6000）与无效参数边界处理正确", () => {
  const hiRes = Engine.computeHeadAlignment({
    imgW: 4000,
    imgH: 6000,
    spec: Specs.SPECS.cn_1inch,
    headTopY: 0.10,
    chinY: 0.70,
    faceCenterX: 0.5,
  });
  assert.equal(hiRes.ok, true);
  assert.equal(hiRes.inSpec, true, `高分原图缩放后实测头高 ${hiRes.measuredHeadMm}mm 应达标`);

  const bad = Engine.computeHeadAlignment({
    imgW: 1000,
    imgH: 1000,
    spec: Specs.SPECS.cn_passport,
    headTopY: 0.5,
    chinY: 0.48,
  });
  assert.equal(bad.ok, false, "头顶低于下巴时应诚实返回失败");
});

test("素墙扫描与遮罩扫描能精准找到蓬松高发真实头顶，杂背景诚实回退 estimated", () => {
  const w = 100, h = 200;
  // 1. 素墙 + 高蓬松头发（发顶在 y=20，即 0.10，额头在 0.30，下巴在 0.62）
  const plainRgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    plainRgba[i * 4] = 220; plainRgba[i * 4 + 1] = 222; plainRgba[i * 4 + 2] = 225; plainRgba[i * 4 + 3] = 255;
  }
  for (let y = 20; y < 130; y++) {
    for (let x = 30; x <= 70; x++) {
      const o = (y * w + x) * 4;
      plainRgba[o] = 25; plainRgba[o + 1] = 20; plainRgba[o + 2] = 22; plainRgba[o + 3] = 255;
    }
  }
  const wallRes = Engine.estimateCrownYFromImageData(plainRgba, w, h, {
    foreheadY: 0.30, chinY: 0.62, faceCenterX: 0.5, faceWidthNorm: 0.3,
  });
  assert.equal(wallRes.crownSource, "wall-scan");
  assert.ok(Math.abs(wallRes.headTopY - 0.10) <= 0.02, `素墙扫描头顶 ${wallRes.headTopY} 应贴近 0.10`);

  // 2. 遮罩扫描高发顶
  const alphaMask = new Uint8Array(w * h);
  for (let y = 20; y < 130; y++) {
    for (let x = 30; x <= 70; x++) alphaMask[y * w + x] = 255;
  }
  const maskRes = Engine.estimateCrownYFromAlpha(alphaMask, w, h, {
    foreheadY: 0.30, chinY: 0.62, faceCenterX: 0.5, faceWidthNorm: 0.3,
  });
  assert.equal(maskRes.crownSource, "mask");
  assert.ok(Math.abs(maskRes.headTopY - 0.10) <= 0.02, `遮罩扫描头顶 ${maskRes.headTopY} 应贴近 0.10`);

  // 3. 杂背景（顶部彩色条纹剧烈波动）必须诚实回退 estimated，不假装精准扫描
  const noisyRgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      noisyRgba[o] = (x % 2 === 0) ? 240 : 20;
      noisyRgba[o + 1] = (y % 2 === 0) ? 230 : 30;
      noisyRgba[o + 2] = 100;
      noisyRgba[o + 3] = 255;
    }
  }
  const noisyRes = Engine.estimateCrownYFromImageData(noisyRgba, w, h, {
    foreheadY: 0.30, chinY: 0.62, faceCenterX: 0.5, faceWidthNorm: 0.3,
  });
  assert.equal(noisyRes.crownSource, "estimated", "杂背景下必须诚实回退估算并告知用户");
});

test("美/英护照规格明确标记官方禁软件改底（触发强免责确认弹窗）", () => {
  assert.equal(Specs.SPECS.us_passport.prohibitBgReplace, true);
  assert.equal(Specs.SPECS.uk_passport.prohibitBgReplace, true);
  assert.ok(!Specs.SPECS.cn_passport.prohibitBgReplace);
  assert.ok(!Specs.SPECS.cn_1inch.prohibitBgReplace);
});
