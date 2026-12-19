import {
  CDN_MIN,
  CDN_MUSIC,
  MAX_ASSET_BYTES,
  MAX_BASE64_CACHE_BYTES,
  MAX_ENGINE_BYTES,
  MAX_IMAGE_FILE_BYTES,
  MAX_PROJECT_FILE_BYTES,
  MAX_PROJECT_JSON_BYTES,
  MAX_TOTAL_ASSETS_BYTES,
  formatMaxMbError,
  getEngineCacheKey,
  getEngineIntegrity,
  isValidAssetFilename,
  parseScratchProjectInput,
  parseTwConfigFromComments,
  sanitizeExtensionUrl
} from './config.js';
import { isDefaultFieldVal, t } from './i18n.js';
import { dbDeleteMany, dbGet, dbSetMany, isKeyPersisted } from './storage.js';
import { buildZipBlob, readProjectJsonFromZip } from './zip.js';

let activeLoadToken = 0;
let activeAbortController = null;
let activeRemoteButton = null;

const SUPPORTED_PROJECT_EXT_RE = /\.(?:sb3|sb2|sb|pmp|zip)$/i;
const SCRATCH_API_HOSTS = new Set(['trampoline.turbowarp.org']);
const SCRATCH_PROJECT_HOSTS = new Set(['projects.scratch.mit.edu']);
const SCRATCH_ASSET_HOSTS = new Set(['assets.scratch.mit.edu']);
const ENGINE_CDN_HOSTS = new Set(['cdn.jsdelivr.net']);

const DEFAULT_API_TIMEOUT_MS = 20000;
const DEFAULT_JSON_TIMEOUT_MS = 30000;
const DEFAULT_ASSET_TIMEOUT_MS = 25000;
const DEFAULT_DIRECT_TIMEOUT_MS = 45000;
const DEFAULT_ENGINE_TIMEOUT_MS = 30000;

function createTimeoutError(timeoutMs) {
  const err = new Error(`Request timed out after ${Math.round(timeoutMs / 1000)}s`);
  err.name = 'TimeoutError';
  err.isTimeout = true;
  return err;
}

/**
 * Starts a fetch with a linked AbortController + hard timeout covering headers and body streaming.
 * @param {string} url
 * @param {RequestInit} [options={}]
 * @param {number} [timeoutMs=DEFAULT_API_TIMEOUT_MS]
 */
export async function fetchWithTimeout(url, options = {}, timeoutMs = DEFAULT_API_TIMEOUT_MS) {
  const parentSignal = options?.signal || null;
  if (parentSignal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const controller = new AbortController();
  let timedOut = false;
  let timer = null;

  const onParentAbort = () => {
    try {
      controller.abort();
    } catch {
      // Ignore abort errors
    }
  };
  if (parentSignal) {
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }

  let rejectTimeout;
  const timeoutPromise = new Promise((_, reject) => {
    rejectTimeout = reject;
  });
  timer = setTimeout(() => {
    timedOut = true;
    try {
      controller.abort();
    } catch {
      // Ignore abort errors
    }
    rejectTimeout(createTimeoutError(timeoutMs));
  }, timeoutMs);

  const cleanup = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (parentSignal) {
      parentSignal.removeEventListener('abort', onParentAbort);
    }
  };

  try {
    const fetchOpts = {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      ...options,
      signal: controller.signal
    };
    const fetchPromise = fetch(url, fetchOpts);
    fetchPromise.catch(() => {});
    const resp = await Promise.race([fetchPromise, timeoutPromise]);
    return {
      resp,
      signal: controller.signal,
      didTimeout: () => timedOut,
      toTimeoutError: () => createTimeoutError(timeoutMs),
      cleanup
    };
  } catch (err) {
    cleanup();
    if (timedOut && !parentSignal?.aborted) {
      throw createTimeoutError(timeoutMs);
    }
    throw err;
  }
}

function isHostMatch(hostname, allowedSet) {
  const host = String(hostname || '').toLowerCase();
  return allowedSet.has(host);
}

export function validateResponseUrl(resp, options = {}) {
  const { allowedHosts = null, requireHttps = true } = options;
  const rawUrl = resp && typeof resp.url === 'string' ? resp.url : '';
  if (!rawUrl) {
    if (resp && resp.redirected) {
      throw new Error(t('errRedirectBlocked'));
    }
    return null;
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(t('errRedirectBlocked'));
  }
  if (parsed.username || parsed.password) {
    throw new Error(t('errRedirectBlocked'));
  }
  if (requireHttps && parsed.protocol !== 'https:') {
    throw new Error(t('errRedirectBlocked'));
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(t('errRedirectBlocked'));
  }
  if (allowedHosts && !isHostMatch(parsed.hostname, allowedHosts)) {
    throw new Error(t('errRedirectBlocked'));
  }
  return parsed.href;
}

export function validateResponseContentType(resp, expectedKind) {
  const raw = resp?.headers?.get?.('content-type') || '';
  const mime = raw.split(';')[0].trim().toLowerCase();
  if (!mime) return true;

  const isHtmlLike =
    mime === 'text/html' ||
    mime === 'application/xhtml+xml' ||
    mime === 'text/xml' ||
    mime === 'application/xml';

  if (expectedKind === 'json') {
    if (isHtmlLike || mime.startsWith('image/') || mime.startsWith('video/') || mime.startsWith('audio/')) {
      throw new Error(t('errUnsupportedType'));
    }
    return true;
  }

  if (expectedKind === 'binary') {
    if (
      isHtmlLike ||
      mime === 'application/json' ||
      mime === 'text/plain' ||
      mime.startsWith('image/') ||
      mime.startsWith('video/') ||
      mime.startsWith('audio/')
    ) {
      throw new Error(t('errUnsupportedType'));
    }
    return true;
  }

  if (expectedKind === 'asset') {
    if (
      isHtmlLike ||
      mime === 'application/json' ||
      mime === 'text/javascript' ||
      mime === 'application/javascript'
    ) {
      throw new Error(t('errUnsupportedType'));
    }
    return true;
  }

  if (expectedKind === 'script') {
    if (
      isHtmlLike ||
      mime === 'application/json' ||
      mime.startsWith('image/') ||
      mime.startsWith('video/') ||
      mime.startsWith('audio/')
    ) {
      throw new Error(t('errUnsupportedType'));
    }
    return true;
  }

  return true;
}

function allocateUint8Array(length) {
  try {
    return new Uint8Array(length);
  } catch (err) {
    if (err instanceof RangeError) {
      throw new Error(t('errMemoryLimit'));
    }
    throw err;
  }
}

/**
 * @param {Response} resp
 * @param {number} maxBytes
 * @param {AbortSignal | null} [signal=null]
 * @param {((chunkLen: number, total: number) => void) | null} [onChunk=null]
 */
export async function readResponseWithLimit(resp, maxBytes, signal = null, onChunk = null) {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const clHeader = resp?.headers?.get?.('content-length');
  const parsedCl = clHeader !== null && clHeader !== '' ? Number(clHeader) : NaN;
  const declaredLength = Number.isFinite(parsedCl) && parsedCl >= 0 ? Math.floor(parsedCl) : NaN;
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    try {
      await resp?.body?.cancel?.();
    } catch {
      // Ignore cancel error
    }
    throw new Error(formatMaxMbError(t('errSizeLimitExceeded'), maxBytes));
  }

  if (!resp?.body || typeof resp.body.getReader !== 'function') {
    const ab = await resp.arrayBuffer();
    if (ab.byteLength > maxBytes) {
      throw new Error(formatMaxMbError(t('errSizeLimitExceeded'), maxBytes));
    }
    if (onChunk) onChunk(ab.byteLength, ab.byteLength);
    return new Uint8Array(ab);
  }

  const reader = resp.body.getReader();
  const hasKnownLen = Number.isFinite(declaredLength) && declaredLength > 0 && declaredLength <= maxBytes;
  let prealloc = hasKnownLen ? allocateUint8Array(declaredLength) : null;
  let chunks = hasKnownLen ? null : [];
  let total = 0;

  const onAbort = () => {
    if (chunks) chunks.length = 0;
    prealloc = null;
    reader.cancel().catch(() => {});
  };
  if (signal) {
    signal.addEventListener('abort', onAbort, { once: true });
  }

  try {
    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new DOMException('Aborted', 'AbortError');
      }
      const { value, done } = await reader.read();
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new DOMException('Aborted', 'AbortError');
      }
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      const nextTotal = total + value.byteLength;
      if (nextTotal > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error(formatMaxMbError(t('errSizeLimitExceeded'), maxBytes));
      }

      if (prealloc) {
        if (nextTotal > prealloc.length) {
          // Spill to chunk list when server understates Content-Length to avoid repeated full-buffer copies
          chunks = total > 0 ? [prealloc.subarray(0, total), value] : [value];
          prealloc = null;
        } else {
          prealloc.set(value, total);
        }
      } else {
        chunks.push(value);
      }

      total = nextTotal;
      if (onChunk) {
        onChunk(value.byteLength, total);
      }
    }

    if (prealloc) {
      if (total === prealloc.length) {
        const exact = prealloc;
        prealloc = null;
        return exact;
      }
      // Trim only when a large unused tail would otherwise be retained in memory
      if (prealloc.length > 65536 && total < prealloc.length * 0.5) {
        const trimmed = prealloc.slice(0, total);
        prealloc = null;
        return trimmed;
      }
      const view = prealloc.subarray(0, total);
      prealloc = null;
      return view;
    }

    if (chunks.length === 0) {
      return new Uint8Array(0);
    }
    if (chunks.length === 1) {
      const single = chunks[0];
      chunks.length = 0;
      return single;
    }

    const out = allocateUint8Array(total);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      out.set(chunk, offset);
      offset += chunk.byteLength;
      chunks[i] = null;
    }
    chunks.length = 0;
    return out;
  } catch (err) {
    prealloc = null;
    if (chunks) chunks.length = 0;
    if (err instanceof RangeError) {
      throw new Error(t('errMemoryLimit'));
    }
    throw err;
  } finally {
    if (signal) {
      signal.removeEventListener('abort', onAbort);
    }
    prealloc = null;
    if (chunks) chunks.length = 0;
    try {
      reader.releaseLock();
    } catch {
      // Ignore lock release errors
    }
  }
}

export function fileToDataUrl(file, maxBytes = MAX_IMAGE_FILE_BYTES) {
  return new Promise((resolve, reject) => {
    try {
      if (!file) {
        reject(new Error('No file selected'));
        return;
      }
      if (typeof file.size === 'number' && file.size > maxBytes) {
        reject(new Error(formatMaxMbError(t('errFileTooLarge'), maxBytes)));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error || new Error('File read error'));
      reader.readAsDataURL(file);
    } catch (err) {
      reject(err);
    }
  });
}

const B64_BINARY_CHUNK = 3 * 1024 * 1024; // Exact multiple of 3 bytes to avoid mid-stream '=' padding
const B64_STRING_SLICE = 0x4000;

export function uint8ToBase64(u8) {
  if (!u8 || u8.byteLength === 0) return '';
  const parts = [];
  for (let i = 0; i < u8.byteLength; i += B64_STRING_SLICE) {
    const sub = u8.subarray(i, Math.min(i + B64_STRING_SLICE, u8.byteLength));
    parts.push(String.fromCharCode.apply(null, sub));
  }
  const binary = parts.join('');
  parts.length = 0;
  return btoa(binary);
}

export function encodeBufferBase64Chunks(buffer, chunkBytes = B64_BINARY_CHUNK) {
  if (!buffer) return [];
  const view = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (view.byteLength === 0) return [];
  const alignedChunk = Math.max(3, Math.floor(chunkBytes) - (Math.floor(chunkBytes) % 3));
  const chunks = [];
  for (let offset = 0; offset < view.byteLength; offset += alignedChunk) {
    const end = Math.min(offset + alignedChunk, view.byteLength);
    chunks.push(uint8ToBase64(view.subarray(offset, end)));
  }
  return chunks;
}

export function encodeBase64Prefix(buffer, maxBinaryBytes = 49152) {
  if (!buffer) return '';
  const alignedMax = maxBinaryBytes - (maxBinaryBytes % 3);
  const view = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const end = Math.min(view.byteLength, alignedMax);
  return uint8ToBase64(view.subarray(0, end));
}

/**
 * @param {{ projectBuffer?: ArrayBuffer | null, projectBase64?: string | null }} state
 * @param {ArrayBuffer | Uint8Array | null} [bufferSnapshot=null]
 */
export async function ensureBase64Chunks(state, bufferSnapshot = null) {
  const buf = bufferSnapshot || state?.projectBuffer;
  if (!buf || !buf.byteLength) return [];
  if (!bufferSnapshot && state?.projectBase64) return [state.projectBase64];
  if (bufferSnapshot && state?.projectBuffer === bufferSnapshot && state?.projectBase64) {
    return [state.projectBase64];
  }
  let chunks = [];
  try {
    chunks = encodeBufferBase64Chunks(buf);
    if (buf.byteLength <= MAX_BASE64_CACHE_BYTES) {
      const joined = chunks.join('');
      chunks.length = 0;
      if (state && state.projectBuffer === buf) {
        state.projectBase64 = joined;
      }
      return [joined];
    }
    return chunks;
  } catch (err) {
    chunks.length = 0;
    if (err instanceof RangeError) {
      throw new Error(t('errMemoryLimit'));
    }
    throw err;
  }
}

export async function ensureBase64(state) {
  if (!state?.projectBuffer) return null;
  if (state.projectBase64) return state.projectBase64;
  try {
    const chunks = encodeBufferBase64Chunks(state.projectBuffer);
    const joined = chunks.join('');
    chunks.length = 0;
    if (state.projectBuffer.byteLength <= MAX_BASE64_CACHE_BYTES) {
      state.projectBase64 = joined;
    }
    return joined;
  } catch (err) {
    if (err instanceof RangeError) {
      throw new Error(t('errMemoryLimit'));
    }
    throw err;
  }
}

export async function computeSha384Sri(data) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle || typeof subtle.digest !== 'function') {
    throw new Error('Web Crypto SHA-384 is unavailable.');
  }
  const bytes =
    typeof data === 'string'
      ? new TextEncoder().encode(data)
      : data instanceof Uint8Array
        ? data
        : new Uint8Array(data);
  const digestBuf = await subtle.digest('SHA-384', bytes);
  return `sha384-${uint8ToBase64(new Uint8Array(digestBuf))}`;
}

export async function getEngineCode(withMusic, hooks = {}) {
  const { setStatus, showToast, refreshEngineStatus, onPersistResult, signal = null } = hooks;
  const key = getEngineCacheKey(withMusic);
  const localHashKey = `${key}:local-hash`;
  const expectedIntegrity = getEngineIntegrity(withMusic);

  let code = await dbGet(key);
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  if (code !== null && code !== undefined) {
    if (typeof code !== 'string' || !code) {
      await dbDeleteMany([key, localHashKey]);
      if (refreshEngineStatus) await refreshEngineStatus();
      throw new Error(t('errEngineIntegrity'));
    }
    const customHash = await dbGet(localHashKey);
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const expectedCacheSri = typeof customHash === 'string' && customHash.startsWith('sha384-')
      ? customHash
      : expectedIntegrity;
    const actualCacheSri = await computeSha384Sri(code);
    if (signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    if (actualCacheSri !== expectedCacheSri) {
      await dbDeleteMany([key, localHashKey]);
      if (refreshEngineStatus) await refreshEngineStatus();
      throw new Error(t('errEngineIntegrity'));
    }
    const persisted = isKeyPersisted(key);
    if (onPersistResult) onPersistResult({ ok: persisted, quotaExceeded: false, fromCache: true });
    return code;
  }

  const url = withMusic ? CDN_MUSIC : CDN_MIN;
  if (setStatus) setStatus(t('msgDownloadingEngine'), 25);

  const engineReq = await fetchWithTimeout(url, signal ? { signal } : {}, DEFAULT_ENGINE_TIMEOUT_MS);
  let bytes;
  try {
    const resp = engineReq.resp;
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    validateResponseUrl(resp, { allowedHosts: ENGINE_CDN_HOSTS, requireHttps: true });
    validateResponseContentType(resp, 'script');

    bytes = await readResponseWithLimit(resp, MAX_ENGINE_BYTES, engineReq.signal);
  } catch (err) {
    if (engineReq.didTimeout() && !signal?.aborted) {
      throw engineReq.toTimeoutError();
    }
    throw err;
  } finally {
    engineReq.cleanup();
  }
  const actualSri = await computeSha384Sri(bytes);
  if (signal?.aborted) {
    bytes = null;
    throw new DOMException('Aborted', 'AbortError');
  }
  if (actualSri !== expectedIntegrity) {
    bytes = null;
    await dbDeleteMany([key, localHashKey]);
    throw new Error(t('errEngineIntegrity'));
  }

  code = new TextDecoder('utf-8').decode(bytes);
  bytes = null;

  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }
  const saveRes = await dbSetMany([[key, code]], [localHashKey]);
  if (!saveRes.ok && showToast) {
    showToast(saveRes.quotaExceeded ? t('errDbQuota') : t('errDbFallback'), 'warn');
  }
  if (onPersistResult) {
    onPersistResult({ ok: saveRes.ok, quotaExceeded: saveRes.quotaExceeded, fromCache: false });
  }
  if (refreshEngineStatus) await refreshEngineStatus();
  return code;
}

function toExactArrayBuffer(u8) {
  if (!u8) return new ArrayBuffer(0);
  if (u8 instanceof ArrayBuffer) return u8;
  if (u8.byteOffset === 0 && u8.byteLength === u8.buffer.byteLength) {
    return u8.buffer;
  }
  return u8.slice().buffer;
}

const MAX_PROJECT_TARGETS = 10000;

function isPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

/**
 * Validates parsed Scratch project.json strictly before mutating state or DOM.
 * Supports SB3/TurboWarp/PenguinMod (`targets`) and SB2 (`children`).
 * @param {any} pj
 */
export function validateAndSummarizeProjectJson(pj) {
  if (!isPlainObject(pj)) {
    throw new Error('Invalid project JSON root.');
  }

  const hasTargets = Array.isArray(pj.targets);
  const hasChildren = Array.isArray(pj.children);
  if (!hasTargets && !hasChildren) {
    throw new Error('Missing targets/children array in project JSON.');
  }
  if ((hasTargets && pj.children !== undefined) || (hasChildren && pj.targets !== undefined)) {
    throw new Error('Ambiguous project JSON mixing targets and children.');
  }

  if (pj.extensionURLs !== undefined && pj.extensionURLs !== null) {
    if (!isPlainObject(pj.extensionURLs)) {
      throw new Error('Invalid extensionURLs object in project JSON.');
    }
  }
  if (pj.extensions !== undefined && pj.extensions !== null) {
    if (!Array.isArray(pj.extensions)) {
      throw new Error('Invalid extensions array in project JSON.');
    }
  }

  /** @type {Set<string>} */
  const md5Set = new Set();
  let invalidAssetNames = 0;
  let stageCount = 0;
  let sprites = 0;
  let assets = 0;

  if (hasTargets) {
    if (pj.targets.length === 0) {
      throw new Error('SB3 project must contain exactly one Stage target.');
    }
    if (pj.targets.length > MAX_PROJECT_TARGETS) {
      throw new Error(`Project exceeds maximum target count (${MAX_PROJECT_TARGETS}).`);
    }
    for (const tg of pj.targets) {
      if (!isPlainObject(tg)) {
        throw new Error('Invalid target entry in project JSON.');
      }
      if (tg.isStage !== undefined && typeof tg.isStage !== 'boolean') {
        throw new Error('Invalid isStage flag in target.');
      }
      if (tg.name !== undefined && typeof tg.name !== 'string') {
        throw new Error('Invalid target name in project JSON.');
      }
      if (tg.variables !== undefined && !isPlainObject(tg.variables)) {
        throw new Error('Invalid variables object in target.');
      }
      if (tg.lists !== undefined && !isPlainObject(tg.lists)) {
        throw new Error('Invalid lists object in target.');
      }
      if (tg.broadcasts !== undefined && !isPlainObject(tg.broadcasts)) {
        throw new Error('Invalid broadcasts object in target.');
      }
      if (tg.blocks !== undefined && !isPlainObject(tg.blocks)) {
        throw new Error('Invalid blocks object in target.');
      }
      if (tg.comments !== undefined && !isPlainObject(tg.comments)) {
        throw new Error('Invalid comments object in target.');
      }

      if (tg.isStage === true) {
        stageCount++;
      } else {
        sprites++;
      }

      if (tg.costumes !== undefined) {
        if (!Array.isArray(tg.costumes)) {
          throw new Error('Invalid costumes array in target.');
        }
        for (const c of tg.costumes) {
          if (!isPlainObject(c)) {
            throw new Error('Invalid costume entry in target.');
          }
          assets++;
          if (c.md5ext !== undefined && c.md5ext !== null) {
            if (typeof c.md5ext === 'string' && isValidAssetFilename(c.md5ext)) {
              md5Set.add(c.md5ext);
            } else {
              invalidAssetNames++;
            }
          }
        }
      }

      if (tg.sounds !== undefined) {
        if (!Array.isArray(tg.sounds)) {
          throw new Error('Invalid sounds array in target.');
        }
        for (const s of tg.sounds) {
          if (!isPlainObject(s)) {
            throw new Error('Invalid sound entry in target.');
          }
          assets++;
          if (s.md5ext !== undefined && s.md5ext !== null) {
            if (typeof s.md5ext === 'string' && isValidAssetFilename(s.md5ext)) {
              md5Set.add(s.md5ext);
            } else {
              invalidAssetNames++;
            }
          }
        }
      }
    }
    if (stageCount !== 1) {
      throw new Error(
        stageCount === 0
          ? 'SB3 project must contain exactly one Stage target.'
          : 'SB3 project contains multiple Stage targets.'
      );
    }
  }

  if (hasChildren) {
    if (pj.children.length > MAX_PROJECT_TARGETS) {
      throw new Error(`Project exceeds maximum child count (${MAX_PROJECT_TARGETS}).`);
    }
    for (const ch of pj.children) {
      if (!isPlainObject(ch)) {
        throw new Error('Invalid child entry in project JSON.');
      }
    }
  }

  const rawExtUrls = pj.extensionURLs
    ? Object.values(pj.extensionURLs).filter((u) => typeof u === 'string' && u.length > 0)
    : [];
  const rawExts = pj.extensions
    ? pj.extensions.filter((e) => typeof e === 'string' && e.length > 0)
    : [];

  return {
    hasTargets,
    hasChildren,
    stageCount,
    sprites,
    assets,
    tw: hasTargets ? parseTwConfigFromComments(pj) : null,
    sanitizedExtensionUrls: [...new Set(rawExtUrls.map((u) => sanitizeExtensionUrl(u)).filter(Boolean))],
    extensionDisplayList: [...new Set([...rawExts, ...rawExtUrls])],
    md5Set,
    invalidAssetNames
  };
}

export function createProjectController(state, ui) {
  function beginNewLoad(buttonEl = null) {
    activeLoadToken += 1;
    if (activeAbortController) {
      try {
        activeAbortController.abort();
      } catch {
        // Ignore abort errors
      }
      activeAbortController = null;
    }
    if (activeRemoteButton && activeRemoteButton !== buttonEl) {
      activeRemoteButton.disabled = false;
      activeRemoteButton = null;
    }
    return activeLoadToken;
  }

  function cancelActiveLoad() {
    beginNewLoad();
    if (ui?.setStatus) ui.setStatus('');
  }

  async function loadProjectBuffer(buffer, name, expectedToken = null) {
    const token = expectedToken !== null ? expectedToken : beginNewLoad();
    if (token !== activeLoadToken) return false;

    if (!buffer || !buffer.byteLength) {
      throw new Error(t('errFileRead') + 'empty buffer');
    }
    if (buffer.byteLength > MAX_PROJECT_FILE_BYTES) {
      throw new Error(formatMaxMbError(t('errFileTooLarge'), MAX_PROJECT_FILE_BYTES));
    }

    const normalizedBuf = buffer instanceof ArrayBuffer
      ? buffer
      : ArrayBuffer.isView(buffer)
        ? toExactArrayBuffer(buffer)
        : null;
    if (!normalizedBuf || normalizedBuf.byteLength === 0) {
      throw new Error(t('errFileRead') + 'invalid buffer');
    }

    ui.setStatus(t('msgAnalyzing'), 40);

    const bytes = new Uint8Array(normalizedBuf);
    const looksLikeZip =
      bytes.length >= 4 &&
      bytes[0] === 0x50 &&
      bytes[1] === 0x4b &&
      (bytes[2] === 0x03 || bytes[2] === 0x05) &&
      (bytes[3] === 0x04 || bytes[3] === 0x06);
    const looksLikeSb1 =
      bytes.length >= 8 &&
      bytes[0] === 0x53 &&
      bytes[1] === 0x63 &&
      bytes[2] === 0x72 &&
      bytes[3] === 0x61 &&
      bytes[4] === 0x74 &&
      bytes[5] === 0x63 &&
      bytes[6] === 0x68 &&
      bytes[7] === 0x56;

    const fileName = String(name || '');
    const isSb2Ext = /\.sb2$/i.test(fileName);
    const isSb3Ext = /\.sb3$/i.test(fileName);
    const isSb3OrPmpOrZipExt = /\.(?:sb3|pmp|zip)$/i.test(fileName);

    const pj = await readProjectJsonFromZip(normalizedBuf);
    if (token !== activeLoadToken) return false;

    if (!pj && (looksLikeZip || isSb2Ext || isSb3OrPmpOrZipExt || !looksLikeSb1)) {
      throw new Error(t('errCorruptArchive'));
    }

    let summary = null;
    if (pj !== null) {
      try {
        summary = validateAndSummarizeProjectJson(pj);
      } catch {
        throw new Error(t('errCorruptArchive'));
      }
      if (isSb2Ext && (!summary.hasChildren || summary.hasTargets)) {
        throw new Error(t('errCorruptArchive'));
      }
      if (isSb3Ext && (!summary.hasTargets || summary.hasChildren)) {
        throw new Error(t('errCorruptArchive'));
      }
    }
    if (token !== activeLoadToken) return false;

    if (ui.stopPreview) {
      ui.stopPreview();
    } else if (state.previewBlobUrl) {
      URL.revokeObjectURL(state.previewBlobUrl);
      state.previewBlobUrl = null;
    }

    state.projectBuffer = normalizedBuf;
    state.projectBase64 = null;
    state.projectName = name;
    state.projectExtensionUrls = [];

    const baseTitle = String(name || 'project').replace(/\.(sb3|sb2|sb|pmp|zip)$/i, '');

    const titleEl = document.getElementById('cfgTitle');
    if (titleEl && (isDefaultFieldVal('defaultTitle', titleEl.value) || !titleEl.value.trim())) {
      titleEl.value = baseTitle;
      ui.updateMockPreview();
    }

    const cloudEl = document.getElementById('cfgCloudId');
    if (cloudEl && (isDefaultFieldVal('defaultCloudId', cloudEl.value) || !cloudEl.value.trim())) {
      const slug = baseTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
      cloudEl.value = 'tw-' + (slug || 'game');
    }

    const mb = normalizedBuf.byteLength / (1024 * 1024);
    const inspBox = document.getElementById('inspectorBox');
    const inspName = document.getElementById('inspName');
    const inspSize = document.getElementById('inspSize');
    const estSizeLog = document.getElementById('estSizeLog');
    const btnApplyTw = document.getElementById('btnApplyTw');
    const inspExtBox = document.getElementById('inspExtBox');

    if (inspBox) inspBox.style.display = 'block';
    if (inspName) inspName.textContent = name;
    if (inspSize) inspSize.textContent = `${mb.toFixed(2)} MB (${Math.round(normalizedBuf.byteLength / 1024)} KB)`;
    if (estSizeLog) estSizeLog.textContent = `~${(mb * 1.34 + 2.2).toFixed(1)} MB HTML`;

    state.detectedTw = null;
    if (btnApplyTw) btnApplyTw.style.display = 'none';
    if (inspExtBox) inspExtBox.style.display = 'none';

    const stRes = document.getElementById('stRes');
    const stSprites = document.getElementById('stSprites');
    const stAssets = document.getElementById('stAssets');
    const stFps = document.getElementById('stFps');

    if (summary && summary.hasTargets) {
      if (stSprites) stSprites.textContent = String(summary.sprites);
      if (stAssets) stAssets.textContent = String(summary.assets);

      const tw = summary.tw;
      state.detectedTw = tw;
      const w = tw?.width || 480;
      const h = tw?.height || 360;
      const fps = tw?.fps ?? 30;
      if (stRes) stRes.textContent = `${w}×${h}`;
      if (stFps) stFps.textContent = String(fps);

      if (tw) {
        if (btnApplyTw) btnApplyTw.style.display = 'inline-flex';
        ui.applyTurboWarpDetectedSettings(tw);
      }

      state.projectExtensionUrls = summary.sanitizedExtensionUrls;
      if (summary.extensionDisplayList.length > 0) {
        if (inspExtBox) {
          inspExtBox.style.display = 'block';
          inspExtBox.textContent = `${t('extensionsLabel')} ${summary.extensionDisplayList.join(', ')}`;
        }
      }
    } else {
      if (stRes) stRes.textContent = 'SB2/SB';
      if (stSprites) stSprites.textContent = '-';
      if (stAssets) stAssets.textContent = '-';
      if (stFps) stFps.textContent = '-';
    }

    ui.setStatus(t('msgReadyPrefix') + name);
    return true;
  }

  async function loadLocalFile(file) {
    if (!file) return;
    const token = beginNewLoad();
    try {
      if (!SUPPORTED_PROJECT_EXT_RE.test(String(file.name || ''))) {
        throw new Error(t('errUnsupportedExt'));
      }
      if (typeof file.size === 'number' && file.size > MAX_PROJECT_FILE_BYTES) {
        throw new Error(formatMaxMbError(t('errFileTooLarge'), MAX_PROJECT_FILE_BYTES));
      }
      const buffer = await file.arrayBuffer();
      if (token !== activeLoadToken) return;
      await loadProjectBuffer(buffer, file.name, token);
    } catch (err) {
      if (token === activeLoadToken) {
        ui.showToast(t('errFileRead') + (err?.message || err), 'err');
        ui.setStatus('');
      }
    }
  }

  /**
   * @param {string} rawInput
   * @param {{ disabled: boolean } | null} [buttonEl=null]
   */
  async function loadRemoteProject(rawInput, buttonEl = null) {
    const parsed = parseScratchProjectInput(rawInput);
    if (parsed.type === 'invalid') {
      ui.showToast(t('errInvalidProjectId'), 'err');
      return;
    }

    const token = beginNewLoad(buttonEl);
    const controller = new AbortController();
    activeAbortController = controller;
    activeRemoteButton = buttonEl;
    const signal = controller.signal;

    if (buttonEl) buttonEl.disabled = true;

    const entries = [];
    try {
      if (parsed.type === 'direct') {
        ui.setStatus(t('msgDownloadingFile'), 20);
        const directReq = await fetchWithTimeout(parsed.url, { signal }, DEFAULT_DIRECT_TIMEOUT_MS);
        let u8;
        try {
          const r = directReq.resp;
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          validateResponseUrl(r, { requireHttps: true });
          validateResponseContentType(r, 'binary');
          u8 = await readResponseWithLimit(r, MAX_PROJECT_FILE_BYTES, directReq.signal);
        } catch (err) {
          if (directReq.didTimeout() && !signal.aborted) throw directReq.toTimeoutError();
          throw err;
        } finally {
          directReq.cleanup();
        }
        if (token !== activeLoadToken) {
          u8 = null;
          return;
        }
        const exactBuf = toExactArrayBuffer(u8);
        u8 = null;
        const rawSegment = parsed.url.split('/').pop()?.split('?')[0]?.split('#')[0] || '';
        const filename = rawSegment
          .replace(/[\u0000-\u001f\u007f\\/]+/g, '')
          .replace(/\.{2,}/g, '.')
          .trim() || 'remote-project.sb3';
        await loadProjectBuffer(exactBuf, filename, token);
        return;
      }

      const id = parsed.id;
      ui.setStatus(t('msgQueryingApi'), 10);
      const metaReq = await fetchWithTimeout(
        `https://trampoline.turbowarp.org/api/projects/${id}`,
        { signal },
        DEFAULT_API_TIMEOUT_MS
      );
      let metaBytes = null;
      try {
        const metaRes = metaReq.resp;
        if (!metaRes.ok) throw new Error(`${t('errProjectNotFound')} (HTTP ${metaRes.status})`);
        validateResponseUrl(metaRes, { allowedHosts: SCRATCH_API_HOSTS, requireHttps: true });
        validateResponseContentType(metaRes, 'json');
        metaBytes = await readResponseWithLimit(metaRes, 1024 * 1024, metaReq.signal);
      } catch (err) {
        if (metaReq.didTimeout() && !signal.aborted) throw metaReq.toTimeoutError();
        throw err;
      } finally {
        metaReq.cleanup();
      }
      let meta;
      try {
        meta = JSON.parse(new TextDecoder('utf-8').decode(metaBytes));
      } catch {
        throw new Error(t('errProjectNotFound'));
      } finally {
        metaBytes = null;
      }
      if (!meta || typeof meta !== 'object' || Array.isArray(meta)) {
        throw new Error(t('errProjectNotFound'));
      }
      if (token !== activeLoadToken) return;

      const projectToken = typeof meta.project_token === 'string' ? meta.project_token : '';
      const rawTitle = typeof meta.title === 'string'
        ? meta.title.replace(/[\u0000-\u001f\u007f\\/]+/g, ' ').trim()
        : '';
      const title = rawTitle || `scratch-${id}`;

      ui.setStatus(t('msgDownloadingPj'), 25);
      const pjUrl = `https://projects.scratch.mit.edu/${id}${projectToken ? `?token=${encodeURIComponent(projectToken)}` : ''}`;
      const pjReq = await fetchWithTimeout(pjUrl, { signal }, DEFAULT_JSON_TIMEOUT_MS);
      let pjBytes;
      try {
        const pjRes = pjReq.resp;
        if (!pjRes.ok) throw new Error(t('errPjFailed'));
        validateResponseUrl(pjRes, { allowedHosts: SCRATCH_PROJECT_HOSTS, requireHttps: true });
        validateResponseContentType(pjRes, 'json');
        pjBytes = await readResponseWithLimit(pjRes, MAX_PROJECT_JSON_BYTES, pjReq.signal);
      } catch (err) {
        if (pjReq.didTimeout() && !signal.aborted) throw pjReq.toTimeoutError();
        throw err;
      } finally {
        pjReq.cleanup();
      }
      const pjText = new TextDecoder('utf-8').decode(pjBytes);
      let pj;
      try {
        pj = JSON.parse(pjText);
      } catch {
        throw new Error(t('errPjFailed'));
      }
      let summary;
      try {
        summary = validateAndSummarizeProjectJson(pj);
      } catch {
        throw new Error(t('errPjFailed'));
      }
      if (token !== activeLoadToken) return;

      const assets = [...summary.md5Set];
      const invalidAssetNames = summary.invalidAssetNames;
      entries.push({ name: 'project.json', data: pjBytes });
      let done = 0;
      let failedAssets = invalidAssetNames;
      let totalDownloadedBytes = pjBytes.byteLength;

      const trackAssetBytes = (byteCount) => {
        totalDownloadedBytes += byteCount;
        if (!Number.isSafeInteger(totalDownloadedBytes) || totalDownloadedBytes > MAX_TOTAL_ASSETS_BYTES) {
          controller.abort();
          const limitErr = new Error(formatMaxMbError(t('errSizeLimitExceeded'), MAX_TOTAL_ASSETS_BYTES));
          limitErr.isSizeLimit = true;
          throw limitErr;
        }
      };

      const batchSize = 6;
      for (let i = 0; i < assets.length; i += batchSize) {
        if (token !== activeLoadToken) {
          entries.length = 0;
          return;
        }
        const batch = assets.slice(i, i + batchSize);
        let batchAbortError = null;
        await Promise.all(
          batch.map(async (md5) => {
            let assetReq = null;
            try {
              assetReq = await fetchWithTimeout(
                `https://assets.scratch.mit.edu/internalapi/asset/${md5}/get/`,
                { signal },
                DEFAULT_ASSET_TIMEOUT_MS
              );
              const ar = assetReq.resp;
              if (!ar.ok) {
                failedAssets++;
                return;
              }
              validateResponseUrl(ar, { allowedHosts: SCRATCH_ASSET_HOSTS, requireHttps: true });
              validateResponseContentType(ar, 'asset');

              let lastChunkTotal = 0;
              const assetBytes = await readResponseWithLimit(ar, MAX_ASSET_BYTES, assetReq.signal, (chunkLen) => {
                lastChunkTotal += chunkLen;
                trackAssetBytes(chunkLen);
              });
              if (lastChunkTotal === 0 && assetBytes.byteLength > 0) {
                trackAssetBytes(assetBytes.byteLength);
              }
              if (batchAbortError || signal.aborted || token !== activeLoadToken) return;
              entries.push({ name: md5, data: assetBytes });
            } catch (err) {
              if (assetReq?.didTimeout() && !signal.aborted) {
                failedAssets++;
                return;
              }
              if (err && (err.name === 'AbortError' || err.isSizeLimit || String(err.message || '').includes(t('errSizeLimitExceeded')))) {
                batchAbortError = batchAbortError || err;
                throw err;
              }
              failedAssets++;
            } finally {
              if (assetReq) assetReq.cleanup();
              done++;
              if (token === activeLoadToken && !batchAbortError) {
                ui.setStatus(
                  `${t('msgDownloadingAssets')} (${done}/${assets.length})...`,
                  25 + (done / Math.max(1, assets.length)) * 70
                );
              }
            }
          })
        );
      }

      if (token !== activeLoadToken) {
        entries.length = 0;
        return;
      }
      let zipBlob = await buildZipBlob(entries);
      entries.length = 0;
      if (zipBlob.size > MAX_PROJECT_FILE_BYTES) {
        zipBlob = null;
        throw new Error(formatMaxMbError(t('errSizeLimitExceeded'), MAX_PROJECT_FILE_BYTES));
      }
      const zipBuffer = await zipBlob.arrayBuffer();
      zipBlob = null;
      if (token !== activeLoadToken) return;

      await loadProjectBuffer(zipBuffer, `${title}.sb3`, token);
      if (failedAssets > 0) {
        ui.showToast(`${t('warnPartialAssets')} (${failedAssets}/${assets.length + invalidAssetNames})`, 'warn');
      }
    } catch (err) {
      entries.length = 0;
      if (err && err.name === 'AbortError') return;
      if (token === activeLoadToken) {
        ui.showToast(t('errLoadPrefix') + (err?.message || err), 'err');
        ui.setStatus('');
      }
    } finally {
      entries.length = 0;
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
      if (token === activeLoadToken && buttonEl) {
        buttonEl.disabled = false;
        if (activeRemoteButton === buttonEl) {
          activeRemoteButton = null;
        }
      }
    }
  }

  return {
    loadProjectBuffer,
    loadLocalFile,
    loadRemoteProject,
    cancelActiveLoad
  };
}
