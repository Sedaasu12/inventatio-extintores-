# Evidencia de la fase 6 - captura de fotos desde cámara

**Fecha:** 2026-12-15
**Alcance:** 6A (servicio de cámara, codificación JPEG, panel de adjuntos,
i18n y pruebas unitarias) y 6B (E2E con cámara simulada, documentación y
cierre).
**Decisión aplicada:** D-13, ampliación técnica del 2026-12-15 (supuestos
S-6-1..S-6-6). No hubo cambios de esquema, API, permisos ni auditoría.

## Entorno

| Elemento | Versión / valor |
|---|---|
| Node.js | v22.17.1 |
| Angular CLI | 21.2.32 |
| @angular/core | 21.2.26 |
| MySQL | 8.4.13 (contenedor `site-mysql`, `127.0.0.1:3307`) |
| Navegador E2E | Chromium de Playwright con cámara simulada |

## Archivos entregados

| Archivo | Cambio |
|---|---|
| `frontend/src/app/core/camera/photo.ts` | `fitWithin` y `photoFileName` puros; límite de 1600 px. |
| `frontend/src/app/core/camera/photo.spec.ts` | 6 pruebas de escala y nombre. |
| `frontend/src/app/core/camera/camera-capture.service.ts` | `getUserMedia`, detención de pistas, codificación JPEG con calidad y escala descendentes, errores tipados. |
| `frontend/src/app/core/camera/camera-capture.service.spec.ts` | 14 pruebas de soporte, permisos, errores, pista y límites. |
| `frontend/src/app/shared/components/attachment-panel/attachment-panel.ts` | Estado de cámara, vista previa, captura, repetición, cancelación y limpieza. |
| `frontend/src/app/shared/components/attachment-panel/attachment-panel.html` | Acción **Tomar foto**, video etiquetado, estados y miniatura. |
| `frontend/src/app/shared/components/attachment-panel/attachment-panel.scss` | Estilos de vista previa y miniatura. |
| `frontend/src/app/shared/components/attachment-panel/attachment-panel.spec.ts` | 5 pruebas de cámara en el panel (36 en total con las existentes). |
| `frontend/src/app/core/i18n/es-PE.ts` | 16 claves nuevas de cámara y errores. |
| `frontend/e2e/attachments.spec.ts` | Prueba de captura real con cámara simulada. |
| `frontend/playwright.config.ts` | Argumentos `--use-fake-device-for-media-stream` y `--use-fake-ui-for-media-stream`. |

## Comandos y resultados reales

### Frontend

| Comando | Resultado | Log |
|---|---|---|
| `npm run lint` | Sin errores. | `verify-6-frontend-lint.txt` |
| `npm run typecheck` | Sin errores (app, specs y e2e). | `verify-6-frontend-typecheck.txt` |
| `npm run test:ci` | **507/507** pruebas en **86** archivos. | `verify-6-frontend-test.txt` |
| `npm run build` | Build de producción correcto; total inicial 422,76 kB (108,14 kB comprimido). | `verify-6-frontend-build.txt` |
| `npm run check:pwa` | Service worker, manifiesto e iconos presentes. | `verify-6-frontend-pwa.txt` |
| `npx playwright test e2e/attachments.spec.ts` | **3/3** (flujo PDF, movimiento y captura con cámara). | `verify-6-e2e-attachments.txt` |
| `npx playwright test` | **59/59** en 3,6 min. | `playwright-full-6.log.txt` |

### Backend (sin cambios; verificación de no regresión)

| Comando | Resultado | Log |
|---|---|---|
| `npm run lint` | Sin errores. | `verify-6-backend-lint.txt` |
| `npm run typecheck` | Sin errores. | `verify-6-backend-typecheck.txt` |
| `npm run test` | **206/206** en 24 suites. | `verify-6-backend-unit.txt` |
| `npm run build` | Build correcto. | `verify-6-backend-build.txt` |

No se re-ejecutó la suite E2E de backend porque ningún archivo del backend
cambió; la verificación de integración se cubre con el Playwright completo, que
usa la API y la base `site_e2e` reales.

## Cobertura de los criterios de aceptación

1. **Soporte y contexto seguro:** `CameraCaptureService.isSupported()` exige
   `getUserMedia` y rechaza un contexto explícitamente inseguro; el panel oculta
   **Tomar foto** y conserva el selector. Pruebas T-CAM-01 y T-CAM-06.
2. **Envío por el endpoint existente:** el E2E captura, sube y verifica por API
   que el adjunto es `image/jpeg`, activo y con nombre `foto-AAAAMMDD-HHmmss.jpg`.
   T-CAM-07 y T-CAM-09.
3. **Errores explicados:** permiso denegado, cámara ausente u ocupada y fallo de
   codificación se traducen a mensajes en español; nunca se simula éxito.
   T-CAM-02 y T-CAM-06.
4. **Pista detenida:** se detiene al capturar, cancelar, quitar, subir y destruir
   el panel; el reinicio de la cámara reemplaza la pista anterior. T-CAM-03 y
   T-CAM-08.
5. **Sin cambios de reglas:** no se modificó backend, esquema ni permisos; la
   carga sigue validando firma binaria, 5 MB y 5 activos. T-CAM-04/T-CAM-05.
6. **Accesibilidad:** video con `aria-label`, mensajes de estado, botón de
   captura deshabilitado hasta que hay fotogramas y axe sin infracciones en el
   E2E.
7. **Verificación completa:** lint, typecheck, unitarias, E2E y build ejecutados
   y registrados arriba.

## Incidencias y desviaciones

- **Reducción por escala:** la primera implementación aplicaba la escala al
  fotograma original y volvía a limitar a 1600 px, de modo que la segunda pasada
  no reducía nada. La prueba unitaria lo detectó; se corrigió para escalar el
  límite (`1600 × 0,8`, `1600 × 0,6`) y la suite volvió a pasar.
- **Fotograma vacío:** `loadeddata` habilita el botón de captura. Sin esta espera,
  una captura inmediata podía producir un `canvas` vacío en móviles y en el
  navegador simulado.
- **Cámara simulada:** el E2E usa los argumentos de Chromium para generar un
  dispositivo falso; no se usa hardware real ni se accede a la cámara del equipo
  de desarrollo.
- **Docker:** el contenedor `site-mysql` estaba detenido al iniciar la
  verificación; se arrancó Docker Desktop y se esperó el estado `healthy` antes
  de ejecutar E2E.

## Limitaciones conocidas

- No hay firma electrónica, anotaciones, recorte ni rotación manual; la captura
  solo reduce y recodifica.
- La calidad final depende de la cámara y del navegador; la validación en el
  equipo de campo requiere una prueba manual.
- No se guardan originales ni copias locales; si el usuario cierra la pestaña
  antes de subir, la foto se pierde y debe repetirse.
- El video no incluye sonido ni grabación, y la cámara solo produce JPEG.
- La cámara simulada del E2E no sustituye una prueba con hardware real ni
  permisos del sistema operativo.

## Siguiente fase recomendada

Firma electrónica de conformidad (requiere decisión del propietario sobre valor
legal y conservación) o cabecera de lote con documento único (D-25 B). Ambas
necesitan su propio plan y criterios de aceptación antes de programar.
