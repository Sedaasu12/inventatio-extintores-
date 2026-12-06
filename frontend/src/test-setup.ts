/**
 * Preparación global de las pruebas unitarias.
 *
 * El entorno de Vitest usa jsdom, que implementa WebCrypto pero no IndexedDB.
 * `fake-indexeddb` aporta una implementación en memoria, de modo que las
 * pruebas ejercitan el mismo código que el navegador sin sustituir servicios.
 */
import 'fake-indexeddb/auto';
