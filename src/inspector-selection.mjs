// Validation status belongs to an exact element, never to its geometric children.
export function createValidationIndex(result) {
  const checked = new Map(
    (result.elements || []).map((element) => [element.id, element])
  );
  const issues = new Map();
  for (const issue of result.issues || []) {
    if (!issues.has(issue.id)) issues.set(issue.id, []);
    issues.get(issue.id).push(issue);
  }
  return (id) => {
    const findings = issues.get(id) || [];
    return {
      status: findings.length
        ? 'Failed'
        : checked.has(id) && result.ruleSummary?.length
          ? 'Passed'
          : 'Unchecked',
      findings,
      checks: checked.has(id)
        ? (result.ruleSummary || [])
            .filter(
              (rule) =>
                !checked.get(id).checkedRules ||
                checked.get(id).checkedRules.includes(rule.id)
            )
            .map((rule) => ({
              ...rule,
              status: findings.some(
                (issue) => (issue.ruleId || 'material') === rule.id
              )
                ? 'Failed'
                : 'Passed',
            }))
        : [],
    };
  };
}

export function isSelectionClick(start, end) {
  return (
    !!start &&
    start.button === 0 &&
    end.button === 0 &&
    start.pointerId === end.pointerId &&
    Math.hypot(end.clientX - start.clientX, end.clientY - start.clientY) <= 5
  );
}

export function resolveSelection(api, model, result, id, rule) {
  if (!Number.isSafeInteger(id) || id <= 0)
    throw new Error('Invalid element identifier.');
  const line = api.GetLine(model, id);
  if (!line || !api.IsIfcElement(line.type))
    throw new Error('Select an IFC element.');
  const identities = [
    ...(result.elements || []).filter((item) => item.id === id),
    ...result.issues.filter((item) => item.id === id),
  ];
  if (
    identities.some(
      (item) => item.globalId && item.globalId !== line.GlobalId?.value
    )
  ) {
    throw new Error(
      'The element does not match this analysis. Analyse the IFC again.'
    );
  }
  const findings = result.issues.filter((item) => item.id === id);
  const issue = rule
    ? findings.find((item) => (item.ruleId || 'material') === rule)
    : findings[0];
  if (rule && !issue)
    throw new Error('This finding does not belong to the selected element.');
  return { id, line, issue };
}
