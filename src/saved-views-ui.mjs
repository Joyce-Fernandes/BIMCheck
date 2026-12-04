import {
  viewScope,
  listViews,
  saveView,
  deleteView,
  validateViewState,
} from './saved-views.mjs';
export function mountSavedViews(root, { bytes, result, capture, restore }) {
  root.innerHTML = `<summary>Saved views &amp; reusable filters</summary><div class="model-table-body">
    <p>Save a camera view or filters only. Stored in this browser for this exact IFC and project checks. Views are not included in review backup files.</p>
    <div class="table-actions"><label>Name <input id="saved-view-name" maxlength="80" placeholder="e.g. Ground floor — missing materials"></label>
    <label>Save as <select id="saved-view-kind"><option value="view">View, selection &amp; filters</option><option value="filters">Filters only</option></select></label>
    <button class="button" id="save-view" disabled>Save current view</button></div>
    <div class="table-actions"><label>Saved items <select id="saved-view-list" disabled><option value="">Loading saved views…</option></select></label>
    <button class="button" id="load-view" disabled>Apply saved item</button><button class="button" id="delete-view" disabled>Delete saved item</button></div>
    <p id="saved-view-feedback" role="status" aria-live="polite"></p></div>`;
  const get = (id) => root.querySelector('#' + id);
  let scope,
    items = [],
    disposed = false;
  function render(selected = '') {
    items = listViews(scope);
    get('saved-view-list').replaceChildren(
      new Option(
        items.length ? 'Select a saved item' : 'No saved items yet',
        ''
      )
    );
    for (const item of items)
      get('saved-view-list').add(
        new Option(
          `${item.name} · ${item.kind === 'view' ? 'View' : 'Filters'}`,
          item.id
        )
      );
    get('saved-view-list').value = selected;
    get('saved-view-list').disabled = !items.length;
    get('save-view').disabled = false;
    get('load-view').disabled = get('delete-view').disabled = !selected;
  }
  const error = (e) => {
    get('saved-view-feedback').textContent = e.message;
  };
  viewScope(bytes, result)
    .then((value) => {
      if (disposed) return;
      scope = value;
      render();
      get('saved-view-feedback').textContent =
        'Up to 20 saved items for this model. Existing notes and validation results are unchanged.';
    })
    .catch((e) => {
      if (!disposed) error(e);
    });
  get('saved-view-list').onchange = () => {
    get('load-view').disabled = get('delete-view').disabled =
      !get('saved-view-list').value;
  };
  get('saved-view-kind').onchange = () => {
    get('save-view').textContent =
      get('saved-view-kind').value === 'filters'
        ? 'Save current filters'
        : 'Save current view';
  };
  get('save-view').onclick = () => {
    try {
      const kind = get('saved-view-kind').value;
      const item = saveView(
        scope,
        get('saved-view-name').value,
        kind,
        capture(kind)
      );
      render(item.id);
      get('saved-view-feedback').textContent =
        `Saved “${item.name}” on this device.`;
    } catch (e) {
      error(e);
    }
  };
  get('load-view').onclick = () => {
    try {
      const item = items.find((v) => v.id === get('saved-view-list').value);
      if (!item) return;
      validateViewState(item.state, item.kind);
      restore(item.state, item.kind);
      get('saved-view-feedback').textContent =
        `Applied “${item.name}”.${item.kind === 'filters' ? ' Camera position is unchanged.' : ''}`;
    } catch (e) {
      error(e);
    }
  };
  get('delete-view').onclick = () => {
    try {
      deleteView(scope, get('saved-view-list').value);
      render();
      get('saved-view-feedback').textContent =
        'Saved item deleted. The current model view is unchanged.';
    } catch (e) {
      error(e);
    }
  };
  return {
    dispose() {
      disposed = true;
    },
  };
}
