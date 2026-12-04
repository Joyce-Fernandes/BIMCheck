import { compareAnalyses, readHistory } from './comparison.mjs';

export async function buildModelCatalog(
  api,
  model,
  IFC,
  yieldWork = () => Promise.resolve()
) {
  const records = new Map(),
    children = new Map(),
    parents = new Map();
  const spatial = new Set([
    IFC.IFCPROJECT,
    IFC.IFCSITE,
    IFC.IFCBUILDING,
    IFC.IFCBUILDINGSTOREY,
    IFC.IFCSPACE,
  ]);
  for (const type of api.GetAllTypesOfModel(model)) {
    if (!api.IsIfcElement(type.typeID) && !spatial.has(type.typeID)) continue;
    const ids = api.GetLineIDsWithType(model, type.typeID);
    for (let i = 0; i < ids.size(); i++) {
      const id = ids.get(i),
        line = api.GetLine(model, id);
      records.set(id, {
        id,
        name: line.Name?.value || 'Unnamed',
        globalId: line.GlobalId?.value || '',
        entity: type.typeName,
        spatial: spatial.has(type.typeID),
      });
      if (i % 500 === 499) await yieldWork();
    }
  }
  for (const [type, from, to] of [
    [IFC.IFCRELAGGREGATES, 'RelatingObject', 'RelatedObjects'],
    [IFC.IFCRELNESTS, 'RelatingObject', 'RelatedObjects'],
    [
      IFC.IFCRELCONTAINEDINSPATIALSTRUCTURE,
      'RelatingStructure',
      'RelatedElements',
    ],
  ]) {
    const ids = api.GetLineIDsWithType(model, type);
    for (let i = 0; i < ids.size(); i++) {
      const rel = api.GetLine(model, ids.get(i)),
        parent = rel[from]?.value;
      if (!records.has(parent)) continue;
      for (const ref of rel[to] || []) {
        if (!records.has(ref.value)) continue;
        if (!children.has(parent)) children.set(parent, new Set());
        children.get(parent).add(ref.value);
        if (!parents.has(ref.value)) parents.set(ref.value, new Set());
        parents.get(ref.value).add(parent);
      }
      if (i % 500 === 499) await yieldWork();
    }
  }
  const descendants = (id) => {
    const found = new Set(),
      pending = [id];
    while (pending.length) {
      const next = pending.pop();
      if (found.has(next)) continue;
      found.add(next);
      for (const child of children.get(next) || []) pending.push(child);
    }
    return found;
  };
  return { records, children, parents, descendants };
}
export function filterElements(
  records,
  validation,
  {
    query = '',
    entity = '',
    status = '',
    rule = '',
    scope = null,
    change = '',
  } = {},
  diff = null
) {
  const term = query.trim().toLocaleLowerCase();
  return [...records.values()].filter(
    (item) =>
      !item.spatial &&
      (!scope || scope.has(item.id)) &&
      (!term ||
        `${item.id} ${item.name} ${item.globalId} ${item.entity}`
          .toLocaleLowerCase()
          .includes(term)) &&
      (!entity || item.entity === entity) &&
      (!status || validation(item.id).status === status) &&
      (!rule ||
        validation(item.id).findings.some(
          (i) => (i.ruleId || 'material') === rule
        )) &&
      (!change || diff?.byId.get(item.id)?.has(change))
  );
}
export function visualComparison(before, after) {
  const diff = compareAnalyses(before, after),
    byId = new Map();
  const current = new Map((after.elements || []).map((e) => [e.globalId, e]));
  for (const key of ['new', 'persisting', 'resolved'])
    for (const issue of diff[key]) {
      const element = current.get(issue.globalId);
      if (!element) continue;
      if (!byId.has(element.id)) byId.set(element.id, new Set());
      byId.get(element.id).add(key);
    }
  return { diff, byId };
}
export function mountExplorer(
  root,
  catalog,
  result,
  validation,
  { select, show, focus, onMatches = () => {} }
) {
  const el = (tag, text) => {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    return item;
  };
  let matches = [],
    scope = null,
    branchRoot = null,
    diff = null,
    selected,
    limit = 100,
    timer;
  const query = el('input');
  query.type = 'search';
  query.id = 'model-search';
  query.placeholder = 'Name, GlobalId or Express ID';
  query.setAttribute('aria-label', 'Search model');
  const dropdown = (id, label, options) => {
    const wrap = el('label', label),
      input = el('select');
    input.id = id;
    input.add(new Option('All', ''));
    for (const [value, title] of options) input.add(new Option(title, value));
    wrap.append(input);
    root.append(wrap);
    return input;
  };
  root.append(el('h2', 'Explore model'), query);
  const entity = dropdown(
    'filter-entity',
    'IFC category',
    [
      ...new Set(
        [...catalog.records.values()]
          .filter((r) => !r.spatial)
          .map((r) => r.entity)
      ),
    ]
      .sort()
      .map((v) => [v, v])
  );
  const status = dropdown('filter-status', 'Validation', [
    ['Passed', 'Passed'],
    ['Failed', 'Failed'],
    ['Unchecked', 'Unchecked'],
  ]);
  const rule = dropdown(
    'filter-rule',
    'Finding rule',
    (result.ruleSummary || []).map((r) => [r.id, r.label])
  );
  const baseline = dropdown(
    'viewer-baseline',
    'Compare with earlier delivery',
    []
  );
  baseline.options[0].text = 'No comparison';
  let history = [];
  try {
    history = readHistory().filter((r) => r.analysisId !== result.analysisId);
    for (const r of history)
      baseline.add(
        new Option(
          `${r.fileName} · ${r.analysedAt || 'Earlier analysis'}`,
          r.analysisId
        )
      );
  } catch {
    /* Comparison is optional when storage is unavailable. */
  }
  const change = dropdown('filter-change', 'Change in findings', [
    ['new', 'New'],
    ['persisting', 'Still present'],
    ['resolved', 'No longer failing'],
  ]);
  change.disabled = true;
  const comparisonNote = el('p');
  comparisonNote.id = 'visual-comparison-note';
  comparisonNote.setAttribute('role', 'status');
  root.append(comparisonNote);
  const only = el('input');
  only.type = 'checkbox';
  only.id = 'filter-only';
  const onlyLabel = el('label', 'Show only matching elements');
  onlyLabel.prepend(only);
  root.append(onlyLabel);
  const focusButton = el('button', 'Focus matches');
  focusButton.className = 'button';
  focusButton.type = 'button';
  focusButton.onclick = () => focus(new Set(matches.map((r) => r.id)));
  root.append(focusButton);
  const clear = el('button', 'Clear filters');
  clear.id = 'clear-filters';
  clear.type = 'button';
  clear.className = 'button';
  root.append(clear);
  const count = el('p');
  count.id = 'match-count';
  count.setAttribute('role', 'status');
  const list = el('div');
  list.id = 'model-matches';
  const more = el('button', 'Show next 100');
  more.className = 'button';
  more.type = 'button';
  root.append(count, list, more);
  function render() {
    matches = filterElements(
      catalog.records,
      validation,
      {
        query: query.value,
        entity: entity.value,
        status: status.value,
        rule: rule.value,
        scope,
        change: change.value,
      },
      diff
    );
    count.textContent = `${matches.length} matching elements${scope ? ' · branch filter active' : ''}. ${Math.min(matches.length, limit)} listed.`;
    list.replaceChildren();
    for (const item of matches.slice(0, limit)) {
      const button = el(
        'button',
        `#${item.id} · ${item.name} · ${validation(item.id).status}`
      );
      button.type = 'button';
      button.className = 'element-link';
      button.dataset.elementId = item.id;
      button.setAttribute('aria-pressed', String(item.id === selected));
      button.onclick = () => select(item.id);
      list.append(button);
    }
    onMatches(matches, {
      query: query.value,
      entity: entity.value,
      status: status.value,
      rule: rule.value,
      change: change.value,
      baseline: baseline.value || null,
      scope: scope ? [...scope] : null,
    });
    more.hidden = limit >= matches.length;
    focusButton.disabled = !matches.length;
    show(
      only.checked || scope
        ? new Set(matches.flatMap((r) => [...catalog.descendants(r.id)]))
        : null,
      diff
    );
  }
  function reset() {
    clearTimeout(timer);
    query.value = '';
    entity.value = '';
    status.value = '';
    rule.value = '';
    change.value = '';
    scope = null;
    branchRoot = null;
    only.checked = false;
    limit = 100;
    render();
  }
  clear.onclick = reset;
  query.oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      limit = 100;
      render();
    }, 150);
  };
  for (const input of [entity, status, rule, change, only])
    input.onchange = () => {
      limit = 100;
      render();
    };
  more.onclick = () => {
    limit += 100;
    render();
  };
  baseline.onchange = () => {
    diff = null;
    change.value = '';
    change.disabled = true;
    comparisonNote.textContent = '';
    if (baseline.value)
      try {
        diff = visualComparison(
          history.find((r) => r.analysisId === baseline.value),
          result
        );
        change.disabled = false;
        comparisonNote.textContent = `New: ${diff.diff.new.length} · Still present: ${diff.diff.persisting.length} · No longer failing: ${diff.diff.resolved.length}. Removed: ${diff.diff.removed.length}; unmatched: ${diff.diff.unmatched.length} (not located in the current model). Colours: red = new, amber = still present, green = no longer failing, grey = no mapped change. This compares findings, not geometry.`;
      } catch (error) {
        comparisonNote.textContent = error.message;
      }
    render();
  };
  const tree = el('details');
  tree.id = 'spatial-tree';
  tree.append(el('summary', 'Buildings, storeys & elements'));
  root.append(tree);
  function branch(id, path = new Set()) {
    const record = catalog.records.get(id);
    if (!record || path.has(id)) return el('p', 'Cyclic relationship omitted.');
    if (!catalog.children.get(id)?.size && !record.spatial) {
      const b = el('button', `#${id} · ${record.name}`);
      b.type = 'button';
      b.className = 'element-link';
      b.dataset.elementId = id;
      b.onclick = () => select(id);
      return b;
    }
    const details = el('details');
    details.append(el('summary', `${record.entity} · ${record.name}`));
    const view = el('button', 'View branch');
    view.type = 'button';
    view.className = 'button';
    view.onclick = () => {
      reset();
      scope = catalog.descendants(id);
      branchRoot = id;
      only.checked = true;
      render();
      focus(new Set(matches.map((r) => r.id)));
    };
    details.append(view);
    if (!record.spatial) {
      const inspect = el('button', 'Inspect element');
      inspect.type = 'button';
      inspect.className = 'button';
      inspect.onclick = () => select(id);
      details.append(inspect);
    }
    let built = false;
    details.addEventListener('toggle', () => {
      if (!details.open || built) return;
      built = true;
      const next = new Set(path);
      next.add(id);
      appendPaged(details, [...(catalog.children.get(id) || [])], next);
    });
    return details;
  }
  function appendPaged(parent, ids, path) {
    let shown = 0;
    const next = el('button', 'More elements');
    next.type = 'button';
    next.className = 'button';
    parent.append(next);
    const append = () => {
      for (const id of ids.slice(shown, shown + 100))
        parent.insertBefore(branch(id, path), next);
      shown += 100;
      next.hidden = shown >= ids.length;
    };
    next.onclick = append;
    append();
  }
  let built = false;
  tree.addEventListener('toggle', () => {
    if (!tree.open || built) return;
    built = true;
    const roots = [...catalog.records.keys()].filter(
      (id) => !catalog.parents.has(id)
    );
    appendPaged(tree, roots, new Set());
    // Files with only cyclic relationships still remain discoverable through search.
    if (!roots.length)
      tree.append(
        el('p', 'No spatial roots found. Use search to inspect elements.')
      );
  });
  render();
  return {
    reset,
    capture() {
      return {
        query: query.value,
        entity: entity.value,
        status: status.value,
        rule: rule.value,
        change: change.value,
        baseline: baseline.value,
        branchRoot,
        only: only.checked,
      };
    },
    validateState(state) {
      for (const [input, value] of [
        [entity, state.entity],
        [status, state.status],
        [rule, state.rule],
        [change, state.change],
        [baseline, state.baseline],
      ])
        if (![...input.options].some((option) => option.value === value))
          throw new Error(
            'A saved filter or comparison is no longer available.'
          );
      if (state.branchRoot !== null && !catalog.records.has(state.branchRoot))
        throw new Error('The saved spatial branch is no longer available.');
      if (state.baseline)
        visualComparison(
          history.find((r) => r.analysisId === state.baseline),
          result
        );
      if (state.change && !state.baseline)
        throw new Error('A comparison filter requires its earlier analysis.');
    },
    restore(state) {
      this.validateState(state);
      clearTimeout(timer);
      baseline.value = state.baseline;
      baseline.onchange();
      query.value = state.query;
      entity.value = state.entity;
      status.value = state.status;
      rule.value = state.rule;
      change.value = state.change;
      branchRoot = state.branchRoot;
      scope = branchRoot === null ? null : catalog.descendants(branchRoot);
      only.checked = state.only;
      limit = 100;
      render();
    },
    resetAll() {
      selected = undefined;
      baseline.value = '';
      baseline.onchange();
      reset();
    },
    compare(id) {
      baseline.value = id;
      baseline.onchange();
    },
    select(id) {
      selected = id;
      if ((only.checked || scope) && !matches.some((r) => r.id === id)) reset();
      for (const button of root.querySelectorAll('[data-element-id]'))
        button.setAttribute(
          'aria-pressed',
          String(Number(button.dataset.elementId) === id)
        );
    },
    dispose() {
      clearTimeout(timer);
    },
  };
}
