/* 全球证件照工坊 · 各国官方规格与排版参数
   数据来源（2027-01-01 核验有效）：
   - 中国：外交部 / 国家移民管理局《电子普通护照人像照片规格要求》(2012)、公安部 GA/T 461-2019
   - 美国：国务院领事事务局 travel.state.gov Passport Photo Requirements (2016 规范)
   - 韩国：外交部 (MOFA) 여권사진 규격 (2018 修订标准)
   - 申根 / 国际民航组织：ICAO Doc 9303 第 8 版 (2021)
   - 英国：HM Passport Office photo standards
   - 日本：外务省 旅券用提出写真について
*/
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PhotoSpecs = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 默认 DPI（冲印和高清导出采用 300 DPI）
  const DEFAULT_DPI = 300;
  const MM_PER_INCH = 25.4;

  function mmToPx(mm, dpi = DEFAULT_DPI) {
    return Math.round((mm / MM_PER_INCH) * dpi);
  }

  function pxToMm(px, dpi = DEFAULT_DPI) {
    return (px * MM_PER_INCH) / dpi;
  }

  const SPECS = {
    cn_passport: {
      id: 'cn_passport',
      category: 'passport',
      country: 'CN',
      nameKey: 'spec_cn_passport',
      widthMm: 33,
      heightMm: 48,
      widthPx: mmToPx(33),   // 390 px @ 300 DPI
      heightPx: mmToPx(48),  // 567 px @ 300 DPI
      headHeightMinMm: 28,
      headHeightMaxMm: 33,
      headTopMarginMm: 4.0,  // 官方要求头顶距上边 3–5mm
      headHeightRatioMin: 28 / 48, // ~58.3%
      headHeightRatioMax: 33 / 48, // ~68.8%
      defaultBg: 'white',
      allowedBgs: ['white'],
      sourceYear: 2012,
      authority: '中国外交部 / 国家移民管理局',
      riskKey: 'risk_cn_passport',
      printCols: 4,
      printRows: 2, // 8 张在 4x6 寸纸上
      printSheetCount: 8
    },
    cn_id: {
      id: 'cn_id',
      category: 'id',
      country: 'CN',
      nameKey: 'spec_cn_id',
      widthMm: 26,
      heightMm: 32,
      widthPx: mmToPx(26),   // 307 px
      heightPx: mmToPx(32),  // 378 px
      headHeightMinMm: 20,
      headHeightMaxMm: 22,
      headTopMarginMm: 2.0,  // GA/T 461 头顶留白约 1.5–2.5mm
      headHeightRatioMin: 20 / 32, // ~62.5%
      headHeightRatioMax: 22 / 32, // ~68.8%
      defaultBg: 'white',
      allowedBgs: ['white'],
      sourceYear: 2019,
      authority: '中国公安部 GA/T 461-2019',
      riskKey: 'risk_cn_id',
      printCols: 4,
      printRows: 2,
      printSheetCount: 8
    },
    cn_1inch: {
      id: 'cn_1inch',
      category: 'general',
      country: 'CN',
      nameKey: 'spec_cn_1inch',
      widthMm: 25,
      heightMm: 35,
      widthPx: mmToPx(25),   // 295 px
      heightPx: mmToPx(35),  // 413 px
      headHeightMinMm: 20,
      headHeightMaxMm: 25,
      headTopMarginMm: 3.0,
      headHeightRatioMin: 20 / 35, // ~57%
      headHeightRatioMax: 25 / 35, // ~71%
      defaultBg: 'blue',
      allowedBgs: ['white', 'blue', 'red'],
      sourceYear: 2020,
      authority: '标准一寸（通用简历与考证）',
      riskKey: 'risk_general_1inch',
      printCols: 4,
      printRows: 2,
      printSheetCount: 8
    },
    cn_2inch: {
      id: 'cn_2inch',
      category: 'general',
      country: 'CN',
      nameKey: 'spec_cn_2inch',
      widthMm: 35,
      heightMm: 49,
      widthPx: mmToPx(35),   // 413 px
      heightPx: mmToPx(49),  // 579 px
      headHeightMinMm: 28,
      headHeightMaxMm: 34,
      headTopMarginMm: 4.0,
      headHeightRatioMin: 28 / 49, // ~57%
      headHeightRatioMax: 34 / 49, // ~69%
      defaultBg: 'white',
      allowedBgs: ['white', 'blue', 'red'],
      sourceYear: 2020,
      authority: '标准二寸（通用表格）',
      riskKey: 'risk_general_2inch',
      printCols: 4,
      printRows: 2,
      printSheetCount: 8
    },
    us_passport: {
      id: 'us_passport',
      category: 'passport',
      country: 'US',
      nameKey: 'spec_us_passport',
      widthMm: 50.8,         // 2 x 2 inch = 50.8 x 50.8 mm
      heightMm: 50.8,
      widthPx: 600,          // 600 x 600 px @ 300 DPI (2x2")
      heightPx: 600,
      headHeightMinMm: 25.4, // 1 inch
      headHeightMaxMm: 35.0, // 1 3/8 inches
      headTopMarginMm: 5.5,  // 与眼高 28.5–35mm（距底边）配合
      headHeightRatioMin: 25.4 / 50.8, // 50.0%
      headHeightRatioMax: 35.0 / 50.8, // 68.9%
      eyeHeightMinMm: 28.5,  // 1 1/8 to 1 3/8 inches from bottom
      eyeHeightMaxMm: 35.0,
      prohibitBgReplace: true,
      defaultBg: 'white',
      allowedBgs: ['white'],
      sourceYear: 2016,
      authority: '美国国务院 travel.state.gov',
      riskKey: 'risk_us_passport',
      printCols: 3,
      printRows: 2,          // 6 张在 4x6 寸纸上
      printSheetCount: 6
    },
    kr_passport: {
      id: 'kr_passport',
      category: 'passport',
      country: 'KR',
      nameKey: 'spec_kr_passport',
      widthMm: 35,
      heightMm: 45,
      widthPx: mmToPx(35),   // 413 px
      heightPx: mmToPx(45),  // 531 px
      headHeightMinMm: 32,
      headHeightMaxMm: 36,
      headTopMarginMm: 3.5,
      headHeightRatioMin: 32 / 45, // ~71.1%
      headHeightRatioMax: 36 / 45, // ~80.0%
      defaultBg: 'white',
      allowedBgs: ['white'],
      sourceYear: 2018,
      authority: '韩国外交部 (MOFA) 여권사진 규격',
      riskKey: 'risk_kr_passport',
      printCols: 4,
      printRows: 2,
      printSheetCount: 8
    },
    eu_schengen: {
      id: 'eu_schengen',
      category: 'passport',
      country: 'EU',
      nameKey: 'spec_eu_schengen',
      widthMm: 35,
      heightMm: 45,
      widthPx: mmToPx(35),   // 413 px
      heightPx: mmToPx(45),  // 531 px
      headHeightMinMm: 32,
      headHeightMaxMm: 36,
      headTopMarginMm: 3.5,
      headHeightRatioMin: 32 / 45, // ~71.1% (70-80%)
      headHeightRatioMax: 36 / 45, // ~80.0%
      defaultBg: 'light_grey',
      allowedBgs: ['light_grey', 'white'],
      sourceYear: 2021,
      authority: '国际民航组织 ICAO Doc 9303 / 欧盟领事规范',
      riskKey: 'risk_eu_schengen',
      printCols: 4,
      printRows: 2,
      printSheetCount: 8
    },
    uk_passport: {
      id: 'uk_passport',
      category: 'passport',
      country: 'GB',
      nameKey: 'spec_uk_passport',
      widthMm: 35,
      heightMm: 45,
      widthPx: mmToPx(35),
      heightPx: mmToPx(45),
      headHeightMinMm: 29,
      headHeightMaxMm: 34,
      headTopMarginMm: 4.5,
      headHeightRatioMin: 29 / 45, // ~64.4%
      headHeightRatioMax: 34 / 45, // ~75.6%
      prohibitBgReplace: true,
      defaultBg: 'cream',
      allowedBgs: ['cream', 'light_grey'],
      sourceYear: 2022,
      authority: '英国 HM Passport Office (gov.uk)',
      riskKey: 'risk_uk_passport',
      printCols: 4,
      printRows: 2,
      printSheetCount: 8
    },
    jp_passport: {
      id: 'jp_passport',
      category: 'passport',
      country: 'JP',
      nameKey: 'spec_jp_passport',
      widthMm: 35,
      heightMm: 45,
      widthPx: mmToPx(35),
      heightPx: mmToPx(45),
      headHeightMinMm: 32,
      headHeightMaxMm: 36,
      headTopMarginMm: 4.0,  // 日本外务省要求头顶留白 4±2mm
      headHeightRatioMin: 32 / 45, // ~71.1%
      headHeightRatioMax: 36 / 45, // ~80.0%
      defaultBg: 'white',
      allowedBgs: ['white', 'light_grey'],
      sourceYear: 2021,
      authority: '日本外务省旅券写真規格',
      riskKey: 'risk_jp_passport',
      printCols: 4,
      printRows: 2,
      printSheetCount: 8
    }
  };

  const BG_COLORS = {
    white: { id: 'white', hex: '#FFFFFF', nameKey: 'bg_white' },
    light_grey: { id: 'light_grey', hex: '#EAECEF', nameKey: 'bg_light_grey' },
    cream: { id: 'cream', hex: '#F7F6EC', nameKey: 'bg_cream' },
    blue: { id: 'blue', hex: '#3B82F6', nameKey: 'bg_blue' },
    dark_blue: { id: 'dark_blue', hex: '#1D4ED8', nameKey: 'bg_dark_blue' },
    red: { id: 'red', hex: '#DC2626', nameKey: 'bg_red' },
    transparent: { id: 'transparent', hex: 'transparent', nameKey: 'bg_transparent' }
  };

  // 4x6 寸标准冲印相纸尺寸 (101.6 x 152.4 mm)
  const PRINT_4X6 = {
    widthMm: 152.4, // 6 inches (横向摆放便于冲印)
    heightMm: 101.6, // 4 inches
    widthPx: 1800,  // 6 inches @ 300 DPI
    heightPx: 1200, // 4 inches @ 300 DPI
    dpi: 300
  };

  return {
    DEFAULT_DPI,
    MM_PER_INCH,
    mmToPx,
    pxToMm,
    SPECS,
    BG_COLORS,
    PRINT_4X6,
    SPEC_LIST: Object.values(SPECS)
  };
});
