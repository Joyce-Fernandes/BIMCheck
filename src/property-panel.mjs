const node = (tag, text, className) => {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
};
export function renderProperties(root, data, validation, onFinding) {
  root.replaceChildren();
  root.append(node('p', data.entity, 'eyebrow'), node('h2', data.name));
  const identity = node('dl', '');
  for (const [label, value] of [
    ['GlobalId', data.globalId],
    ['Express ID', `#${data.id}`],
  ]) {
    identity.append(node('dt', label), node('dd', value));
  }
  root.append(
    identity,
    node(
      'p',
      validation.status,
      `validation-state ${validation.status.toLowerCase()}`
    )
  );
  const checks = node('section', '');
  checks.append(node('h3', 'Validation'));
  checks.append(
    node(
      'p',
      'Selected information checks only. This is not a geometry or regulatory assessment.',
      'note-hint'
    )
  );
  if (!validation.checks.length)
    checks.append(
      node('p', 'Unchecked — no recorded checks for this element.')
    );
  for (const rule of validation.checks)
    checks.append(
      node(
        'p',
        `${rule.label}: ${rule.status}`,
        `check-${rule.status.toLowerCase()}`
      )
    );
  for (const finding of validation.findings) {
    const button = node(
      'button',
      `${finding.ruleLabel || 'Named material'} — ${finding.description}`,
      'finding-link'
    );
    button.type = 'button';
    button.onclick = () => onFinding(finding);
    checks.append(button);
    if (finding.evidence) {
      const evidence = node('dl', '');
      for (const [label, value] of Object.entries(finding.evidence))
        evidence.append(node('dt', label), node('dd', value));
      checks.append(evidence);
    }
    const rule = validation.checks.find((r) => r.id === finding.ruleId);
    if (rule?.source) checks.append(node('p', 'Source: ' + rule.source));
    if (rule?.rationale) checks.append(node('p', 'Why: ' + rule.rationale));
    if (rule?.priority)
      checks.append(node('p', 'Review priority: ' + rule.priority));
  }
  root.append(checks);
  for (const warning of data.warnings)
    root.append(node('p', warning, 'check-failed'));
  const section = (label, items, rule) => {
    const details = node('details', '');
    details.open = true;
    details.append(node('summary', label));
    if (
      rule &&
      validation.findings.some((f) => (f.ruleId || 'material') === rule)
    )
      details.append(
        node(
          'p',
          'Required information missing or invalid — see validation finding above.',
          'check-failed'
        )
      );
    if (!items.length)
      details.append(node('p', 'Not provided', 'missing-value'));
    for (const item of items) {
      details.append(
        node('p', item.origin, 'origin-label'),
        node('h4', item.name)
      );
      for (const row of item.rows || [{ name: 'Value', value: item.value }]) {
        const entry = node('div', '', 'property-row');
        entry.append(
          node('span', row.name),
          node(
            'span',
            row.value,
            row.value === 'Not provided' ? 'missing-value' : ''
          )
        );
        details.append(entry);
      }
      if (item.rows && !item.rows.length)
        details.append(
          node('p', 'No supported values provided.', 'missing-value')
        );
    }
    root.append(details);
  };
  section('Materials', data.materials, 'material');
  section('Classifications', data.classifications, 'classification');
  section('Property sets', data.propertySets, 'fireRating');
  section('Quantities', data.quantities);
}
