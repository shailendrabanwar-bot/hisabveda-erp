import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  const isElectronBuild = process.env.VITE_ELECTRON_BUILD === 'true';
  let pkgVersion = '2.4.24';
  try {
    const pkgRaw = fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8');
    const parsedPkg = JSON.parse(pkgRaw);
    if (parsedPkg?.version) pkgVersion = String(parsedPkg.version).trim();
  } catch {
    // fallback to default version
  }
  const buildTimestamp = process.env.HISABVEDA_BUILD_ID || String(Date.now());
  const builtAtIso = new Date(Number(buildTimestamp) || Date.now()).toISOString();

  return {
    base: './',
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
          this.emitFile({
            type: 'asset',
            fileName: 'version.json',
            source: JSON.stringify(
              {
                version: pkgVersion,
                buildId: buildTimestamp,
                builtAt: builtAtIso,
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
      ...(!isElectronBuild
        ? [
            VitePWA({
              injectRegister: 'auto',
              registerType: 'autoUpdate',
              includeAssets: [
                'hv-icon.ico',
                'hv-apple-touch-180.png',
                'hv-app-192.png',
                'hv-app-512.png',
                'hv-app-maskable-512.png',
                'assets/aistudio/HISAB_VEDA_ERP_accounting_logo_58b6a0fc.png',
              ],
              manifest: {
                id: './',
                name: 'Hisabveda ERP Software',
                short_name: 'Hisabveda',
                description: 'Hisabveda ERP - Indian GST billing, inventory management, e-Way bills, banking and accounts.',
                theme_color: '#0f172a',
                background_color: '#ffffff',
                display: 'standalone',
                orientation: 'any',
                start_url: './',
                scope: './',
                icons: [
                  {
                    src: './hv-app-192.png',
                    sizes: '192x192',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: './hv-app-512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'any',
                  },
                  {
                    src: './hv-app-maskable-512.png',
                    sizes: '512x512',
                    type: 'image/png',
                    purpose: 'maskable',
                  },
                ],
              },
              workbox: {
                skipWaiting: true,
                clientsClaim: true,
                cleanupOutdatedCaches: true,
                globPatterns: ['**/*.{js,css,html,ico,png,woff,woff2}'],
                globIgnores: ['**/version.json', '**/robots.txt', '**/sitemap.xml'],
                maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
                navigateFallbackDenylist: [/^\/api\//, /\/version\.json$/, /\/robots\.txt$/, /\/sitemap\.xml$/],
                runtimeCaching: [
                  {
                    urlPattern: /\/version\.json/i,
                    handler: 'NetworkOnly',
                  },
                ],
              },
              devOptions: {
                enabled: false,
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
      modulePreload: false,
      chunkSizeWarningLimit: 3500,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('firebase')) return 'vendor-firebase';
            if (id.includes('lucide-react')) return 'vendor-lucide';
            if (id.includes('recharts')) return 'vendor-charts';
            if (id.includes('pdfjs-dist')) return 'lazy-pdfjs';
            if (id.includes('xlsx')) return 'lazy-xlsx';
            if (id.includes('jspdf') || id.includes('html2canvas')) return 'lazy-pdf-export';
            return 'vendor';
          },
        },
      },
    },
    resolve: {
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
