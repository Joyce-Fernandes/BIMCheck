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
    project: result.projectName || 'Unnamed project',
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
export function reportSummary(data) {
  const statuses = { Open: 0, 'In review': 0, Resolved: 0, Unavailable: 0 };
  for (const { note } of data.findings)
    statuses[note.status in statuses ? note.status : 'Unavailable']++;
  return {
    affected: new Set(data.findings.map(({ issue }) => issue.id)).size,
    unassigned: data.findings.filter(({ note }) => !note.assignee?.trim())
      .length,
    statuses,
  };
}
export async function renderReport(
  root,
  result,
  storage,
  fetchSnapshot = loadSnapshot,
  options = {}
) {
  const data = reportData(result, storage),
    summary = reportSummary(data),
    urls = [];
  const clean = (value, fallback, max = 160) =>
    typeof value === 'string' && value.trim()
      ? value.trim().slice(0, max)
      : fallback;
  const details = {
    project: clean(options.project, data.project),
    preparedBy: clean(options.preparedBy, 'Not specified'),
    organisation: clean(options.organisation, 'Not specified'),
    reference: clean(options.reference, 'Not specified', 80),
    revision: clean(options.revision, '01', 30),
  };
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    node.textContent = String(text ?? '');
    if (className) node.className = className;
    return node;
  };
  const section = (number, title) => {
    const node = el('section', '', 'report-section');
    node.append(el('p', `BIMCHECK / ${number}`, 'eyebrow'), el('h2', title));
    root.append(node);
    return node;
  };
  const metadata = (pairs, className = 'metadata') => {
    const dl = el('dl', '', className);
    for (const [label, value] of pairs) {
      const pair = el('div', '', 'metadata-pair');
      pair.append(el('dt', label), el('dd', value));
      dl.append(pair);
    }
    return dl;
  };
  root.replaceChildren();
  const cover = el('section', '', 'report-cover');
  const brand = el('div', '', 'report-brand');
  brand.append(
    el('span', 'B', 'brand-mark'),
    el('strong', 'BIMCheck'),
    el('span', 'IFC INFORMATION REVIEW', 'brand-tag')
  );
  cover.append(
    brand,
    el('p', 'MODEL QUALITY / REVIEW RECORD', 'eyebrow'),
    el('h1', 'Information review report'),
    el('p', details.project, 'project-title')
  );
  cover.append(
    el(
      'p',
      !data.checked
        ? 'No applicable elements checked'
        : data.findings.length
          ? 'Findings require review'
          : 'No findings in selected checks',
      'cover-status'
    )
  );
  cover.append(
    metadata([
      ['IFC file', data.file],
      ['Prepared by', details.preparedBy],
      ['Organisation', details.organisation],
      ['Report reference', details.reference],
      ['Revision', details.revision],
      [
        'Report generated (UTC)',
        new Date().toISOString().replace('T', ' ').slice(0, 19),
      ],
    ])
  );
  const coverNote = el('div', '', 'cover-note');
  coverNote.append(
    el('strong', 'Evidence for an informed review.'),
    el(
      'p',
      'Selected information checks, review decisions and saved model views. This document does not approve the model for construction.'
    )
  );
  cover.append(
    coverNote,
    el(
      'p',
      '01 Executive summary   /   02 Rules & scope   /   03 Findings & evidence',
      'contents-line'
    )
  );
  root.append(cover);
  const executive = section('01', 'Executive summary');
  const metrics = el('div', '', 'report-metrics');
  for (const [label, value] of [
    ['Model elements', data.total],
    ['Elements checked', data.checked],
    ['Elements with findings', summary.affected],
    ['Findings', data.findings.length],
  ]) {
    const metric = el('div', '', 'report-metric');
    metric.append(el('span', label), el('strong', value));
    metrics.append(metric);
  }
  executive.append(
    metrics,
    el(
      'p',
      !data.checked
        ? 'No applicable elements were checked. This result cannot be interpreted as a passing assessment.'
        : data.findings.length
          ? `The selected checks identified ${data.findings.length} findings across ${summary.affected} elements. Review the evidence and assign the necessary follow-up before the next delivery.`
          : 'No findings were identified by the selected checks. This result applies only to the information requirements listed in this report.',
      'summary-text'
    )
  );
  executive.append(el('h3', 'Review progress'));
  const progress = el('div', '', 'review-progress');
  for (const [label, count] of Object.entries(summary.statuses)) {
    const item = el('div');
    item.append(el('strong', count), el('span', label));
    progress.append(item);
  }
  executive.append(progress);
  executive.append(
    el(
      'p',
      `${summary.unassigned} findings have no assigned responsible person. Review statuses are human decisions; marking a finding Resolved does not verify a correction in the IFC.`
    )
  );
  executive.append(el('h3', 'Recommended next actions'));
  const actions = el('ol');
  for (const text of data.findings.length
    ? [
        'Review the flagged information and assign a responsible person.',
        'Correct the authoring model and export the next IFC delivery.',
        'Reanalyse the corrected IFC using the same checks to verify changes.',
      ]
    : [
        'Confirm that the selected checks cover the agreed project requirements.',
        'Review unchecked categories and other delivery requirements separately.',
      ])
    actions.append(el('li', text));
  executive.append(actions);
  executive.append(
    metadata([
      ['Analysis ID', data.analysisId],
      ['Analysed at', data.analysedAt],
      ['Delivery purpose', result.deliveryPurpose || 'Not specified'],
    ])
  );
  const scope = section('02', 'Rules and scope');
  scope.append(
    el('p', data.scope),
    el(
      'p',
      'Scope boundary: dimensions, geometry quality, clashes, construction safety and regulatory compliance are not validated. Saved comments and snapshots are included; unsaved drafts are excluded.',
      'scope-note'
    )
  );
  const table = el('table'),
    head = el('thead'),
    hr = el('tr');
  for (const title of ['Rule', 'Checked', 'Failed']) hr.append(el('th', title));
  head.append(hr);
  table.append(head);
  const body = el('tbody');
  for (const rule of data.rules) {
    const row = el('tr');
    row.append(
      el('td', rule.label),
      el('td', rule.checked),
      el('td', rule.failed)
    );
    body.append(row);
  }
  table.append(body);
  scope.append(table);
  if (!data.rules.length)
    scope.append(el('p', 'No rule summary was recorded.'));
  if (data.requirements.length) scope.append(el('h3', 'Project requirements'));
  for (const rule of data.requirements) {
    const card = el('div', '', 'requirement-card');
    card.append(
      el('h4', `${rule.entity} / ${rule.pset}.${rule.property}`),
      el(
        'p',
        `${rule.required ? 'Required' : 'Optional'} | Allowed values: ${rule.allowed.length ? rule.allowed.join(' | ') : 'any non-empty single value'}`
      ),
      el('p', `Source: ${rule.source || 'Not specified'}`),
      el(
        'p',
        `Rationale: ${rule.rationale || 'Not specified'} | Review priority: ${rule.priority || 'Normal'}`
      )
    );
    scope.append(card);
  }
  const findings = section('03', 'Findings and review notes');
  if (!data.findings.length)
    findings.append(
      el(
        'p',
        data.checked
          ? 'No findings from the selected checks.'
          : 'No applicable elements were checked.',
        'empty-result'
      )
    );
  let imageBytes = 0,
    images = 0,
    omitted = 0,
    unavailable = 0;
  for (let i = 0; i < data.findings.length; i++) {
    const { issue, note } = data.findings[i];
    const article = el('article', '', 'report-finding');
    const heading = el('header', '', 'finding-heading');
    heading.append(
      el('span', `F-${String(i + 1).padStart(3, '0')}`, 'finding-id'),
      el('h3', `${issue.element} - ${issue.ruleLabel || 'Named material'}`),
      el('span', note.status, 'review-badge')
    );
    article.append(heading);
    article.append(
      metadata(
        [
          ['Express ID', `#${issue.id}`],
          ['GlobalId', issue.globalId || 'Not provided'],
          ['Responsible', note.assignee || 'Unassigned'],
          ['Last review update', note.updatedAt || 'Not recorded'],
        ],
        'finding-meta'
      )
    );
    article.append(
      el('h4', 'Observation'),
      el('p', issue.description),
      el('h4', 'Recommended action'),
      el('p', issue.recommendation)
    );
    if (issue.evidence)
      article.append(
        el(
          'div',
          `Expected: ${issue.evidence.expected}\nFound: ${issue.evidence.actual}\nOrigin: ${issue.evidence.origin}`,
          'evidence'
        )
      );
    article.append(
      el('h4', 'Saved review comment'),
      el('p', note.text || 'No saved comment.', 'comment')
    );
    try {
      const blob = await fetchSnapshot(result, issue);
      if (blob) {
        if (imageBytes + blob.size > 32 * 1024 * 1024) {
          omitted++;
          article.append(
            el(
              'p',
              'Snapshot omitted: report image budget (32 MiB) reached.',
              'snapshot-note'
            )
          );
        } else {
          imageBytes += blob.size;
          const figure = el('figure'),
            image = el('img');
          const url = URL.createObjectURL(blob);
          urls.push(url);
          image.src = url;
          image.alt = `Saved view of element #${issue.id}`;
          figure.append(image);
          try {
            await image.decode();
            images++;
            figure.append(
              el(
                'figcaption',
                `Figure ${images}. Saved model view for F-${String(i + 1).padStart(3, '0')}. Cuts and measurements are included only if visible when captured; they are visual review evidence, not validated dimensions.`
              )
            );
            article.append(figure);
          } catch {
            unavailable++;
            article.append(
              el('p', 'Saved snapshot could not be displayed.', 'snapshot-note')
            );
          }
        }
      } else
        article.append(
          el('p', 'No snapshot saved for this finding.', 'snapshot-note')
        );
    } catch {
      unavailable++;
      article.append(
        el('p', 'Snapshot storage is unavailable.', 'snapshot-note')
      );
    }
    findings.append(article);
    if (i % 50 === 49) await new Promise((r) => setTimeout(r, 0));
  }
  root.append(
    el(
      'p',
      `${images} saved snapshots included${omitted ? `; ${omitted} omitted due to image budget` : ''}${unavailable ? `; ${unavailable} unavailable` : ''}. BIMCheck | Browser-side model review. Review decisions do not alter validation results.`,
      'report-footer'
    )
  );
  return () => urls.forEach((url) => URL.revokeObjectURL(url));
}
