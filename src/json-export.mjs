// Bounded, incremental serialization: no array of fully expanded IFC elements.
export async function exportElementJSON({
  records,
  reader,
  validation,
  metadata,
  signal,
  onProgress = () => {},
  yieldWork = () => new Promise((r) => setTimeout(r, 0)),
  maxBytes = 128 * 1024 * 1024,
}) {
  const parts = [];
  let bytes = 0,
    incomplete = 0;
  const append = (text) => {
    const part = new Blob([text]);
    bytes += part.size;
    if (bytes > maxBytes)
      throw new Error(
        'JSON export exceeds 128 MiB. Narrow the model filters and try again.'
      );
    parts.push(part);
  };
  const check = () => {
    if (signal?.aborted)
      throw new DOMException('Export cancelled.', 'AbortError');
  };
  append(
    JSON.stringify({
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      ...metadata,
      scopeNote:
        'Extracted IFC review data; geometry is excluded. Not a lossless IFC conversion.',
      elementCount: records.length,
    }).slice(0, -1) + ',"elements":['
  );
  for (let i = 0; i < records.length; i++) {
    check();
    const record = records[i];
    let element;
    try {
      const properties = reader.get(record.id);
      const warnings = [...properties.warnings];
      if (
        [...properties.propertySets, ...properties.quantities].some((s) =>
          s.rows.some((r) => !r.supported)
        )
      )
        warnings.push('Some property value types are unsupported.');
      element = {
        ...properties,
        globalId: properties.identity?.globalId ?? null,
        name: properties.identity?.name ?? null,
        validation: validation(record.id),
        warnings,
        complete: warnings.length === 0,
      };
    } catch (error) {
      element = { ...record, complete: false, error: error.message };
    }
    if (!element.complete) incomplete++;
    append((i ? ',' : '') + JSON.stringify(element));
    onProgress(i + 1, records.length);
    // Let cancellation and interaction run even for large selections.
    if (i % 10 === 9) await yieldWork();
  }
  await yieldWork();
  check();
  append('],"incompleteElements":' + incomplete + '}');
  return { blob: new Blob(parts, { type: 'application/json' }), incomplete };
}
