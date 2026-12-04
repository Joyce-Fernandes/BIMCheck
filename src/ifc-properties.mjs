// Only relationship IDs are indexed. Full property objects are read for a selection.
export async function createPropertyReader(
  api,
  model,
  IFC,
  yieldWork = () => Promise.resolve()
) {
  const read = (id) => (id ? api.GetLine(model, id) : null);
  const indexes = {};
  const specs = {
    types: [IFC.IFCRELDEFINESBYTYPE, 'RelatedObjects', 'RelatingType'],
    materials: [
      IFC.IFCRELASSOCIATESMATERIAL,
      'RelatedObjects',
      'RelatingMaterial',
    ],
    classifications: [
      IFC.IFCRELASSOCIATESCLASSIFICATION,
      'RelatedObjects',
      'RelatingClassification',
    ],
    sets: [
      IFC.IFCRELDEFINESBYPROPERTIES,
      'RelatedObjects',
      'RelatingPropertyDefinition',
    ],
    children: [IFC.IFCRELAGGREGATES, 'RelatingObject', 'RelatedObjects'],
    nested: [IFC.IFCRELNESTS, 'RelatingObject', 'RelatedObjects'],
  };
  const refs = (value) =>
    (Array.isArray(value) ? value : [value])
      .filter(Boolean)
      .map((ref) => ref.value)
      .filter(Number.isInteger);
  for (const [key, [type, from, to]] of Object.entries(specs)) {
    const index = (indexes[key] = new Map());
    const ids = api.GetLineIDsWithType(model, type);
    for (let i = 0; i < ids.size(); i++) {
      const relation = read(ids.get(i));
      for (const id of refs(relation?.[from])) {
        if (!index.has(id)) index.set(id, []);
        index.get(id).push(...refs(relation?.[to]));
      }
      if (i % 500 === 499) await yieldWork();
    }
    await yieldWork();
  }
  const entity = (line) =>
    line ? api.GetNameFromTypeCode(line.type) : 'Unknown';
  const scalar = (value) => {
    if (value === null || value === undefined) return 'Not provided';
    if (Array.isArray(value)) return value.map(scalar).join(', ');
    if (typeof value === 'object') {
      if (value.type === 5) return `Reference #${value.value}`;
      if ('value' in value) return scalar(value.value);
      return 'Unsupported value';
    }
    return typeof value === 'string' && !value.trim()
      ? 'Not provided'
      : String(value);
  };
  const unitName = (id, seen = new Set()) => {
    if (!id || seen.has(id)) return 'Unit unavailable';
    seen.add(id);
    const unit = read(id);
    if (!unit) return 'Unit unavailable';
    if (unit.Name)
      return [unit.Prefix?.value, unit.Name.value].filter(Boolean).join('');
    if (unit.Elements)
      return unit.Elements.map((ref) => {
        const part = read(ref.value);
        return `${unitName(part?.Unit?.value, new Set(seen))}^${scalar(part?.Exponent)}`;
      }).join(' · ');
    return unit.UserDefinedType?.value || entity(unit);
  };
  const units = new Map();
  const projects = api.GetLineIDsWithType(model, IFC.IFCPROJECT);
  if (projects.size()) {
    const assignment = read(read(projects.get(0))?.UnitsInContext?.value);
    for (const ref of assignment?.Units || []) {
      const unit = read(ref.value);
      if (unit?.UnitType?.value) units.set(unit.UnitType.value, ref.value);
    }
  }
  const unitFor = (line, value) => {
    if (line.Unit) return unitName(line.Unit.value);
    const type = value?.name || entity(line);
    const kind = /AREA/i.test(type)
      ? 'AREAUNIT'
      : /VOLUME/i.test(type)
        ? 'VOLUMEUNIT'
        : /LENGTH|DISTANCE/i.test(type)
          ? 'LENGTHUNIT'
          : /WEIGHT|MASS/i.test(type)
            ? 'MASSUNIT'
            : /TIME/i.test(type)
              ? 'TIMEUNIT'
              : null;
    return kind ? `${unitName(units.get(kind))} (project)` : '';
  };
  const cache = new Map();
  function get(id) {
    if (cache.has(id)) {
      const value = cache.get(id);
      cache.delete(id);
      cache.set(id, value);
      return value;
    }
    const element = read(id);
    if (!element || !api.IsIfcElement(element.type))
      throw new Error('Element properties are unavailable.');
    const output = {
      id,
      globalId: scalar(element.GlobalId),
      entity: entity(element),
      name: scalar(element.Name),
      identity: {
        globalId: propertyValue(element.GlobalId),
        name: propertyValue(element.Name),
      },
      materials: [],
      classifications: [],
      propertySets: [],
      quantities: [],
      warnings: [],
    };
    let remaining = 2000;
    const warn = (text) => {
      if (!output.warnings.includes(text)) output.warnings.push(text);
    };
    const limited = () => {
      if (--remaining >= 0) return false;
      warn(
        'This element has extensive data. Display limited to 2,000 records.'
      );
      return true;
    };
    function material(id, origin, seen = new Set(), depth = 0) {
      if (seen.has(id) || depth > 24) {
        warn('A cyclic or deeply nested material relationship was omitted.');
        return;
      }
      if (limited()) return;
      seen.add(id);
      const line = read(id);
      if (!line) return;
      output.materials.push({
        origin,
        name: line.Name?.value || entity(line),
        value:
          [
            line.Description?.value,
            line.Category?.value,
            line.LayerThickness != null
              ? `Thickness: ${scalar(line.LayerThickness)} ${unitFor(line, { name: 'IFCLENGTHMEASURE' })}`
              : '',
          ]
            .filter(Boolean)
            .join(' · ') ||
          (line.type === IFC.IFCMATERIAL ? scalar(line.Name) : `#${id}`),
      });
      for (const key of [
        'Material',
        'Materials',
        'MaterialLayers',
        'ForLayerSet',
        'MaterialProfiles',
        'ForProfileSet',
        'MaterialConstituents',
      ]) {
        for (const child of refs(line[key]))
          material(child, origin, new Set(seen), depth + 1);
      }
    }
    function classification(id, origin, seen = new Set(), depth = 0) {
      if (seen.has(id) || depth > 24) {
        warn(
          'A cyclic or deeply nested classification relationship was omitted.'
        );
        return;
      }
      if (limited()) return;
      seen.add(id);
      const line = read(id);
      if (!line) return;
      output.classifications.push({
        origin,
        name: line.Name?.value || entity(line),
        value: scalar(line.Identification ?? line.ItemReference ?? line.Source),
      });
      if (line.ReferencedSource)
        classification(line.ReferencedSource.value, origin, seen, depth + 1);
    }
    function property(id, rows, path = '', seen = new Set(), depth = 0) {
      if (seen.has(id) || depth > 24) {
        warn('A cyclic or deeply nested property relationship was omitted.');
        return;
      }
      if (limited()) return;
      seen.add(id);
      const line = read(id);
      if (!line) return;
      const name = path + (line.Name?.value || entity(line));
      const children = line.HasProperties || line.HasQuantities;
      if (children) {
        for (const ref of children)
          property(ref.value, rows, name + ' / ', new Set(seen), depth + 1);
        return;
      }
      const keys = [
        'NominalValue',
        'EnumerationValues',
        'ListValues',
        'LowerBoundValue',
        'UpperBoundValue',
        'SetPointValue',
        'DefiningValues',
        'DefinedValues',
        'PropertyReference',
        'LengthValue',
        'AreaValue',
        'VolumeValue',
        'CountValue',
        'WeightValue',
        'TimeValue',
      ];
      const found = keys.filter((key) => key in line);
      const values = found.map(
        (key) => `${found.length > 1 ? key + ': ' : ''}${scalar(line[key])}`
      );
      const value = found.length
        ? values.join(' · ')
        : `Unsupported ${entity(line)}`;
      const unit = unitFor(line, line.NominalValue);
      rows.push({
        name,
        value: value + (unit ? ` · ${unit}` : ''),
        data: Object.fromEntries(
          found.map((key) => [key, propertyValue(line[key])])
        ),
        unit: unit || null,
        entity: entity(line),
        supported: found.length > 0,
      });
    }
    function set(id, origin) {
      if (limited()) return;
      const line = read(id);
      if (!line) return;
      const rows = [];
      for (const ref of line.HasProperties || line.Quantities || [])
        property(ref.value, rows);
      const target = line.Quantities ? output.quantities : output.propertySets;
      target.push({ origin, name: line.Name?.value || entity(line), rows });
    }
    const sources = [
      { id, origin: 'Element' },
      ...(indexes.types.get(id) || []).map((typeId) => ({
        id: typeId,
        origin: `Type · ${read(typeId)?.Name?.value || '#' + typeId}`,
      })),
    ];
    for (const source of sources) {
      for (const ref of indexes.materials.get(source.id) || [])
        material(ref, source.origin);
      for (const ref of indexes.classifications.get(source.id) || [])
        classification(ref, source.origin);
      const sets = new Set([
        ...(indexes.sets.get(source.id) || []),
        ...refs(read(source.id)?.HasPropertySets),
      ]);
      for (const ref of sets) set(ref, source.origin);
    }
    cache.set(id, output);
    if (cache.size > 20) cache.delete(cache.keys().next().value);
    return output;
  }
  function geometryIds(id) {
    const included = new Set(),
      pending = [id];
    while (pending.length) {
      const next = pending.pop();
      if (included.has(next)) continue;
      included.add(next);
      pending.push(
        ...(indexes.children.get(next) || []),
        ...(indexes.nested.get(next) || [])
      );
    }
    return included;
  }
  return {
    get,
    geometryIds,
    clear() {
      cache.clear();
      for (const index of Object.values(indexes)) index.clear();
    },
  };
}

// Preserve IFC primitive values without following references or expanding geometry.
export function propertyValue(value) {
  if (value == null) return null;
  if (Array.isArray(value)) return value.map(propertyValue);
  if (typeof value !== 'object') return value;
  if (value.type === 5) return { reference: value.value };
  if ('value' in value) return propertyValue(value.value);
  return { unsupported: true };
}
