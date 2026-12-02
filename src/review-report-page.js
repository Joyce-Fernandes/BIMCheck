import { renderReport } from './review-report.mjs';
const root = document.getElementById('report'),
  button = document.getElementById('print-report'),
  status = document.getElementById('report-status');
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
  const cleanup = await renderReport(root, result, localStorage);
  window.addEventListener('pagehide', cleanup, { once: true });
  button.disabled = false;
  button.onclick = () => window.print();
  status.textContent =
    'Ready. Choose Save as PDF in the print dialog. Review the preview before saving.';
} catch (error) {
  status.textContent = 'Report unavailable: ' + error.message;
}
