import { requirementExpectation } from './delivery-review.mjs';
export const categories = [
  'IFCWALL',
  'IFCDOOR',
  'IFCWINDOW',
  'IFCSLAB',
  'IFCBEAM',
  'IFCCOLUMN',
  'IFCSTAIR',
  'IFCCOVERING',
  'IFCROOF',
  'IFCBUILDINGELEMENTPROXY',
];
export function normalizeRequirements(input = []) {
  if (!Array.isArray(input) || input.length > 50)
    throw new Error('Use up to 50 project requirements.');
  const ids = new Set();
  return input
    .map((rule) => {
      const text = (value, max) =>
        typeof value === 'string' ? value.trim().slice(0, max) : '';
      const normalized = {
        id: text(rule.id, 80),
        entity: text(rule.entity, 60),
        pset: text(rule.pset, 120),
        property: text(rule.property, 120),
        required: rule.required !== false,
        source: text(rule.source, 500),
        rationale: text(rule.rationale, 500),
        priority: ['High', 'Normal', 'Low'].includes(rule.priority)
          ? rule.priority
          : 'Normal',
        allowed: Array.isArray(rule.allowed)
          ? [...new Set(rule.allowed.map((value) => text(value, 120)))]
              .filter(Boolean)
              .sort()
          : [],
      };
      if (
        !normalized.id ||
        ids.has(normalized.id) ||
        !categories.includes(normalized.entity) ||
        !normalized.pset ||
        !normalized.property ||
        normalized.allowed.length > 50
      )
        throw new Error(
          'Each requirement needs a unique ID, category, property set and property name (up to 50 allowed values).'
        );
      if (!normalized.required && !normalized.allowed.length)
        throw new Error(
          'An optional property needs at least one allowed value.'
        );
      ids.add(normalized.id);
      return normalized;
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}
export function checkProperty(value, rule) {
  if (value.unsupported)
    return 'Property format is unsupported or ambiguous. Use one single-value property per name.';
  if (
    !value.found ||
    value.value === null ||
    value.value === undefined ||
    (typeof value.value === 'string' && !value.value.trim())
  )
    return rule.required ? 'Required property is missing or empty.' : null;
  if (rule.allowed.length && !rule.allowed.includes(String(value.value).trim()))
    return 'Value is not in the allowed list: ' + rule.allowed.join(', ') + '.';
  return null;
}

export function evaluateRequirements(
  api,
  model,
  IFC,
  requirements,
  propertySets,
  types,
  ids
) {
  const issues = [],
    checked = new Map(),
    summary = [];
  function valueFrom(sets, rule) {
    const matches = [];
    for (const id of sets) {
      const set = api.GetLine(model, id);
      if (set?.Name?.value !== rule.pset) continue;
      for (const ref of set.HasProperties || []) {
        const property = api.GetLine(model, ref.value);
        if (property?.Name?.value !== rule.property) continue;
        matches.push({
          found: true,
          value: property.NominalValue?.value,
          unsupported: property.type !== IFC.IFCPROPERTYSINGLEVALUE,
        });
      }
    }
    if (matches.length > 1)
      return {
        found: true,
        value: 'Ambiguous duplicate properties',
        unsupported: true,
      };
    return matches[0] || { found: false };
  }
  for (const rule of requirements) {
    const ruleId = 'project:' + rule.id,
      label = `${rule.entity} · ${rule.pset}.${rule.property}`;
    const vector = api.GetLineIDsWithType(model, IFC[rule.entity], true);
    const target = new Set(
      Array.from({ length: vector.size() }, (_, i) => vector.get(i))
    );
    if (rule.entity === 'IFCWALL')
      for (const type of [IFC.IFCWALLSTANDARDCASE, IFC.IFCWALLELEMENTEDCASE])
        if (type) for (const id of ids(type)) target.add(id);
    let failed = 0;
    for (const id of target) {
      const element = api.GetLine(model, id);
      if (!checked.has(id))
        checked.set(id, {
          id,
          globalId: element.GlobalId?.value || '',
          element: element.Name?.value || 'Unnamed element',
          checkedRules: [],
        });
      checked.get(id).checkedRules.push(ruleId);
      let value = valueFrom(propertySets.get(id) || [], rule);
      let origin = value.found ? 'Element' : 'Not found';
      if (!value.found && types.get(id)) {
        value = valueFrom(
          (api.GetLine(model, types.get(id))?.HasPropertySets || []).map(
            (ref) => ref.value
          ),
          rule
        );
        if (value.found) origin = 'Type';
      }
      const problem = checkProperty(value, rule);
      if (problem) {
        failed++;
        issues.push({
          ...checked.get(id),
          ruleId,
          ruleLabel: label,
          category: ruleId,
          severity: 'warning',
          priority: rule.priority,
          evidence: {
            expected: requirementExpectation(rule),
            actual: value.unsupported
              ? 'Unsupported or ambiguous'
              : value.value === null ||
                  value.value === undefined ||
                  String(value.value).trim() === ''
                ? 'Not provided'
                : String(value.value),
            origin,
          },
          description: problem,
          recommendation: `Review ${rule.pset}.${rule.property} in the authoring model and re-export the IFC.`,
        });
      }
    }
    summary.push({
      id: ruleId,
      label,
      checked: target.size,
      failed,
      priority: rule.priority,
      source: rule.source,
      rationale: rule.rationale,
    });
  }
  return { issues, checked, summary };
}
