const test = require('node:test'),
  assert = require('node:assert/strict');
const bytes = new TextEncoder().encode('original IFC bytes');
const result = {
  analysisId: 'original-analysis',
  fileName: 'model.ifc',
  rules: { material: true },
  customRules: [],
  issues: [{ id: 2, globalId: 'wall-guid', ruleId: 'material' }],
};
function memory() {
  const values = new Map();
  return {
    getItem: (k) => values.get(k) ?? null,
    setItem: (k, v) => values.set(k, v),
    removeItem: (k) => values.delete(k),
    values,
  };
}
let backup, reviews;
test.before(async () => {
  backup = await import('../src/review-backup.mjs');
  reviews = await import('../src/reviews.mjs');
});
async function fixture() {
  const store = memory();
  reviews.saveReview(
    result,
    result.issues[0],
    {
      status: 'In review',
      text: 'Check specification <script>',
      assignee: 'Joyce',
    },
    store
  );
  return backup.parseReviewBackup(
    await backup.createReviewBackup(result, bytes, store)
  );
}
test('portable review round trip maps notes into a new analysis without changing validation', async () => {
  const data = await fixture(),
    store = memory(),
    target = { ...result, analysisId: 'other-device-analysis' };
  const original = JSON.stringify(target);
  const plan = await backup.prepareReviewRestore(data, target, bytes, store);
  assert.equal(store.values.size, 0);
  assert.deepEqual(backup.applyReviewRestore(plan, store), {
    restored: 1,
    skipped: 0,
  });
  assert.deepEqual(
    reviews.readReview(target, target.issues[0], store),
    data.notes[0].note
  );
  assert.equal(JSON.stringify(target), original);
  assert.equal(
    reviews.readReview(result, result.issues[0], store).updatedAt,
    null
  );
});
test('same filename with changed bytes is rejected and changed checks are rejected', async () => {
  const data = await fixture(),
    store = memory();
  await assert.rejects(
    backup.prepareReviewRestore(
      data,
      result,
      new TextEncoder().encode('different IFC bytes'),
      store
    ),
    /different IFC/
  );
  await assert.rejects(
    backup.prepareReviewRestore(
      data,
      { ...result, rules: { material: true, fireRating: true } },
      bytes,
      store
    ),
    /checks differ/
  );
  assert.equal(store.values.size, 0);
});
test('conflicts and notes saved after preview are kept; repeated restore is idempotent', async () => {
  const data = await fixture(),
    store = memory();
  const plan = await backup.prepareReviewRestore(data, result, bytes, store);
  reviews.saveReview(
    result,
    result.issues[0],
    { status: 'Resolved', text: 'Local decision', assignee: 'Team' },
    store
  );
  assert.deepEqual(backup.applyReviewRestore(plan, store), {
    restored: 0,
    skipped: 1,
  });
  const next = await backup.prepareReviewRestore(data, result, bytes, store);
  assert.equal(next.conflicts, 1);
  assert.equal(next.writes.length, 0);
  assert.equal(
    reviews.readReview(result, result.issues[0], store).text,
    'Local decision'
  );
});
test('malformed, unsupported, oversized, duplicate and invalid notes are rejected', async () => {
  assert.throws(() => backup.parseReviewBackup('bad'), /valid JSON/);
  const data = await fixture();
  assert.throws(
    () => backup.parseReviewBackup(JSON.stringify({ ...data, version: 2 })),
    /Unsupported/
  );
  assert.throws(
    () => backup.parseReviewBackup(' '.repeat(backup.REVIEW_BACKUP_LIMIT + 1)),
    /10 MiB/
  );
  assert.throws(
    () =>
      backup.parseReviewBackup(
        JSON.stringify({ ...data, notes: [...data.notes, ...data.notes] })
      ),
    /duplicate/
  );
  for (const patch of [
    { status: 'Approved' },
    { text: 'x'.repeat(5001) },
    { updatedAt: 'bad' },
    { assignee: 5 },
  ])
    assert.throws(
      () =>
        backup.parseReviewBackup(
          JSON.stringify({
            ...data,
            notes: [
              { ...data.notes[0], note: { ...data.notes[0].note, ...patch } },
            ],
          })
        ),
      /invalid note/
    );
});
test('missing finding or changed GlobalId is rejected before any note is written', async () => {
  const data = await fixture(),
    store = memory();
  await assert.rejects(
    backup.prepareReviewRestore(
      data,
      { ...result, issues: [{ ...result.issues[0], globalId: 'wrong' }] },
      bytes,
      store
    ),
    /missing/
  );
  assert.equal(store.values.size, 0);
});
test('quota failure rolls back already imported notes', () => {
  const store = memory(),
    original = store.setItem;
  let count = 0;
  store.setItem = (k, v) => {
    if (++count === 2) throw Error('QuotaExceeded');
    original(k, v);
  };
  assert.throws(
    () =>
      backup.applyReviewRestore(
        {
          conflicts: 0,
          writes: [
            { key: 'one', value: '1' },
            { key: 'two', value: '2' },
          ],
        },
        store
      ),
    /No imported notes/
  );
  assert.equal(store.values.size, 0);
});
test('empty reviews carry checks but do not manufacture saved notes', async () => {
  const data = backup.parseReviewBackup(
    await backup.createReviewBackup(result, bytes, memory())
  );
  assert.deepEqual(data.notes, []);
  assert.equal(data.configuration.rules.material, true);
});
