/**
 * Resume los fallos de Jest en las anotaciones del run de GitHub Actions.
 *
 * El job de CI no publica los logs para usuarios sin sesión, pero las
 * anotaciones sí son visibles. Este script convierte el reporte JSON de Jest
 * en mensajes `::error::` con el nombre de la prueba y el inicio del error.
 *
 * Uso: node test/report-e2e-failures.js [ruta-al-json]
 */
const fs = require('node:fs');

const reportPath = process.argv[2] ?? 'e2e-results.json';

/** GitHub exige escapar estos caracteres dentro de los comandos de workflow. */
function escapeAnnotation(value) {
  return String(value)
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A');
}

function firstLines(message, count = 8) {
  const clean = String(message ?? '')
    // Quita códigos ANSI que Jest incluye en los mensajes.
    // eslint-disable-next-line no-control-regex
    .replace(/\u001b\[[0-9;]*m/g, '')
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0);
  return clean.slice(0, count).join('\n');
}

function readReport() {
  if (!fs.existsSync(reportPath)) {
    console.log(
      `No existe ${reportPath}: no hay resultados de Jest que resumir.`,
    );
    return null;
  }

  try {
    const raw = fs.readFileSync(reportPath, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw);
  } catch (error) {
    console.log(`No se pudo leer ${reportPath}: ${String(error)}`);
    return null;
  }
}

const report = readReport();

if (report === null) {
  process.exit(0);
}

const failures = [];
for (const suite of report.testResults ?? []) {
  for (const assertion of suite.assertionResults ?? []) {
    if (assertion.status !== 'failed') {
      continue;
    }

    failures.push({
      suite: suite.name,
      title: assertion.fullName || assertion.title,
      message: firstLines(assertion.failureMessages?.[0]),
      relative: (suite.name ?? '').split(/[\\/]backend[\\/]/).pop(),
    });
  }

  if (
    (suite.assertionResults ?? []).length === 0 &&
    suite.status === 'failed'
  ) {
    failures.push({
      suite: suite.name,
      title: 'La suite no llegó a ejecutar pruebas',
      message: firstLines(suite.message),
      relative: (suite.name ?? '').split(/[\\/]backend[\\/]/).pop(),
    });
  }
}

if (failures.length === 0) {
  console.log('Jest no reportó pruebas fallidas.');
  process.exit(0);
}

console.log(
  `Resumen de fallos e2e: ${failures.length} prueba(s) con error en ${report.numFailedTestSuites ?? '?'} suite(s).`,
);

for (const failure of failures) {
  console.log(`- ${failure.relative}: ${failure.title}`);
  if (failure.message.length > 0) {
    console.log(
      `::error file=${escapeAnnotation(failure.relative)},title=${escapeAnnotation(failure.title)}::${escapeAnnotation(failure.message)}`,
    );
  }
}
