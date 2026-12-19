const SCAFFOLDING_VER = '0.4.0';
export const CDN_MIN = `https://cdn.jsdelivr.net/npm/@turbowarp/scaffolding@${SCAFFOLDING_VER}/dist/scaffolding-min.js`;
export const CDN_MIN_INTEGRITY = 'sha384-pe8N8Iej9GBWyMLHnuBaSjfkRQnM4E8iRqNdIWdMZYxrpap2murB6Cs956MIsulB';
export const CDN_MUSIC = `https://cdn.jsdelivr.net/npm/@turbowarp/scaffolding@${SCAFFOLDING_VER}/dist/scaffolding-with-music.js`;
export const CDN_MUSIC_INTEGRITY = 'sha384-0YfPaUjyrxTe/k7ln/4STthYWzLsMMRT0M3UWo9l/kShcO9KKRUIbufqOUZldo5P';

export const DEFAULT_THEME = 'console';
export const DEFAULT_LANG = 'en';
export const MAX_PROJECT_FILE_BYTES = 100 * 1024 * 1024;
export const MAX_PROJECT_JSON_BYTES = 64 * 1024 * 1024;
export const MAX_ASSET_BYTES = 32 * 1024 * 1024;
export const MAX_TOTAL_ASSETS_BYTES = 100 * 1024 * 1024;
export const MAX_ENGINE_BYTES = 16 * 1024 * 1024;
export const MAX_IMAGE_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_CONFIG_FILE_BYTES = 2 * 1024 * 1024;
export const MAX_CLONES_LIMIT = 100000;
export const MAX_URL_LENGTH = 2048;
export const MAX_EXTENSIONS_COUNT = 50;
export const MAX_CUSTOM_CODE_LENGTH = 512 * 1024;

export const THEMES = ['console'];
export const RESIZE_MODES = ['preserve-ratio', 'stretch', 'dynamic-resize'];
export const BG_TYPES = ['solid', 'gradient', 'image'];
export const CURSOR_TYPES = ['auto', 'none', 'crosshair', 'pointer', 'custom'];
export const CONTROL_BARS = ['top', 'hover', 'hidden'];
export const CLOUD_MODES = ['local', 'turbowarp', 'custom', 'none'];
export const DPAD_MODES = ['arrows', 'wasd'];

const VALID_SPECIAL_KEY_CODES = new Set([
  'Space', 'Enter', 'NumpadEnter', 'Tab', 'Escape', 'Backspace',
  'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash',
  'Semicolon', 'Quote', 'Backquote', 'Comma', 'Period', 'Slash'
]);

export const DEFAULT_CONFIG = Object.freeze({
  title: 'Benim Scratch Oyunum',
  description: 'TurboWarp & Scratch HTML5 Oyunu',
  favicon: '',
  accent: '#ff4c4c',
  bgType: 'solid',
  bg1: '#000000',
  bg2: '#1e1b4b',
  bgImage: '',
  cursor: 'auto',
  cursorImage: '',
  width: 480,
  height: 360,
  resizeMode: 'preserve-ratio',
  maxTexture: 4096,
  fps: 60,
  maxClones: null,
  compiler: true,
  interpolation: false,
  hqPen: true,
  turbo: false,
  disableFencing: true,
  removeMisc: true,
  warpTimer: false,
  controlBar: 'top',
  username: 'Oyuncu####',
  showFlag: false,
  showPause: false,
  showFullscreen: false,
  showFps: false,
  autoplay: false,
  loadText: 'Oyun Yükleniyor...',
  logo: '',
  cloudMode: 'local',
  cloudWs: 'wss://clouddata.turbowarp.org',
  cloudId: 'oyun-odasi-1',
  touchControls: false,
  dpadKeys: 'arrows',
  touchA: 'Space',
  touchB: 'KeyZ',
  unsandboxed: false,
  extensions: [],
  customCss: '',
  customJs: '',
  withMusic: false
});

export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (s) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[s]));
}

export function sanitizeHexColor(value, fallback = '#000000') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function isValidImageDataUrl(value) {
  if (typeof value !== 'string') return false;
  return /^data:image\/(?:png|jpeg|jpg|gif|webp|bmp|x-icon|vnd\.microsoft\.icon|svg\+xml)(?:;[a-z0-9=+-]+)*,(?:[a-z0-9+/=_%.,-~!$&'()*+;:@/?#]+)$/i.test(
    value.trim()
  );
}

function sanitizeAssetUrl(value, blockCssChars) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const badPattern = blockCssChars ? /[\r\n"'()<>\\`]/ : /[\r\n<>]/;
  if (badPattern.test(trimmed)) return '';
  if (isValidImageDataUrl(trimmed)) return trimmed;
  if (trimmed.length > MAX_URL_LENGTH) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return '';
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      if (blockCssChars && badPattern.test(parsed.href)) return '';
      return parsed.href;
    }
  } catch {
    if (/^[a-z0-9._/-]+\.(?:png|jpe?g|gif|webp|svg|ico|cur)$/i.test(trimmed) && !trimmed.includes('..')) {
      return trimmed;
    }
  }
  return '';
}

export function sanitizeCssUrl(value) {
  return sanitizeAssetUrl(value, true);
}

export function sanitizeResourceUrl(value) {
  return sanitizeAssetUrl(value, false);
}

export function sanitizeExtensionUrl(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH || /[\s<>"'`\\]/.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return '';
    if (parsed.protocol === 'https:') {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

export function isInsecureWsUrl(value) {
  if (typeof value !== 'string') return false;
  try {
    return new URL(value.trim()).protocol === 'ws:';
  } catch {
    return false;
  }
}

export function sanitizeWsUrl(value, options = {}) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_URL_LENGTH || /[\s<>"'`\\]/.test(trimmed)) return '';
  const isHttpsPage =
    typeof options.httpsContext === 'boolean'
      ? options.httpsContext
      : (typeof location !== 'undefined' && location.protocol === 'https:');
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return '';
    if (parsed.protocol === 'wss:') {
      return parsed.href;
    }
    if (parsed.protocol === 'ws:' && !isHttpsPage) {
      return parsed.href;
    }
  } catch {
    return '';
  }
  return '';
}

export function sanitizeCloudId(value, fallback = 'tw-game') {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return cleaned || fallback;
}

export function isValidKeyCode(code) {
  if (typeof code !== 'string') return false;
  const trimmed = code.trim();
  if (VALID_SPECIAL_KEY_CODES.has(trimmed)) return true;
  if (/^Key[A-Z]$/.test(trimmed)) return true;
  if (/^Digit[0-9]$/.test(trimmed)) return true;
  if (/^Numpad[0-9]$/.test(trimmed)) return true;
  if (/^F(?:[1-9]|1[0-2])$/.test(trimmed)) return true;
  return false;
}

export function sanitizeKeyCode(value, fallback = 'Space') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return isValidKeyCode(trimmed) ? trimmed : fallback;
}

export function isValidAssetFilename(md5ext) {
  if (typeof md5ext !== 'string') return false;
  return /^[a-f0-9]{32}\.[a-z0-9]{1,10}$/i.test(md5ext);
}

export function escapeStyleContent(css) {
  return String(css ?? '').replace(/<\/(style)/gi, '<\\/$1');
}

export function escapeScriptContent(js) {
  return String(js ?? '').replace(/<\/(script)/gi, '<\\/$1');
}

function parseStrictInteger(value) {
  let n;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value)) return null;
    n = value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^[+-]?\d+$/.test(trimmed)) return null;
    n = Number(trimmed);
  } else {
    return null;
  }
  return Number.isSafeInteger(n) ? n : null;
}

export function parseIntegerInRange(value, fallback, min, max) {
  if (value === '' || value === null || value === undefined) return fallback;
  const n = parseStrictInteger(value);
  if (n === null) return fallback;
  return Math.max(min, Math.min(max, n));
}

/**
 * @param {unknown} value
 * @param {number | null} [fallback=null]
 */
export function parseMaxClones(value, fallback = null) {
  if (value === null || value === Infinity || value === 'Infinity') return null;
  if (value === '' || value === undefined) return fallback;
  const n = parseStrictInteger(value);
  if (n === null || n < 1) return fallback;
  return Math.min(MAX_CLONES_LIMIT, n);
}

export const MAX_BASE64_CACHE_BYTES = 16 * 1024 * 1024;

export function getEngineCacheKey(withMusic) {
  return withMusic ? 'scaffolding-with-music' : 'scaffolding-min';
}

export function getEngineIntegrity(withMusic) {
  return withMusic ? CDN_MUSIC_INTEGRITY : CDN_MIN_INTEGRITY;
}

export function formatMaxMbError(prefix, maxBytes) {
  return `${prefix} (${Math.ceil(maxBytes / (1024 * 1024))} MB max)`;
}

export function normalizeConfig(raw = {}, options = {}) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const extensionsRaw = Array.isArray(src.extensions)
    ? src.extensions
    : typeof src.extensions === 'string'
      ? src.extensions.split(/\r?\n/)
      : DEFAULT_CONFIG.extensions;

  const extensions = [];
  for (const item of extensionsRaw) {
    if (extensions.length >= MAX_EXTENSIONS_COUNT) break;
    const clean = sanitizeExtensionUrl(item);
    if (clean && !extensions.includes(clean)) extensions.push(clean);
  }

  const stripSingleLineCtrl = (v) => String(v).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  const stripMultiLineCtrl = (v) => String(v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, '').trim();

  return {
    title: typeof src.title === 'string' && stripSingleLineCtrl(src.title) ? stripSingleLineCtrl(src.title).slice(0, 120) : 'Scratch Game',
    description: typeof src.description === 'string' ? stripMultiLineCtrl(src.description).slice(0, 300) : '',
    favicon: sanitizeResourceUrl(src.favicon ?? DEFAULT_CONFIG.favicon),
    accent: sanitizeHexColor(src.accent, DEFAULT_CONFIG.accent),
    bgType: BG_TYPES.includes(src.bgType) ? src.bgType : DEFAULT_CONFIG.bgType,
    bg1: sanitizeHexColor(src.bg1, DEFAULT_CONFIG.bg1),
    bg2: sanitizeHexColor(src.bg2, DEFAULT_CONFIG.bg2),
    bgImage: sanitizeCssUrl(src.bgImage ?? DEFAULT_CONFIG.bgImage),
    cursor: CURSOR_TYPES.includes(src.cursor) ? src.cursor : DEFAULT_CONFIG.cursor,
    cursorImage: sanitizeCssUrl(src.cursorImage ?? DEFAULT_CONFIG.cursorImage),
    width: parseIntegerInRange(src.width, DEFAULT_CONFIG.width, 1, 7680),
    height: parseIntegerInRange(src.height, DEFAULT_CONFIG.height, 1, 4320),
    resizeMode: RESIZE_MODES.includes(src.resizeMode) ? src.resizeMode : DEFAULT_CONFIG.resizeMode,
    maxTexture: parseIntegerInRange(src.maxTexture, DEFAULT_CONFIG.maxTexture, 256, 16384),
    fps: parseIntegerInRange(src.fps, DEFAULT_CONFIG.fps, 0, 500),
    maxClones:
      src.maxClones === undefined || src.maxClones === null || src.maxClones === Infinity || src.maxClones === 'Infinity'
        ? null
        : parseMaxClones(src.maxClones, 300),
    compiler: typeof src.compiler === 'boolean' ? src.compiler : DEFAULT_CONFIG.compiler,
    interpolation: typeof src.interpolation === 'boolean' ? src.interpolation : DEFAULT_CONFIG.interpolation,
    hqPen: typeof src.hqPen === 'boolean' ? src.hqPen : DEFAULT_CONFIG.hqPen,
    turbo: typeof src.turbo === 'boolean' ? src.turbo : DEFAULT_CONFIG.turbo,
    disableFencing: typeof src.disableFencing === 'boolean' ? src.disableFencing : DEFAULT_CONFIG.disableFencing,
    removeMisc: typeof src.removeMisc === 'boolean' ? src.removeMisc : DEFAULT_CONFIG.removeMisc,
    warpTimer: typeof src.warpTimer === 'boolean' ? src.warpTimer : DEFAULT_CONFIG.warpTimer,
    controlBar: CONTROL_BARS.includes(src.controlBar) ? src.controlBar : DEFAULT_CONFIG.controlBar,
    username: typeof src.username === 'string' && stripSingleLineCtrl(src.username) ? stripSingleLineCtrl(src.username).slice(0, 40) : DEFAULT_CONFIG.username,
    showFlag: typeof src.showFlag === 'boolean' ? src.showFlag : DEFAULT_CONFIG.showFlag,
    showPause: typeof src.showPause === 'boolean' ? src.showPause : DEFAULT_CONFIG.showPause,
    showFullscreen: typeof src.showFullscreen === 'boolean' ? src.showFullscreen : DEFAULT_CONFIG.showFullscreen,
    showFps: typeof src.showFps === 'boolean' ? src.showFps : DEFAULT_CONFIG.showFps,
    autoplay: typeof src.autoplay === 'boolean' ? src.autoplay : DEFAULT_CONFIG.autoplay,
    loadText: typeof src.loadText === 'string' && stripSingleLineCtrl(src.loadText) ? stripSingleLineCtrl(src.loadText).slice(0, 120) : DEFAULT_CONFIG.loadText,
    logo: sanitizeResourceUrl(src.logo ?? DEFAULT_CONFIG.logo),
    cloudMode: CLOUD_MODES.includes(src.cloudMode) ? src.cloudMode : DEFAULT_CONFIG.cloudMode,
    cloudWs: sanitizeWsUrl(src.cloudWs ?? DEFAULT_CONFIG.cloudWs, options),
    cloudId: sanitizeCloudId(src.cloudId ?? DEFAULT_CONFIG.cloudId, 'tw-game'),
    touchControls: typeof src.touchControls === 'boolean' ? src.touchControls : DEFAULT_CONFIG.touchControls,
    dpadKeys: DPAD_MODES.includes(src.dpadKeys) ? src.dpadKeys : DEFAULT_CONFIG.dpadKeys,
    touchA: sanitizeKeyCode(src.touchA, DEFAULT_CONFIG.touchA),
    touchB: sanitizeKeyCode(src.touchB, DEFAULT_CONFIG.touchB),
    unsandboxed: typeof src.unsandboxed === 'boolean' ? src.unsandboxed : DEFAULT_CONFIG.unsandboxed,
    extensions,
    customCss: typeof src.customCss === 'string' ? src.customCss.slice(0, MAX_CUSTOM_CODE_LENGTH) : '',
    customJs: typeof src.customJs === 'string' ? src.customJs.slice(0, MAX_CUSTOM_CODE_LENGTH) : '',
    withMusic: typeof src.withMusic === 'boolean' ? src.withMusic : DEFAULT_CONFIG.withMusic
  };
}

export function analyzeConfigSecurityRisks(rawConfig) {
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return { hasCustomJs: false, hasUnsandboxed: false, hasRisk: false };
  }
  const hasCustomJs = typeof rawConfig.customJs === 'string' && rawConfig.customJs.trim().length > 0;
  const hasUnsandboxed = rawConfig.unsandboxed === true;
  return {
    hasCustomJs,
    hasUnsandboxed,
    hasRisk: hasCustomJs || hasUnsandboxed
  };
}

export function stripRiskyConfigOptions(rawConfig) {
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return {};
  }
  const safe = { ...rawConfig };
  if (typeof safe.customJs === 'string' && safe.customJs.trim().length > 0) {
    safe.customJs = '';
  }
  if (safe.unsandboxed === true) {
    safe.unsandboxed = false;
  }
  return safe;
}

export function parseScratchProjectInput(raw, depth = 0) {
  if (depth > 2) return { type: 'invalid', id: null, url: null };
  if (typeof raw !== 'string') return { type: 'invalid', id: null, url: null };
  const trimmed = raw.trim();
  if (!trimmed) return { type: 'invalid', id: null, url: null };

  if (/^[1-9]\d{0,14}$/.test(trimmed)) {
    return { type: 'scratch', id: trimmed, url: null };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { type: 'invalid', id: null, url: null };
  }

  if (parsed.username || parsed.password) {
    return { type: 'invalid', id: null, url: null };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { type: 'invalid', id: null, url: null };
  }

  const host = parsed.hostname.toLowerCase();
  const isScratchHost = host === 'scratch.mit.edu' || host === 'www.scratch.mit.edu';
  const isTurboWarpHost =
    host === 'turbowarp.org' ||
    host === 'www.turbowarp.org' ||
    host === 'mirror.turbowarp.xyz';

  if (isScratchHost || isTurboWarpHost) {
    const pathMatch = parsed.pathname.match(/^\/projects\/([1-9]\d{0,14})(?:\/(?:editor|fullscreen|embed)?)?\/?$/i);
    if (pathMatch) {
      return { type: 'scratch', id: pathMatch[1], url: null };
    }
    if (isTurboWarpHost) {
      const hashMatch = parsed.hash.match(/^#([1-9]\d{0,14})$/);
      if (hashMatch) {
        return { type: 'scratch', id: hashMatch[1], url: null };
      }
      const idParam = parsed.searchParams.get('project_url');
      if (idParam && depth < 2) {
        return parseScratchProjectInput(idParam, depth + 1);
      }
    }
    return { type: 'invalid', id: null, url: null };
  }

  if (parsed.protocol === 'https:' && /\.(?:sb3|sb2|sb|pmp)$/i.test(parsed.pathname)) {
    return { type: 'direct', id: null, url: parsed.href };
  }

  return { type: 'invalid', id: null, url: null };
}

function extractBalancedJsonObject(text, startIdx) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  let openIdx = -1;

  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];
    if (openIdx === -1) {
      if (ch === '{') {
        openIdx = i;
        depth = 1;
      }
      continue;
    }

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (depth === 0) {
        return text.slice(openIdx, i + 1);
      }
    }
  }
  return null;
}

function sanitizeTwConfigObject(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const out = {};
  if (parsed.width !== undefined) {
    const w = parseIntegerInRange(parsed.width, -1, 1, 7680);
    if (w !== -1) out.width = w;
  }
  if (parsed.height !== undefined) {
    const h = parseIntegerInRange(parsed.height, -1, 1, 4320);
    if (h !== -1) out.height = h;
  }
  if (parsed.fps !== undefined) {
    const fps = parseIntegerInRange(parsed.fps, -1, 0, 500);
    if (fps !== -1) out.fps = fps;
  }
  if (typeof parsed.turbo === 'boolean') out.turbo = parsed.turbo;
  if (typeof parsed.interpolation === 'boolean') out.interpolation = parsed.interpolation;
  if (typeof parsed.hq === 'boolean') out.hq = parsed.hq;

  if (parsed.runtimeOptions && typeof parsed.runtimeOptions === 'object' && !Array.isArray(parsed.runtimeOptions)) {
    const ro = {};
    if (typeof parsed.runtimeOptions.fencing === 'boolean') ro.fencing = parsed.runtimeOptions.fencing;
    if (typeof parsed.runtimeOptions.miscLimits === 'boolean') ro.miscLimits = parsed.runtimeOptions.miscLimits;
    if (parsed.runtimeOptions.maxClones !== undefined) {
      const mc = parseMaxClones(parsed.runtimeOptions.maxClones, -1);
      if (mc !== -1) ro.maxClones = mc;
    }
    if (Object.keys(ro).length > 0) out.runtimeOptions = ro;
  }

  if (parsed.compiler && typeof parsed.compiler === 'object' && !Array.isArray(parsed.compiler)) {
    const comp = {};
    if (typeof parsed.compiler.enabled === 'boolean') comp.enabled = parsed.compiler.enabled;
    if (typeof parsed.compiler.warpTimer === 'boolean') comp.warpTimer = parsed.compiler.warpTimer;
    if (Object.keys(comp).length > 0) out.compiler = comp;
  }

  return Object.keys(out).length > 0 ? out : null;
}

export function parseTwConfigFromComments(pj) {
  if (!pj || !Array.isArray(pj.targets)) return null;
  const stage = pj.targets.find((x) => x && x.isStage) || pj.targets[0];
  if (!stage || !stage.comments || typeof stage.comments !== 'object') return null;

  for (const comment of Object.values(stage.comments)) {
    if (comment && typeof comment.text === 'string') {
      const markerIdx = comment.text.indexOf('_twconfig_');
      if (markerIdx === -1) continue;
      const jsonStr = extractBalancedJsonObject(comment.text, markerIdx + '_twconfig_'.length);
      if (!jsonStr) continue;
      try {
        const parsed = JSON.parse(jsonStr);
        const sanitized = sanitizeTwConfigObject(parsed);
        if (sanitized) return sanitized;
      } catch {
        continue;
      }
    }
  }
  return null;
}

export function safeFilename(rawName, ext) {
  const base = String(rawName || 'scratch-game')
    .replace(/[\u0000-\u001f\u007f]+/g, '')
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[-.]+|[-.]+$/g, '') || 'scratch-game';
  return `${base}.${ext}`;
}
