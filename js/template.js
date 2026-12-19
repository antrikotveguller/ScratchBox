import {
  CDN_MIN,
  CDN_MIN_INTEGRITY,
  CDN_MUSIC,
  CDN_MUSIC_INTEGRITY,
  DEFAULT_LANG,
  escapeHtml,
  escapeScriptContent,
  escapeStyleContent,
  isInsecureWsUrl,
  normalizeConfig,
  sanitizeResourceUrl
} from './config.js';

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

const UTF8_ENC = new TextEncoder();

function sha256Base64(text) {
  const bytes = UTF8_ENC.encode(text);
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes, 0);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let i = 0; i < paddedLen; i += 64) {
    for (let t = 0; t < 16; t++) {
      w[t] = view.getUint32(i + t * 4, false);
    }
    for (let t = 16; t < 64; t++) {
      const s0 = ((w[t - 15] >>> 7) | (w[t - 15] << 25)) ^ ((w[t - 15] >>> 18) | (w[t - 15] << 14)) ^ (w[t - 15] >>> 3);
      const s1 = ((w[t - 2] >>> 17) | (w[t - 2] << 15)) ^ ((w[t - 2] >>> 19) | (w[t - 2] << 13)) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }

    let a = h0; let b = h1; let c = h2; let d = h3;
    let e = h4; let f = h5; let g = h6; let h = h7;

    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[t] + w[t]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, h0, false); ov.setUint32(4, h1, false); ov.setUint32(8, h2, false); ov.setUint32(12, h3, false);
  ov.setUint32(16, h4, false); ov.setUint32(20, h5, false); ov.setUint32(24, h6, false); ov.setUint32(28, h7, false);
  let bin = '';
  for (let i = 0; i < 32; i++) bin += String.fromCharCode(out[i]);
  return btoa(bin);
}

function extractCssOrigins(cssText) {
  const origins = new Set();
  const str = String(cssText || '');
  const re = /https?:\/\/[^\s"'()\\;]+/gi;
  let match;
  while ((match = re.exec(str)) !== null) {
    try {
      const u = new URL(match[0]);
      if (u.protocol === 'https:' || u.protocol === 'http:') {
        origins.add(u.origin);
      }
    } catch {
      // Ignore malformed URLs inside CSS
    }
  }
  return origins;
}

export function buildGeneratedHtmlParts(config, options = {}) {
  const {
    mode = 'cdn',
    engineCode = null,
    projectFilename = 'project.sb3',
    faviconHref = null,
    base64Data = '',
    base64Chunks = null,
    projectExtensions = [],
    lang = DEFAULT_LANG,
    labels = {},
    cdnIntegrity = undefined
  } = options;

  const cfg = normalizeConfig(config);
  const safeLang =
    typeof lang === 'string' && /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/.test(lang.trim())
      ? lang.trim()
      : DEFAULT_LANG;
  const fav = faviconHref !== null ? sanitizeResourceUrl(faviconHref) : cfg.favicon;

  const label = {
    gameStartTitle: labels.gameStartTitle || 'Start',
    gameStopTitle: labels.gameStopTitle || 'Stop',
    gamePauseTitle: labels.gamePauseTitle || 'Pause',
    gameFsTitle: labels.gameFsTitle || 'Fullscreen',
    gamePlayBtn: labels.gamePlayBtn || 'PLAY',
    errGeneric: labels.errGeneric || 'Error: ',
    extConfirmTitle: labels.extConfirmTitle || 'Project Extension Permission',
    extConfirmDesc: labels.extConfirmDesc || 'This project requests to load an external extension. Allow only from trusted sources:',
    extConfirmAllow: labels.extConfirmAllow || 'Allow',
    extConfirmDeny: labels.extConfirmDeny || 'Deny',
    extSourceConfigured: labels.extSourceConfigured || 'Source: Configured Extension List',
    extSourceProject: labels.extSourceProject || 'Source: Requested by Project',
    extModeSandboxed: labels.extModeSandboxed || 'Sandbox Mode: Isolated (iframe sandbox)',
    extModeUnsandboxed: labels.extModeUnsandboxed || 'Sandbox Mode: Unsandboxed (Full Page Access)'
  };

  let bgCss = cfg.bg1;
  if (cfg.bgType === 'gradient') {
    bgCss = `linear-gradient(135deg, ${cfg.bg1}, ${cfg.bg2})`;
  } else if (cfg.bgType === 'image' && cfg.bgImage) {
    bgCss = `url("${cfg.bgImage}") center/cover no-repeat fixed ${cfg.bg1}`;
  }
  bgCss = escapeStyleContent(bgCss);

  let cursorCss = cfg.cursor;
  if (cfg.cursor === 'custom') {
    cursorCss = cfg.cursorImage ? `url("${cfg.cursorImage}") 16 16, auto` : 'auto';
  }
  cursorCss = escapeStyleContent(cursorCss);

  const safeProjectFilename = String(projectFilename || 'project.sb3')
    .replace(/[\u0000-\u001f\u007f"'<>\\/:]+/g, '')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+/, '')
    .trim() || 'project.sb3';

  const runtimeCfg = {
    width: cfg.width,
    height: cfg.height,
    resizeMode: cfg.resizeMode,
    maxTexture: cfg.maxTexture,
    fps: cfg.fps,
    maxClones: cfg.maxClones,
    compiler: cfg.compiler,
    interpolation: cfg.interpolation,
    hqPen: cfg.hqPen,
    turbo: cfg.turbo,
    disableFencing: cfg.disableFencing,
    removeMisc: cfg.removeMisc,
    warpTimer: cfg.warpTimer,
    accent: cfg.accent,
    username: cfg.username,
    autoplay: cfg.autoplay,
    cloudMode: cfg.cloudMode,
    cloudWs: cfg.cloudWs,
    cloudId: cfg.cloudId,
    touchControls: cfg.touchControls,
    dpadKeys: cfg.dpadKeys,
    touchA: cfg.touchA,
    touchB: cfg.touchB,
    unsandboxed: cfg.unsandboxed,
    extensions: cfg.extensions,
    showFps: cfg.showFps,
    zipMode: mode === 'zip',
    projectFilename: safeProjectFilename
  };

  const cdnUrl = cfg.withMusic ? CDN_MUSIC : CDN_MIN;
  const defaultIntegrity = cfg.withMusic ? CDN_MUSIC_INTEGRITY : CDN_MIN_INTEGRITY;
  const resolvedIntegrity = cdnIntegrity !== undefined ? String(cdnIntegrity || '').trim() : defaultIntegrity;
  const integrityAttr = resolvedIntegrity ? ` integrity="${escapeHtml(resolvedIntegrity)}"` : '';
  const serializeInlineValue = (value) =>
    JSON.stringify(value)
      .replace(/</g, '\\u003c')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');

  let engineScriptTag = '';
  const inlineScriptHashes = [];
  if (mode === 'offline') {
    const rawEngineStr = String(engineCode ?? '');
    const encodedEngine = serializeInlineValue(rawEngineStr);
    const engineLoaderBody = `\n(function(){\n  var s = document.createElement('script');\n  s.textContent = ${encodedEngine};\n  document.head.appendChild(s);\n})();\n`;
    inlineScriptHashes.push(`'sha256-${sha256Base64(engineLoaderBody)}'`);
    inlineScriptHashes.push(`'sha256-${sha256Base64(rawEngineStr)}'`);
    engineScriptTag = `<script>${engineLoaderBody}<` + `/script>`;
  } else if (mode === 'zip') {
    engineScriptTag = `<script src="scaffolding.js"><` + `/script>`;
  } else {
    engineScriptTag = `<script src="${cdnUrl}"${integrityAttr} crossorigin="anonymous"><` + `/script>`;
  }

  const sanitizeB64Chunk = (chunk) => {
    const s = String(chunk || '');
    return /[^A-Za-z0-9+/=\s]/.test(s) ? s.replace(/[^A-Za-z0-9+/=\s]/g, '') : s;
  };
  const safeB64Chunks = mode === 'zip'
    ? []
    : Array.isArray(base64Chunks)
      ? base64Chunks.map(sanitizeB64Chunk).filter(Boolean)
      : (() => {
          const single = sanitizeB64Chunk(base64Data);
          return single ? [single] : [];
        })();

  const collectHttpsOrigin = (rawUrl) => {
    if (typeof rawUrl !== 'string' || !rawUrl.trim()) return null;
    try {
      const u = new URL(rawUrl.trim());
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.origin;
    } catch {
      // Relative or data URL
    }
    return null;
  };

  const scriptOrigins = new Set();
  if (mode === 'cdn') {
    const cdnOrigin = collectHttpsOrigin(cdnUrl);
    if (cdnOrigin) scriptOrigins.add(cdnOrigin);
  }
  for (const extUrl of cfg.extensions) {
    const org = collectHttpsOrigin(extUrl);
    if (org) scriptOrigins.add(org);
  }
  if (Array.isArray(projectExtensions)) {
    for (const extUrl of projectExtensions) {
      const org = collectHttpsOrigin(extUrl);
      if (org) scriptOrigins.add(org);
    }
  }

  const mediaImgOrigins = new Set(scriptOrigins);
  for (const assetUrl of [fav, cfg.bgImage, cfg.cursorImage, cfg.logo]) {
    const org = collectHttpsOrigin(assetUrl);
    if (org) mediaImgOrigins.add(org);
  }

  const needsEval = Boolean(cfg.compiler || cfg.unsandboxed || cfg.customJs);
  const allowWildcardHttpsScript = Boolean(cfg.unsandboxed || cfg.customJs);
  const ctrlBarClass = `bar-${cfg.controlBar}`;
  const safeCustomCss = escapeStyleContent(cfg.customCss);
  const safeCustomJs = escapeScriptContent(cfg.customJs).replace(/\r\n?/g, '\n');

  const svgFlag = `<svg width="14" height="14" viewBox="0 0 24 24" fill="#22c55e"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15" stroke="#22c55e" stroke-width="2.5"/></svg>`;
  const svgStop = `<svg width="13" height="13" viewBox="0 0 24 24" fill="#ef4444"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"/></svg>`;
  const svgPause = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`;
  const svgPlay = `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`;
  const svgFs = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;

  const mainScriptBody = `
(async function(){
  const CFG = ${serializeInlineValue(runtimeCfg)};
  const loadingOv = document.getElementById('loading-overlay');
  const launchOv = document.getElementById('launch-overlay');
  const loadStatus = document.getElementById('load-status');
  const PAUSE_SVG = ${serializeInlineValue(svgPause)};
  const PLAY_SVG = ${serializeInlineValue(svgPlay)};

  function showError(err) {
    console.error(err);
    loadStatus.textContent = ${serializeInlineValue(label.errGeneric)} + (err && err.message ? err.message : err);
    loadStatus.style.color = '#ff6b6b';
  }

  function decodeBase64ToBuffer(b64) {
    const clean = String(b64 || '').replace(/\\s+/g, '');
    if (!clean) return new ArrayBuffer(0);
    const pad = clean.endsWith('==') ? 2 : (clean.endsWith('=') ? 1 : 0);
    const byteLength = Math.floor((clean.length * 3) / 4) - pad;
    const out = new Uint8Array(Math.max(0, byteLength));
    const CHUNK_CHARS = 65536;
    let offset = 0;
    for (let i = 0; i < clean.length; i += CHUNK_CHARS) {
      const bin = atob(clean.slice(i, i + CHUNK_CHARS));
      for (let j = 0; j < bin.length; j++) {
        out[offset++] = bin.charCodeAt(j);
      }
    }
    return out.buffer;
  }

  const extDecisions = new Map();
  let permQueue = Promise.resolve();

  const EXT_SOURCE_LABELS = {
    configured: ${serializeInlineValue(label.extSourceConfigured)},
    project: ${serializeInlineValue(label.extSourceProject)},
    sandboxed: ${serializeInlineValue(label.extModeSandboxed)},
    unsandboxed: ${serializeInlineValue(label.extModeUnsandboxed)}
  };

  function requestExtensionPermission(url, sourceType = 'project') {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:') {
        return Promise.resolve(false);
      }
    } catch {
      return Promise.resolve(false);
    }

    if (extDecisions.has(url)) return Promise.resolve(extDecisions.get(url));

    const next = permQueue.then(() => {
      if (extDecisions.has(url)) return extDecisions.get(url);
      return new Promise((resolve) => {
        const ov = document.getElementById('ext-perm-overlay');
        const sourceBox = document.getElementById('ext-perm-source');
        const urlBox = document.getElementById('ext-perm-url');
        const btnAllow = document.getElementById('ext-perm-allow');
        const btnDeny = document.getElementById('ext-perm-deny');
        if (!ov || !urlBox || !btnAllow || !btnDeny) {
          extDecisions.set(url, false);
          resolve(false);
          return;
        }
        if (sourceBox) {
          const srcText = sourceType === 'configured' ? EXT_SOURCE_LABELS.configured : EXT_SOURCE_LABELS.project;
          const modeText = CFG.unsandboxed ? EXT_SOURCE_LABELS.unsandboxed : EXT_SOURCE_LABELS.sandboxed;
          sourceBox.textContent = srcText + ' • ' + modeText;
        }
        urlBox.textContent = url;
        ov.classList.remove('hidden');

        const cleanup = (decision) => {
          ov.classList.add('hidden');
          btnAllow.removeEventListener('click', onAllow);
          btnDeny.removeEventListener('click', onDeny);
          extDecisions.set(url, decision);
          resolve(decision);
        };
        const onAllow = () => cleanup(true);
        const onDeny = () => cleanup(false);
        btnAllow.addEventListener('click', onAllow);
        btnDeny.addEventListener('click', onDeny);
      });
    });
    permQueue = next.catch(() => false);
    return next;
  }

  function applyVmAndStageOptions(scaffolding, vm) {
    scaffolding.width = CFG.width;
    scaffolding.height = CFG.height;
    if (typeof vm.setStageSize === 'function') vm.setStageSize(CFG.width, CFG.height);
    if (vm.renderer) {
      if (typeof vm.renderer.setMaxTextureDimension === 'function') vm.renderer.setMaxTextureDimension(CFG.maxTexture);
      if (typeof vm.renderer.setUseHighQualityRender === 'function') vm.renderer.setUseHighQualityRender(CFG.hqPen);
    }
    vm.setTurboMode(CFG.turbo);
    if (typeof vm.setFramerate === 'function') vm.setFramerate(CFG.fps);
    if (typeof vm.setInterpolation === 'function') vm.setInterpolation(CFG.interpolation);
    if (typeof vm.setRuntimeOptions === 'function') {
      vm.setRuntimeOptions({
        maxClones: CFG.maxClones === null ? Infinity : CFG.maxClones,
        miscLimits: !CFG.removeMisc,
        fencing: !CFG.disableFencing
      });
    }
    if (typeof vm.setCompilerOptions === 'function') {
      vm.setCompilerOptions({ enabled: CFG.compiler, warpTimer: CFG.warpTimer });
    }
  }

  try {
    if (typeof Scaffolding === 'undefined') throw new Error('Scaffolding engine failed to load.');

    const scaffolding = new Scaffolding.Scaffolding();
    scaffolding.width = CFG.width;
    scaffolding.height = CFG.height;
    scaffolding.resizeMode = CFG.resizeMode;
    scaffolding.editableLists = false;
    scaffolding.usePackagedRuntime = true;
    scaffolding.setup();
    scaffolding.appendTo(document.getElementById('project'));

    const vm = scaffolding.vm;
    window.scaffolding = scaffolding;
    window.vm = vm;
    window.Scratch = {
      vm: vm,
      renderer: vm.renderer,
      audioEngine: vm.runtime && vm.runtime.audioEngine,
      bitmapAdapter: vm.runtime && vm.runtime.v2BitmapAdapter,
      videoProvider: vm.runtime && vm.runtime.ioDevices && vm.runtime.ioDevices.video && vm.runtime.ioDevices.video.provider
    };

    if (typeof scaffolding.setAccentColor === 'function') scaffolding.setAccentColor(CFG.accent);

    scaffolding.setUsername(CFG.username.replace(/#+/g, m =>
      Array.from({length: m.length}, () => Math.floor(Math.random() * 10)).join('')
    ));
    applyVmAndStageOptions(scaffolding, vm);

    scaffolding.setExtensionSecurityManager({
      getSandboxMode: () => CFG.unsandboxed ? 'unsandboxed' : 'iframe',
      canLoadExtensionFromProject: (url) => requestExtensionPermission(url, 'project')
    });

    try {
      if (CFG.cloudMode === 'turbowarp' && Scaffolding.Cloud && Scaffolding.Cloud.WebSocketProvider) {
        scaffolding.addCloudProvider(new Scaffolding.Cloud.WebSocketProvider(
          ['wss://clouddata.turbowarp.org', 'wss://clouddata.turbowarp.xyz'],
          CFG.cloudId
        ));
      } else if (CFG.cloudMode === 'custom' && CFG.cloudWs && Scaffolding.Cloud && Scaffolding.Cloud.WebSocketProvider) {
        if (location.protocol === 'https:' && /^ws:/i.test(CFG.cloudWs)) {
          console.warn('Blocked insecure ws:// cloud server under HTTPS.');
        } else {
          scaffolding.addCloudProvider(new Scaffolding.Cloud.WebSocketProvider([CFG.cloudWs], CFG.cloudId));
        }
      } else if (CFG.cloudMode === 'local') {
      const storageKey = 'tw-cloud:' + CFG.cloudId;
      let localStorageAvailable = false;
      try {
        const probeKey = '__sb_probe__';
        window.localStorage.setItem(probeKey, '1');
        window.localStorage.removeItem(probeKey);
        localStorageAvailable = true;
      } catch {
        localStorageAvailable = false;
      }

      if (localStorageAvailable && Scaffolding.Cloud && Scaffolding.Cloud.LocalStorageProvider) {
        scaffolding.addCloudProvider(new Scaffolding.Cloud.LocalStorageProvider(storageKey));
      } else if (localStorageAvailable) {
        scaffolding.addCloudProvider({
          enable() {
            try {
              const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
              for (const [k, v] of Object.entries(saved)) vm.postIOData('cloud', { varUpdate: { name: k, value: v } });
            } catch {}
          },
          handleUpdateVariable(name, value) {
            try {
              const saved = JSON.parse(localStorage.getItem(storageKey) || '{}');
              saved[name] = value;
              localStorage.setItem(storageKey, JSON.stringify(saved));
            } catch {}
          },
          requestCloseConnection() {}
        });
      } else {
        const memCloud = Object.create(null);
        scaffolding.addCloudProvider({
          enable() {
            for (const [k, v] of Object.entries(memCloud)) {
              vm.postIOData('cloud', { varUpdate: { name: k, value: v } });
            }
          },
          handleUpdateVariable(name, value) {
            memCloud[name] = value;
          },
          requestCloseConnection() {}
        });
      }
    }
    } catch (cloudErr) {
      console.warn('Cloud provider initialization skipped:', cloudErr);
    }

    for (const url of (CFG.extensions || [])) {
      try {
        const allowed = await requestExtensionPermission(url, 'configured');
        if (!allowed) continue;
        await vm.extensionManager.loadExtensionURL(url);
      } catch (e) { console.warn('Extension failed to load:', url, e); }
    }

    let projectBuffer;
    if (CFG.zipMode) {
      const resp = await fetch(CFG.projectFilename);
      if (!resp.ok) throw new Error('Failed to load project file: ' + CFG.projectFilename);
      projectBuffer = await resp.arrayBuffer();
    } else {
      const b64El = document.getElementById('tw-project-b64');
      const b64 = b64El ? b64El.textContent : '';
      projectBuffer = decodeBase64ToBuffer(b64);
    }

    await scaffolding.loadProject(projectBuffer);
    applyVmAndStageOptions(scaffolding, vm);

    const stageWrap = document.getElementById('stage-wrap');
    if (stageWrap && typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => scaffolding.relayout());
      ro.observe(stageWrap);
    }
    requestAnimationFrame(() => scaffolding.relayout());

    const btnFlag = document.getElementById('btn-flag');
    const btnStop = document.getElementById('btn-stop');
    const btnPause = document.getElementById('btn-pause');
    const btnFs = document.getElementById('btn-fs');

    let isPaused = false;
    let frames = 0;
    let last = performance.now();
    const fpsBadge = CFG.showFps ? document.getElementById('fps-badge') : null;
    const hasBuiltinPause = typeof scaffolding.setPaused === 'function';
    const hasRuntimeStep = Boolean(vm && vm.runtime && typeof vm.runtime._step === 'function');

    if (!hasBuiltinPause && hasRuntimeStep) {
      const origStep = vm.runtime._step.bind(vm.runtime);
      vm.runtime._step = function() {
        if (!isPaused) return origStep.apply(this, arguments);
      };
    }

    const setPaused = (p) => {
      const nextPaused = Boolean(p);
      if (nextPaused === isPaused) return;
      isPaused = nextPaused;
      if (btnPause) {
        btnPause.innerHTML = isPaused ? PLAY_SVG : PAUSE_SVG;
        btnPause.classList.toggle('active', isPaused);
      }
      if (hasBuiltinPause) {
        try { scaffolding.setPaused(isPaused); } catch {}
      } else {
        const ac = vm && vm.runtime && vm.runtime.audioEngine && vm.runtime.audioEngine.audioContext;
        if (ac) {
          try { isPaused ? ac.suspend() : ac.resume(); } catch {}
        }
      }
      if (fpsBadge) {
        if (isPaused) {
          fpsBadge.textContent = 'Paused';
        } else {
          frames = 0;
          last = performance.now();
          fpsBadge.textContent = '0 FPS';
        }
      }
    };

    if (btnFlag) btnFlag.onclick = () => { if (isPaused) setPaused(false); scaffolding.greenFlag(); };
    if (btnStop) btnStop.onclick = () => { if (isPaused) setPaused(false); vm.stopAll(); };
    if (btnPause) {
      if (hasBuiltinPause || hasRuntimeStep) {
        btnPause.onclick = () => setPaused(!isPaused);
      } else {
        btnPause.disabled = true;
      }
    }

    if (btnFs) {
      btnFs.onclick = () => {
        const appEl = document.getElementById('app');
        if (!document.fullscreenElement) {
          if (appEl && typeof appEl.requestFullscreen === 'function') {
            appEl.requestFullscreen().catch(()=>{});
          }
        } else if (typeof document.exitFullscreen === 'function') {
          document.exitFullscreen().catch(()=>{});
        }
      };
    }

    if (CFG.showFps && fpsBadge) {
      const tick = (now) => {
        if (isPaused) {
          frames = 0;
          last = now;
          if (fpsBadge.textContent !== 'Paused') fpsBadge.textContent = 'Paused';
          requestAnimationFrame(tick);
          return;
        }
        frames++;
        if (now - last >= 500) {
          fpsBadge.textContent = Math.round((frames * 1000) / (now - last)) + ' FPS';
          frames = 0;
          last = now;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    if (CFG.touchControls) {
      const hud = document.getElementById('touch-hud');
      hud.style.display = 'block';
      const keyMap = CFG.dpadKeys === 'wasd'
        ? { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', btnA: CFG.touchA, btnB: CFG.touchB }
        : { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', btnA: CFG.touchA, btnB: CFG.touchB };

      const specialKeyMap = {
        Space: ' ',
        Enter: 'Enter',
        NumpadEnter: 'Enter',
        Tab: 'Tab',
        Escape: 'Escape',
        Backspace: 'Backspace',
        ShiftLeft: 'Shift',
        ShiftRight: 'Shift',
        ControlLeft: 'Control',
        ControlRight: 'Control',
        AltLeft: 'Alt',
        AltRight: 'Alt',
        ArrowUp: 'ArrowUp',
        ArrowDown: 'ArrowDown',
        ArrowLeft: 'ArrowLeft',
        ArrowRight: 'ArrowRight',
        Minus: '-',
        Equal: '=',
        BracketLeft: '[',
        BracketRight: ']',
        Backslash: '\\\\',
        Semicolon: ';',
        Quote: "'",
        Backquote: '\`',
        Comma: ',',
        Period: '.',
        Slash: '/'
      };

      const keyName = (code) => {
        if (!code) return '';
        if (specialKeyMap[code]) return specialKeyMap[code];
        if (/^Key[A-Z]$/.test(code)) return code.slice(3).toLowerCase();
        if (/^Digit[0-9]$/.test(code)) return code.slice(5);
        if (/^Numpad[0-9]$/.test(code)) return code.slice(6);
        return code;
      };

      const releaseAllFns = [];
      hud.querySelectorAll('[data-key]').forEach((el) => {
        const code = keyMap[el.dataset.key];
        const key = keyName(code);
        const activePointers = new Set();

        const dispatch = (type) => {
          el.classList.toggle('active', type === 'keydown');
          document.dispatchEvent(new KeyboardEvent(type, { key, code, bubbles: true }));
        };

        const releasePointer = (pointerId) => {
          if (activePointers.delete(pointerId) && activePointers.size === 0) {
            dispatch('keyup');
          }
        };

        releaseAllFns.push(() => {
          if (activePointers.size > 0) {
            activePointers.clear();
            dispatch('keyup');
          }
        });

        el.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          try { el.setPointerCapture(e.pointerId); } catch {}
          const wasEmpty = activePointers.size === 0;
          activePointers.add(e.pointerId);
          if (wasEmpty) dispatch('keydown');
        });
        el.addEventListener('pointerup', (e) => {
          e.preventDefault();
          releasePointer(e.pointerId);
        });
        el.addEventListener('pointercancel', (e) => releasePointer(e.pointerId));
        el.addEventListener('lostpointercapture', (e) => releasePointer(e.pointerId));
      });

      window.addEventListener('blur', () => {
        for (const fn of releaseAllFns) fn();
      });
    }

    loadingOv.classList.add('hidden');
    if (CFG.autoplay) {
      scaffolding.start();
    } else if (launchOv) {
      launchOv.classList.remove('hidden');
      const btnLaunch = document.getElementById('btn-launch');
      if (btnLaunch) {
        btnLaunch.onclick = () => {
          launchOv.classList.add('hidden');
          scaffolding.start();
        };
      }
    }

    ${safeCustomJs}
  } catch (err) {
    showError(err);
  }
})();
`.replace(/\r\n?/g, '\n');

  inlineScriptHashes.push(`'sha256-${sha256Base64(mainScriptBody)}'`);

  const scriptSrcTokens = ["'self'"];
  if (allowWildcardHttpsScript) {
    scriptSrcTokens.push("'unsafe-inline'");
  }
  scriptSrcTokens.push(...inlineScriptHashes);
  if (needsEval) scriptSrcTokens.push("'unsafe-eval'");
  if (allowWildcardHttpsScript) {
    scriptSrcTokens.push('https:');
  } else {
    for (const org of scriptOrigins) scriptSrcTokens.push(org);
  }
  scriptSrcTokens.push('blob:');

  const cssOrigins = extractCssOrigins(cfg.customCss);
  const imgSrcTokens = ["'self'", 'data:', 'blob:'];
  if (allowWildcardHttpsScript) {
    imgSrcTokens.push('https:');
  } else {
    for (const org of mediaImgOrigins) imgSrcTokens.push(org);
    for (const org of cssOrigins) imgSrcTokens.push(org);
  }

  const mediaSrcTokens = ["'self'", 'data:', 'blob:'];
  if (allowWildcardHttpsScript) {
    mediaSrcTokens.push('https:');
  } else {
    for (const org of scriptOrigins) mediaSrcTokens.push(org);
  }

  const styleSrcTokens = ["'self'", "'unsafe-inline'"];
  for (const org of cssOrigins) styleSrcTokens.push(org);

  const fontSrcTokens = ["'self'", 'data:'];
  for (const org of cssOrigins) fontSrcTokens.push(org);

  const allowInsecureWs = cfg.cloudMode === 'custom' && cfg.cloudWs && isInsecureWsUrl(cfg.cloudWs);
  const needsCloudWs = cfg.cloudMode === 'turbowarp' || (cfg.cloudMode === 'custom' && Boolean(cfg.cloudWs));
  const connectSrcTokens = ["'self'", 'blob:'];
  if (allowWildcardHttpsScript) {
    connectSrcTokens.push('https:');
  } else {
    for (const org of scriptOrigins) connectSrcTokens.push(org);
  }
  if (cfg.cloudMode === 'turbowarp') {
    connectSrcTokens.push('wss://clouddata.turbowarp.org');
  } else if (cfg.cloudMode === 'custom' && cfg.cloudWs) {
    try {
      const wsOrigin = new URL(cfg.cloudWs).origin;
      if (wsOrigin && wsOrigin !== 'null') {
        connectSrcTokens.push(wsOrigin);
      } else {
        connectSrcTokens.push(allowInsecureWs ? 'ws:' : 'wss:');
      }
    } catch {
      connectSrcTokens.push(allowInsecureWs ? 'ws:' : 'wss:');
    }
  } else if (needsCloudWs) {
    connectSrcTokens.push('wss:');
    if (allowInsecureWs) connectSrcTokens.push('ws:');
  }

  const cspContent = [
    "default-src 'self'",
    `script-src ${[...new Set(scriptSrcTokens)].join(' ')}`,
    `style-src ${[...new Set(styleSrcTokens)].join(' ')}`,
    `img-src ${[...new Set(imgSrcTokens)].join(' ')}`,
    `media-src ${[...new Set(mediaSrcTokens)].join(' ')}`,
    `font-src ${[...new Set(fontSrcTokens)].join(' ')}`,
    `connect-src ${[...new Set(connectSrcTokens)].join(' ')}`,
    "worker-src 'self' blob:",
    "frame-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'"
  ].join('; ').replace(/"/g, '&quot;');

  const htmlHeadAndBody = `<!DOCTYPE html>
<html lang="${escapeHtml(safeLang)}">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${cspContent}">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<title>${escapeHtml(cfg.title)}</title>
${cfg.description ? `<meta name="description" content="${escapeHtml(cfg.description)}">` : ''}
${fav ? `<link rel="icon" href="${escapeHtml(fav)}">\n<link rel="apple-touch-icon" href="${escapeHtml(fav)}">` : ''}
<style>
  :root { --accent: ${cfg.accent}; }
  * { box-sizing: border-box; user-select: none; -webkit-user-select: none; }
  html, body {
    margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden;
    background: ${bgCss};
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    color: #fff;
  }
  #app { position: fixed; inset: 0; display: flex; flex-direction: column; }
  #controls {
    height: 40px; padding: 0 12px;
    display: flex; align-items: center; justify-content: space-between;
    background: rgba(13, 16, 23, 0.82); backdrop-filter: blur(8px);
    border-bottom: 1px solid rgba(255,255,255,0.1); z-index: 30;
    transition: opacity .22s ease, transform .22s ease;
  }
  .bar-hidden #controls { display: none !important; }
  .bar-hover #controls {
    position: absolute; top: 0; left: 0; right: 0; opacity: 0; transform: translateY(-8px);
  }
  .bar-hover:hover #controls, .bar-hover #controls:focus-within { opacity: 1; transform: translateY(0); }

  .ctrl-group { display: flex; align-items: center; gap: 6px; }
  .cbtn {
    border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.08);
    color: #fff; height: 28px; min-width: 30px; padding: 0 9px; border-radius: 7px;
    cursor: pointer; font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; gap: 5px;
    transition: background .15s, border-color .15s;
  }
  .cbtn:hover, .cbtn.active { background: var(--accent); border-color: var(--accent); }
  #fps-badge {
    font-size: 11.5px; font-weight: 700; padding: 3px 8px; border-radius: 6px;
    background: rgba(0,0,0,0.45); border: 1px solid rgba(255,255,255,0.14);
  }

  #stage-wrap {
    flex: 1; position: relative; width: 100%; height: 100%;
    display: flex; align-items: center; justify-content: center; overflow: hidden;
    cursor: ${cursorCss};
  }
  #project { width: 100%; height: 100%; }

  .overlay {
    position: fixed; inset: 0; z-index: 50;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 16px; background: rgba(10, 12, 18, 0.92); backdrop-filter: blur(10px);
    text-align: center; padding: 24px; transition: opacity .28s ease;
  }
  .overlay.hidden { opacity: 0; pointer-events: none; }
  .overlay img.logo { max-width: 180px; max-height: 140px; border-radius: 16px; object-fit: contain; }
  .loader-bar {
    width: min(320px, 82vw); height: 8px; border-radius: 999px;
    background: rgba(255,255,255,0.14); overflow: hidden;
  }
  .loader-fill {
    height: 100%; width: 35%; border-radius: 999px; background: var(--accent);
    animation: loadAnim 1.1s infinite ease-in-out alternate;
  }
  @keyframes loadAnim { from { transform: translateX(-30%); } to { transform: translateX(210%); } }
  .play-btn {
    display: inline-flex; align-items: center; gap: 10px;
    padding: 15px 34px; border-radius: 999px; border: 0;
    background: var(--accent); color: #fff; font-size: 18px; font-weight: 800;
    cursor: pointer; box-shadow: 0 12px 34px rgba(0,0,0,0.45);
    transition: transform .15s ease;
  }
  .play-btn:hover { transform: scale(1.06); }

  .perm-box {
    max-width: 440px; width: 100%; padding: 20px; border-radius: 16px;
    background: #141925; border: 1px solid rgba(255,255,255,0.16);
    box-shadow: 0 20px 50px rgba(0,0,0,0.6); text-align: left;
  }
  .perm-box h3 { margin: 0 0 8px; font-size: 16px; }
  .perm-box p { margin: 0 0 10px; font-size: 13px; color: #b7c0d8; }
  .perm-meta { font-size: 12px !important; color: #e2e8f0 !important; background: rgba(255,255,255,0.06); padding: 6px 8px; border-radius: 6px; margin-bottom: 10px !important; }
  .perm-url {
    padding: 8px 10px; border-radius: 8px; background: rgba(0,0,0,0.35);
    border: 1px solid rgba(255,255,255,0.1); font-family: ui-monospace, monospace;
    font-size: 12px; word-break: break-all; margin-bottom: 14px; color: #eef2fa;
  }
  .perm-actions { display: flex; justify-content: flex-end; gap: 8px; }

  #touch-hud { position: fixed; inset: 0; pointer-events: none; z-index: 40; display: none; }
  .dpad {
    position: absolute; left: 20px; bottom: 24px; width: 144px; height: 144px;
    pointer-events: auto; touch-action: none;
  }
  .tbtn {
    position: absolute; width: 48px; height: 48px; border-radius: 14px;
    background: rgba(255,255,255,0.16); border: 1.5px solid rgba(255,255,255,0.32);
    color: #fff; font-weight: 800; font-size: 15px;
    display: grid; place-items: center; backdrop-filter: blur(4px);
    touch-action: none;
  }
  .tbtn.active { background: var(--accent); transform: scale(0.94); }
  .d-up { left: 48px; top: 0; }
  .d-down { left: 48px; bottom: 0; }
  .d-left { left: 0; top: 48px; }
  .d-right { right: 0; top: 48px; }
  .ab-pad {
    position: absolute; right: 22px; bottom: 28px; display: flex; gap: 14px;
    pointer-events: auto; touch-action: none;
  }
  .ab-pad .tbtn { position: static; width: 62px; height: 62px; border-radius: 50%; }

  ${safeCustomCss}
#ext-perm-overlay { z-index: 70; }
</style>
</head>
<body class="${ctrlBarClass}">
<div id="app">
  <div id="controls">
    <div class="ctrl-group">
      ${cfg.showFlag ? `<button class="cbtn" id="btn-flag" title="${escapeHtml(label.gameStartTitle)}">${svgFlag}</button><button class="cbtn" id="btn-stop" title="${escapeHtml(label.gameStopTitle)}">${svgStop}</button>` : ''}
      ${cfg.showPause ? `<button class="cbtn" id="btn-pause" title="${escapeHtml(label.gamePauseTitle)}">${svgPause}</button>` : ''}
      ${cfg.showFps ? `<span id="fps-badge">60 FPS</span>` : ''}
    </div>
    <div class="ctrl-group">
      ${cfg.showFullscreen ? `<button class="cbtn" id="btn-fs" title="${escapeHtml(label.gameFsTitle)}">${svgFs}</button>` : ''}
    </div>
  </div>
  <div id="stage-wrap">
    <div id="project"></div>
  </div>
</div>

<div class="overlay" id="loading-overlay">
  ${cfg.logo ? `<img class="logo" src="${escapeHtml(cfg.logo)}" alt="Logo">` : ''}
  <h2 style="margin:0;">${escapeHtml(cfg.title)}</h2>
  <div class="loader-bar"><div class="loader-fill"></div></div>
  <small id="load-status" style="opacity:.78;">${escapeHtml(cfg.loadText)}</small>
</div>

<div class="overlay hidden" id="launch-overlay">
  ${cfg.logo ? `<img class="logo" src="${escapeHtml(cfg.logo)}" alt="Cover">` : ''}
  <h1 style="margin:0;">${escapeHtml(cfg.title)}</h1>
  <button class="play-btn" id="btn-launch">${svgPlay} <span>${escapeHtml(label.gamePlayBtn)}</span></button>
</div>

<div class="overlay hidden" id="ext-perm-overlay" role="dialog" aria-modal="true">
  <div class="perm-box">
    <h3>${escapeHtml(label.extConfirmTitle)}</h3>
    <p>${escapeHtml(label.extConfirmDesc)}</p>
    <p class="perm-meta" id="ext-perm-source"></p>
    <div class="perm-url" id="ext-perm-url"></div>
    <div class="perm-actions">
      <button class="cbtn" id="ext-perm-deny">${escapeHtml(label.extConfirmDeny)}</button>
      <button class="cbtn active" id="ext-perm-allow">${escapeHtml(label.extConfirmAllow)}</button>
    </div>
  </div>
</div>

<div id="touch-hud">
  <div class="dpad">
    <div class="tbtn d-up" data-key="up"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 4 4 19 20 19"/></svg></div>
    <div class="tbtn d-left" data-key="left"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="4 12 19 4 19 20"/></svg></div>
    <div class="tbtn d-right" data-key="right"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="20 12 5 4 5 20"/></svg></div>
    <div class="tbtn d-down" data-key="down"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="12 20 4 5 20 5"/></svg></div>
  </div>
  <div class="ab-pad">
    <div class="tbtn" data-key="btnB">B</div>
    <div class="tbtn" data-key="btnA">A</div>
  </div>
</div>`;

  const prefix = mode === 'zip'
    ? htmlHeadAndBody
    : `${htmlHeadAndBody}\n<script id="tw-project-b64" type="text/plain">`;

  const suffix = `${mode === 'zip' ? '' : '<' + '/script>\n'}${engineScriptTag}\n\n<script>${mainScriptBody}<` + `/script>
</body>
</html>`;

  return {
    prefix,
    base64Chunks: safeB64Chunks,
    suffix
  };
}

export function buildGeneratedHtmlBlob(config, options = {}) {
  const { prefix, base64Chunks, suffix } = buildGeneratedHtmlParts(config, options);
  const blob = new Blob([prefix, ...base64Chunks, suffix], { type: 'text/html;charset=utf-8' });
  base64Chunks.length = 0;
  return blob;
}

export function buildGeneratedHtml(config, options = {}) {
  const { prefix, base64Chunks, suffix } = buildGeneratedHtmlParts(config, options);
  return `${prefix}${base64Chunks.join('')}${suffix}`;
}
