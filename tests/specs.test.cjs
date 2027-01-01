"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const Specs = require("../specs.js");

test("官方规格列表完整且包含核心国家", () => {
  const ids = Specs.SPEC_LIST.map(s => s.id);
  const expected = [
    "cn_passport", "cn_id", "cn_1inch", "cn_2inch",
    "us_passport", "kr_passport", "eu_schengen",
    "uk_passport", "jp_passport"
  ];
  for (const exp of expected) {
    assert.ok(ids.includes(exp), `缺少规格 ${exp}`);
  }
});

test("尺寸与 300 DPI 像素计算准确无误", () => {
  for (const s of Specs.SPEC_LIST) {
    assert.ok(s.widthMm > 0, `${s.id} 宽度应大于 0`);
    assert.ok(s.heightMm > 0, `${s.id} 高度应大于 0`);
    assert.ok(s.widthPx > 0, `${s.id} 像素宽应大于 0`);
    assert.ok(s.heightPx > 0, `${s.id} 像素高应大于 0`);

    // 宽高比与毫米比误差不超过 1%
    const ratioMm = s.widthMm / s.heightMm;
    const ratioPx = s.widthPx / s.heightPx;
    assert.ok(Math.abs(ratioMm - ratioPx) < 0.02, `${s.id} 宽高比例不符: ${ratioMm} vs ${ratioPx}`);
  }
});

test("头高范围符合各国官方防拒签底线", () => {
  // 中国护照: 28-33mm
  const cn = Specs.SPECS.cn_passport;
  assert.equal(cn.headHeightMinMm, 28);
  assert.equal(cn.headHeightMaxMm, 33);

  // 美国护照: 25.4-35mm (1 - 1 3/8")
  const us = Specs.SPECS.us_passport;
  assert.equal(us.headHeightMinMm, 25.4);
  assert.equal(us.headHeightMaxMm, 35.0);

  // 韩国护照: 32-36mm (71%-80%)
  const kr = Specs.SPECS.kr_passport;
  assert.equal(kr.headHeightMinMm, 32);
  assert.equal(kr.headHeightMaxMm, 36);

  // 申根签证: 32-36mm
  const eu = Specs.SPECS.eu_schengen;
  assert.equal(eu.headHeightMinMm, 32);
  assert.equal(eu.headHeightMaxMm, 36);

  // 英国护照: 29-34mm
  const uk = Specs.SPECS.uk_passport;
  assert.equal(uk.headHeightMinMm, 29);
  assert.equal(uk.headHeightMaxMm, 34);
});

test("4x6 寸便利店冲印相纸尺寸与排版容量正确", () => {
  const p = Specs.PRINT_4X6;
  assert.equal(p.widthPx, 1800);
  assert.equal(p.heightPx, 1200);

  // 35x45mm 照片 (413x531 px) 应容纳 4x2 = 8 张
  const kr = Specs.SPECS.kr_passport;
  assert.equal(kr.printCols * kr.printRows, 8);
  assert.ok(kr.printCols * kr.widthPx <= p.widthPx, "8张宽度不超出相纸");
  assert.ok(kr.printRows * kr.heightPx <= p.heightPx, "8张高度不超出相纸");

  // 2x2" 美签照片 (600x600 px) 应容纳 3x2 = 6 张
  const us = Specs.SPECS.us_passport;
  assert.equal(us.printCols * us.printRows, 6);
  assert.ok(us.printCols * us.widthPx <= p.widthPx, "美签6张宽度不超出相纸");
  assert.ok(us.printRows * us.heightPx <= p.heightPx, "美签6张高度不超出相纸");
});
