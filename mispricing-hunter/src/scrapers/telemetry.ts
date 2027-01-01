// Telemetría local: escribe filas en TELEMETRY.md si el sistema de archivos es escribible.
// En Vercel el sistema de archivos es de solo lectura: falla en silencio y el llamador
// persiste el resumen en app_meta (Supabase o memoria).

import fs from 'node:fs';
import path from 'node:path';

export type TelemetrySection = 'SCRAPER_TELEMETRY' | 'CALIBRATION_TELEMETRY';

export const SCRAPER_TABLE_HEADER = [
  '| Fecha | Fuente | Query | Vía | Items | Latencia (ms) | Estado | Nota |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
];

export const CALIBRATION_TABLE_HEADER = [
  '| Fecha | Modo | Modelos | Z | Precisión | FP | Tasa FP | Cobertura | Positivos | Marcados | TP | Nota |',
  '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
];

/** Escapa un valor para una celda markdown de una sola línea. */
export function sanitizeCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim() || '—';
}

export function buildRow(cells: Array<string | number | null | undefined>): string {
  return `| ${cells.map(sanitizeCell).join(' | ')} |`;
}

/**
 * Inserta filas al final de la sección indicada por el marcador `<!-- SECCIÓN -->`.
 * Devuelve true si pudo escribir el archivo.
 */
export function appendTelemetryRows(section: TelemetrySection, headerLines: string[], rows: string[]): boolean {
  if (rows.length === 0) return true;
  try {
    const file = path.join(process.cwd(), 'TELEMETRY.md');
    const original = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : `# TELEMETRY.md\n\n<!-- ${section} -->\n`;
    const marker = `<!-- ${section} -->`;

    if (!original.includes(marker)) {
      const next = `${original.trimEnd()}\n\n## ${section}\n\n${marker}\n\n${[...headerLines, ...rows].join('\n')}\n`;
      fs.writeFileSync(file, next, 'utf8');
      return true;
    }

    const lines = original.split(/\r?\n/);
    const markerIndex = lines.findIndex((line) => line.includes(marker));

    // Detecta si ya hay filas de tabla en esta sección (antes del siguiente encabezado o marcador).
    let insertAt = markerIndex + 1;
    let hasTable = false;
    while (insertAt < lines.length) {
      const line = lines[insertAt];
      if (line.startsWith('<!--') || line.startsWith('## ')) break;
      if (line.startsWith('|')) hasTable = true;
      insertAt += 1;
    }
    // Retrocede líneas vacías finales para insertar justo después de la última fila.
    while (insertAt > markerIndex + 1 && lines[insertAt - 1].trim() === '') insertAt -= 1;

    const block = hasTable ? rows : [...headerLines, ...rows];
    const nextLines = [...lines.slice(0, insertAt), ...block, ...lines.slice(insertAt)];
    fs.writeFileSync(file, nextLines.join('\n'), 'utf8');
    return true;
  } catch {
    // Sin permisos de escritura (por ejemplo en Vercel): no es un error fatal.
    return false;
  }
}
