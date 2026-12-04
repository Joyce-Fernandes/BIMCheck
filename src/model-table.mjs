import { exportElementJSON } from './json-export.mjs';

export function mountModelTable(
  root,
  { select, reader, validation, result, catalog }
) {
  root.innerHTML = `<summary>Element data &amp; JSON export</summary>
    <div class="model-table-body">
      <p class="muted">Uses the search and model navigation filters. Select a row to inspect it in 3D.</p>
      <div class="table-actions"><button class="button" data-action="selected" disabled>Export selected JSON</button>
      <button class="button" data-action="filtered" disabled>Export filtered JSON</button>
      <button class="button" data-action="cancel" hidden>Cancel export</button></div>
      <p class="muted">Extracted properties and validation results only; no geometry. Element and type data remain separate.</p>
      <p data-role="export-status" role="status" aria-live="polite"></p>
      <div class="model-table-scroll" tabindex="0" aria-label="Model element table"><table>
        <caption>Filtered IFC elements</caption><thead><tr><th>Element</th><th>IFC entity</th><th>GlobalId</th><th>Express ID</th><th>Validation</th><th>Findings</th></tr></thead><tbody></tbody>
      </table></div>
      <div class="table-actions"><button class="button" data-action="previous">Previous</button>
      <span data-role="page" role="status"></span><button class="button" data-action="next">Next</button></div>
      <p data-role="selection" class="muted"></p>
    </div>`;
  const button = (action) => root.querySelector(`[data-action="${action}"]`);
  const label = (role) => root.querySelector(`[data-role="${role}"]`);
  let records = [],
    filters = {},
    selected,
    selectedRecord,
    page = 0,
    controller,
    disposed = false;
  const size = 25;
  function render() {
    page = Math.max(0, Math.min(page, Math.ceil(records.length / size) - 1));
    const body = root.querySelector('tbody');
    body.replaceChildren();
    for (const record of records.slice(page * size, (page + 1) * size)) {
      const state = validation(record.id),
        row = document.createElement('tr');
      row.classList.toggle('is-selected', record.id === selected);
      const values = [
        record.name || 'Unnamed element',
        record.entity,
        record.globalId || 'Not provided',
        record.id,
        state.status,
        state.findings.length,
      ];
      values.forEach((value, i) => {
        const cell = document.createElement('td');
        if (i === 0) {
          const item = document.createElement('button');
          item.className = 'table-element';
          item.textContent = value;
          item.dataset.tableElementId = record.id;
          item.setAttribute('aria-pressed', String(record.id === selected));
          item.onclick = () => select(record.id);
          cell.append(item);
        } else cell.textContent = value;
        if (i === 4)
          cell.className = 'table-status-' + state.status.toLowerCase();
        row.append(cell);
      });
      body.append(row);
    }
    label('page').textContent = records.length
      ? `${page * size + 1}–${Math.min((page + 1) * size, records.length)} of ${records.length} elements`
      : 'No matching elements';
    label('selection').textContent =
      selected && !records.some((r) => r.id === selected)
        ? `Selected element #${selected} is outside these filters.`
        : '';
    button('previous').disabled = page === 0;
    button('next').disabled = (page + 1) * size >= records.length;
    button('selected').disabled = !selectedRecord || !!controller;
    button('filtered').disabled = !records.length || !!controller;
    button('filtered').textContent = `Export filtered JSON (${records.length})`;
  }
  async function download(scope) {
    if (controller) return;
    const snapshot =
      scope === 'selected' ? [selectedRecord].filter(Boolean) : [...records];
    if (!snapshot.length) return;
    controller = new AbortController();
    button('cancel').hidden = false;
    render();
    label('export-status').textContent = 'Preparing JSON…';
    try {
      const { blob, incomplete } = await exportElementJSON({
        records: snapshot,
        reader,
        validation,
        metadata: {
          fileName: result.fileName,
          analysisId: result.analysisId,
          rules: result.rules,
          customRules: result.customRules,
          projectName: result.projectName,
          deliveryPurpose: result.deliveryPurpose,
          validationScope: result.scope,
          scope,
          filters: scope === 'filtered' ? structuredClone(filters) : null,
        },
        signal: controller.signal,
        onProgress: (done, total) => {
          label('export-status').textContent =
            `Reading ${done} of ${total} elements…`;
        },
      });
      const url = URL.createObjectURL(blob),
        a = document.createElement('a');
      a.href = url;
      a.download = `BIMCheck-${scope}-elements.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      label('export-status').textContent =
        `JSON prepared for ${snapshot.length} ${snapshot.length === 1 ? 'element' : 'elements'}. Check your browser downloads.${incomplete ? ` ${incomplete} have incomplete data; see warnings in the JSON.` : ''}`;
    } catch (error) {
      if (!disposed)
        label('export-status').textContent =
          error.name === 'AbortError'
            ? 'Export cancelled. No file was downloaded.'
            : `Export failed: ${error.message}`;
    } finally {
      controller = undefined;
      if (!disposed) {
        button('cancel').hidden = true;
        render();
      }
    }
  }
  button('previous').onclick = () => {
    page--;
    render();
  };
  button('next').onclick = () => {
    page++;
    render();
  };
  button('selected').onclick = () => download('selected');
  button('filtered').onclick = () => download('filtered');
  button('cancel').onclick = () => controller?.abort();
  render();
  return {
    update(matches, snapshot) {
      records = matches;
      filters = snapshot;
      page = 0;
      render();
    },
    select(id) {
      selected = id;
      selectedRecord = catalog.records.get(id);
      const index = records.findIndex((r) => r.id === id);
      if (index >= 0) page = Math.floor(index / size);
      render();
    },
    dispose() {
      disposed = true;
      controller?.abort();
    },
  };
}
