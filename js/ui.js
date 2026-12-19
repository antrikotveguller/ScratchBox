import {
  DEFAULT_THEME,
  MAX_CLONES_LIMIT,
  THEMES,
  getEngineCacheKey,
  isInsecureWsUrl,
  normalizeConfig,
  parseIntegerInRange,
  safeFilename
} from './config.js';
import { getCurrentLang, t } from './i18n.js';
import { dbGet } from './storage.js';

export const $ = (id) => document.getElementById(id);

export function createUI(state) {
  let refreshEngineStatusToken = 0;
  let activePreviewErrorHandler = null;
  let activePreviewErrorTarget = null;

  function showToast(msg, type = 'ok') {
    const wrap = $('toast-wrap');
    if (!wrap) return;
    const el = document.createElement('div');
    el.className = `toast-item ${type}`;
    el.textContent = msg;
    wrap.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 4500);
  }

  function setStatus(msg, progress = null) {
    const log = $('statusLog');
    const wrap = $('progressWrap');
    const bar = $('progressBar');
    if (log) log.textContent = msg || '';
    if (!wrap || !bar) return;
    if (progress === null) {
      wrap.style.display = 'none';
    } else {
      wrap.style.display = 'block';
      bar.style.width = `${Math.max(0, Math.min(100, progress))}%`;
    }
  }

  function applyTheme(theme) {
    const validTheme = THEMES.includes(theme) ? theme : DEFAULT_THEME;
    document.body.setAttribute('data-theme', validTheme);
    return validTheme;
  }

  function syncColorPair(colorEl, textEl) {
    if (!colorEl || !textEl) return;
    colorEl.addEventListener('input', () => {
      textEl.value = colorEl.value;
    });
    textEl.addEventListener('input', () => {
      if (/^#[0-9a-f]{6}$/i.test(textEl.value.trim())) {
        colorEl.value = textEl.value.trim();
      }
    });
  }

  function setSelectWithDynamicOption(selectEl, rawValue) {
    if (!selectEl) return;
    const valStr = String(rawValue);
    const hasOption = Array.from(selectEl.options).some((opt) => opt.value === valStr);
    const existingCustom = selectEl.querySelector('option[data-custom-opt="true"]');
    if (existingCustom && existingCustom.value !== valStr) {
      existingCustom.remove();
    }
    if (!hasOption) {
      const opt = document.createElement('option');
      opt.value = valStr;
      opt.textContent = valStr;
      opt.setAttribute('data-custom-opt', 'true');
      selectEl.appendChild(opt);
    }
    selectEl.value = valStr;
  }

  function updateMockPreview() {
    const titleEl = $('cfgTitle');
    const mockTitle = $('mockTabTitle');
    const studioFav = $('studio-favicon');
    const favImg = $('favPreviewImg');
    const mockFav = $('mockTabFavicon');

    const title = (titleEl && titleEl.value) || 'Scratch Game';
    if (mockTitle) mockTitle.textContent = title;
    const fav = state.faviconDataUrl || (studioFav ? studioFav.href : '');
    if (favImg && favImg.getAttribute('src') !== fav && favImg.src !== fav) favImg.src = fav;
    if (mockFav && mockFav.getAttribute('src') !== fav && mockFav.src !== fav) mockFav.src = fav;
  }

  function generateEmojiFavicon() {
    const ch = ($('favEmojiInput')?.value || 'A').trim();
    const bg = $('favBgColor')?.value || '#ff4c4c';
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.fillStyle = bg;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(0, 0, 128, 128, 28);
      else ctx.rect(0, 0, 128, 128);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 72px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, 64, 67);
      state.faviconDataUrl = c.toDataURL('image/png');
    }
    updateMockPreview();
  }

  function syncResolutionUI() {
    const w = parseIntegerInRange($('cfgWidth')?.value, 480, 1, 7680);
    const h = parseIntegerInRange($('cfgHeight')?.value, 360, 1, 4320);
    const badge = $('previewRatioBadge');
    const box = $('previewBox');
    if (badge) badge.textContent = `${w} × ${h}`;
    if (box) {
      box.style.aspectRatio = `${w} / ${h}`;
      box.style.setProperty('--stage-ar', String(w / h));
    }
    document.querySelectorAll('#resPresets .chip').forEach((ch) => {
      ch.classList.toggle('active', Number(ch.dataset.w) === w && Number(ch.dataset.h) === h);
    });
  }

  async function refreshEngineStatus() {
    const token = ++refreshEngineStatusToken;
    const dot = $('engineDot');
    const txt = $('engineStatusText');
    if (!dot || !txt) return;
    const cached = await dbGet(getEngineCacheKey(Boolean($('cfgWithMusic')?.checked)));
    if (token !== refreshEngineStatusToken) return;
    dot.classList.toggle('ok', Boolean(cached));
    txt.textContent = cached ? t('msgEngineCached') : t('msgEngineOnline');
  }

  function collectConfig() {
    const extLines = ($('cfgExtensions')?.value || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const maxClonesRaw = $('cfgMaxClones')?.value ?? 'Infinity';
    const cloudMode = $('cfgCloudMode')?.value;
    const rawCloudWs = $('cfgCloudWs')?.value.trim() || '';
    const isHttps = typeof location !== 'undefined' && location.protocol === 'https:';
    if (cloudMode === 'custom' && isHttps && isInsecureWsUrl(rawCloudWs)) {
      showToast(t('warnInsecureWsBlocked'), 'warn');
    }

    return normalizeConfig({
      title: $('cfgTitle')?.value.trim() || 'Scratch Game',
      description: $('cfgDesc')?.value.trim() || '',
      favicon: state.faviconDataUrl,
      accent: $('cfgAccent')?.value,
      bgType: $('cfgBgType')?.value,
      bg1: $('cfgBg1')?.value,
      bg2: $('cfgBg2')?.value,
      bgImage: state.bgImageDataUrl,
      cursor: $('cfgCursor')?.value,
      cursorImage: state.cursorImageDataUrl,
      width: parseIntegerInRange($('cfgWidth')?.value, 480, 1, 7680),
      height: parseIntegerInRange($('cfgHeight')?.value, 360, 1, 4320),
      resizeMode: $('cfgResizeMode')?.value,
      maxTexture: parseIntegerInRange($('cfgMaxTexture')?.value, 4096, 256, 16384),
      fps: parseIntegerInRange($('cfgFps')?.value, 60, 0, 500),
      maxClones: maxClonesRaw === 'Infinity' ? null : parseIntegerInRange(maxClonesRaw, 300, 1, MAX_CLONES_LIMIT),
      compiler: Boolean($('cfgCompiler')?.checked),
      interpolation: Boolean($('cfgInterpolation')?.checked),
      hqPen: Boolean($('cfgHqPen')?.checked),
      turbo: Boolean($('cfgTurbo')?.checked),
      disableFencing: Boolean($('cfgDisableFencing')?.checked),
      removeMisc: Boolean($('cfgRemoveMisc')?.checked),
      warpTimer: Boolean($('cfgWarpTimer')?.checked),
      controlBar: $('cfgControlBar')?.value,
      username: $('cfgUsername')?.value || t('defaultUsername'),
      showFlag: Boolean($('cfgShowFlag')?.checked),
      showPause: Boolean($('cfgShowPause')?.checked),
      showFullscreen: Boolean($('cfgShowFullscreen')?.checked),
      showFps: Boolean($('cfgShowFps')?.checked),
      autoplay: Boolean($('cfgAutoplay')?.checked),
      loadText: $('cfgLoadText')?.value || t('defaultLoadText'),
      logo: state.logoDataUrl,
      cloudMode,
      cloudWs: rawCloudWs,
      cloudId: $('cfgCloudId')?.value.trim() || 'tw-game',
      touchControls: Boolean($('cfgTouchControls')?.checked),
      dpadKeys: $('cfgDpadKeys')?.value,
      touchA: $('cfgTouchA')?.value.trim() || 'Space',
      touchB: $('cfgTouchB')?.value.trim() || 'KeyZ',
      unsandboxed: Boolean($('cfgUnsandboxed')?.checked),
      extensions: extLines,
      customCss: $('cfgCustomCss')?.value || '',
      customJs: $('cfgCustomJs')?.value || '',
      withMusic: Boolean($('cfgWithMusic')?.checked)
    });
  }

  function applyConfig(rawConfig) {
    if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) return;
    const has = (k) => Object.prototype.hasOwnProperty.call(rawConfig, k);
    const c = normalizeConfig({ ...collectConfig(), ...rawConfig });

    if (has('title') && $('cfgTitle')) $('cfgTitle').value = c.title;
    if (has('description') && $('cfgDesc')) $('cfgDesc').value = c.description;
    if (has('favicon')) state.faviconDataUrl = c.favicon;
    if (has('accent') && $('cfgAccent') && $('cfgAccentTxt')) {
      $('cfgAccent').value = c.accent;
      $('cfgAccentTxt').value = c.accent;
    }
    if (has('bgType') && $('cfgBgType')) {
      $('cfgBgType').value = c.bgType;
      $('cfgBgType').dispatchEvent(new Event('change'));
    }
    if (has('bg1') && $('cfgBg1') && $('cfgBg1Txt')) {
      $('cfgBg1').value = c.bg1;
      $('cfgBg1Txt').value = c.bg1;
    }
    if (has('bg2') && $('cfgBg2') && $('cfgBg2Txt')) {
      $('cfgBg2').value = c.bg2;
      $('cfgBg2Txt').value = c.bg2;
    }
    if (has('bgImage')) state.bgImageDataUrl = c.bgImage;
    if (has('cursor') && $('cfgCursor')) {
      $('cfgCursor').value = c.cursor;
      $('cfgCursor').dispatchEvent(new Event('change'));
    }
    if (has('cursorImage')) state.cursorImageDataUrl = c.cursorImage;
    if (has('width') && $('cfgWidth')) $('cfgWidth').value = c.width;
    if (has('height') && $('cfgHeight')) $('cfgHeight').value = c.height;
    if (has('resizeMode') && $('cfgResizeMode')) $('cfgResizeMode').value = c.resizeMode;
    if (has('maxTexture') && $('cfgMaxTexture')) {
      setSelectWithDynamicOption($('cfgMaxTexture'), String(c.maxTexture));
    }
    if (has('fps') && $('cfgFps')) $('cfgFps').value = c.fps;
    if (has('maxClones') && $('cfgMaxClones')) {
      setSelectWithDynamicOption($('cfgMaxClones'), c.maxClones === null ? 'Infinity' : String(c.maxClones));
    }
    if (has('compiler') && $('cfgCompiler')) $('cfgCompiler').checked = c.compiler;
    if (has('interpolation') && $('cfgInterpolation')) $('cfgInterpolation').checked = c.interpolation;
    if (has('hqPen') && $('cfgHqPen')) $('cfgHqPen').checked = c.hqPen;
    if (has('turbo') && $('cfgTurbo')) $('cfgTurbo').checked = c.turbo;
    if (has('disableFencing') && $('cfgDisableFencing')) $('cfgDisableFencing').checked = c.disableFencing;
    if (has('removeMisc') && $('cfgRemoveMisc')) $('cfgRemoveMisc').checked = c.removeMisc;
    if (has('warpTimer') && $('cfgWarpTimer')) $('cfgWarpTimer').checked = c.warpTimer;
    if (has('controlBar') && $('cfgControlBar')) $('cfgControlBar').value = c.controlBar;
    if (has('username') && $('cfgUsername')) $('cfgUsername').value = c.username;
    if (has('showFlag') && $('cfgShowFlag')) $('cfgShowFlag').checked = c.showFlag;
    if (has('showPause') && $('cfgShowPause')) $('cfgShowPause').checked = c.showPause;
    if (has('showFullscreen') && $('cfgShowFullscreen')) $('cfgShowFullscreen').checked = c.showFullscreen;
    if (has('showFps') && $('cfgShowFps')) $('cfgShowFps').checked = c.showFps;
    if (has('autoplay') && $('cfgAutoplay')) $('cfgAutoplay').checked = c.autoplay;
    if (has('loadText') && $('cfgLoadText')) $('cfgLoadText').value = c.loadText;
    if (has('logo')) state.logoDataUrl = c.logo;
    if (has('cloudMode') && $('cfgCloudMode')) {
      $('cfgCloudMode').value = c.cloudMode;
      $('cfgCloudMode').dispatchEvent(new Event('change'));
    }
    if (has('cloudWs') && $('cfgCloudWs')) $('cfgCloudWs').value = c.cloudWs;
    if (has('cloudId') && $('cfgCloudId')) $('cfgCloudId').value = c.cloudId;
    if (has('touchControls') && $('cfgTouchControls')) $('cfgTouchControls').checked = c.touchControls;
    if (has('dpadKeys') && $('cfgDpadKeys')) $('cfgDpadKeys').value = c.dpadKeys;
    if (has('touchA') && $('cfgTouchA')) $('cfgTouchA').value = c.touchA;
    if (has('touchB') && $('cfgTouchB')) $('cfgTouchB').value = c.touchB;
    if (has('unsandboxed') && $('cfgUnsandboxed')) $('cfgUnsandboxed').checked = c.unsandboxed;
    if (has('extensions') && $('cfgExtensions')) $('cfgExtensions').value = c.extensions.join('\n');
    if (has('customCss') && $('cfgCustomCss')) $('cfgCustomCss').value = c.customCss;
    if (has('customJs') && $('cfgCustomJs')) $('cfgCustomJs').value = c.customJs;
    if (has('withMusic') && $('cfgWithMusic')) {
      $('cfgWithMusic').checked = c.withMusic;
      refreshEngineStatus();
    }
    updateMockPreview();
    syncResolutionUI();
  }

  function applyTurboWarpDetectedSettings(tw) {
    if (!tw) return;
    if (tw.width && $('cfgWidth')) $('cfgWidth').value = tw.width;
    if (tw.height && $('cfgHeight')) $('cfgHeight').value = tw.height;
    if (typeof tw.fps === 'number' && $('cfgFps')) $('cfgFps').value = tw.fps;
    if (typeof tw.turbo === 'boolean' && $('cfgTurbo')) $('cfgTurbo').checked = tw.turbo;
    if (typeof tw.interpolation === 'boolean' && $('cfgInterpolation')) $('cfgInterpolation').checked = tw.interpolation;
    if (typeof tw.hq === 'boolean' && $('cfgHqPen')) $('cfgHqPen').checked = tw.hq;
    if (tw.runtimeOptions) {
      if (typeof tw.runtimeOptions.fencing === 'boolean' && $('cfgDisableFencing')) {
        $('cfgDisableFencing').checked = !tw.runtimeOptions.fencing;
      }
      if (typeof tw.runtimeOptions.miscLimits === 'boolean' && $('cfgRemoveMisc')) {
        $('cfgRemoveMisc').checked = !tw.runtimeOptions.miscLimits;
      }
      if (tw.runtimeOptions.maxClones !== undefined && $('cfgMaxClones')) {
        const valStr = tw.runtimeOptions.maxClones === null ? 'Infinity' : String(tw.runtimeOptions.maxClones);
        setSelectWithDynamicOption($('cfgMaxClones'), valStr);
      }
    }
    if (tw.compiler) {
      if (typeof tw.compiler.enabled === 'boolean' && $('cfgCompiler')) $('cfgCompiler').checked = tw.compiler.enabled;
      if (typeof tw.compiler.warpTimer === 'boolean' && $('cfgWarpTimer')) $('cfgWarpTimer').checked = tw.compiler.warpTimer;
    }
    syncResolutionUI();
  }

  function downloadBlob(blob, filename) {
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function safeExportName(ext) {
    return safeFilename($('cfgTitle')?.value || 'scratch-game', ext);
  }

  function getTemplateOptions(extra = {}) {
    return {
      lang: getCurrentLang(),
      projectExtensions: state.projectExtensionUrls || [],
      labels: {
        gameStartTitle: t('gameStartTitle'),
        gameStopTitle: t('gameStopTitle'),
        gamePauseTitle: t('gamePauseTitle'),
        gameFsTitle: t('gameFsTitle'),
        gamePlayBtn: t('gamePlayBtn'),
        errGeneric: t('errGeneric'),
        extConfirmTitle: t('extConfirmTitle'),
        extConfirmDesc: t('extConfirmDesc'),
        extConfirmAllow: t('extConfirmAllow'),
        extConfirmDeny: t('extConfirmDeny'),
        extSourceConfigured: t('extSourceConfigured'),
        extSourceProject: t('extSourceProject'),
        extModeSandboxed: t('extModeSandboxed'),
        extModeUnsandboxed: t('extModeUnsandboxed')
      },
      ...extra
    };
  }

  function clearPreviewErrorHandler() {
    if (activePreviewErrorTarget && activePreviewErrorHandler) {
      try {
        activePreviewErrorTarget.removeEventListener('error', activePreviewErrorHandler);
      } catch {
        // Ignore cleanup errors
      }
    }
    activePreviewErrorTarget = null;
    activePreviewErrorHandler = null;
  }

  function attachPreviewErrorHandler(iframe, onError) {
    clearPreviewErrorHandler();
    if (!iframe || typeof onError !== 'function') return;
    activePreviewErrorTarget = iframe;
    activePreviewErrorHandler = onError;
    iframe.addEventListener('error', onError);
  }

  function stopPreview() {
    clearPreviewErrorHandler();
    const iframe = $('previewIframe');
    if (iframe) {
      iframe.src = 'about:blank';
      iframe.style.display = 'none';
    }
    if (state.previewBlobUrl) {
      URL.revokeObjectURL(state.previewBlobUrl);
      state.previewBlobUrl = null;
    }
    const placeholder = $('previewPlaceholder');
    if (placeholder) placeholder.style.display = 'block';
    const btnStop = $('btnStopTest');
    const btnFs = $('btnFsTest');
    if (btnStop) btnStop.style.display = 'none';
    if (btnFs) btnFs.style.display = 'none';
  }

  function bindTabs() {
    const tabBtns = document.querySelectorAll('.tab-btn');
    const tabPanels = document.querySelectorAll('.tab-panel');
    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        tabBtns.forEach((b) => {
          b.classList.remove('active');
          b.setAttribute('aria-selected', 'false');
        });
        tabPanels.forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        btn.setAttribute('aria-selected', 'true');
        const panel = $(`panel-${btn.dataset.tab}`);
        if (panel) panel.classList.add('active');
      });
    });
  }

  return {
    showToast,
    setStatus,
    applyTheme,
    syncColorPair,
    setSelectWithDynamicOption,
    updateMockPreview,
    generateEmojiFavicon,
    syncResolutionUI,
    refreshEngineStatus,
    collectConfig,
    applyConfig,
    applyTurboWarpDetectedSettings,
    downloadBlob,
    safeExportName,
    getTemplateOptions,
    attachPreviewErrorHandler,
    stopPreview,
    bindTabs
  };
}
