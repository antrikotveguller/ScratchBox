import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';

function listFilesRecursive(dir: string, rootDir: string = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, rootDir));
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, full).split(path.sep).join('/');
      results.push(rel);
    }
  }
  return results.sort();
}

function replaceBlock(source: string, startMarker: string, endMarker: string, replacement: string): string {
  const startIdx = source.indexOf(startMarker);
  const endIdx = source.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`Service worker marker block missing: ${startMarker}`);
  }
  return (
    source.slice(0, startIdx + startMarker.length) +
    '\n' +
    replacement +
    '\n' +
    source.slice(endIdx)
  );
}

export default defineConfig(({ command }) => {
  const projectRoot = import.meta.dirname;

  return {
    base: './',
    build: {
      sourcemap: false,
      target: 'es2022',
    },
    define: {
      __IS_PRODUCTION_BUILD__: JSON.stringify(command === 'build'),
    },
    plugins: [
      {
        name: 'scratchbox-pwa-dist',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(projectRoot, 'dist');
          if (!fs.existsSync(distDir)) return;

          // Remove Vite-hashed manifest duplicates so relative ./icons/* in manifest.json stay valid
          const distAssetsDir = path.join(distDir, 'assets');
          if (fs.existsSync(distAssetsDir)) {
            for (const entry of fs.readdirSync(distAssetsDir)) {
              if (/^manifest-[a-z0-9_-]+\.json$/i.test(entry)) {
                fs.rmSync(path.join(distAssetsDir, entry), { force: true });
              }
            }
          }

          // Keep dist/index.html manifest href pointing to ./manifest.json
          const distIndexPath = path.join(distDir, 'index.html');
          let distIndexHtml = '';
          if (fs.existsSync(distIndexPath)) {
            const indexHtml = fs.readFileSync(distIndexPath, 'utf8');
            const fixedHtml = indexHtml.replace(
              /(<link\s+[^>]*rel=["']manifest["'][^>]*href=["'])[^"']*manifest[^"']*\.json(["'])/i,
              '$1./manifest.json$2'
            );
            distIndexHtml = fixedHtml;
            if (fixedHtml !== indexHtml) {
              fs.writeFileSync(distIndexPath, fixedHtml, 'utf8');
            }
          }

          // Copy manifest.json and icons/ directly to dist root
          const manifestSrc = path.join(projectRoot, 'manifest.json');
          if (!fs.existsSync(manifestSrc)) {
            throw new Error('Missing required manifest.json');
          }
          fs.copyFileSync(manifestSrc, path.join(distDir, 'manifest.json'));
          const manifestData = JSON.parse(fs.readFileSync(manifestSrc, 'utf8')) as {
            icons?: Array<{ src?: string }>;
          };
          const referencedIcons = new Set<string>(
            (manifestData.icons || [])
              .map((icon) => String(icon?.src || '').replace(/^\.\//, ''))
              .filter((src) => src.startsWith('icons/'))
          );

          const iconsSrc = path.join(projectRoot, 'icons');
          if (!fs.existsSync(iconsSrc)) {
            throw new Error('Missing required icons/ directory');
          }
          const distIconsDir = path.join(distDir, 'icons');
          fs.cpSync(iconsSrc, distIconsDir, { recursive: true, force: true });

          // Remove icons in dist/icons/ that are neither referenced by manifest.json nor dist/index.html
          // (e.g., boot-logo.png and apple-touch-icon.png already emitted as hashed files in dist/assets/)
          for (const entry of fs.readdirSync(distIconsDir)) {
            const rel = `icons/${entry}`;
            if (!referencedIcons.has(rel) && !distIndexHtml.includes(rel)) {
              fs.rmSync(path.join(distIconsDir, entry), { force: true });
            }
          }

          // Build deterministic dist service worker from real dist files
          const swSrc = path.join(projectRoot, 'sw.js');
          if (!fs.existsSync(swSrc)) {
            throw new Error('Missing required sw.js');
          }
          const swRaw = fs.readFileSync(swSrc, 'utf8');
          const builtAssets = listFilesRecursive(distAssetsDir, distDir).map((rel: string) => `./${rel}`);
          const allIcons = listFilesRecursive(distIconsDir, distDir).map((rel: string) => `./${rel}`);
          // Avoid double-precaching icons already emitted with hashes inside dist/assets/
          const coreManifestIcons = ['./icons/favicon-32.png', './icons/icon-192.png'];
          const optionalManifestIcons = ['./icons/icon-512.png', './icons/icon-maskable-512.png'];

          for (const requiredIcon of coreManifestIcons) {
            if (!allIcons.includes(requiredIcon)) {
              throw new Error(`Missing required PWA icon in dist/: ${requiredIcon}`);
            }
          }

          const coreShell = ['./', './index.html', './manifest.json', ...builtAssets, ...coreManifestIcons];
          const optionalShell = optionalManifestIcons.filter((p: string) => allIcons.includes(p));

          const hash = crypto.createHash('sha256');
          hash.update(swRaw);
          for (const rel of [...coreShell, ...optionalShell]) {
            if (rel === './') continue;
            const abs = path.join(distDir, rel.slice(2));
            if (!fs.existsSync(abs)) {
              throw new Error(`Missing precache file in dist/: ${rel}`);
            }
            hash.update(rel);
            hash.update(fs.readFileSync(abs));
          }
          const cacheVersion = `scratchbox-dist-${hash.digest('hex').slice(0, 12)}`;

          let swOut = swRaw;
          swOut = replaceBlock(
            swOut,
            '/* __SW_CACHE_NAME_START__ */',
            '/* __SW_CACHE_NAME_END__ */',
            `const CACHE_NAME = ${JSON.stringify(cacheVersion)};`
          );
          swOut = replaceBlock(
            swOut,
            '/* __SW_CORE_SHELL_START__ */',
            '/* __SW_CORE_SHELL_END__ */',
            `const CORE_SHELL = ${JSON.stringify(coreShell, null, 2)};`
          );
          swOut = replaceBlock(
            swOut,
            '/* __SW_OPTIONAL_SHELL_START__ */',
            '/* __SW_OPTIONAL_SHELL_END__ */',
            `const OPTIONAL_SHELL = ${JSON.stringify(optionalShell, null, 2)};`
          );
          fs.writeFileSync(path.join(distDir, 'sw.js'), swOut, 'utf8');
        },
      },
    ],
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
