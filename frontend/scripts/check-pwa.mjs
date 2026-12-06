import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Comprueba que el build de producción incluye el service worker, el
 * manifiesto y los iconos que necesita la PWA (fase 11C). Se ejecuta después de
 * `npm run build` en CI y en los scripts de verificación.
 */
const output = join(process.cwd(), 'dist', 'frontend', 'browser');
const requiredFiles = [
  'ngsw-worker.js',
  'ngsw.json',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

const missing = [];
for (const file of requiredFiles) {
  try {
    await access(join(output, file));
  } catch {
    missing.push(file);
  }
}

if (missing.length > 0) {
  console.error(
    `Faltan artefactos PWA en ${output}: ${missing.join(', ')}.`,
  );
  process.exit(1);
}

const manifest = JSON.parse(
  await readFile(join(output, 'manifest.webmanifest'), 'utf8'),
);
if (manifest.display !== 'standalone' || typeof manifest.start_url !== 'string') {
  console.error('El manifiesto no declara modo standalone y start_url.');
  process.exit(1);
}
if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) {
  console.error('El manifiesto no declara iconos.');
  process.exit(1);
}

console.log('PWA: service worker, manifiesto e iconos presentes.');
