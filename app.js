/* 全球证件照工坊 · 交互逻辑与状态绑定 (app.js) */
(function () {
  'use strict';

  const Specs = window.PhotoSpecs;
  const I18n = window.PhotoI18n;
  const Engine = window.PhotoEngine;
  const FaceDetector = window.IdPhotoFaceDetector || null;

  function detectInitialLang() {
    try {
      const qs = new URLSearchParams(window.location.search);
      const qLang = (qs.get('lang') || '').toLowerCase().trim();
      if (qLang && I18n.ORDER.includes(qLang)) return qLang;
    } catch (_) {}
    return I18n.pick(navigator.languages || [navigator.language]);
  }

  let currentLang = detectInitialLang();
  const state = Engine.createEngineState();
  let isSamplePhoto = false;
  let detectToken = 0;
  let isDetecting = false;

  // 头顶与下巴标定状态（归一化原图坐标 0..1）
  let headMarkers = {
    detected: false,
    source: 'none',       // 'none' | 'auto-mask' | 'auto-wall' | 'auto-estimated' | 'manual'
    failReason: null,     // null | 'no-face' | 'file-protocol' | 'init-error' | 'sample'
    headTopY: 0.14,
    foreheadY: null,
    chinY: 0.61,
    faceCenterX: 0.5,
    faceWidthNorm: 0.3,
    eyeY: null,
  };

  let isCalibratingLines = false;
  let draggingHandle = null; // null | 'top' | 'chin'
  let bgRiskConfirmedSpec = null; // 美/英规格下用户点击「我已知晓风险，仍要换背景」后记录当前规格 ID
  let pendingBgAction = null;

  let isDragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let initialPanX = 0;
  let initialPanY = 0;
  let isBrushing = false;

  const el = {};

  function initElements() {
    el.langSelect = document.getElementById('langSelect');
    el.fileInput = document.getElementById('fileInput');
    el.uploadBtn = document.getElementById('uploadBtn');
    el.cameraBtn = document.getElementById('cameraBtn');
    el.sampleBtn = document.getElementById('sampleBtn');
    el.dropZone = document.getElementById('dropZone');
    el.specSelect = document.getElementById('specSelect');
    el.riskAlertBox = document.getElementById('riskAlertBox');
    el.riskText = document.getElementById('riskText');

    // 交互编辑区
    el.editorCard = document.getElementById('editorCard');
    el.sampleDemoNotice = document.getElementById('sampleDemoNotice');
    el.editorCanvas = document.getElementById('editorCanvas');
    el.headCalibStatus = document.getElementById('headCalibStatus');
    el.calibrateBar = document.getElementById('calibrateBar');
    el.applyLinesBtn = document.getElementById('applyLinesBtn');
    el.exitCalibrateBtn = document.getElementById('exitCalibrateBtn');
    el.calibrateLinesBtn = document.getElementById('calibrateLinesBtn');
    el.guideToggle = document.getElementById('guideToggle');
    el.zoomSlider = document.getElementById('zoomSlider');
    el.zoomVal = document.getElementById('zoomVal');
    el.rotateSlider = document.getElementById('rotateSlider');
    el.rotateVal = document.getElementById('rotateVal');
    el.resetBtn = document.getElementById('resetBtn');

    // 换底与微调画笔
    el.bgProhibitNotice = document.getElementById('bgProhibitNotice');
    el.bgReplaceControls = document.getElementById('bgReplaceControls');
    el.bgGroup = document.getElementById('bgGroup');
    el.smartCutoutBtn = document.getElementById('smartCutoutBtn');
    el.manualBrushBtn = document.getElementById('manualBrushBtn');
    el.toleranceSlider = document.getElementById('toleranceSlider');
    el.toleranceVal = document.getElementById('toleranceVal');
    el.featherSlider = document.getElementById('featherSlider');
    el.featherVal = document.getElementById('featherVal');
    el.brushPanel = document.getElementById('brushPanel');
    el.brushKeepBtn = document.getElementById('brushKeepBtn');
    el.brushEraseBtn = document.getElementById('brushEraseBtn');
    el.brushSizeSlider = document.getElementById('brushSizeSlider');
    el.brushSizeVal = document.getElementById('brushSizeVal');

    // 预览与导出
    el.previewCard = document.getElementById('previewCard');
    el.previewSingleTitle = document.getElementById('previewSingleTitle');
    el.previewSheetTitle = document.getElementById('previewSheetTitle');
    el.singleCanvas = document.getElementById('singleCanvas');
    el.sheetCanvas = document.getElementById('sheetCanvas');
    el.downloadSingleJpg = document.getElementById('downloadSingleJpg');
    el.downloadSinglePng = document.getElementById('downloadSinglePng');
    el.downloadSheetJpg = document.getElementById('downloadSheetJpg');
    el.printBtn = document.getElementById('printBtn');
    el.toast = document.getElementById('toast');

    // 美/英换背景强免责弹窗
    el.bgRiskModal = document.getElementById('bgRiskModal');
    el.bgRiskModalTitle = document.getElementById('bgRiskModalTitle');
    el.bgRiskModalBody = document.getElementById('bgRiskModalBody');
    el.bgRiskCancelBtn = document.getElementById('bgRiskCancelBtn');
    el.bgRiskConfirmBtn = document.getElementById('bgRiskConfirmBtn');
  }

  function showToast(msg) {
    if (!el.toast) return;
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    clearTimeout(el.toast._timer);
    el.toast._timer = setTimeout(() => {
      el.toast.classList.remove('show');
    }, 2800);
  }

  function updateDynamicLabels() {
    const spec = state.selectedSpec;
    const count = spec.printSheetCount || (spec.printCols * spec.printRows) || 8;

    if (el.previewSingleTitle) {
      el.previewSingleTitle.textContent = I18n.t(currentLang, 'previewSingle', {
        w: spec.widthMm,
        h: spec.heightMm,
        dpi: Specs.DEFAULT_DPI
      });
    }
    if (el.previewSheetTitle) {
      el.previewSheetTitle.textContent = I18n.t(currentLang, 'previewSheet', { count });
    }
    if (el.downloadSheetJpg) {
      el.downloadSheetJpg.textContent = I18n.t(currentLang, 'downloadSheetJpg', { count });
    }
  }

  function isBgReplaceAllowedNow() {
    const spec = state.selectedSpec;
    if (!spec || !spec.prohibitBgReplace) return true;
    return bgRiskConfirmedSpec === spec.id;
  }

  function closeBgRiskModal() {
    pendingBgAction = null;
    if (el.bgRiskModal) el.bgRiskModal.hidden = true;
  }

  function openBgRiskModal(actionFn) {
    const spec = state.selectedSpec;
    if (!el.bgRiskModal || !spec) return;
    pendingBgAction = actionFn;
    if (el.bgRiskModalTitle) {
      el.bgRiskModalTitle.textContent = I18n.t(currentLang, 'bgRiskModalTitle');
    }
    if (el.bgRiskModalBody) {
      el.bgRiskModalBody.textContent = I18n.t(currentLang, 'bgRiskModalBody_' + spec.id);
    }
    if (el.bgRiskCancelBtn) {
      el.bgRiskCancelBtn.textContent = I18n.t(currentLang, 'bgRiskModalCancel');
    }
    if (el.bgRiskConfirmBtn) {
      el.bgRiskConfirmBtn.textContent = I18n.t(currentLang, 'bgRiskModalConfirm');
    }
    el.bgRiskModal.hidden = false;
  }

  function requireBgRiskConfirm(actionFn) {
    if (isBgReplaceAllowedNow()) {
      actionFn();
      return;
    }
    openBgRiskModal(actionFn);
  }

  function updateBgProhibitUI() {
    const spec = state.selectedSpec;
    const prohibited = Boolean(spec && spec.prohibitBgReplace);
    if (prohibited) {
      if (bgRiskConfirmedSpec !== spec.id) {
        state.hasMask = false;
        state.maskCanvas = null;
        state.brushMode = 'off';
        updateBrushUI();
      }
      if (el.bgProhibitNotice) {
        el.bgProhibitNotice.textContent = I18n.t(currentLang, 'bgProhibit_' + spec.id);
        el.bgProhibitNotice.hidden = false;
      }
      // 按确认口径保留换背景入口，点击时触发强免责确认弹窗
      if (el.bgReplaceControls) el.bgReplaceControls.hidden = false;
      if (el.downloadSinglePng) el.downloadSinglePng.hidden = false;
      if (el.bgRiskModal && !el.bgRiskModal.hidden && el.bgRiskModalBody) {
        el.bgRiskModalBody.textContent = I18n.t(currentLang, 'bgRiskModalBody_' + spec.id);
      }
    } else {
      closeBgRiskModal();
      if (el.bgProhibitNotice) el.bgProhibitNotice.hidden = true;
      if (el.bgReplaceControls) el.bgReplaceControls.hidden = false;
      if (el.downloadSinglePng) el.downloadSinglePng.hidden = false;
    }
  }

  function getCurrentHeadMeasurement() {
    if (!state.rawImage || (!headMarkers.detected && headMarkers.source !== 'manual')) {
      return null;
    }
    return Engine.measureHeadOnCanvas({
      imgH: state.rawHeight,
      spec: state.selectedSpec,
      scale: state.scale,
      panY: state.panY,
      headTopY: headMarkers.headTopY,
      chinY: headMarkers.chinY,
      eyeY: headMarkers.eyeY,
    });
  }

  function updateHeadStatusUI() {
    if (!el.headCalibStatus) return;
    const spec = state.selectedSpec;
    el.headCalibStatus.className = 'head-calib-status';

    if (isDetecting) {
      el.headCalibStatus.textContent = I18n.t(currentLang, 'headStatusDetecting');
      return;
    }

    if (isSamplePhoto && headMarkers.source !== 'manual') {
      el.headCalibStatus.classList.add('status-warn');
      el.headCalibStatus.textContent = I18n.t(currentLang, 'headStatusSample');
      return;
    }

    const m = getCurrentHeadMeasurement();
    if (!m) {
      el.headCalibStatus.classList.add('status-fail');
      if (headMarkers.failReason === 'file-protocol') {
        el.headCalibStatus.textContent = I18n.t(currentLang, 'headStatusFileProto');
      } else {
        el.headCalibStatus.textContent = I18n.t(currentLang, 'headStatusFailed');
      }
      return;
    }

    const params = {
      mm: m.measuredHeadMm.toFixed(1),
      min: spec.headHeightMinMm,
      max: spec.headHeightMaxMm,
    };

    if (!m.inSpec) {
      el.headCalibStatus.classList.add('status-warn');
      el.headCalibStatus.textContent = I18n.t(currentLang, 'headStatusOutOfRange', params);
    } else if (headMarkers.source === 'manual') {
      el.headCalibStatus.classList.add('status-ok');
      el.headCalibStatus.textContent = I18n.t(currentLang, 'headStatusManual', params);
    } else if (headMarkers.source === 'auto-estimated') {
      el.headCalibStatus.classList.add('status-warn');
      el.headCalibStatus.textContent = I18n.t(currentLang, 'headStatusEstimated', params);
    } else {
      el.headCalibStatus.classList.add('status-ok');
      el.headCalibStatus.textContent = I18n.t(currentLang, 'headStatusOk', params);
    }
  }

  function updateCalibrateUI() {
    if (el.calibrateBar) el.calibrateBar.hidden = !isCalibratingLines;
    if (el.calibrateLinesBtn) el.calibrateLinesBtn.classList.toggle('active-mode', isCalibratingLines);
    if (el.editorCanvas) el.editorCanvas.classList.toggle('calibrate-cursor', isCalibratingLines);
  }

  function applyLanguage(lang) {
    currentLang = lang;
    document.documentElement.lang = I18n.L[lang]._html || lang;
    document.documentElement.dir = I18n.L[lang]._dir || 'ltr';

    document.querySelectorAll('[data-t]').forEach(elem => {
      const key = elem.getAttribute('data-t');
      if (elem.tagName === 'META') {
        elem.setAttribute('content', I18n.t(lang, key));
      } else {
        elem.textContent = I18n.t(lang, key);
      }
    });

    updateSpecDropdown();
    updateRiskNotice();
    updateBgProhibitUI();
    updateDynamicLabels();
    updateHeadStatusUI();
    redraw();
  }

  function updateSpecDropdown() {
    if (!el.specSelect) return;
    const currentVal = state.selectedSpec.id;
    el.specSelect.innerHTML = '';

    for (const spec of Specs.SPEC_LIST) {
      const opt = document.createElement('option');
      opt.value = spec.id;
      opt.textContent = I18n.t(currentLang, spec.nameKey);
      if (spec.id === currentVal) opt.selected = true;
      el.specSelect.appendChild(opt);
    }
  }

  function updateRiskNotice() {
    if (!el.riskText) return;
    el.riskText.textContent = I18n.t(currentLang, state.selectedSpec.riskKey);
  }

  function syncSlidersFromState() {
    if (el.zoomSlider) {
      el.zoomSlider.value = Math.max(5, Math.min(500, Math.round(state.scale * 100)));
    }
    if (el.zoomVal) {
      el.zoomVal.textContent = `${Math.round(state.scale * 100)}%`;
    }
    if (el.rotateSlider) {
      el.rotateSlider.value = state.rotateDeg;
    }
    if (el.rotateVal) {
      el.rotateVal.textContent = `${state.rotateDeg}°`;
    }
  }

  function fallbackWholeImageFit() {
    if (!state.rawImage) return;
    const spec = state.selectedSpec;
    state.panX = 0;
    state.panY = 0;
    state.rotateDeg = 0;
    const scaleH = (spec.heightPx * 0.96) / state.rawHeight;
    const scaleW = (spec.widthPx * 0.96) / state.rawWidth;
    state.scale = Math.max(0.15, Math.min(5.0, Math.max(scaleH, scaleW * 0.85)));
    syncSlidersFromState();
  }

  function alignToHeadMarkers() {
    if (!state.rawImage) return false;
    const res = Engine.computeHeadAlignment({
      imgW: state.rawWidth,
      imgH: state.rawHeight,
      spec: state.selectedSpec,
      headTopY: headMarkers.headTopY,
      chinY: headMarkers.chinY,
      faceCenterX: headMarkers.faceCenterX,
      eyeY: headMarkers.eyeY,
    });
    if (!res.ok) return false;

    state.scale = res.scale;
    state.panX = res.panX;
    state.panY = res.panY;
    state.rotateDeg = 0;
    syncSlidersFromState();
    updateHeadStatusUI();
    return true;
  }

  function locateCrownForDetectedFace(faceMetrics) {
    // 若已有抠图遮罩，优先用遮罩扫描真实头发最高点
    if (state.hasMask && state.maskCanvas) {
      const mctx = state.maskCanvas.getContext('2d');
      const mData = mctx.getImageData(0, 0, state.rawWidth, state.rawHeight).data;
      const alpha = new Uint8ClampedArray(state.rawWidth * state.rawHeight);
      for (let i = 0; i < alpha.length; i++) alpha[i] = mData[i * 4 + 3];
      const crown = Engine.estimateCrownYFromAlpha(alpha, state.rawWidth, state.rawHeight, faceMetrics);
      return {
        headTopY: crown.headTopY,
        source: crown.crownSource === 'mask' ? 'auto-mask' : 'auto-estimated',
      };
    }

    // 未抠图（如原图刚上传或美/英护照禁止换底）时，直接用顶部素墙色彩对比扫描头发最高点
    const maxDim = 960;
    const ratio = Math.min(1, maxDim / Math.max(state.rawWidth, state.rawHeight));
    const sw = Math.max(32, Math.round(state.rawWidth * ratio));
    const sh = Math.max(32, Math.round(state.rawHeight * ratio));
    const scanCanvas = document.createElement('canvas');
    scanCanvas.width = sw;
    scanCanvas.height = sh;
    const sctx = scanCanvas.getContext('2d');
    sctx.drawImage(state.rawImage, 0, 0, sw, sh);
    const rgba = sctx.getImageData(0, 0, sw, sh).data;
    const crown = Engine.estimateCrownYFromImageData(rgba, sw, sh, faceMetrics);
    return {
      headTopY: crown.headTopY,
      source: crown.crownSource === 'wall-scan' ? 'auto-wall' : 'auto-estimated',
    };
  }

  async function detectAndAlignHead(token) {
    if (!state.rawImage) return;
    if (!FaceDetector) {
      headMarkers.detected = false;
      headMarkers.source = 'none';
      headMarkers.failReason = 'init-error';
      updateHeadStatusUI();
      redraw();
      return;
    }

    isDetecting = true;
    updateHeadStatusUI();

    const det = await FaceDetector.detectFace(state.rawImage);
    if (token !== detectToken) return; // 已被新上传的照片取代
    isDetecting = false;

    if (!det || !det.ok) {
      headMarkers = {
        detected: false,
        source: 'none',
        failReason: (det && det.reason) || 'no-face',
        headTopY: 0.14,
        foreheadY: null,
        chinY: 0.61,
        faceCenterX: 0.5,
        faceWidthNorm: 0.3,
        eyeY: null,
      };
      fallbackWholeImageFit();
      updateHeadStatusUI();
      redraw();
      return;
    }

    const crown = locateCrownForDetectedFace(det);
    headMarkers = {
      detected: true,
      source: crown.source,
      failReason: null,
      headTopY: crown.headTopY,
      foreheadY: det.foreheadY,
      chinY: det.chinY,
      faceCenterX: det.faceCenterX,
      faceWidthNorm: det.faceWidthNorm,
      eyeY: det.eyeY,
    };

    if (!alignToHeadMarkers()) {
      headMarkers.detected = false;
      headMarkers.source = 'none';
      headMarkers.failReason = 'invalid-head-span';
      fallbackWholeImageFit();
    }
    updateHeadStatusUI();
    redraw();
  }

  function autoFitToSpec() {
    if (!state.rawImage) return;
    if (headMarkers.detected || headMarkers.source === 'manual') {
      if (alignToHeadMarkers()) return;
    }
    fallbackWholeImageFit();
    updateHeadStatusUI();
  }

  function runSmartCutout(silent = false) {
    if (!state.rawImage || !isBgReplaceAllowedNow()) return;
    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = state.rawWidth;
    tempCanvas.height = state.rawHeight;
    tempCanvas.getContext('2d').drawImage(state.rawImage, 0, 0);

    state.maskCanvas = Engine.computeSmartCutoutMask(
      tempCanvas,
      state.tolerance,
      state.featherRadius,
      state.extraSeeds
    );
    state.hasMask = true;

    // 若已自动识别人脸且用户尚未手动拖线，顺便用抠图遮罩复核一次头发最高点
    if (headMarkers.detected && headMarkers.source !== 'manual' && headMarkers.foreheadY !== null) {
      const crown = locateCrownForDetectedFace({
        foreheadY: headMarkers.foreheadY,
        chinY: headMarkers.chinY,
        faceCenterX: headMarkers.faceCenterX,
        faceWidthNorm: headMarkers.faceWidthNorm,
      });
      if (crown.source === 'auto-mask') {
        headMarkers.headTopY = crown.headTopY;
        headMarkers.source = 'auto-mask';
        alignToHeadMarkers();
      }
    }

    if (!silent) showToast(I18n.t(currentLang, 'smartCutoutDone'));
    updateHeadStatusUI();
    redraw();
  }

  function ensureMaskForBrush() {
    if (state.hasMask && state.maskCanvas) return;
    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = state.rawWidth;
    maskCanvas.height = state.rawHeight;
    const mctx = maskCanvas.getContext('2d');
    mctx.fillStyle = '#FFFFFF';
    mctx.fillRect(0, 0, state.rawWidth, state.rawHeight);
    state.maskCanvas = maskCanvas;
    state.hasMask = true;
  }

  function updateBrushUI() {
    const active = state.brushMode !== 'off';
    if (el.brushPanel) el.brushPanel.style.display = active ? 'block' : 'none';
    if (el.manualBrushBtn) el.manualBrushBtn.classList.toggle('active-mode', active);
    if (el.brushKeepBtn) el.brushKeepBtn.classList.toggle('active-mode', state.brushMode === 'keep');
    if (el.brushEraseBtn) el.brushEraseBtn.classList.toggle('active-mode', state.brushMode === 'erase');
    if (el.editorCanvas) el.editorCanvas.classList.toggle('brush-cursor', active);
  }

  function handleImageLoaded(img, opts = {}) {
    detectToken += 1;
    const myToken = detectToken;
    isSamplePhoto = Boolean(opts.isSample);
    isDetecting = false;
    isCalibratingLines = false;
    draggingHandle = null;
    bgRiskConfirmedSpec = null;
    closeBgRiskModal();
    updateCalibrateUI();

    state.rawImage = img;
    state.rawWidth = img.naturalWidth || img.width;
    state.rawHeight = img.naturalHeight || img.height;
    state.hasMask = false;
    state.maskCanvas = null;
    state.extraSeeds = [];
    state.brushMode = 'off';
    updateBrushUI();

    headMarkers = {
      detected: false,
      source: 'none',
      failReason: isSamplePhoto ? 'sample' : null,
      headTopY: 0.14,
      foreheadY: null,
      chinY: 0.61,
      faceCenterX: 0.5,
      faceWidthNorm: 0.3,
      eyeY: null,
    };

    if (el.sampleDemoNotice) el.sampleDemoNotice.hidden = !isSamplePhoto;
    el.editorCard.style.display = 'block';
    el.previewCard.style.display = 'block';

    fallbackWholeImageFit();
    updateBgProhibitUI();
    updateDynamicLabels();
    updateHeadStatusUI();
    redraw();

    if (!isSamplePhoto) {
      showToast(I18n.t(currentLang, 'toastPhotoLoaded'));
      detectAndAlignHead(myToken);
    }
  }

  function getCalibrationOverlay() {
    if (!isCalibratingLines || !state.rawImage) return null;
    const spec = state.selectedSpec;
    const canvasHeadTopY = spec.heightPx / 2 + state.panY + (headMarkers.headTopY - 0.5) * state.rawHeight * state.scale;
    const canvasChinY = spec.heightPx / 2 + state.panY + (headMarkers.chinY - 0.5) * state.rawHeight * state.scale;
    return {
      active: true,
      canvasHeadTopY,
      canvasChinY,
      topLabel: I18n.t(currentLang, 'handleTopLabel'),
      chinLabel: I18n.t(currentLang, 'handleChinLabel'),
    };
  }

  function redraw() {
    if (!state.rawImage) return;
    const spec = state.selectedSpec;

    el.editorCanvas.width = spec.widthPx;
    el.editorCanvas.height = spec.heightPx;
    const editCtx = el.editorCanvas.getContext('2d');

    const rendered = Engine.renderSinglePhoto(state, spec, state.selectedBg);
    if (rendered) editCtx.drawImage(rendered, 0, 0);

    if (state.guideVisible || isCalibratingLines) {
      Engine.drawBiometricGuides(
        editCtx,
        spec.widthPx,
        spec.heightPx,
        spec,
        I18n,
        currentLang,
        getCalibrationOverlay()
      );
    }

    el.singleCanvas.width = spec.widthPx;
    el.singleCanvas.height = spec.heightPx;
    const singleCtx = el.singleCanvas.getContext('2d');
    if (rendered) singleCtx.drawImage(rendered, 0, 0);

    if (rendered) {
      const sheetSource = state.selectedBg === 'transparent'
        ? Engine.renderSinglePhoto(state, spec, 'white')
        : rendered;
      const sheet = Engine.renderPrintSheet(spec, sheetSource, I18n.t(currentLang, spec.nameKey));
      el.sheetCanvas.width = sheet.width;
      el.sheetCanvas.height = sheet.height;
      el.sheetCanvas.getContext('2d').drawImage(sheet, 0, 0);
    }

    updateHeadStatusUI();
  }

  function clientToCanvasCoords(clientX, clientY) {
    const rect = el.editorCanvas.getBoundingClientRect();
    const spec = state.selectedSpec;
    return {
      canvasX: ((clientX - rect.left) / (rect.width || 1)) * spec.widthPx,
      canvasY: ((clientY - rect.top) / (rect.height || 1)) * spec.heightPx,
    };
  }

  function clientToRawCoords(clientX, clientY) {
    const { canvasX, canvasY } = clientToCanvasCoords(clientX, clientY);
    const spec = state.selectedSpec;

    let dx = canvasX - (spec.widthPx / 2 + state.panX);
    let dy = canvasY - (spec.heightPx / 2 + state.panY);
    if (state.rotateDeg) {
      const rad = -(state.rotateDeg * Math.PI) / 180;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const rx = dx * cos - dy * sin;
      const ry = dx * sin + dy * cos;
      dx = rx;
      dy = ry;
    }
    const rawX = dx / state.scale + state.rawWidth / 2;
    const rawY = dy / state.scale + state.rawHeight / 2;
    return { rawX, rawY };
  }

  function pickCalibrationHandle(clientX, clientY) {
    const overlay = getCalibrationOverlay();
    if (!overlay) return null;
    const { canvasY } = clientToCanvasCoords(clientX, clientY);
    const dTop = Math.abs(canvasY - overlay.canvasHeadTopY);
    const dChin = Math.abs(canvasY - overlay.canvasChinY);
    if (dTop <= 24 && dTop <= dChin) return 'top';
    if (dChin <= 24) return 'chin';
    return null;
  }

  function dragCalibrationHandle(clientX, clientY) {
    if (!draggingHandle || !state.rawImage) return;
    const { rawY } = clientToRawCoords(clientX, clientY);
    const normY = Math.max(0.01, Math.min(0.99, rawY / state.rawHeight));
    if (draggingHandle === 'top') {
      headMarkers.headTopY = Math.min(headMarkers.chinY - 0.05, normY);
    } else if (draggingHandle === 'chin') {
      headMarkers.chinY = Math.max(headMarkers.headTopY + 0.05, normY);
    }
    headMarkers.detected = true;
    headMarkers.source = 'manual';
    headMarkers.failReason = null;
    redraw();
  }

  function applyBrushAt(clientX, clientY) {
    if (!state.rawImage || state.brushMode === 'off' || !isBgReplaceAllowedNow()) return;
    ensureMaskForBrush();
    const { rawX, rawY } = clientToRawCoords(clientX, clientY);
    const rawRadius = Math.max(2, state.brushSize / Math.max(0.1, state.scale));
    Engine.paintMaskBrush(state.maskCanvas, rawX, rawY, rawRadius, state.brushMode);
    redraw();
  }

  function bindEvents() {
    el.langSelect.value = currentLang;
    el.langSelect.addEventListener('change', (e) => {
      applyLanguage(e.target.value);
    });

    el.specSelect.addEventListener('change', (e) => {
      const newSpec = Specs.SPECS[e.target.value];
      if (newSpec) {
        state.selectedSpec = newSpec;
        state.selectedBg = newSpec.defaultBg || 'white';
        bgRiskConfirmedSpec = null;
        closeBgRiskModal();
        highlightActiveBgButton();
        updateRiskNotice();
        updateBgProhibitUI();
        updateDynamicLabels();
        autoFitToSpec();
        redraw();
      }
    });

    el.uploadBtn.addEventListener('click', () => el.fileInput.click());
    el.fileInput.addEventListener('change', async (e) => {
      if (e.target.files && e.target.files[0]) {
        try {
          const img = await Engine.loadImageFromFile(e.target.files[0]);
          handleImageLoaded(img, { isSample: false });
        } catch (_) {
          showToast(I18n.t(currentLang, 'toastError'));
        }
      }
    });

    el.dropZone.addEventListener('dragover', (e) => {
      e.preventDefault();
      el.dropZone.classList.add('dragover');
    });
    el.dropZone.addEventListener('dragleave', () => {
      el.dropZone.classList.remove('dragover');
    });
    el.dropZone.addEventListener('drop', async (e) => {
      e.preventDefault();
      el.dropZone.classList.remove('dragover');
      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        try {
          const img = await Engine.loadImageFromFile(e.dataTransfer.files[0]);
          handleImageLoaded(img, { isSample: false });
        } catch (_) {
          showToast(I18n.t(currentLang, 'toastError'));
        }
      }
    });

    el.sampleBtn.addEventListener('click', () => {
      const canvas = Engine.createSamplePortraitCanvas();
      const img = new Image();
      img.onload = () => handleImageLoaded(img, { isSample: true });
      img.src = canvas.toDataURL('image/png');
    });

    el.cameraBtn.addEventListener('click', async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
        const video = document.createElement('video');
        video.srcObject = stream;
        video.autoplay = true;
        video.playsInline = true;

        const modal = document.createElement('div');
        modal.className = 'camera-modal';
        const titleTxt = I18n.t(currentLang, 'cameraBtn');
        modal.innerHTML = `
          <div class="camera-dialog">
            <h3>${titleTxt}</h3>
            <div class="video-wrap"></div>
            <div class="cam-btns">
              <button id="snapBtn" class="btn primary">📷 OK</button>
              <button id="closeCamBtn" class="btn">✕</button>
            </div>
          </div>
        `;
        document.body.appendChild(modal);
        modal.querySelector('.video-wrap').appendChild(video);

        modal.querySelector('#snapBtn').onclick = () => {
          const snapCanvas = document.createElement('canvas');
          snapCanvas.width = video.videoWidth || 640;
          snapCanvas.height = video.videoHeight || 480;
          snapCanvas.getContext('2d').drawImage(video, 0, 0);
          stream.getTracks().forEach(t => t.stop());
          document.body.removeChild(modal);

          const img = new Image();
          img.onload = () => handleImageLoaded(img, { isSample: false });
          img.src = snapCanvas.toDataURL('image/jpeg');
        };

        modal.querySelector('#closeCamBtn').onclick = () => {
          stream.getTracks().forEach(t => t.stop());
          document.body.removeChild(modal);
        };
      } catch (_) {
        showToast(I18n.t(currentLang, 'cameraDenied'));
      }
    });

    // 手动拖线校准头高模式切换
    el.calibrateLinesBtn.addEventListener('click', () => {
      isCalibratingLines = !isCalibratingLines;
      if (isCalibratingLines) {
        state.brushMode = 'off';
        updateBrushUI();
        state.guideVisible = true;
        if (el.guideToggle) el.guideToggle.checked = true;
      }
      updateCalibrateUI();
      redraw();
    });

    el.applyLinesBtn.addEventListener('click', () => {
      headMarkers.detected = true;
      headMarkers.source = 'manual';
      headMarkers.failReason = null;
      alignToHeadMarkers();
      redraw();
    });

    el.exitCalibrateBtn.addEventListener('click', () => {
      isCalibratingLines = false;
      draggingHandle = null;
      updateCalibrateUI();
      redraw();
    });

    // 鼠标拖拽平移 / 拖校准线 / 画笔微调
    el.editorCanvas.addEventListener('mousedown', (e) => {
      if (!state.rawImage) return;
      if (isCalibratingLines) {
        const hit = pickCalibrationHandle(e.clientX, e.clientY);
        if (hit) {
          draggingHandle = hit;
          dragCalibrationHandle(e.clientX, e.clientY);
          return;
        }
      }
      if (state.brushMode !== 'off') {
        isBrushing = true;
        applyBrushAt(e.clientX, e.clientY);
        return;
      }
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      initialPanX = state.panX;
      initialPanY = state.panY;
      el.editorCanvas.style.cursor = 'grabbing';
    });

    window.addEventListener('mousemove', (e) => {
      if (draggingHandle) {
        dragCalibrationHandle(e.clientX, e.clientY);
        return;
      }
      if (isBrushing) {
        applyBrushAt(e.clientX, e.clientY);
        return;
      }
      if (!isDragging) return;
      const rect = el.editorCanvas.getBoundingClientRect();
      const ratioX = rect.width ? (state.selectedSpec.widthPx / rect.width) : 1;
      const ratioY = rect.height ? (state.selectedSpec.heightPx / rect.height) : 1;
      state.panX = initialPanX + (e.clientX - dragStartX) * ratioX;
      state.panY = initialPanY + (e.clientY - dragStartY) * ratioY;
      redraw();
    });

    window.addEventListener('mouseup', () => {
      draggingHandle = null;
      isBrushing = false;
      if (isDragging) {
        isDragging = false;
        el.editorCanvas.style.cursor = isCalibratingLines ? 'ns-resize' : (state.brushMode === 'off' ? 'grab' : 'crosshair');
      }
    });

    // 触摸交互（拖线 / 平移 / 画笔）
    el.editorCanvas.addEventListener('touchstart', (e) => {
      if (!state.rawImage || e.touches.length !== 1) return;
      const t0 = e.touches[0];
      if (isCalibratingLines) {
        const hit = pickCalibrationHandle(t0.clientX, t0.clientY);
        if (hit) {
          draggingHandle = hit;
          dragCalibrationHandle(t0.clientX, t0.clientY);
          return;
        }
      }
      if (state.brushMode !== 'off') {
        isBrushing = true;
        applyBrushAt(t0.clientX, t0.clientY);
        return;
      }
      isDragging = true;
      dragStartX = t0.clientX;
      dragStartY = t0.clientY;
      initialPanX = state.panX;
      initialPanY = state.panY;
    }, { passive: true });

    el.editorCanvas.addEventListener('touchmove', (e) => {
      if (e.touches.length !== 1) return;
      const t0 = e.touches[0];
      if (draggingHandle) {
        dragCalibrationHandle(t0.clientX, t0.clientY);
        return;
      }
      if (isBrushing) {
        applyBrushAt(t0.clientX, t0.clientY);
        return;
      }
      if (!isDragging) return;
      const rect = el.editorCanvas.getBoundingClientRect();
      const ratioX = rect.width ? (state.selectedSpec.widthPx / rect.width) : 1;
      const ratioY = rect.height ? (state.selectedSpec.heightPx / rect.height) : 1;
      state.panX = initialPanX + (t0.clientX - dragStartX) * ratioX;
      state.panY = initialPanY + (t0.clientY - dragStartY) * ratioY;
      redraw();
    }, { passive: true });

    el.editorCanvas.addEventListener('touchend', () => {
      draggingHandle = null;
      isDragging = false;
      isBrushing = false;
    });

    // 滚轮缩放
    el.editorCanvas.addEventListener('wheel', (e) => {
      if (!state.rawImage) return;
      e.preventDefault();
      const delta = e.deltaY > 0 ? -0.05 : 0.05;
      state.scale = Math.max(0.05, Math.min(5.0, state.scale + delta));
      syncSlidersFromState();
      redraw();
    }, { passive: false });

    el.zoomSlider.addEventListener('input', (e) => {
      state.scale = parseFloat(e.target.value) / 100;
      el.zoomVal.textContent = `${e.target.value}%`;
      redraw();
    });

    el.rotateSlider.addEventListener('input', (e) => {
      state.rotateDeg = parseFloat(e.target.value);
      el.rotateVal.textContent = `${e.target.value}°`;
      redraw();
    });

    el.resetBtn.addEventListener('click', () => {
      if (!isSamplePhoto && !headMarkers.detected) {
        detectToken += 1;
        detectAndAlignHead(detectToken);
      } else {
        autoFitToSpec();
        redraw();
      }
    });

    el.guideToggle.addEventListener('change', (e) => {
      state.guideVisible = e.target.checked;
      redraw();
    });

    // 美/英换背景强免责弹窗交互
    if (el.bgRiskCancelBtn) {
      el.bgRiskCancelBtn.addEventListener('click', () => closeBgRiskModal());
    }
    if (el.bgRiskConfirmBtn) {
      el.bgRiskConfirmBtn.addEventListener('click', () => {
        const fn = pendingBgAction;
        bgRiskConfirmedSpec = state.selectedSpec ? state.selectedSpec.id : null;
        closeBgRiskModal();
        if (typeof fn === 'function') fn();
      });
    }
    if (el.bgRiskModal) {
      el.bgRiskModal.addEventListener('click', (e) => {
        if (e.target === el.bgRiskModal) closeBgRiskModal();
      });
    }
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && el.bgRiskModal && !el.bgRiskModal.hidden) {
        closeBgRiskModal();
      }
    });

    el.bgGroup.querySelectorAll('.bg-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetBg = btn.getAttribute('data-bg');
        requireBgRiskConfirm(() => {
          state.selectedBg = targetBg;
          highlightActiveBgButton();
          if (!state.hasMask && state.rawImage) {
            runSmartCutout(true);
          } else {
            redraw();
          }
        });
      });
    });

    el.smartCutoutBtn.addEventListener('click', () => {
      requireBgRiskConfirm(() => runSmartCutout(false));
    });

    el.toleranceSlider.addEventListener('input', (e) => {
      state.tolerance = parseInt(e.target.value, 10);
      el.toleranceVal.textContent = e.target.value;
      if (state.hasMask) runSmartCutout(true);
    });

    el.featherSlider.addEventListener('input', (e) => {
      state.featherRadius = parseInt(e.target.value, 10);
      el.featherVal.textContent = `${e.target.value}px`;
      if (state.hasMask) runSmartCutout(true);
    });

    // 微调画笔切换
    el.manualBrushBtn.addEventListener('click', () => {
      if (state.brushMode !== 'off') {
        state.brushMode = 'off';
        updateBrushUI();
        return;
      }
      requireBgRiskConfirm(() => {
        isCalibratingLines = false;
        updateCalibrateUI();
        state.brushMode = 'erase';
        updateBrushUI();
      });
    });
    el.brushKeepBtn.addEventListener('click', () => {
      state.brushMode = 'keep';
      updateBrushUI();
    });
    el.brushEraseBtn.addEventListener('click', () => {
      state.brushMode = 'erase';
      updateBrushUI();
    });
    el.brushSizeSlider.addEventListener('input', (e) => {
      state.brushSize = parseInt(e.target.value, 10);
      el.brushSizeVal.textContent = `${e.target.value}px`;
    });

    // 导出高清单张 JPG
    el.downloadSingleJpg.addEventListener('click', async () => {
      if (!state.rawImage) return;
      const spec = state.selectedSpec;
      const jpgCanvas = state.selectedBg === 'transparent'
        ? Engine.renderSinglePhoto(state, spec, 'white')
        : el.singleCanvas;
      const filename = `passport_${spec.id}_${spec.widthMm}x${spec.heightMm}mm.jpg`;
      await Engine.downloadCanvasAsImage(jpgCanvas, filename, 'image/jpeg', 0.98);
      showToast(I18n.t(currentLang, 'toastDownloaded'));
    });

    // 导出单张真透明 PNG（美/英规格需先经强免责弹窗确认）
    el.downloadSinglePng.addEventListener('click', () => {
      if (!state.rawImage) return;
      requireBgRiskConfirm(async () => {
        if (!state.hasMask) runSmartCutout(true);
        const spec = state.selectedSpec;
        const transparentCanvas = Engine.renderSinglePhoto(state, spec, 'transparent');
        const filename = `id_photo_${spec.id}_transparent.png`;
        await Engine.downloadCanvasAsImage(transparentCanvas, filename, 'image/png');
        showToast(I18n.t(currentLang, 'toastDownloaded'));
      });
    });

    // 导出 4×6 冲印拼版 JPG
    el.downloadSheetJpg.addEventListener('click', async () => {
      if (!el.sheetCanvas) return;
      const spec = state.selectedSpec;
      const count = spec.printSheetCount || 8;
      const filename = `print_sheet_4x6_${spec.id}_${count}up.jpg`;
      await Engine.downloadCanvasAsImage(el.sheetCanvas, filename, 'image/jpeg', 0.98);
      showToast(I18n.t(currentLang, 'toastDownloaded'));
    });

    el.printBtn.addEventListener('click', () => {
      if (!el.sheetCanvas) return;
      const dataUrl = el.sheetCanvas.toDataURL('image/jpeg', 0.98);
      const printWindow = window.open('', '_blank');
      if (!printWindow) return showToast(I18n.t(currentLang, 'toastError'));
      const titleTxt = I18n.t(currentLang, 'printDirectBtn');
      printWindow.document.write(`
        <!doctype html>
        <html>
        <head>
          <title>${titleTxt}</title>
          <style>
            @page { size: 6in 4in landscape; margin: 0; }
            body { margin: 0; display: flex; align-items: center; justify-content: center; height: 100vh; background: #fff; }
            img { width: 100%; height: 100%; object-fit: contain; }
          </style>
        </head>
        <body>
          <img src="${dataUrl}" onload="window.print(); window.close();" />
        </body>
        </html>
      `);
      printWindow.document.close();
    });
  }

  function highlightActiveBgButton() {
    el.bgGroup.querySelectorAll('.bg-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-bg') === state.selectedBg);
    });
  }

  // 暴露只读状态辅助供自动化测试检查
  window.__ID_PHOTO_STATE__ = () => {
    const m = getCurrentHeadMeasurement();
    return {
      lang: currentLang,
      specId: state.selectedSpec.id,
      prohibitBgReplace: Boolean(state.selectedSpec.prohibitBgReplace),
      bgRiskConfirmed: isBgReplaceAllowedNow(),
      bgRiskModalOpen: Boolean(el.bgRiskModal && !el.bgRiskModal.hidden),
      selectedBg: state.selectedBg,
      hasMask: state.hasMask,
      brushMode: state.brushMode,
      tolerance: state.tolerance,
      featherRadius: state.featherRadius,
      isSamplePhoto,
      isDetecting,
      isCalibratingLines,
      scale: +state.scale.toFixed(4),
      panX: +state.panX.toFixed(2),
      panY: +state.panY.toFixed(2),
      headMarkers: { ...headMarkers },
      headMetrics: m ? {
        ...m,
        specMinMm: state.selectedSpec.headHeightMinMm,
        specMaxMm: state.selectedSpec.headHeightMaxMm,
      } : null,
    };
  };

  document.addEventListener('DOMContentLoaded', () => {
    initElements();
    bindEvents();
    applyLanguage(currentLang);
    highlightActiveBgButton();
    el.sampleBtn.click();
    // 本地 HTTP/HTTPS 下空闲预热人脸检测 WASM，减少首张真人照片等待时间
    if (FaceDetector && FaceDetector.canUseLocalWasm()) {
      setTimeout(() => { FaceDetector.initLandmarker(); }, 200);
    }
  });
})();
