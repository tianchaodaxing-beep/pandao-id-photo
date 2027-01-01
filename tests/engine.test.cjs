"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Specs = require("../specs.js");
const Engine = require("../engine.js");

test("边缘连通泛洪抠图：清除外围浅灰背景，同时 100% 保留人像内部的纯白衣领不穿孔", () => {
  const w = 60;
  const h = 60;
  const data = new Uint8ClampedArray(w * h * 4);

  // 铺浅灰背景 (#E5E8EE)
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = 229;
    data[i * 4 + 1] = 232;
    data[i * 4 + 2] = 238;
    data[i * 4 + 3] = 255;
  }
  // 中间画深色西装轮廓 (x: 14..45, y: 14..59)
  for (let y = 14; y < h; y++) {
    for (let x = 14; x <= 45; x++) {
      const o = (y * w + x) * 4;
      data[o] = 30; data[o + 1] = 41; data[o + 2] = 59; data[o + 3] = 255;
    }
  }
  // 西装内部画纯白衬衫领口 (x: 24..35, y: 24..45) —— 与浅灰背景色差小，但被深色外套完全包围
  for (let y = 24; y <= 45; y++) {
    for (let x = 24; x <= 35; x++) {
      const o = (y * w + x) * 4;
      data[o] = 255; data[o + 1] = 255; data[o + 2] = 255; data[o + 3] = 255;
    }
  }

  const alpha = Engine.computeSmartCutoutAlpha(data, w, h, 35, 2);
  // 外围四角背景必须完全透明
  assert.equal(alpha[2 * w + 2], 0, "左上角背景应清除为透明");
  assert.equal(alpha[2 * w + (w - 3)], 0, "右上角背景应清除为透明");
  assert.equal(alpha[30 * w + 2], 0, "左侧外背景应清除为透明");

  // 深色外套内部必须完全不透明
  assert.equal(alpha[20 * w + 20], 255, "深色西装应保持完全不透明");

  // 内部纯白领口必须被严格保护，绝不可穿孔变透明
  assert.equal(alpha[35 * w + 30], 255, "西装内部的纯白衬衫领口必须保持 255 不透明");
});

test("局部梯度屏障：直接贴着浅灰墙的纯白衬衫肩膀也不被误抠穿孔", () => {
  const w = 60;
  const h = 60;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = 216; data[i * 4 + 1] = 222; data[i * 4 + 2] = 232; data[i * 4 + 3] = 255;
  }
  // 纯白衬衫直接接触外围浅灰墙（色差约 33，边界跳变大）
  for (let y = 30; y < h; y++) {
    for (let x = 15; x <= 45; x++) {
      const o = (y * w + x) * 4;
      data[o] = 255; data[o + 1] = 255; data[o + 2] = 255; data[o + 3] = 255;
    }
  }
  const alpha = Engine.computeSmartCutoutAlpha(data, w, h, 32, 2);
  assert.equal(alpha[4 * w + 4], 0, "浅灰墙面应透明");
  assert.equal(alpha[45 * w + 30], 255, "直接贴墙的纯白衬衫内部应保持 255 不透明");
});

test("4x6 冲印排版安全留白判定：放不下 60px 页脚的规格绝不画字，留白充足的才画页脚", () => {
  assert.equal(Engine.FOOTER_MIN_BOTTOM_MARGIN, 60);

  // 美签(0px)、中国护照(33px)、标准二寸(21px) 底部留白不足 60px，放不下页脚必须关闭，杜绝裁字
  for (const id of ["us_passport", "cn_passport", "cn_2inch"]) {
    const layout = Engine.computePrintSheetLayout(Specs.SPECS[id]);
    assert.ok(layout.bottomMargin < 60, `${id} 底部留白应 < 60px（当前 ${layout.bottomMargin}px）`);
    assert.equal(layout.canDrawFooter, false, `${id} 放不下页脚不得绘制底部小字`);
  }

  // 35x45mm 类(69px)、标准一寸(187px)、中国身份证(222px) 底部留白 >= 60px，安全绘制页脚
  for (const id of ["cn_id", "cn_1inch", "kr_passport", "eu_schengen", "uk_passport", "jp_passport"]) {
    const layout = Engine.computePrintSheetLayout(Specs.SPECS[id]);
    assert.equal(layout.count, 8, `${id} 应为 8 张排版`);
    assert.ok(layout.bottomMargin >= 60, `${id} 底部留白应 >= 60px（当前 ${layout.bottomMargin}px）`);
    assert.equal(layout.canDrawFooter, true, `${id} 留白充足应允许正常绘制底部规格说明`);
  }
});
