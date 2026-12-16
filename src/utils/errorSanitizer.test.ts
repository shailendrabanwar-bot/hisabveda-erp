import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  sanitizeReleaseNoteLines,
  sanitizeReleaseNotesText,
  sanitizeUserErrorMessage,
  scrubThirdPartyBrands,
} from './errorSanitizer';

test('scrubThirdPartyBrands replaces internal infrastructure and AI vendor names with HisabVeda branding', () => {
  const scrubbed = scrubThirdPartyBrands(
    'Powered by Gemini AI on Google AI Studio with Firebase Live Sync, Firestore, Render.com, and GitHub Releases.'
  );
  assert.equal(/Gemini|AI Studio|Firebase|Firestore|Render\.com|GitHub/i.test(scrubbed), false);
  assert.ok(scrubbed.includes('HisabVeda Intelligent OCR Engine'));
  assert.ok(scrubbed.includes('HisabVeda Secure Cloud'));
  assert.ok(scrubbed.includes('HisabVeda Update Server'));
});

test('sanitizeUserErrorMessage strips URLs, env vars, config filenames, stack traces, and auth codes', () => {
  const fallback = 'Unable to connect to HisabVeda Secure Cloud. Please try again.';

  const envLeak = sanitizeUserErrorMessage(
    new Error('Missing VITE_FIREBASE_API_KEY in .env or firebase-applet-config.json at C:\\Users\\admin\\app.ts'),
    fallback
  );
  assert.equal(/VITE_|FIREBASE|\.env|firebase-applet-config|C:\\Users/i.test(envLeak), false);

  const urlLeak = sanitizeUserErrorMessage(
    'Request to https://api.github.com/repos/shailendrabanwar-bot/hisabveda-erp/releases/latest failed with status code 503',
    fallback
  );
  assert.equal(urlLeak, fallback);

  const stackLeak = sanitizeUserErrorMessage(
    'TypeError: Cannot read properties of undefined (reading "uid")\n  at AuthScreen (https://example.com/src/App.tsx:42:10)',
    fallback
  );
  assert.equal(stackLeak, fallback);

  const authLeak = sanitizeUserErrorMessage('Firebase: Error (auth/invalid-credential).', fallback);
  assert.equal(/Firebase|auth\//i.test(authLeak), false);
});

test('sanitizeReleaseNotesText and sanitizeReleaseNoteLines strip GitHub links, repo slugs, and commit hashes', () => {
  const rawNotes = `
    <h3>What's New</h3>
    <ul>
      <li>Fixed GST e-Invoice validation (a1b2c3d4) by shailendrabanwar-bot/hisabveda-erp</li>
      <li>Upgraded Gemini AI invoice scanner and Firestore Cloud Sync</li>
      <li>Full Changelog: https://github.com/shailendrabanwar-bot/hisabveda-erp/compare/v2.4.9...v2.5.0</li>
    </ul>
  `;
  const cleanText = sanitizeReleaseNotesText(rawNotes);
  assert.equal(/https?:\/\/|github\.com|hisabveda-erp|a1b2c3d4|Gemini|Firestore/i.test(cleanText), false);
  assert.ok(cleanText.includes('HisabVeda Intelligent OCR Engine'));
  assert.ok(cleanText.includes('HisabVeda Secure Cloud Sync'));

  const cleanLines = sanitizeReleaseNoteLines([
    '- Added Society Billing (deadbeef1234)',
    '- Full Changelog: https://github.com/shailendrabanwar-bot/hisabveda-erp/releases',
  ]);
  assert.equal(cleanLines.length, 1);
  assert.equal(/deadbeef1234|github/i.test(cleanLines[0]), false);
});

test('Production hardening: Vite build disables sourcemaps & console/debugger, Electron locks DevTools when packaged', () => {
  const root = process.cwd();
  const viteConfig = fs.readFileSync(path.join(root, 'vite.config.ts'), 'utf8');
  const mainJs = fs.readFileSync(path.join(root, 'electron/main.js'), 'utf8');
  const metadataJson = JSON.parse(fs.readFileSync(path.join(root, 'metadata.json'), 'utf8'));
  const updateModal = fs.readFileSync(path.join(root, 'src/components/Settings/SoftwareUpdateModal.tsx'), 'utf8');

  assert.ok(viteConfig.includes('sourcemap: false'));
  assert.ok(viteConfig.includes("drop: ['console', 'debugger']"));

  assert.ok(mainJs.includes('devTools: false'));
  assert.ok(mainJs.includes('app.isPackaged'));
  assert.ok(mainJs.includes("key === 'F12'"));
  assert.ok(mainJs.includes("mainWindow.webContents.on('context-menu'"));

  assert.equal(/Gemini|Firebase|Render\.com|Google AI Studio|GitHub/i.test(metadataJson.description), false);
  assert.ok(metadataJson.description.includes('HisabVeda Intelligent OCR Engine'));

  assert.equal(/github\.com|GitHub Releases/i.test(updateModal), false);
});
