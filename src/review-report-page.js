import { renderReport } from './review-report.mjs';
const root = document.getElementById('report'),
  button = document.getElementById('print-report'),
  status = document.getElementById('report-status'),
  form = document.getElementById('report-details'),
  update = document.getElementById('update-report');
let cleanup = () => {},
  busy = false;
try {
  const result = JSON.parse(
    sessionStorage.getItem('bimcheck_print_report') || 'null'
  );
  if (
    !result ||
    result.analysisId !== new URLSearchParams(location.search).get('analysis')
  )
    throw new Error(
      'Open the report from an analysis or dashboard on this device.'
    );
  const key = 'bimcheck_report_details:' + result.analysisId;
  let saved = {};
  try {
    saved = JSON.parse(sessionStorage.getItem(key) || '{}');
  } catch {
    /* Optional cover details. */
  }
  for (const field of form.querySelectorAll('input'))
    field.value =
      typeof saved?.[field.name] === 'string'
        ? saved[field.name].slice(0, field.maxLength)
        : field.name === 'project'
          ? result.projectName || ''
          : field.value;
  async function prepare() {
    if (busy) return;
    busy = true;
    button.disabled = update.disabled = true;
    for (const field of form.querySelectorAll('input')) field.disabled = true;
    status.textContent = 'Preparing report and saved snapshots…';
    const options = Object.fromEntries(
      [...form.querySelectorAll('input')].map((field) => [
        field.name,
        field.value,
      ])
    );
    try {
      cleanup();
      cleanup = await renderReport(
        root,
        result,
        localStorage,
        undefined,
        options
      );
      try {
        sessionStorage.setItem(key, JSON.stringify(options));
      } catch {
        /* Preview still works without storing cover details. */
      }
      button.disabled = false;
      status.textContent =
        'Ready. Choose Save as PDF, A4 paper, and turn off browser headers/footers. Review the print preview before saving.';
    } catch (error) {
      status.textContent = 'Report unavailable: ' + error.message;
    } finally {
      busy = false;
      update.disabled = false;
      for (const field of form.querySelectorAll('input'))
        field.disabled = false;
    }
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    prepare();
  };
  form.oninput = () => {
    button.disabled = true;
    status.textContent =
      'Cover details changed. Update the report preview before printing.';
  };
  button.onclick = () => window.print();
  await prepare();
  window.addEventListener('pagehide', () => cleanup(), { once: true });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
  });
} catch (error) {
  status.textContent = 'Report unavailable: ' + error.message;
}
