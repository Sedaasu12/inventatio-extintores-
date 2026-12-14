/**
 * Extrae `filename` de `Content-Disposition`. El backend envía un nombre ASCII
 * (`reporte-<tipo>-<fecha>.<ext>`), pero se tolera la forma sin comillas.
 */
export function filenameFromContentDisposition(
  contentDisposition: string | null,
  fallback: string,
): string {
  if (contentDisposition === null) {
    return fallback;
  }
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(contentDisposition);
  return match?.[1]?.trim() ?? fallback;
}

/**
 * Descarga un archivo generado en memoria. El enlace es temporal y la URL se
 * libera en cuanto el navegador inicia la descarga.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
