import { MAX_PROJECT_JSON_BYTES } from './config.js';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(u8) {
  const bytes = u8 instanceof Uint8Array ? u8 : new Uint8Array(u8);
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

async function readDeflateStreamWithLimit(slice, maxBytes) {
  if (typeof DecompressionStream === 'undefined') return null;
  const stream = new Blob([slice]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      const nextTotal = total + value.byteLength;
      if (!Number.isSafeInteger(nextTotal) || nextTotal > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('ZIP entry exceeds maximum allowed uncompressed size.');
      }
      total = nextTotal;
      chunks.push(value);
    }

    if (chunks.length === 0) {
      return new Uint8Array(0);
    }
    if (chunks.length === 1) {
      const single = chunks[0];
      chunks.length = 0;
      return single;
    }

    let out;
    try {
      out = new Uint8Array(total);
    } catch (allocErr) {
      if (allocErr instanceof RangeError) {
        throw new Error('Memory limit exceeded while decompressing ZIP entry.');
      }
      throw allocErr;
    }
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
    chunks.length = 0;
    if (err instanceof RangeError) {
      throw new Error('Memory limit exceeded while decompressing ZIP entry.');
    }
    throw err;
  } finally {
    chunks.length = 0;
    try {
      reader.releaseLock();
    } catch {
      // Ignore lock release errors
    }
  }
}

function bytesEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

const ENCRYPTED_FLAGS_MASK = 0x2041; // Bit 0 (traditional), Bit 6 (strong), Bit 13 (masked)
const UTF8_FLAG = 0x0800;
const DATA_DESCRIPTOR_FLAG = 0x0008;
const DEFLATE_OPTION_FLAGS = 0x0006;
const DATA_DESCRIPTOR_SIG = 0x08074b50;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 256 * 1024 * 1024;
const MAX_BOMB_RATIO = 1000;
const BOMB_MIN_UNCOMP_BYTES = 1024 * 1024;
const MAX_ZIP_ENTRIES = 10000;

function isUnsafeZipPath(name) {
  if (typeof name !== 'string') return true;
  if (name.includes('\0')) return true;
  if (name.startsWith('/') || name.startsWith('\\') || /^[a-zA-Z]:/.test(name)) return true;
  if (/(?:^|\/|\\)\.\.(?:\/|\\|$)/.test(name)) return true;
  return false;
}

function validateDataDescriptor(view, descOff, cdStart, cdCrc, compSize, uncompSize) {
  const remaining = cdStart - descOff;
  if (remaining < 12) {
    throw new Error('ZIP data descriptor is missing or overlaps the central directory.');
  }

  const canBeSigned = remaining >= 16 && view.getUint32(descOff, true) === DATA_DESCRIPTOR_SIG;
  let ddCrc;
  let ddComp;
  let ddUncomp;
  let descLen;

  if (canBeSigned) {
    ddCrc = view.getUint32(descOff + 4, true);
    ddComp = view.getUint32(descOff + 8, true);
    ddUncomp = view.getUint32(descOff + 12, true);
    descLen = 16;

    // Extremely rare fallback: valid unsigned descriptor whose CRC32 equals 0x08074b50
    if (
      (ddCrc !== cdCrc || ddComp !== compSize || ddUncomp !== uncompSize) &&
      cdCrc === DATA_DESCRIPTOR_SIG &&
      view.getUint32(descOff + 4, true) === compSize &&
      view.getUint32(descOff + 8, true) === uncompSize
    ) {
      return descOff + 12;
    }
  } else {
    ddCrc = view.getUint32(descOff, true);
    ddComp = view.getUint32(descOff + 4, true);
    ddUncomp = view.getUint32(descOff + 8, true);
    descLen = 12;
  }

  if (ddCrc !== cdCrc) {
    throw new Error('ZIP data descriptor CRC32 mismatch.');
  }
  if (ddComp !== compSize) {
    throw new Error('ZIP data descriptor compressed size mismatch.');
  }
  if (ddUncomp !== uncompSize) {
    throw new Error('ZIP data descriptor uncompressed size mismatch.');
  }

  const descEnd = descOff + descLen;
  if (descEnd > cdStart) {
    throw new Error('ZIP data descriptor overlaps the central directory.');
  }
  return descEnd;
}

export async function readProjectJsonFromZip(buffer) {
  if (!buffer) return null;
  let arrayBuf;
  let baseOffset = 0;
  let len = 0;

  if (buffer instanceof ArrayBuffer) {
    arrayBuf = buffer;
    len = buffer.byteLength;
  } else if (ArrayBuffer.isView(buffer)) {
    arrayBuf = buffer.buffer;
    baseOffset = buffer.byteOffset;
    len = buffer.byteLength;
  } else {
    return null;
  }

  if (!arrayBuf || len < 22) return null;

  const bytes = new Uint8Array(arrayBuf, baseOffset, len);
  const view = new DataView(arrayBuf, baseOffset, len);

  let eocd = -1;
  const minStart = Math.max(0, len - 65557);
  for (let i = len - 22; i >= minStart; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      const commentLen = view.getUint16(i + 20, true);
      if (i + 22 + commentLen === len) {
        eocd = i;
        break;
      }
    }
  }
  if (eocd < 0 || eocd + 22 > len) return null;

  const diskNum = view.getUint16(eocd + 4, true);
  const cdDisk = view.getUint16(eocd + 6, true);
  const entriesOnDisk = view.getUint16(eocd + 8, true);
  const totalEntries = view.getUint16(eocd + 10, true);
  const cdSize = view.getUint32(eocd + 12, true);
  const cdStart = view.getUint32(eocd + 16, true);

  if (
    diskNum === 0xffff ||
    cdDisk === 0xffff ||
    entriesOnDisk === 0xffff ||
    totalEntries === 0xffff ||
    cdSize === 0xffffffff ||
    cdStart === 0xffffffff ||
    (eocd >= 20 && view.getUint32(eocd - 20, true) === 0x07064b50)
  ) {
    throw new Error('ZIP64 archives are not supported.');
  }

  if (diskNum !== 0 || cdDisk !== 0) {
    throw new Error('Multi-disk ZIP archives are not supported.');
  }

  if (entriesOnDisk !== totalEntries) {
    throw new Error('ZIP entry count mismatch in EOCD.');
  }

  if (totalEntries > MAX_ZIP_ENTRIES) {
    throw new Error(`ZIP archive exceeds maximum entry count (${MAX_ZIP_ENTRIES}).`);
  }

  const cdEnd = cdStart + cdSize;
  if (
    !Number.isSafeInteger(cdEnd) ||
    cdStart > eocd ||
    cdSize > eocd - cdStart ||
    cdEnd > len
  ) {
    throw new Error('Invalid ZIP central directory bounds.');
  }
  if (totalEntries === 0 && cdSize !== 0) {
    throw new Error('Invalid ZIP central directory size for empty archive.');
  }

  const dec = new TextDecoder('utf-8', { fatal: false });
  const seenNames = new Set();
  const entryRanges = [];
  let ptr = cdStart;
  let totalUncompBytes = 0;
  let projectJsonMeta = null;

  try {
    for (let i = 0; i < totalEntries; i++) {
      if (ptr < cdStart || cdEnd - ptr < 46) {
        throw new Error('Truncated ZIP central directory record.');
      }
      if (view.getUint32(ptr, true) !== 0x02014b50) {
        throw new Error('Invalid ZIP central directory header signature.');
      }

      const cdFlags = view.getUint16(ptr + 8, true);
      const method = view.getUint16(ptr + 10, true);
      const cdCrc = view.getUint32(ptr + 16, true);
      const compSize = view.getUint32(ptr + 20, true);
      const uncompSize = view.getUint32(ptr + 24, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const diskStart = view.getUint16(ptr + 34, true);
      const lhOff = view.getUint32(ptr + 42, true);

      if (diskStart !== 0) {
        throw new Error('Multi-disk ZIP archives are not supported.');
      }

      if (compSize === 0xffffffff || uncompSize === 0xffffffff || lhOff === 0xffffffff) {
        throw new Error('ZIP64 entry sizes are not supported.');
      }

      const recordLen = 46 + nameLen + extraLen + commentLen;
      if (!Number.isSafeInteger(recordLen) || recordLen > cdEnd - ptr) {
        throw new Error('Corrupt ZIP central directory entry bounds.');
      }
      const recordEnd = ptr + recordLen;

      const nameBytes = bytes.subarray(ptr + 46, ptr + 46 + nameLen);
      if (nameBytes.includes(0)) {
        throw new Error('Invalid ZIP entry filename.');
      }
      const name = dec.decode(nameBytes);
      if (isUnsafeZipPath(name)) {
        throw new Error('Invalid ZIP entry filename.');
      }

      if (lhOff > cdStart || cdStart - lhOff < 30) {
        throw new Error('Invalid ZIP local file header offset.');
      }
      if (view.getUint32(lhOff, true) !== 0x04034b50) {
        throw new Error('Invalid ZIP local file header signature.');
      }

      const lFlags = view.getUint16(lhOff + 6, true);
      const lMethod = view.getUint16(lhOff + 8, true);
      const lCrc = view.getUint32(lhOff + 14, true);
      const lCompSize = view.getUint32(lhOff + 18, true);
      const lUncompSize = view.getUint32(lhOff + 22, true);
      const lNameLen = view.getUint16(lhOff + 26, true);
      const lExtraLen = view.getUint16(lhOff + 28, true);
      const lhHeaderLen = 30 + lNameLen + lExtraLen;

      if (!Number.isSafeInteger(lhHeaderLen) || lhHeaderLen > cdStart - lhOff) {
        throw new Error('Corrupt ZIP local file header bounds.');
      }
      const dataStart = lhOff + lhHeaderLen;

      if (compSize > cdStart - dataStart) {
        throw new Error('ZIP entry payload exceeds central directory boundary.');
      }

      if (lNameLen !== nameLen || !bytesEqual(bytes.subarray(lhOff + 30, lhOff + 30 + lNameLen), nameBytes)) {
        throw new Error('ZIP local header filename mismatch.');
      }

      if (((lFlags | cdFlags) & ENCRYPTED_FLAGS_MASK) !== 0) {
        throw new Error('Encrypted ZIP archives are not supported.');
      }

      if (lFlags !== cdFlags) {
        throw new Error('ZIP general purpose bit flag mismatch between local header and central directory.');
      }

      if (method !== 0 && method !== 8) {
        throw new Error(`Unsupported ZIP compression method (${method}).`);
      }

      if (lMethod !== method) {
        throw new Error('ZIP local header compression method mismatch.');
      }

      const allowedFlags = UTF8_FLAG | DATA_DESCRIPTOR_FLAG | (method === 8 ? DEFLATE_OPTION_FLAGS : 0);
      if ((lFlags & ~allowedFlags) !== 0) {
        throw new Error(`Unsupported ZIP compression or feature flags (0x${lFlags.toString(16)}).`);
      }

      const hasDataDesc = (lFlags & DATA_DESCRIPTOR_FLAG) !== 0;
      let entryEnd = dataStart + compSize;
      if (!hasDataDesc) {
        if (lCrc !== cdCrc || lCompSize !== compSize || lUncompSize !== uncompSize) {
          throw new Error('ZIP local header metadata mismatch.');
        }
      } else {
        const lhNonZeroMismatch =
          (lCrc !== 0 && lCrc !== cdCrc) ||
          (lCompSize !== 0 && lCompSize !== compSize) ||
          (lUncompSize !== 0 && lUncompSize !== uncompSize);
        if (lhNonZeroMismatch) {
          throw new Error('ZIP data descriptor metadata mismatch.');
        }
        entryEnd = validateDataDescriptor(view, dataStart + compSize, cdStart, cdCrc, compSize, uncompSize);
      }

      entryRanges.push({ start: lhOff, end: entryEnd });

      if (seenNames.has(name)) {
        throw new Error(name === 'project.json'
          ? 'Duplicate project.json entry in ZIP.'
          : `Duplicate entry "${name}" in ZIP.`);
      }
      seenNames.add(name);

      // Reject impossible or bomb-like compression expansion ratios and oversized archives across all entries
      if (method === 8 && compSize === 0 && uncompSize > 0) {
        throw new Error('Invalid compressed ZIP entry size.');
      }
      const nextTotalUncomp = totalUncompBytes + uncompSize;
      if (!Number.isSafeInteger(nextTotalUncomp) || nextTotalUncomp > MAX_TOTAL_UNCOMPRESSED_BYTES) {
        throw new Error('ZIP archive exceeds maximum allowed uncompressed size.');
      }
      totalUncompBytes = nextTotalUncomp;
      if (
        method === 8 &&
        uncompSize > BOMB_MIN_UNCOMP_BYTES &&
        (compSize === 0 || uncompSize / compSize > MAX_BOMB_RATIO)
      ) {
        throw new Error('ZIP entry exceeds safe compression ratio.');
      }

      if (name === 'project.json') {
        if (uncompSize > MAX_PROJECT_JSON_BYTES) {
          throw new Error('project.json exceeds maximum allowed size.');
        }
        projectJsonMeta = { dataStart, compSize, uncompSize, method, cdCrc };
      }

      if (method === 0 && compSize !== uncompSize) {
        throw new Error('ZIP stored entry size mismatch.');
      }

      ptr = recordEnd;
    }

    if (ptr !== cdEnd) {
      throw new Error('ZIP central directory end position mismatch.');
    }

    entryRanges.sort((a, b) => a.start - b.start || a.end - b.end);
    for (let i = 1; i < entryRanges.length; i++) {
      if (entryRanges[i].start < entryRanges[i - 1].end) {
        throw new Error('Overlapping ZIP entry data ranges.');
      }
    }

    if (!projectJsonMeta) return null;

    const { dataStart, compSize, uncompSize, method, cdCrc } = projectJsonMeta;
    const slice = bytes.subarray(dataStart, dataStart + compSize);
    let rawOut;
    if (method === 0) {
      rawOut = slice;
    } else {
      const maxUncomp = Math.min(MAX_PROJECT_JSON_BYTES, uncompSize);
      rawOut = await readDeflateStreamWithLimit(slice, maxUncomp);
      if (!rawOut) {
        throw new Error('DecompressionStream is unavailable to read compressed ZIP entry.');
      }
      if (rawOut.byteLength !== uncompSize) {
        throw new Error('ZIP decompressed size mismatch for project.json.');
      }
    }

    if (crc32(rawOut) !== cdCrc) {
      throw new Error('ZIP CRC32 integrity check failed for project.json.');
    }

    let jsonText;
    try {
      jsonText = dec.decode(rawOut);
    } finally {
      rawOut = null;
    }

    try {
      return JSON.parse(jsonText);
    } catch {
      throw new Error('Invalid JSON in project.json.');
    }
  } finally {
    seenNames.clear();
    entryRanges.length = 0;
  }
}

const ALREADY_COMPRESSED_RE = /\.(?:sb3|sb2|sb|pmp|zip|png|jpe?g|gif|webp|avif|mp3|ogg|m4a|aac|flac|woff2?|gz|br)$/i;
const TEXT_COMPRESSIBLE_RE = /\.(?:html?|js|mjs|cjs|css|json|txt|svg|xml|md)$/i;

function shouldAttemptDeflate(entry) {
  if (!entry) return false;
  if (entry.compress === false) return false;
  if (entry.compress === true) return true;
  const name = String(entry.name || '');
  if (ALREADY_COMPRESSED_RE.test(name)) return false;
  if (TEXT_COMPRESSIBLE_RE.test(name)) return true;
  return typeof entry.data === 'string';
}

async function compressDeflateRaw(u8) {
  if (typeof CompressionStream === 'undefined' || !u8 || u8.byteLength === 0) {
    return null;
  }
  try {
    const cs = new CompressionStream('deflate-raw');
    const stream = new Blob([u8]).stream().pipeThrough(cs);
    const buf = await new Response(stream).arrayBuffer();
    const out = new Uint8Array(buf);
    if (out.byteLength > 0 && out.byteLength < u8.byteLength) {
      return out;
    }
  } catch {
    return null;
  }
  return null;
}

const ZIP32_MAX_UINT16 = 0xffff;
const ZIP32_MAX_UINT32 = 0xffffffff;

export async function buildZipBlob(entries) {
  if (!Array.isArray(entries)) {
    throw new Error('ZIP entries must be an array.');
  }
  if (entries.length > ZIP32_MAX_UINT16) {
    throw new Error(`ZIP archive exceeds maximum entry count (${ZIP32_MAX_UINT16}).`);
  }

  const enc = new TextEncoder();
  const seenNames = new Set();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  try {
    for (const entry of entries) {
      if (!entry || typeof entry !== 'object') {
        throw new Error('Invalid ZIP entry object.');
      }
      const entryName = String(entry.name ?? '');
      const nameBytes = enc.encode(entryName);
      if (nameBytes.length > ZIP32_MAX_UINT16) {
        throw new Error('ZIP entry filename exceeds maximum ZIP32 length (65535 bytes).');
      }
      if (nameBytes.includes(0) || isUnsafeZipPath(entryName)) {
        throw new Error('Invalid ZIP entry filename.');
      }
      if (seenNames.has(entryName)) {
        throw new Error(`Duplicate entry "${entryName}" in ZIP.`);
      }
      seenNames.add(entryName);

      const rawData = entry.data instanceof Uint8Array
        ? entry.data
        : entry.data instanceof ArrayBuffer
          ? new Uint8Array(entry.data)
          : ArrayBuffer.isView(entry.data)
            ? new Uint8Array(entry.data.buffer, entry.data.byteOffset, entry.data.byteLength)
            : enc.encode(String(entry.data ?? ''));

      if (rawData.length > ZIP32_MAX_UINT32) {
        throw new Error('ZIP entry exceeds maximum ZIP32 uncompressed size.');
      }

      const crc = crc32(rawData);

      let method = 0;
      let payload = rawData;
      if (shouldAttemptDeflate(entry)) {
        const deflated = await compressDeflateRaw(rawData);
        if (deflated && deflated.byteLength < rawData.byteLength) {
          method = 8;
          payload = deflated;
        }
      }

      if (payload.length > ZIP32_MAX_UINT32) {
        throw new Error('ZIP entry exceeds maximum ZIP32 compressed size.');
      }

      const nextOffset = offset + 30 + nameBytes.length + payload.length;
      if (
        !Number.isSafeInteger(nextOffset) ||
        offset > ZIP32_MAX_UINT32 ||
        nextOffset > ZIP32_MAX_UINT32
      ) {
        throw new Error('ZIP archive exceeds maximum ZIP32 size (4 GiB).');
      }

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, method, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, payload.length, true);
      lv.setUint32(22, rawData.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, payload);

      const cd = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(cd.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, method, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, payload.length, true);
      cv.setUint32(24, rawData.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint32(42, offset, true);
      cd.set(nameBytes, 46);
      centralParts.push(cd);

      offset = nextOffset;
    }

    const cdSize = centralParts.reduce((a, b) => a + b.length, 0);
    const totalSize = offset + cdSize + 22;
    if (
      !Number.isSafeInteger(cdSize) ||
      !Number.isSafeInteger(totalSize) ||
      cdSize > ZIP32_MAX_UINT32 ||
      totalSize > ZIP32_MAX_UINT32
    ) {
      throw new Error('ZIP central directory exceeds maximum ZIP32 bounds.');
    }

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);

    return new Blob([...localParts, ...centralParts, eocd], { type: 'application/zip' });
  } finally {
    seenNames.clear();
    localParts.length = 0;
    centralParts.length = 0;
  }
}
