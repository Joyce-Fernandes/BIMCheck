import { viewerUrl } from './model-store.mjs';

export const deliveryPurpose = 'Architecture delivery for coordination';
export const coordinationChecklist = [
  {
    id: 'coord-wall-external-v1',
    entity: 'IFCWALL',
    pset: 'Pset_WallCommon',
    property: 'IsExternal',
    required: true,
    allowed: ['false', 'true'],
    source:
      'BIMCheck starter checklist — confirm against the project requirements',
    rationale: 'Distinguish internal and external walls during coordination.',
    priority: 'Normal',
  },
  {
    id: 'coord-wall-bearing-v1',
    entity: 'IFCWALL',
    pset: 'Pset_WallCommon',
    property: 'LoadBearing',
    required: true,
    allowed: ['false', 'true'],
    source:
      'BIMCheck starter checklist — confirm against the project requirements',
    rationale:
      'Make the declared structural role available for interdisciplinary review.',
    priority: 'Normal',
  },
  {
    id: 'coord-door-fire-v1',
    entity: 'IFCDOOR',
    pset: 'Pset_DoorCommon',
    property: 'FireRating',
    required: true,
    allowed: [],
    source:
      'BIMCheck starter checklist — confirm against the project requirements',
    rationale:
      'Check whether a fire-rating value is recorded when the project requires one. Presence does not verify fire performance.',
    priority: 'Normal',
  },
];

export function requirementExpectation(rule) {
  return `${rule.required ? 'Required' : 'Optional'} · ${rule.allowed.length ? 'Allowed: ' + rule.allowed.join(' | ') : 'Any non-empty single value'}`;
}

// Metadata describes the review; only executable requirements affect comparison compatibility.
export function executableRequirements(rules) {
  return rules.map(({ id, entity, pset, property, required, allowed }) => ({
    id,
    entity,
    pset,
    property,
    required,
    allowed,
  }));
}

export function deliveryGroups(result) {
  return (result.ruleSummary || [])
    .map((rule) => ({
      ...rule,
      state: !rule.checked
        ? 'Not applicable'
        : rule.failed
          ? 'Review needed'
          : 'Selected check passed',
      findings: result.issues.filter(
        (issue) => (issue.ruleId || 'material') === rule.id
      ),
    }))
    .sort(
      (a, b) =>
        ({ High: 0, Normal: 1, Low: 2 })[a.priority || 'Normal'] -
        { High: 0, Normal: 1, Low: 2 }[b.priority || 'Normal']
    );
}

export function renderDeliveryReview(root, result) {
  const el = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  root.replaceChildren();
  root.className = 'delivery-review';
  root.append(
    el('p', 'DELIVERY REVIEW'),
    el('h3', result.deliveryPurpose || 'Selected information requirements')
  );
  root.append(
    el(
      'p',
      'Review grouped requirements below. “Passed” applies only to the selected checks. Other categories and properties remain unchecked; this is not delivery approval. Priorities are review choices, not calculated safety ratings.'
    )
  );
  for (const group of deliveryGroups(result)) {
    const details = el('details', '');
    const title = el(
      'summary',
      `${group.label} — ${group.state} · ${group.failed}/${group.checked} failed · ${group.priority || 'Normal'} priority`
    );
    details.append(title);
    const custom = (result.customRules || []).find(
      (r) => 'project:' + r.id === group.id
    );
    details.append(
      el(
        'p',
        `Source: ${custom ? custom.source || 'Not specified' : 'BIMCheck built-in check selected for this analysis'}`
      )
    );
    if (custom) {
      details.append(
        el('p', `Why: ${custom.rationale || 'Not specified'}`),
        el('p', `Expected: ${requirementExpectation(custom)}`)
      );
    }
    if (!group.checked)
      details.append(
        el(
          'p',
          'No applicable elements were checked. Confirm that this category is expected in the delivery.'
        )
      );
    if (group.findings.length)
      details.append(
        el(
          'p',
          'Next: inspect the affected elements, record a review note and reanalyse the corrected IFC with the same rules.'
        )
      );
    let shown = 0;
    const list = el('div', ''),
      more = el('button', 'Show next 50');
    more.type = 'button';
    more.className = 'button btn btn-outline';
    const append = () => {
      for (const issue of group.findings.slice(shown, shown + 50)) {
        const item = el(
          'p',
          `#${issue.id} · ${issue.element} — ${issue.description}`
        );
        if (issue.evidence)
          item.append(
            el(
              'span',
              ` Expected: ${issue.evidence.expected}. Found: ${issue.evidence.actual}. Origin: ${issue.evidence.origin}. `
            )
          );
        if (result.viewerAvailable) {
          const link = el('a', 'Inspect in 3D');
          link.className = 'button btn btn-outline';
          link.href = viewerUrl(result, issue.id, issue.ruleId);
          item.append(link);
        }
        list.append(item);
      }
      shown += 50;
      more.hidden = shown >= group.findings.length;
    };
    more.onclick = append;
    // Keep large reports responsive: materialise findings only when a group is expanded.
    let loaded = false;
    details.addEventListener('toggle', () => {
      if (details.open && !loaded) {
        loaded = true;
        append();
      }
    });
    details.append(list, more);
    more.hidden = true;
    root.append(details);
  }
}
