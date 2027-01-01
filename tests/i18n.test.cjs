"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const I = require("../i18n.js");

const LANGS = ["zh", "en", "ko", "ja", "es", "fr", "de", "ru", "ar", "pt"];

test("十种语言都在，顺序固定", () => {
  assert.deepEqual(I.ORDER, LANGS);
  for (const l of LANGS) {
    assert.ok(I.L[l], `缺少语言 ${l}`);
  }
});

test("每种语言的键和中文完全一致，没有空值", () => {
  const keys = Object.keys(I.L.zh).sort();
  for (const l of LANGS) {
    const k = Object.keys(I.L[l]).sort();
    assert.deepEqual(k, keys, `${l} 的键不一致：少 ${keys.filter(x => !k.includes(x))}，多 ${k.filter(x => !keys.includes(x))}`);
    for (const key of k) {
      assert.ok(String(I.L[l][key]).trim(), `${l}.${key} 是空的`);
    }
  }
});

test("阿拉伯文从右到左，其余从左到右", () => {
  for (const l of LANGS) {
    assert.equal(I.L[l]._dir, l === "ar" ? "rtl" : "ltr", `${l} 的文本方向错误`);
  }
});

test("按浏览器语言选：支持地区码与退回", () => {
  assert.equal(I.pick(["ko-KR", "en"]), "ko");
  assert.equal(I.pick(["ja-JP"]), "ja");
  assert.equal(I.pick(["zh-CN"]), "zh");
  assert.equal(I.pick(["es-ES"]), "es");
  assert.equal(I.pick(["fr-FR"]), "fr");
  assert.equal(I.pick(["de-DE"]), "de");
  assert.equal(I.pick(["ru-RU"]), "ru");
  assert.equal(I.pick(["ar-EG"]), "ar");
  assert.equal(I.pick(["pt-BR"]), "pt");
  assert.equal(I.pick(["it-IT"]), "en"); // 不支持的退回英文
  assert.equal(I.pick([]), "en");
});

test("不写「首创」「全球唯一」和无出处价格/夸大/多余备注词，且美英强免责弹窗文案完整", () => {
  const bad = [
    /首创/, /全球唯一/, /没有同类/, /first[- ]ever/i, /world'?s first/i, /only one in the world/i,
    /AI[ -]?(生成|generated)/i, /人工智能生成/, /假设示例/, /不是真实截图/,
    /98%/, /0\.3\s*(美元|USD|\$)/i, /17\s*(美元|USD|\$)/i, /\$\s*17\b/, /\$\s*0\.3\b/,
    /纯白被明文禁止/, /严禁纯白/, /背景稍杂没关系/
  ];
  const modalKeys = [
    "bgRiskModalTitle",
    "bgRiskModalBody_us_passport",
    "bgRiskModalBody_uk_passport",
    "bgRiskModalCancel",
    "bgRiskModalConfirm"
  ];
  for (const l of LANGS) {
    for (const mk of modalKeys) {
      assert.ok(String(I.L[l][mk] || "").trim().length > 4, `${l}.${mk} 强免责弹窗文案缺失`);
    }
    for (const [k, v] of Object.entries(I.L[l])) {
      for (const re of bad) {
        assert.ok(!re.test(v), `${l}.${k} 包含违禁或无出处文案: ${v}`);
      }
    }
  }
});
