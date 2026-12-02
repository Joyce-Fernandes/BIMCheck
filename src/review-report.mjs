import { readReview } from './reviews.mjs';
import { loadSnapshot } from './bcf.mjs';
export function openReviewReport(result) {
  if (!result?.analysisId)
    throw new Error('Run an analysis before opening a report.');
  sessionStorage.setItem('bimcheck_print_report', JSON.stringify(result));
  location.href =
    'review-report.html?analysis=' + encodeURIComponent(result.analysisId);
}
export function reportData(result, storage) {
  return {
    file: result.fileName,
    analysisId: result.analysisId,
    project: result.projectName || 'No project name',
    analysedAt: result.analysedAt || 'Not recorded',
    total: result.totalElements,
    checked: result.checkedElements ?? result.checkedWalls,
    scope: result.scope,
    rules: result.ruleSummary || [],
    requirements: result.customRules || [],
    findings: result.issues.map((issue) => {
      let note;
      try {
        note = readReview(result, issue, storage);
      } catch {
        note = {
          status: 'Unavailable',
          assignee: '',
          text: 'Saved review could not be read.',
        };
      }
      return { issue, note };
    }),
  };
}
export async function renderReport(
  root,
  result,
  storage,
  fetchSnapshot = loadSnapshot
) {
  const data = reportData(result, storage),
    urls = [];
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    node.textContent = String(text ?? '');
    if (className) node.className = className;
    return node;
  };
  root.replaceChildren();
  root.append(
    el('p', 'BIMCHECK / MODEL REVIEW', 'eyebrow'),
    el('h1', 'Information review report'),
    el('p', data.project, 'project-title')
  );
  const meta = el('dl', '');
  for (const [label, value] of [
    ['File', data.file],
    ['Analysis ID', data.analysisId],
    ['Analysed at', data.analysedAt],
    ['Report generated', new Date().toISOString()],
  ])
    meta.append(el('dt', label), el('dd', value));
  root.append(meta);
  root.append(
    el(
      'p',
      `${data.total} model elements · ${data.checked} elements checked · ${data.findings.length} findings`,
      'summary'
    ),
    el('h2', 'Scope'),
    el('p', data.scope),
    el(
      'p',
      'Review statuses are human decisions. They do not change the IFC or the validation outcome. This report is not an approval of geometry, construction safety or regulatory compliance. Saved comments and snapshots are included; unsaved drafts are not.'
    )
  );
  if (result.deliveryPurpose)
    root.append(el('p', 'Delivery purpose: ' + result.deliveryPurpose));
  root.append(el('h2', 'Rules applied'));
  const table = el('table', ''),
    head = el('thead', ''),
    hr = el('tr', '');
  for (const title of ['Rule', 'Checked', 'Failed']) hr.append(el('th', title));
  head.append(hr);
  table.append(head);
  const body = el('tbody', '');
  for (const rule of data.rules) {
    const row = el('tr', '');
    row.append(
      el('td', rule.label),
      el('td', rule.checked),
      el('td', rule.failed)
    );
    body.append(row);
  }
  table.append(body);
  root.append(table);
  for (const rule of data.requirements)
    root.append(
      el(
        'p',
        `${rule.entity} · ${rule.pset}.${rule.property} · ${rule.required ? 'Required' : 'Optional'} · Allowed values: ${rule.allowed.length ? rule.allowed.join(' | ') : 'any non-empty single value'}`,
        'requirement'
      )
    );
  for (const rule of data.requirements)
    root.append(
      el(
        'p',
        `${rule.pset}.${rule.property} · Source: ${rule.source || 'Not specified'} · Why: ${rule.rationale || 'Not specified'} · Review priority: ${rule.priority || 'Normal'}`
      )
    );
  root.append(el('h2', 'Findings and review notes'));
  if (!data.findings.length)
    root.append(
      el(
        'p',
        data.checked
          ? 'No findings from the selected checks.'
          : 'No applicable elements were checked.'
      )
    );
  let imageBytes = 0,
    images = 0,
    omitted = 0;
  for (let i = 0; i < data.findings.length; i++) {
    const { issue, note } = data.findings[i];
    const article = el('article', '', 'report-finding');
    article.append(
      el(
        'h3',
        `${i + 1}. ${issue.element} — ${issue.ruleLabel || 'Named material'}`
      ),
      el(
        'p',
        `Express ID: #${issue.id} · GlobalId: ${issue.globalId || 'Not provided'}`,
        'identity'
      ),
      el('p', issue.description),
      el('p', issue.recommendation),
      el(
        'p',
        `Review: ${note.status} · Responsible: ${note.assignee || 'Unassigned'} · Last updated: ${note.updatedAt || 'Not recorded'}`
      ),
      el('p', note.text || 'No saved comment.', 'comment')
    );
    if (issue.evidence)
      article.append(
        el(
          'p',
          `Expected: ${issue.evidence.expected} · Found: ${issue.evidence.actual} · Origin: ${issue.evidence.origin}`
        )
      );
    try {
      const blob = await fetchSnapshot(result, issue);
      if (blob) {
        if (imageBytes + blob.size > 32 * 1024 * 1024) {
          omitted++;
          article.append(
            el('p', 'Snapshot omitted: report image budget (32 MiB) reached.')
          );
        } else {
          imageBytes += blob.size;
          const image = el('img', '');
          const url = URL.createObjectURL(blob);
          urls.push(url);
          image.src = url;
          image.alt = `Saved view of element #${issue.id}`;
          article.append(image);
          try {
            await image.decode();
            images++;
          } catch {
            image.remove();
            article.append(el('p', 'Saved snapshot could not be displayed.'));
          }
        }
      } else
        article.append(
          el('p', 'No snapshot saved for this finding.', 'snapshot-note')
        );
    } catch {
      article.append(el('p', 'Snapshot storage is unavailable.'));
    }
    root.append(article);
    if (i % 50 === 49) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  root.append(
    el(
      'p',
      `${images} saved snapshots included${omitted ? `; ${omitted} omitted due to image budget` : ''}. BIMCheck · Browser-side model review.`,
      'report-footer'
    )
  );
  return () => urls.forEach((url) => URL.revokeObjectURL(url));
}
