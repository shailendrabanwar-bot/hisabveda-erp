import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, type UserConfig } from 'vite';

export default defineConfig(async ({ mode, command }): Promise<UserConfig> => {
  const isElectronBuild = process.env.VITE_ELECTRON_BUILD === 'true';
  const isProd = mode === 'production' || command === 'build';

  let VitePWAPlugin: ((options?: any) => any) | null = null;
  if (!isElectronBuild) {
    try {
      const pwaModule = await import('vite-plugin-pwa');
      VitePWAPlugin = typeof pwaModule?.VitePWA === 'function' ? pwaModule.VitePWA : null;
    } catch {
      console.warn('[vite.config] vite-plugin-pwa not found; continuing production build without PWA plugin.');
      VitePWAPlugin = null;
    }
  }

  let pkgVersion = String(process.env.npm_package_version || '').trim() || '2.6.5';
  try {
    const pkgRaw = fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8');
    const parsedPkg = JSON.parse(pkgRaw);
    if (parsedPkg?.version && !process.env.npm_package_version) {
      pkgVersion = String(parsedPkg.version).trim();
    }
  } catch {
    // fallback to default version
  }
  const buildTimestamp = process.env.HISABVEDA_BUILD_ID || String(Date.now());
  const builtAtIso = new Date(Number(buildTimestamp) || Date.now()).toISOString();

  return {
    base: './',
    esbuild: isProd ? { drop: ['debugger'] } : undefined,
    define: {
      __HISABVEDA_DESKTOP_BUILD__: JSON.stringify(isElectronBuild),
      __HISABVEDA_BUILD_TIMESTAMP__: JSON.stringify(buildTimestamp),
      __HISABVEDA_PKG_VERSION__: JSON.stringify(pkgVersion),
    },
    plugins: [
      {
        name: 'hisabveda-version-manifest',
        apply: 'build',
        generateBundle() {
          const emitIso = new Date().toISOString();
          this.emitFile({
            type: 'asset',
            fileName: 'version.json',
            source: JSON.stringify(
              {
                version: process.env.npm_package_version || pkgVersion || '2.6.5',
                buildTime: emitIso,
                buildId: buildTimestamp,
                builtAt: emitIso,
              },
              null,
              2
            ),
          });
        },
      },
      ...(isElectronBuild
        ? [
            {
              name: 'exclude-admin-generator-in-desktop',
              enforce: 'pre' as const,
              load(id: string) {
                if (id.replace(/\\/g, '/').endsWith('/src/components/Security/AdminLicenseGeneratorModal.tsx')) {
                  return 'export const AdminLicenseGeneratorModal = () => null;';
                }
              },
            },
          ]
        : []),
      {
        name: 'disable-vite-hmr-websocket',
        apply: 'serve',
        enforce: 'pre',
        transform(code, id) {
          if (id.includes('vite/dist/client/client.mjs') || id.endsWith('/@vite/client')) {
            return code
              .replaceAll('await wsTransport.connect(handlers);', 'return;')
              .replaceAll('await wsTransport.disconnect();', 'return;')
              .replaceAll('wsTransport.send(data);', '/* HMR WS disabled */');
          }
        },
      },
      {
        name: 'electron-safe-html',
        apply: 'build',
        transformIndexHtml(html) {
          return html
            .replace(/\scrossorigin(?:="[^"]*")?/gi, '');
        },
      },
      react(), 
      tailwindcss(),
      ...(VitePWAPlugin
        ? [
            VitePWAPlugin({
              injectRegister: 'auto',
              registerType: 'prompt',
              manifestFilename: 'manifest.json',
              includeAssets: [
                'favicon.ico',
                'apple-touch-icon.png',
                'icon.svg',
                'hv-icon.ico',
                'hv-apple-touch-180.png',
                'hv-app-192.png',
                'hv-app-512.png',
                'hv-app-maskable-512.png',
                'assets/aistudio/HISAB_VEDA_ERP_accounting_logo_58b6a0fc.png',
              ],
              manifest: {
                id: '/',
                name: 'HisabVeda ERP',
                short_name: 'HisabVeda',
                description: 'Smart Indian GST accounting, billing, e-invoicing, inventory, and financial accounts ERP.',
                theme_color: '#0f172a',
                background_color: '#0f172a',
                display: 'standalone',
                orientation: 'any',
                start_url: '/',
                scope: '/',
                categories: ['business', 'finance', 'productivity'],
                icons: [
                  {
                    src: '/pwa-192x192.png',
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: '/pwa-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: '/pwa-maskable-512x512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                ],
              },
              workbox: {
                // Keep active open sessions pinned to their current chunk manifest until user confirms update
                skipWaiting: false,
                clientsClaim: false,
                cleanupOutdatedCaches: true,
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
                globIgnores: ['**/version.json', '**/robots.txt', '**/sitemap.xml'],
                maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
                navigateFallbackDenylist: [/^\/api\//, /\/version\.json$/, /\/robots\.txt$/, /\/sitemap\.xml$/],
                runtimeCaching: [
                  {
                    urlPattern: /\/version\.json/i,
                    handler: 'NetworkOnly',
                  },
                  {
                    urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'google-fonts-cache',
                      expiration: {
                        maxEntries: 10,
                        maxAgeSeconds: 60 * 60 * 24 * 365,
                      },
                      cacheableResponse: {
                        statuses: [0, 200],
                      },
                    },
                  },
                  {
                    urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
                    handler: 'CacheFirst',
                    options: {
                      cacheName: 'gstatic-fonts-cache',
                      expiration: {
                        maxEntries: 10,
                        maxAgeSeconds: 60 * 60 * 24 * 365,
                      },
                      cacheableResponse: {
                        statuses: [0, 200],
                      },
                    },
                  },
                ],
              },
              devOptions: {
                enabled: true,
                type: 'module',
              },
            }),
          ]
        : []),
    ],
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-dev-runtime',
        'lucide-react',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'recharts',
        'tweetnacl',
        'motion',
        'qrcode.react',
      ],
    },
    build: {
      sourcemap: false,
      modulePreload: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 3500,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('pdfjs-dist')) return 'lazy-pdfjs';
            if (id.includes('xlsx')) return 'lazy-xlsx';
            if (id.includes('jspdf') || id.includes('html2canvas')) return 'lazy-pdf-export';
            if (id.includes('firebase') || id.includes('@firebase')) return 'vendor-firebase';
            if (id.includes('recharts') || id.includes('d3-')) return 'vendor-charts';
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('@zxing')) return 'vendor-zxing';
            if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) return 'vendor-react';
            return 'vendor';
          },
        },
      },
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      hmr: false,
      ws: false,
      watch: null,
      preTransformRequests: false,
    },
  };
});
