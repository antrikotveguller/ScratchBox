import {
  DEFAULT_THEME,
  MAX_CONFIG_FILE_BYTES,
  MAX_ENGINE_BYTES,
  MAX_IMAGE_FILE_BYTES,
  analyzeConfigSecurityRisks,
  formatMaxMbError,
  getEngineCacheKey,
  isValidImageDataUrl,
  safeFilename,
  stripRiskyConfigOptions
} from './config.js';
import { applyLanguage, detectBrowserLang, t } from './i18n.js';
import {
  computeSha384Sri,
  createProjectController,
  encodeBase64Prefix,
  ensureBase64Chunks,
  fileToDataUrl,
  getEngineCode
} from './project.js';
import { dbSetMany } from './storage.js';
import { buildGeneratedHtml, buildGeneratedHtmlBlob } from './template.js';
import { $, createUI } from './ui.js';
import { buildZipBlob } from './zip.js';

function init() {
  const state = {
    projectName: 'proje.sb3',
    projectBuffer: null,
    projectBase64: null,
    projectExtensionUrls: [],
    detectedTw: null,
    faviconDataUrl: '',
    bgImageDataUrl: '',
    cursorImageDataUrl: '',
    logoDataUrl: '',
    previewBlobUrl: null
  };

  const ui = createUI(state);
  const projectCtrl = createProjectController(state, ui);

  ui.applyTheme(DEFAULT_THEME);

  const initialLang = detectBrowserLang();

  ui.bindTabs();

  ui.syncColorPair($('favBgColor'), $('favBgColorTxt'));
  ui.syncColorPair($('cfgAccent'), $('cfgAccentTxt'));
  ui.syncColorPair($('cfgBg1'), $('cfgBg1Txt'));
  ui.syncColorPair($('cfgBg2'), $('cfgBg2Txt'));

  const bindImageUpload = (buttonId, inputId, onLoad) => {
    $(buttonId)?.addEventListener('click', () => $(inputId)?.click());
    $(inputId)?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        if (file.type && !file.type.startsWith('image/')) {
          throw new Error(t('errUnsupportedType'));
        }
        const dataUrl = await fileToDataUrl(file, MAX_IMAGE_FILE_BYTES);
        if (!isValidImageDataUrl(dataUrl)) {
          throw new Error(t('errUnsupportedType'));
        }
        onLoad(dataUrl);
      } catch (err) {
        ui.showToast(t('errFileRead') + (err?.message || err), 'err');
      } finally {
        e.target.value = '';
      }
    });
  };

  $('cfgTitle')?.addEventListener('input', ui.updateMockPreview);
  $('btnGenEmojiFav')?.addEventListener('click', ui.generateEmojiFavicon);
  bindImageUpload('btnUploadFavicon', 'faviconFileInput', (dataUrl) => {
    state.faviconDataUrl = dataUrl;
    ui.updateMockPreview();
  });
  $('btnClearFavicon')?.addEventListener('click', () => {
    state.faviconDataUrl = '';
    ui.updateMockPreview();
  });

  $('cfgBgType')?.addEventListener('change', () => {
    const v = $('cfgBgType').value;
    if ($('bgColor1Wrap')) $('bgColor1Wrap').style.display = v === 'image' ? 'none' : 'flex';
    if ($('bgColor2Wrap')) $('bgColor2Wrap').style.display = v === 'gradient' ? 'flex' : 'none';
    if ($('bgImageWrap')) $('bgImageWrap').style.display = v === 'image' ? 'flex' : 'none';
  });
  bindImageUpload('btnUploadBg', 'bgFileInput', (dataUrl) => {
    state.bgImageDataUrl = dataUrl;
  });

  $('cfgCursor')?.addEventListener('change', () => {
    if ($('customCursorWrap')) {
      $('customCursorWrap').style.display = $('cfgCursor').value === 'custom' ? 'flex' : 'none';
    }
  });
  bindImageUpload('btnUploadCursor', 'cursorFileInput', (dataUrl) => {
    state.cursorImageDataUrl = dataUrl;
  });

  bindImageUpload('btnUploadLogo', 'logoFileInput', (dataUrl) => {
    state.logoDataUrl = dataUrl;
  });
  $('btnClearLogo')?.addEventListener('click', () => {
    state.logoDataUrl = '';
  });

  const syncCloudModeUI = () => {
    const m = $('cfgCloudMode')?.value || 'local';
    if ($('cloudWsWrap')) $('cloudWsWrap').style.display = m === 'custom' ? 'flex' : 'none';
    if ($('cloudIdWrap')) $('cloudIdWrap').style.display = m === 'none' ? 'none' : 'flex';
    if ($('cloudLocalNote')) $('cloudLocalNote').style.display = m === 'local' ? 'block' : 'none';
  };
  $('cfgCloudMode')?.addEventListener('change', syncCloudModeUI);

  document.querySelectorAll('#resPresets .chip').forEach((ch) => {
    ch.addEventListener('click', () => {
      if ($('cfgWidth')) $('cfgWidth').value = ch.dataset.w;
      if ($('cfgHeight')) $('cfgHeight').value = ch.dataset.h;
      ui.syncResolutionUI();
    });
  });
  $('cfgWidth')?.addEventListener('input', ui.syncResolutionUI);
  $('cfgHeight')?.addEventListener('input', ui.syncResolutionUI);

  const dz = $('dropzone');
  if (dz) {
    dz.addEventListener('click', () => $('projectFileInput')?.click());
    dz.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        $('projectFileInput')?.click();
      }
    });
    dz.addEventListener('dragover', (e) => {
      e.preventDefault();
      dz.classList.add('drag');
    });
    dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
    dz.addEventListener('drop', async (e) => {
      e.preventDefault();
      dz.classList.remove('drag');
      const f = e.dataTransfer?.files?.[0];
      if (f) await projectCtrl.loadLocalFile(f);
    });
  }
  $('projectFileInput')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (f) await projectCtrl.loadLocalFile(f);
    e.target.value = '';
  });

  $('btnLoadRemote')?.addEventListener('click', async () => {
    const raw = $('projectIdInput')?.value.trim() || '';
    if (!raw) return;
    await projectCtrl.loadRemoteProject(raw, $('btnLoadRemote'));
  });

  $('btnApplyTw')?.addEventListener('click', () => {
    ui.applyTurboWarpDetectedSettings(state.detectedTw);
    ui.setStatus(t('msgTwApplied'));
    ui.showToast(t('msgTwApplied'), 'ok');
  });

  let statusClearTimer = null;
  const scheduleStatusClear = (delayMs = 2500) => {
    clearTimeout(statusClearTimer);
    statusClearTimer = setTimeout(() => ui.setStatus(''), delayMs);
  };

  let engineCacheToken = 0;
  let engineCacheAbort = null;
  const cancelEngineCacheDownload = () => {
    engineCacheToken += 1;
    if (engineCacheAbort) {
      try {
        engineCacheAbort.abort();
      } catch {
        // Ignore abort errors
      }
      engineCacheAbort = null;
    }
    const cacheBtn = $('btnCacheEngine');
    if (cacheBtn) cacheBtn.disabled = false;
  };

  $('btnCacheEngine')?.addEventListener('click', async () => {
    clearTimeout(statusClearTimer);
    cancelEngineCacheDownload();
    const token = engineCacheToken;
    const ac = new AbortController();
    engineCacheAbort = ac;
    const cacheBtn = $('btnCacheEngine');
    if (cacheBtn) cacheBtn.disabled = true;
    try {
      let persisted = true;
      await getEngineCode(Boolean($('cfgWithMusic')?.checked), {
        signal: ac.signal,
        setStatus: ui.setStatus,
        showToast: ui.showToast,
        refreshEngineStatus: ui.refreshEngineStatus,
        onPersistResult: (res) => {
          persisted = Boolean(res?.ok);
        }
      });
      if (token !== engineCacheToken) return;
      if (persisted) {
        ui.setStatus(t('msgEngineCached'), 100);
        ui.showToast(t('msgEngineCached'), 'ok');
      } else {
        ui.setStatus(t('msgEngineSessionOnly'), 100);
      }
      scheduleStatusClear();
    } catch (err) {
      if (err?.name === 'AbortError' || token !== engineCacheToken) return;
      ui.showToast(t('errEngineDownload') + (err?.message || err), 'err');
      ui.setStatus('');
    } finally {
      if (engineCacheAbort === ac) {
        engineCacheAbort = null;
      }
      if (token === engineCacheToken && cacheBtn) {
        cacheBtn.disabled = false;
      }
    }
  });

  $('btnLoadLocalEngine')?.addEventListener('click', () => $('engineFileInput')?.click());
  $('engineFileInput')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    cancelEngineCacheDownload();
    try {
      if (f.size > MAX_ENGINE_BYTES) {
        throw new Error(formatMaxMbError(t('errFileTooLarge'), MAX_ENGINE_BYTES));
      }
      const text = await f.text();
      const cacheKey = getEngineCacheKey(Boolean($('cfgWithMusic')?.checked));
      const localSri = await computeSha384Sri(text);
      const saveRes = await dbSetMany([
        [cacheKey, text],
        [`${cacheKey}:local-hash`, localSri]
      ]);
      await ui.refreshEngineStatus();
      if (!saveRes.ok) {
        ui.showToast(saveRes.quotaExceeded ? t('errDbQuota') : t('errDbFallback'), 'warn');
      } else {
        ui.setStatus(t('msgLocalEngineSaved'));
        ui.showToast(t('msgLocalEngineSaved'), 'ok');
      }
    } catch (err) {
      ui.showToast(t('errFileRead') + (err?.message || err), 'err');
    } finally {
      e.target.value = '';
    }
  });
  $('cfgWithMusic')?.addEventListener('change', () => {
    cancelEngineCacheDownload();
    ui.refreshEngineStatus();
  });

  $('btnExportCfg')?.addEventListener('click', () => {
    try {
      ui.downloadBlob(
        new Blob([JSON.stringify(ui.collectConfig(), null, 2)], { type: 'application/json' }),
        'studio-config.json'
      );
    } catch (err) {
      ui.showToast(t('errGeneric') + (err?.message || err), 'err');
    }
  });
  let activeCfgSecCleanup = null;
  const confirmConfigSecurity = (risks) => new Promise((resolve) => {
    const modal = $('cfgSecurityModal');
    const itemJs = $('cfgSecItemCustomJs');
    const itemUnsandboxed = $('cfgSecItemUnsandboxed');
    const btnSafe = $('btnCfgSecSafe');
    const btnAllow = $('btnCfgSecAllow');
    const btnCancel = $('btnCfgSecCancel');
    if (!modal || !btnSafe || !btnAllow || !btnCancel) {
      resolve('safe');
      return;
    }
    if (activeCfgSecCleanup) {
      activeCfgSecCleanup('cancel');
    }
    if (itemJs) itemJs.hidden = !risks.hasCustomJs;
    if (itemUnsandboxed) itemUnsandboxed.hidden = !risks.hasUnsandboxed;

    let done = false;
    const finish = (choice) => {
      if (done) return;
      done = true;
      modal.classList.remove('open');
      btnSafe.removeEventListener('click', onSafe);
      btnAllow.removeEventListener('click', onAllow);
      btnCancel.removeEventListener('click', onCancel);
      modal.removeEventListener('click', onBackdrop);
      document.removeEventListener('keydown', onKeydown);
      if (activeCfgSecCleanup === finish) activeCfgSecCleanup = null;
      resolve(choice);
    };
    const onSafe = () => finish('safe');
    const onAllow = () => finish('allow');
    const onCancel = () => finish('cancel');
    const onBackdrop = (ev) => { if (ev.target === modal) finish('cancel'); };
    const onKeydown = (ev) => { if (ev.key === 'Escape') finish('cancel'); };

    activeCfgSecCleanup = finish;
    btnSafe.addEventListener('click', onSafe);
    btnAllow.addEventListener('click', onAllow);
    btnCancel.addEventListener('click', onCancel);
    modal.addEventListener('click', onBackdrop);
    document.addEventListener('keydown', onKeydown);
    modal.classList.add('open');
    btnSafe.focus();
  });

  $('btnImportCfg')?.addEventListener('click', () => $('cfgFileInput')?.click());
  $('cfgFileInput')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      if (f.size > MAX_CONFIG_FILE_BYTES) {
        throw new Error(formatMaxMbError(t('errFileTooLarge'), MAX_CONFIG_FILE_BYTES));
      }
      const text = await f.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(t('errInvalidJson'));
      }
      const risks = analyzeConfigSecurityRisks(parsed);
      if (risks.hasRisk) {
        const decision = await confirmConfigSecurity(risks);
        if (decision === 'cancel') return;
        if (decision === 'safe') {
          ui.applyConfig(stripRiskyConfigOptions(parsed));
          ui.setStatus(t('msgConfigLoadedSafe'));
          ui.showToast(t('msgConfigLoadedSafe'), 'warn');
          return;
        }
      }
      ui.applyConfig(parsed);
      ui.setStatus(t('msgConfigLoaded'));
      ui.showToast(t('msgConfigLoaded'), 'ok');
    } catch (err) {
      ui.showToast(t('errInvalidJson') + (err?.message ? ` (${err.message})` : ''), 'err');
    } finally {
      e.target.value = '';
    }
  });

  const exportButtons = ['btnExportOffline', 'btnExportCdn', 'btnExportZip']
    .map((id) => $(id))
    .filter(Boolean);
  let exportInProgress = false;
  let liveTestToken = 0;
  let viewSourceToken = 0;

  const setExportBusy = (busy) => {
    exportInProgress = busy;
    for (const btn of exportButtons) {
      btn.disabled = busy;
    }
  };

  const runExport = async (errKey, task) => {
    if (!state.projectBuffer) return ui.showToast(t('msgNoProject'), 'err');
    if (exportInProgress) return;
    clearTimeout(statusClearTimer);
    setExportBusy(true);
    const snapshot = {
      projectBuffer: state.projectBuffer,
      projectName: state.projectName,
      projectExtensionUrls: Array.isArray(state.projectExtensionUrls) ? [...state.projectExtensionUrls] : [],
      faviconDataUrl: state.faviconDataUrl,
      config: ui.collectConfig(),
      templateOptions: ui.getTemplateOptions(),
      withMusic: Boolean($('cfgWithMusic')?.checked)
    };
    try {
      await task(snapshot);
      ui.setStatus(t('msgDone'), 100);
      ui.showToast(t('msgDone'), 'ok');
      scheduleStatusClear();
    } catch (err) {
      const msg = err instanceof RangeError ? t('errMemoryLimit') : (err?.message || err);
      ui.showToast(t(errKey) + msg, 'err');
      ui.setStatus('');
    } finally {
      setExportBusy(false);
    }
  };

  $('btnExportOffline')?.addEventListener('click', () =>
    runExport('errGeneric', async (snap) => {
      ui.setStatus(t('msgBuilding'), 35);
      let b64Chunks = [];
      try {
        const [chunks, engineCode] = await Promise.all([
          ensureBase64Chunks(state, snap.projectBuffer),
          getEngineCode(snap.withMusic, {
            setStatus: ui.setStatus,
            showToast: ui.showToast,
            refreshEngineStatus: ui.refreshEngineStatus
          })
        ]);
        b64Chunks = chunks;
        ui.setStatus(t('msgBuilding'), 85);
        const blob = buildGeneratedHtmlBlob(snap.config, {
          ...snap.templateOptions,
          mode: 'offline',
          engineCode,
          base64Chunks: b64Chunks,
          projectExtensions: snap.projectExtensionUrls
        });
        b64Chunks.length = 0;
        ui.downloadBlob(blob, safeFilename(snap.config.title, 'html'));
      } finally {
        b64Chunks.length = 0;
      }
    })
  );

  $('btnExportCdn')?.addEventListener('click', () =>
    runExport('errGeneric', async (snap) => {
      ui.setStatus(t('msgBuilding'), 60);
      let b64Chunks = [];
      try {
        b64Chunks = await ensureBase64Chunks(state, snap.projectBuffer);
        const blob = buildGeneratedHtmlBlob(snap.config, {
          ...snap.templateOptions,
          mode: 'cdn',
          base64Chunks: b64Chunks,
          projectExtensions: snap.projectExtensionUrls
        });
        b64Chunks.length = 0;
        ui.downloadBlob(blob, safeFilename(snap.config.title, 'cdn.html'));
      } finally {
        b64Chunks.length = 0;
      }
    })
  );

  $('btnExportZip')?.addEventListener('click', () =>
    runExport('errZip', async (snap) => {
      ui.setStatus(t('msgBuilding'), 35);
      const engineCode = await getEngineCode(snap.withMusic, {
        setStatus: ui.setStatus,
        showToast: ui.showToast,
        refreshEngineStatus: ui.refreshEngineStatus
      });
      const entries = [
        { name: 'scaffolding.js', data: engineCode },
        { name: 'project.sb3', data: new Uint8Array(snap.projectBuffer) }
      ];
      try {
        let favHref = '';
        if (snap.faviconDataUrl && isValidImageDataUrl(snap.faviconDataUrl)) {
          const res = await fetch(snap.faviconDataUrl);
          entries.push({ name: 'favicon.png', data: new Uint8Array(await res.arrayBuffer()) });
          favHref = 'favicon.png';
        }
        const html = buildGeneratedHtml(snap.config, {
          ...snap.templateOptions,
          mode: 'zip',
          projectFilename: 'project.sb3',
          faviconHref: favHref,
          projectExtensions: snap.projectExtensionUrls
        });
        entries.unshift({ name: 'index.html', data: html });
        const zip = await buildZipBlob(entries);
        entries.length = 0;
        ui.downloadBlob(zip, safeFilename(snap.config.title, 'zip'));
      } finally {
        entries.length = 0;
      }
    })
  );

  $('btnLiveTest')?.addEventListener('click', async () => {
    if (!state.projectBuffer) return ui.showToast(t('msgNoProject'), 'err');
    const token = ++liveTestToken;
    const snapBuffer = state.projectBuffer;
    const snapConfig = ui.collectConfig();
    const snapExtensions = Array.isArray(state.projectExtensionUrls) ? [...state.projectExtensionUrls] : [];
    const withMusic = Boolean($('cfgWithMusic')?.checked);
    let b64Chunks = [];
    try {
      ui.setStatus(t('msgPreparingTest'), 45);
      let cached = null;
      try {
        cached = await getEngineCode(withMusic, {
          setStatus: ui.setStatus,
          showToast: ui.showToast,
          refreshEngineStatus: ui.refreshEngineStatus
        });
      } catch (engineErr) {
        if (String(engineErr?.message || '') === t('errEngineIntegrity')) {
          throw engineErr;
        }
        cached = null;
      }
      if (token !== liveTestToken || state.projectBuffer !== snapBuffer) return;
      b64Chunks = await ensureBase64Chunks(state, snapBuffer);
      if (token !== liveTestToken || state.projectBuffer !== snapBuffer) return;
      const blob = cached
        ? buildGeneratedHtmlBlob(snapConfig, ui.getTemplateOptions({ mode: 'offline', engineCode: cached, base64Chunks: b64Chunks, projectExtensions: snapExtensions }))
        : buildGeneratedHtmlBlob(snapConfig, ui.getTemplateOptions({ mode: 'cdn', base64Chunks: b64Chunks, projectExtensions: snapExtensions }));
      b64Chunks.length = 0;

      const prevBlobUrl = state.previewBlobUrl;
      state.previewBlobUrl = URL.createObjectURL(blob);

      if ($('previewPlaceholder')) $('previewPlaceholder').style.display = 'none';
      const iframe = $('previewIframe');
      if (iframe) {
        iframe.style.display = 'block';
        iframe.setAttribute('sandbox', 'allow-scripts allow-pointer-lock allow-forms allow-modals');
        ui.attachPreviewErrorHandler(iframe, () => {
          ui.showToast(t('errPreview'), 'err');
        });
        iframe.src = 'about:blank';
        iframe.src = state.previewBlobUrl;
      }
      if (prevBlobUrl) URL.revokeObjectURL(prevBlobUrl);
      if ($('btnStopTest')) $('btnStopTest').style.display = 'inline-flex';
      if ($('btnFsTest')) $('btnFsTest').style.display = 'inline-flex';
      ui.setStatus('');
    } catch (err) {
      if (token === liveTestToken) {
        const msg = err instanceof RangeError ? t('errMemoryLimit') : (err?.message || err);
        ui.showToast(t('errPreview') + msg, 'err');
        ui.setStatus('');
      }
    } finally {
      b64Chunks.length = 0;
    }
  });

  $('btnFsTest')?.addEventListener('click', () => {
    const iframe = $('previewIframe');
    if (iframe && iframe.requestFullscreen) {
      iframe.requestFullscreen().catch(() => {});
    }
  });

  $('btnStopTest')?.addEventListener('click', () => {
    liveTestToken++;
    ui.stopPreview();
  });

  $('btnViewSource')?.addEventListener('click', async () => {
    if (!state.projectBuffer) return ui.showToast(t('msgNoProject'), 'err');
    const token = ++viewSourceToken;
    const snapBuffer = state.projectBuffer;
    const snapConfig = ui.collectConfig();
    const snapExtensions = Array.isArray(state.projectExtensionUrls) ? [...state.projectExtensionUrls] : [];
    const snapTemplateOpts = ui.getTemplateOptions({ projectExtensions: snapExtensions });
    let chunks = [];
    try {
      const MAX_SOURCE_PREVIEW_BINARY = 3 * 1024 * 1024;
      const isTruncated = snapBuffer.byteLength > MAX_SOURCE_PREVIEW_BINARY;
      let previewB64;
      if (isTruncated) {
        previewB64 = encodeBase64Prefix(snapBuffer, 49152);
      } else {
        chunks = await ensureBase64Chunks(state, snapBuffer);
        previewB64 = chunks.join('');
        chunks.length = 0;
      }
      if (token !== viewSourceToken || state.projectBuffer !== snapBuffer) return;
      if ($('codeViewArea')) {
        let html = buildGeneratedHtml(snapConfig, {
          ...snapTemplateOpts,
          mode: 'cdn',
          base64Data: previewB64
        });
        if (isTruncated) {
          html = html.replace(
            '<script id="tw-project-b64" type="text/plain">',
            '<!-- [ScratchBox] Base64 payload truncated for preview -->\n<script id="tw-project-b64" type="text/plain">'
          );
          ui.showToast(t('msgSourceTooLarge'), 'warn');
        }
        $('codeViewArea').value = html;
      }
      $('codeModal')?.classList.add('open');
    } catch (err) {
      if (token === viewSourceToken) {
        const msg = err instanceof RangeError ? t('errMemoryLimit') : (err?.message || err);
        ui.showToast(t('errGeneric') + msg, 'err');
      }
    } finally {
      chunks.length = 0;
    }
  });

  $('btnCloseModal')?.addEventListener('click', () => $('codeModal')?.classList.remove('open'));
  $('btnCopyCode')?.addEventListener('click', async () => {
    const code = $('codeViewArea')?.value || '';
    try {
      if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(code);
      if ($('btnCopyCode')) {
        $('btnCopyCode').textContent = t('btnCopied');
        setTimeout(() => {
          if ($('btnCopyCode')) $('btnCopyCode').textContent = t('btnCopy');
        }, 1500);
      }
    } catch {
      ui.showToast(t('errClipboard'), 'err');
    }
  });

  const cleanupOnUnload = () => {
    clearTimeout(statusClearTimer);
    cancelEngineCacheDownload();
    ui.stopPreview();
  };
  window.addEventListener('beforeunload', cleanupOnUnload);
  window.addEventListener('pagehide', cleanupOnUnload);

  ui.generateEmojiFavicon();
  const consoleFs = initConsoleFullscreen(ui);
  applyLanguage(initialLang, {
    onAfterApply: () => {
      ui.updateMockPreview();
      ui.refreshEngineStatus();
      consoleFs.syncUI();
    }
  });
  ui.syncResolutionUI();
  syncCloudModeUI();
  initPowerSwitch();
  initPwaFeatures(ui);
  registerServiceWorker();
}

function playPowerChime(isOn) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = isOn ? [523.25, 659.25, 783.99, 1046.5] : [440, 329.63];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.085);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.05, now + idx * 0.085 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.085 + 0.19);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.085);
      osc.stop(now + idx * 0.085 + 0.22);
    });
    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 850);
  } catch {
    // Ignore audio context errors
  }
}

function initPowerSwitch() {
  const btn = $('btnPowerSwitch');
  const bootOverlay = $('bootOverlay');
  const bootDevPrefix = $('bootDevPrefix');
  const bootStatus = $('bootStatus');
  if (!btn) return;

  const BOOT_DURATION_MS = 5400;
  const CLOSE_DURATION_MS = 460;
  const lcdStudio = document.querySelector('.studio');
  let state = 'off'; // 'on' | 'closing' | 'off' | 'booting'
  let bootTimer = null;
  let closeTimer = null;

  const prefersReducedMotion = () =>
    Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const applyBootLanguage = () => {
    const lang = detectBrowserLang();
    if (bootDevPrefix) bootDevPrefix.textContent = t('bootDevPrefix', lang);
    if (bootStatus) bootStatus.textContent = t('bootStatus', lang);
  };

  const resetBootAnimations = () => {
    if (!bootOverlay) return;
    bootOverlay.style.display = 'none';
    void bootOverlay.offsetWidth;
    bootOverlay.style.display = '';
  };

  const syncPowerControls = () => {
    const isActive = state === 'on' || state === 'booting';
    document.body.dataset.power = state;
    btn.setAttribute('aria-pressed', String(isActive));
    const key = isActive ? 'powerOn' : 'powerOff';
    const powerLabelText = `${t('powerLabel')}: ${t(key)}`;
    btn.setAttribute('aria-label', powerLabelText);
    btn.setAttribute('title', powerLabelText);
    if (lcdStudio) {
      lcdStudio.inert = state !== 'on';
    }
    if (bootOverlay) {
      bootOverlay.setAttribute('aria-hidden', state === 'booting' ? 'false' : 'true');
    }
  };

  const setPower = (nextState, withChime = false) => {
    clearTimeout(bootTimer);
    clearTimeout(closeTimer);
    bootTimer = null;
    closeTimer = null;

    state = nextState;

    if (nextState === 'booting') {
      applyBootLanguage();
      resetBootAnimations();
      syncPowerControls();
      if (withChime) playPowerChime(true);
      const duration = prefersReducedMotion() ? 450 : BOOT_DURATION_MS;
      bootTimer = setTimeout(() => {
        setPower('on');
      }, duration);
      return;
    }

    if (nextState === 'closing') {
      syncPowerControls();
      if (withChime) playPowerChime(false);
      const closeDuration = prefersReducedMotion() ? 200 : CLOSE_DURATION_MS;
      closeTimer = setTimeout(() => {
        setPower('off');
      }, closeDuration);
      return;
    }

    syncPowerControls();
  };

  btn.addEventListener('click', () => {
    if (state === 'off' || state === 'closing') {
      setPower('booting', true);
    } else {
      setPower('closing', true);
    }
  });

  applyBootLanguage();
  setPower('off');
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const isDevServe = typeof __IS_PRODUCTION_BUILD__ !== 'undefined' && !__IS_PRODUCTION_BUILD__;
  if (isDevServe) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => regs.forEach((r) => r.unregister().catch(() => {})))
      .catch(() => {});
    return;
  }

  const { protocol, hostname } = window.location;
  const isLocalhost =
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
  if (protocol !== 'https:' && !isLocalhost) return;

  const doRegister = () => {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'redundant') {
              console.warn('[ScratchBox SW] Installing worker became redundant before activation.');
            }
          });
        });
        reg.update().catch((err) => {
          console.warn('[ScratchBox SW] Update check failed:', err?.message || err);
        });
      })
      .catch((err) => {
        console.warn('[ScratchBox SW] Registration failed:', err?.message || err);
      });
  };
  if (document.readyState === 'complete') {
    doRegister();
  } else {
    window.addEventListener('load', doRegister, { once: true });
  }
}

function initPwaFeatures(ui) {
  const installBtn = $('btnInstallPwa');
  const iosModal = $('iosInstallModal');
  const closeIosBtn = $('btnCloseIosModal');
  const offlineBanner = $('offlineBanner');

  let deferredPrompt = null;

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;
  const isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent || '');

  const syncInstallButton = () => {
    if (!installBtn) return;
    if (isStandalone) {
      installBtn.hidden = true;
      return;
    }
    installBtn.hidden = !(deferredPrompt || isIOS);
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    syncInstallButton();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    if (installBtn) installBtn.hidden = true;
    ui.showToast(t('msgPwaInstalled'), 'ok');
  });

  installBtn?.addEventListener('click', async () => {
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === 'accepted') {
          deferredPrompt = null;
          installBtn.hidden = true;
        }
      } catch {
        // Ignore prompt errors
      }
      return;
    }
    if (isIOS && iosModal) {
      iosModal.classList.add('open');
    }
  });

  closeIosBtn?.addEventListener('click', () => iosModal?.classList.remove('open'));
  iosModal?.addEventListener('click', (e) => {
    if (e.target === iosModal) iosModal.classList.remove('open');
  });

  const syncOnlineState = () => {
    if (!offlineBanner) return;
    offlineBanner.hidden = navigator.onLine !== false;
  };
  window.addEventListener('online', syncOnlineState);
  window.addEventListener('offline', syncOnlineState);

  syncInstallButton();
  syncOnlineState();
}

function initConsoleFullscreen(ui) {
  const btn = $('btnConsoleFs');
  const root = $('consoleRoot');
  const enterIcon = btn?.querySelector('.ico-fs-enter');
  const exitIcon = btn?.querySelector('.ico-fs-exit');

  const getFullscreenEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  const isApiSupported = () => {
    if (!root) return false;
    const canRequest = typeof root.requestFullscreen === 'function' || typeof root.webkitRequestFullscreen === 'function';
    const enabled =
      document.fullscreenEnabled !== false &&
      document.webkitFullscreenEnabled !== false;
    return canRequest && enabled;
  };
  const isConsoleFs = () => getFullscreenEl() === root;

  const syncUI = () => {
    const active = isConsoleFs();
    document.body.dataset.consoleFs = active ? 'on' : 'off';
    if (root) root.classList.toggle('is-fullscreen', active);
    if (!btn) return;
    const labelKey = active ? 'consoleFsExit' : 'consoleFsEnter';
    const label = t(labelKey);
    btn.setAttribute('aria-pressed', String(active));
    btn.setAttribute('title', label);
    btn.setAttribute('aria-label', label);
    btn.setAttribute('data-i18n-title', labelKey);
    if (enterIcon) enterIcon.hidden = active;
    if (exitIcon) exitIcon.hidden = !active;
  };

  const exitAnyFullscreen = async () => {
    if (typeof document.exitFullscreen === 'function') {
      await document.exitFullscreen();
    } else if (typeof document.webkitExitFullscreen === 'function') {
      await document.webkitExitFullscreen();
    }
  };

  const enterConsoleFullscreen = async () => {
    if (typeof root.requestFullscreen === 'function') {
      await root.requestFullscreen();
    } else if (typeof root.webkitRequestFullscreen === 'function') {
      await root.webkitRequestFullscreen();
    }
  };

  btn?.addEventListener('click', async () => {
    if (!isApiSupported()) {
      ui.showToast(t('msgFsUnsupported'), 'warn');
      return;
    }
    try {
      if (isConsoleFs()) {
        await exitAnyFullscreen();
      } else {
        if (getFullscreenEl()) {
          await exitAnyFullscreen();
        }
        await enterConsoleFullscreen();
      }
    } catch {
      ui.showToast(t('msgFsError'), 'warn');
    } finally {
      syncUI();
    }
  });

  document.addEventListener('fullscreenchange', syncUI);
  document.addEventListener('webkitfullscreenchange', syncUI);
  syncUI();

  return { syncUI };
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
