const test = require('node:test'),
  assert = require('node:assert/strict');
const result = {
  analysisId: 'groups',
  issues: [
    {
      id: 2,
      globalId: 'a',
      ruleId: 'material',
      entity: 'IFCWALL',
      storeys: [{ id: 10, name: 'Level 1' }],
    },
    {
      id: 2,
      globalId: 'a',
      ruleId: 'fireRating',
      entity: 'IFCWALL',
      storeys: [{ id: 10, name: 'Level 1' }],
    },
    {
      id: 3,
      globalId: 'b',
      ruleId: 'material',
      entity: 'IFCDOOR',
      storeys: [],
    },
    { id: 4, globalId: 'c' },
  ],
};
function memory() {
  const m = new Map();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => m.set(k, v),
    removeItem: (k) => m.delete(k),
  };
}
test('grouping distinguishes rules, categories, missing storeys and older results', async () => {
  const { findingGroups } = await import('../src/finding-groups.mjs');
  const s = memory();
  assert.equal(findingGroups(result, 'rule', s).length, 2);
  assert.equal(findingGroups(result, 'entity', s).length, 3);
  const groups = findingGroups(result, 'storey', s);
  assert.equal(groups.length, 3);
  assert.equal(groups.find((g) => g.key === '10').issues.length, 2);
  assert.equal(findingGroups(result, 'assignee', s)[0].label, 'Unassigned');
});
test('bulk updates preserve comments, distinguish rules and leave validation unchanged', async () => {
  const { updateFindingReviews } = await import('../src/finding-groups.mjs'),
    { saveReview, readReview } = await import('../src/reviews.mjs');
  const s = memory(),
    before = JSON.stringify(result);
  saveReview(
    result,
    result.issues[0],
    { status: 'Open', text: 'Keep this comment', assignee: 'A' },
    s
  );
  updateFindingReviews(
    result,
    result.issues.slice(0, 2),
    { status: 'In review', assignee: 'Architect' },
    s
  );
  assert.equal(
    readReview(result, result.issues[0], s).text,
    'Keep this comment'
  );
  assert.equal(readReview(result, result.issues[1], s).assignee, 'Architect');
  assert.equal(readReview(result, result.issues[2], s).status, 'Open');
  assert.equal(JSON.stringify(result), before);
});
test('partial storage failures roll back every affected review', async () => {
  const { updateFindingReviews } = await import('../src/finding-groups.mjs'),
    { readReview } = await import('../src/reviews.mjs');
  const s = memory(),
    set = s.setItem;
  let calls = 0;
  s.setItem = (k, v) => {
    if (++calls === 2) throw new Error('Quota');
    set(k, v);
  };
  assert.throws(
    () =>
      updateFindingReviews(
        result,
        result.issues.slice(0, 2),
        { status: 'Resolved' },
        s
      ),
    /No changes saved/
  );
  assert.equal(readReview(result, result.issues[0], s).status, 'Open');
  assert.equal(readReview(result, result.issues[1], s).status, 'Open');
});
