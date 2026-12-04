import { readReview, saveReview, reviewKey } from './reviews.mjs';
import { viewerUrl } from './model-store.mjs';
export function findingGroups(result, mode, storage) {
  const groups = new Map();
  for (const issue of result.issues) {
    let label = 'All findings',
      key = 'all';
    if (mode === 'rule') {
      key = issue.ruleId || 'material';
      label = issue.ruleLabel || 'Named material';
    }
    if (mode === 'entity') {
      key = label = issue.entity || 'Category unavailable — reanalyse IFC';
    }
    if (mode === 'storey') {
      key =
        issue.storeys === undefined
          ? 'legacy'
          : issue.storeys.length
            ? issue.storeys.map((s) => s.id).join(',')
            : 'none';
      label =
        issue.storeys === undefined
          ? 'Storey unavailable — reanalyse IFC'
          : issue.storeys.length
            ? issue.storeys.map((s) => `${s.name} (#${s.id})`).join(' / ')
            : 'No storey association';
    }
    if (mode === 'assignee') {
      try {
        key = label =
          readReview(result, issue, storage).assignee?.trim() || 'Unassigned';
      } catch {
        key = label = 'Review unavailable';
      }
    }
    if (!groups.has(key)) groups.set(key, { key, label, issues: [] });
    groups.get(key).issues.push(issue);
  }
  return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
}
export function updateFindingReviews(
  result,
  issues,
  patch,
  storage = localStorage
) {
  if (!patch.status && patch.assignee === undefined)
    throw new Error('Choose a status or enable responsible-person update.');
  const allowed = new Set(result.issues.map((i) => reviewKey(result, i))),
    writes = new Map();
  for (const issue of issues) {
    const key = reviewKey(result, issue);
    if (!allowed.has(key))
      throw new Error('Finding does not belong to this analysis.');
    const old = storage.getItem(key),
      note = readReview(result, issue, storage);
    writes.set(key, { issue, old, note: { ...note, ...patch } });
  }
  const changed = [];
  try {
    for (const [key, item] of writes) {
      changed.push([key, item.old]);
      saveReview(result, item.issue, item.note, storage);
    }
  } catch (error) {
    let failed = false;
    for (const [key, old] of changed.reverse()) {
      try {
        old === null ? storage.removeItem(key) : storage.setItem(key, old);
      } catch {
        failed = true;
      }
    }
    throw new Error(
      failed
        ? 'Saving failed and some changes could not be restored. Check the selected reviews.'
        : `No changes saved: ${error.message}`
    );
  }
  return writes.size;
}
export function mountFindingGroups(result, root, storage = localStorage) {
  const el = (tag, text = '') => {
    const n = document.createElement(tag);
    n.textContent = text;
    return n;
  };
  const controls = el('div');
  controls.className = 'finding-controls';
  function select(label, entries) {
    const wrap = el('label', label),
      n = el('select');
    n.setAttribute('aria-label', label);
    for (const [value, text] of entries) {
      const o = el('option', text);
      o.value = value;
      n.append(o);
    }
    wrap.append(n);
    controls.append(wrap);
    return n;
  }
  const mode = select('Group by', [
    ['all', 'All findings'],
    ['rule', 'Rule'],
    ['storey', 'Storey'],
    ['entity', 'IFC category'],
    ['assignee', 'Responsible person'],
  ]);
  const group = select('Group', []);
  const status = select('Review status', [
    ['', 'All statuses'],
    ['Open', 'Open'],
    ['In review', 'In review'],
    ['Resolved', 'Resolved'],
    ['Unavailable', 'Unavailable'],
  ]);
  const summary = el('p'),
    actions = el('div');
  actions.className = 'finding-bulk';
  const makeButton = (text, action) => {
    const b = el('button', text);
    b.type = 'button';
    b.className = 'button';
    b.onclick = action;
    return b;
  };
  const selected = new Set();
  let filtered = [],
    shown = 100;
  const bulkStatus = el('select');
  bulkStatus.setAttribute('aria-label', 'New review status');
  for (const value of ['', 'Open', 'In review', 'Resolved']) {
    const o = el('option', value || 'Keep status');
    o.value = value;
    bulkStatus.append(o);
  }
  const assignLabel = el('label', 'Update responsible person '),
    assign = el('input');
  assign.type = 'checkbox';
  assignLabel.prepend(assign);
  const assignee = el('input');
  assignee.maxLength = 120;
  assignee.placeholder = 'Name (blank clears assignment)';
  assignee.setAttribute('aria-label', 'Responsible person');
  assignee.disabled = true;
  assign.onchange = () => (assignee.disabled = !assign.checked);
  const feedback = el('p');
  feedback.setAttribute('role', 'status');
  const apply = makeButton('Apply to selected', () => {
    try {
      const targets = filtered.filter((i) =>
        selected.has(reviewKey(result, i))
      );
      if (!targets.length) throw new Error('Select at least one finding.');
      const patch = {};
      if (bulkStatus.value) patch.status = bulkStatus.value;
      if (assign.checked) patch.assignee = assignee.value.trim();
      const count = updateFindingReviews(result, targets, patch, storage);
      feedback.textContent = `Updated ${count} findings. Comments and IFC validation results are unchanged.`;
      refresh();
    } catch (error) {
      feedback.textContent = error.message;
    }
  });
  actions.append(
    makeButton('Select shown', () => {
      for (const i of filtered.slice(0, shown))
        selected.add(reviewKey(result, i));
      draw();
    }),
    makeButton('Clear selection', () => {
      selected.clear();
      draw();
    }),
    bulkStatus,
    assignLabel,
    assignee,
    apply
  );
  const note = el(
    'p',
    'Bulk changes affect only selected findings. Existing comments are preserved. Resolved is a review decision, not a verified IFC correction. Exports above include the full analysis.'
  );
  note.className = 'muted';
  root.append(controls, summary, actions, note, feedback);
  const table = document.querySelector('#issues'),
    wrap = document.querySelector('#table-wrap');
  const more = makeButton('Show next 100 findings', () => {
    shown += 100;
    draw();
  });
  wrap.after(more);
  const heading = document.createElement('th');
  heading.textContent = 'Select';
  wrap.querySelector('thead tr').prepend(heading);
  function review(issue) {
    try {
      return readReview(result, issue, storage);
    } catch {
      return { status: 'Unavailable', assignee: '' };
    }
  }
  function draw() {
    table.replaceChildren();
    for (const issue of filtered.slice(0, shown)) {
      const row = el('tr'),
        cell = el('td'),
        check = el('input');
      check.type = 'checkbox';
      check.checked = selected.has(reviewKey(result, issue));
      check.setAttribute(
        'aria-label',
        `Select #${issue.id} ${issue.ruleLabel || 'Named material'}`
      );
      check.onchange = () => {
        const key = reviewKey(result, issue);
        check.checked ? selected.add(key) : selected.delete(key);
        updateSummary();
      };
      cell.append(check);
      row.append(cell);
      const note = review(issue);
      for (const value of [
        `#${issue.id}`,
        issue.element,
        issue.ruleLabel || 'Named material',
        note.status + (note.assignee ? ' · ' + note.assignee : ''),
      ])
        row.append(el('td', value));
      const action = el('td');
      if (result.viewerAvailable && result.analysisId) {
        const link = el('a', 'View in 3D');
        link.className = 'button';
        link.href = viewerUrl(result, issue.id, issue.ruleId);
        action.append(link);
      } else action.textContent = '3D unavailable';
      row.append(action);
      table.append(row);
    }
    more.hidden = shown >= filtered.length;
    updateSummary();
  }
  function updateSummary() {
    summary.textContent = `${filtered.length} findings in this group · ${Math.min(shown, filtered.length)} shown · ${selected.size} selected`;
    apply.disabled = !selected.size;
  }
  function filter() {
    selected.clear();
    shown = 100;
    const g = findingGroups(result, mode.value, storage).find(
      (g) => g.key === group.value
    );
    filtered = (g?.issues || []).filter(
      (i) => !status.value || review(i).status === status.value
    );
    draw();
  }
  function refresh() {
    const old = group.value;
    group.replaceChildren();
    for (const g of findingGroups(result, mode.value, storage)) {
      const o = el('option', `${g.label} (${g.issues.length})`);
      o.value = g.key;
      group.append(o);
    }
    if ([...group.options].some((o) => o.value === old)) group.value = old;
    filter();
  }
  mode.onchange = refresh;
  group.onchange = filter;
  status.onchange = filter;
  window.addEventListener('storage', refresh);
  window.addEventListener('pageshow', refresh);
  refresh();
}
