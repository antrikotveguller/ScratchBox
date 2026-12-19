/* __SW_CACHE_NAME_START__ */
const CACHE_NAME = 'scratchbox-shell-v5';
/* __SW_CACHE_NAME_END__ */
const CACHE_PREFIX = 'scratchbox-';

function getStaleCacheKeys(keys, activeCacheName = CACHE_NAME) {
  return (Array.isArray(keys) ? keys : []).filter(
    (key) => typeof key === 'string' && key.startsWith(CACHE_PREFIX) && key !== activeCacheName
  );
}

/* __SW_CORE_SHELL_START__ */
const CORE_SHELL = [
  './',
  './index.html',
  './css/styles.css',
  './js/app.js',
  './js/config.js',
  './js/i18n.js',
  './js/project.js',
  './js/storage.js',
  './js/template.js',
  './js/ui.js',
  './js/zip.js',
  './manifest.json',
  './icons/favicon-32.png',
  './icons/icon-192.png',
  './icons/boot-logo.png'
];
/* __SW_CORE_SHELL_END__ */

/* __SW_OPTIONAL_SHELL_START__ */
const OPTIONAL_SHELL = [
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];
/* __SW_OPTIONAL_SHELL_END__ */

const BYPASS_HOSTS = [
  'scratch.mit.edu',
  'trampoline.turbowarp.org'
];

const STATIC_RUNTIME_EXT_RE = /\.(?:js|mjs|css|html?|json|png|jpe?g|gif|webp|avif|svg|ico|woff2?)$/i;

function getScopePathPrefix() {
  try {
    const scope = self.registration && typeof self.registration.scope === 'string'
      ? self.registration.scope
      : '';
    if (scope) {
      const p = new URL(scope).pathname;
      return p.endsWith('/') ? p : `${p}/`;
    }
  } catch {
    // Ignore scope parsing errors
  }
  return '/';
}

function getScopeRelativePath(pathname) {
  const prefix = getScopePathPrefix();
  if (pathname.startsWith(prefix)) {
    return pathname.slice(prefix.length);
  }
  return pathname.replace(/^\/+/, '');
}

function shouldBypassRequest(url) {
  if (url.protocol === 'blob:' || url.protocol === 'data:') return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
  const host = url.hostname.toLowerCase();
  if (BYPASS_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) return true;
  if (url.origin !== self.location.origin) return true;
  const p = url.pathname;
  const rel = getScopeRelativePath(p);
  if (
    p.endsWith('/sw.js') ||
    p.startsWith('/@vite') ||
    p.startsWith('/@fs') ||
    p.startsWith('/@id') ||
    p.startsWith('/node_modules/') ||
    p.startsWith('/api/') ||
    rel.startsWith('api/')
  ) {
    return true;
  }
  return false;
}

function isCacheableResponse(res) {
  if (!res || !res.ok || res.type !== 'basic') return false;
  if (typeof res.status === 'number' && res.status !== 200) return false;
  const cc = res.headers && typeof res.headers.get === 'function'
    ? String(res.headers.get('cache-control') || '').toLowerCase()
    : '';
  if (cc.includes('no-store') || cc.includes('private')) return false;
  return true;
}

function safeCachePut(cacheKey, response) {
  return caches
    .open(CACHE_NAME)
    .then((cache) => cache.put(cacheKey, response))
    .catch(() => {
      // Never block network responses on cache quota or storage write failures
    });
}

async function cacheShellAsset(cache, assetUrl, required) {
  const res = await fetch(assetUrl, { cache: 'no-cache' });
  if (!isCacheableResponse(res)) {
    if (required) {
      throw new Error(`Failed to precache core asset: ${assetUrl}`);
    }
    return null;
  }
  try {
    return await cache.put(assetUrl, res);
  } catch (err) {
    if (required) throw err;
    return null;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        await Promise.all(CORE_SHELL.map((assetUrl) => cacheShellAsset(cache, assetUrl, true)));
        await Promise.allSettled(OPTIONAL_SHELL.map((assetUrl) => cacheShellAsset(cache, assetUrl, false)));
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          getStaleCacheKeys(keys, CACHE_NAME).map((oldKey) =>
            caches.delete(oldKey).catch(() => false)
          )
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (shouldBypassRequest(url)) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (isCacheableResponse(res)) {
            safeCachePut('./index.html', res.clone());
          }
          return res;
        })
        .catch(() =>
          caches
            .match(request, { ignoreVary: true })
            .then(
              (hit) =>
                hit ||
                caches.match('./index.html', { ignoreVary: true }) ||
                caches.match('./', { ignoreVary: true })
            )
        )
    );
    return;
  }

  const relPath = getScopeRelativePath(url.pathname);
  const isCacheFirstAsset =
    relPath.startsWith('assets/') ||
    relPath.startsWith('icons/') ||
    relPath === 'manifest.json';

  if (isCacheFirstAsset) {
    event.respondWith(
      caches.match(request, { ignoreVary: true }).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((res) => {
          if (isCacheableResponse(res)) {
            safeCachePut(request, res.clone());
          }
          return res;
        });
      })
    );
    return;
  }

  const shouldCacheStatic = !url.search && STATIC_RUNTIME_EXT_RE.test(relPath);
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (shouldCacheStatic && isCacheableResponse(res)) {
          safeCachePut(request, res.clone());
        }
        return res;
      })
      .catch(() => caches.match(request, { ignoreVary: true }))
  );
});
