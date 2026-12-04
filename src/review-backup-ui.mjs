import {
  createReviewBackup,
  parseReviewBackup,
  prepareReviewRestore,
  applyReviewRestore,
  REVIEW_BACKUP_LIMIT,
} from './review-backup.mjs';
export function mountReviewBackup(root, result, bytes, refreshed) {
  root.innerHTML = `<summary>Save &amp; restore review</summary><div class="model-table-body">
    <p>Save your notes first. The backup includes saved comments, assignees, review statuses and project checks. IFC geometry, snapshots and unsaved drafts are not included.</p>
    <p>On another device, import the check configuration on the homepage, analyse the same unchanged IFC, then restore the review here. Existing notes are kept.</p>
    <button class="button" data-backup="save">Save review file</button>
    <label class="button">Choose review backup <input data-backup="file" type="file" accept=".json,application/json" aria-label="Choose review backup"></label>
    <p data-backup="status" role="status" aria-live="polite"></p>
    <button class="button" data-backup="apply" hidden>Restore matching notes</button>
    </div>`;
  const get = (name) => root.querySelector(`[data-backup="${name}"]`);
  let plan,
    disposed = false,
    generation = 0;
  get('save').onclick = async () => {
    get('save').disabled = true;
    get('status').textContent = 'Preparing review backup…';
    try {
      const text = await createReviewBackup(result, bytes);
      if (disposed) return;
      const url = URL.createObjectURL(
          new Blob([text], { type: 'application/json' })
        ),
        a = document.createElement('a');
      a.href = url;
      a.download = 'BIMCheck-review.json';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      get('status').textContent =
        'Review file prepared. Check your browser downloads and keep the original IFC separately.';
    } catch (error) {
      if (!disposed) get('status').textContent = error.message;
    } finally {
      if (!disposed) get('save').disabled = false;
    }
  };
  get('file').onchange = async () => {
    const token = ++generation;
    plan = null;
    get('apply').hidden = true;
    const file = get('file').files[0];
    if (!file) return;
    get('status').textContent = 'Checking model identity and project checks…';
    try {
      if (file.size > REVIEW_BACKUP_LIMIT)
        throw new Error('Choose a review backup up to 10 MiB.');
      const backup = parseReviewBackup(await file.text());
      const prepared = await prepareReviewRestore(backup, result, bytes);
      if (disposed || token !== generation) return;
      plan = prepared;
      get('status').textContent =
        `Matching IFC and checks confirmed. ${plan.writes.length} notes ready to restore; ${plan.conflicts} existing notes will be kept.`;
      get('apply').hidden = plan.writes.length === 0;
    } catch (error) {
      if (!disposed && token === generation)
        get('status').textContent = error.message;
    }
  };
  get('apply').onclick = () => {
    if (!plan) return;
    try {
      const { restored, skipped } = applyReviewRestore(plan);
      get('status').textContent =
        `${restored} notes restored; ${skipped} existing notes kept. Unsaved editor drafts are unchanged.`;
      refreshed();
    } catch (error) {
      get('status').textContent = error.message;
    }
    plan = null;
    get('apply').hidden = true;
  };
  return {
    dispose() {
      disposed = true;
      generation++;
      plan = null;
    },
  };
}
