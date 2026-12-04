import { readReview, reviewKey, reviewStatuses } from './reviews.mjs';
import { normalizeRequirements } from './project-rules.mjs';

export const REVIEW_BACKUP_LIMIT = 10 * 1024 * 1024;
const identity = (issue) =>
  JSON.stringify([issue.id, issue.globalId || '', issue.ruleId || 'material']);
export function reviewConfiguration(result) {
  return {
    rules: Object.fromEntries(
      ['material', 'classification', 'fireRating'].map((k) => [
        k,
        !!result.rules?.[k],
      ])
    ),
    customRules: normalizeRequirements(result.customRules || []),
    projectName:
      typeof result.projectName === 'string'
        ? result.projectName.slice(0, 100)
        : '',
    deliveryPurpose:
      typeof result.deliveryPurpose === 'string'
        ? result.deliveryPurpose.slice(0, 120)
        : '',
  };
}
export async function modelFingerprint(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
function validNote(note) {
  if (
    !note ||
    !reviewStatuses.includes(note.status) ||
    typeof note.text !== 'string' ||
    note.text.length > 5000 ||
    typeof note.assignee !== 'string' ||
    note.assignee.length > 120 ||
    typeof note.updatedAt !== 'string' ||
    !Number.isFinite(Date.parse(note.updatedAt))
  )
    throw new Error('The review contains an invalid note, status or date.');
  return {
    status: note.status,
    text: note.text,
    assignee: note.assignee,
    updatedAt: note.updatedAt,
  };
}
export async function createReviewBackup(
  result,
  bytes,
  storage = localStorage
) {
  const notes = [];
  for (const issue of result.issues) {
    const note = readReview(result, issue, storage);
    if (note.updatedAt)
      notes.push({
        id: issue.id,
        globalId: issue.globalId || '',
        ruleId: issue.ruleId || 'material',
        note: validNote({ ...note, assignee: note.assignee || '' }),
      });
  }
  const backup = {
    format: 'BIMCheck-review',
    version: 1,
    savedAt: new Date().toISOString(),
    model: {
      fileName: result.fileName,
      byteLength: bytes.byteLength,
      sha256: await modelFingerprint(bytes),
    },
    configuration: reviewConfiguration(result),
    notes,
  };
  const text = JSON.stringify(backup, null, 2);
  if (new Blob([text]).size > REVIEW_BACKUP_LIMIT)
    throw new Error('The review backup exceeds 10 MiB.');
  return text;
}
export function parseReviewBackup(text) {
  if (typeof text !== 'string' || new Blob([text]).size > REVIEW_BACKUP_LIMIT)
    throw new Error('Choose a review backup up to 10 MiB.');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not valid JSON.');
  }
  if (data?.format !== 'BIMCheck-review' || data.version !== 1)
    throw new Error(
      'Unsupported review file. Choose a BIMCheck review backup (version 1).'
    );
  if (
    !/^[a-f0-9]{64}$/.test(data.model?.sha256) ||
    !Number.isSafeInteger(data.model?.byteLength) ||
    data.model.byteLength <= 0 ||
    typeof data.model.fileName !== 'string' ||
    data.model.fileName.length > 1000 ||
    !Array.isArray(data.notes) ||
    data.notes.length > 50000
  )
    throw new Error('The review file has invalid model or note information.');
  const config = data.configuration;
  if (
    !config ||
    !config.rules ||
    ['material', 'classification', 'fireRating'].some(
      (k) => typeof config.rules[k] !== 'boolean'
    ) ||
    !Array.isArray(config.customRules)
  )
    throw new Error('The review file has invalid check configuration.');
  const configuration = reviewConfiguration(config),
    seen = new Set();
  const notes = data.notes.map((entry) => {
    if (
      !Number.isSafeInteger(entry?.id) ||
      entry.id <= 0 ||
      typeof entry.globalId !== 'string' ||
      entry.globalId.length > 100 ||
      typeof entry.ruleId !== 'string' ||
      !entry.ruleId ||
      entry.ruleId.length > 100 ||
      seen.has(identity(entry))
    )
      throw new Error('Invalid or duplicate finding identity in the review.');
    seen.add(identity(entry));
    return {
      id: entry.id,
      globalId: entry.globalId,
      ruleId: entry.ruleId,
      note: validNote(entry.note),
    };
  });
  return { ...data, configuration, notes };
}
export async function prepareReviewRestore(
  backup,
  result,
  bytes,
  storage = localStorage
) {
  if (
    backup.model.byteLength !== bytes.byteLength ||
    backup.model.sha256 !== (await modelFingerprint(bytes))
  )
    throw new Error(
      'This backup belongs to a different IFC. Load the original, unchanged IFC file first.'
    );
  if (
    JSON.stringify(backup.configuration) !==
    JSON.stringify(reviewConfiguration(result))
  )
    throw new Error(
      'Project checks differ. Import the backup configuration on the homepage, reanalyse the original IFC, then restore here.'
    );
  const issues = new Map(result.issues.map((i) => [identity(i), i]));
  const writes = [];
  let conflicts = 0;
  for (const entry of backup.notes) {
    const issue = issues.get(identity(entry));
    if (!issue)
      throw new Error(
        'A saved finding is missing from this analysis. No notes were restored.'
      );
    const key = reviewKey(result, issue),
      previous = storage.getItem(key);
    if (previous !== null) {
      conflicts++;
      continue;
    }
    writes.push({ key, value: JSON.stringify(entry.note) });
  }
  return { writes, conflicts, total: backup.notes.length };
}
export function applyReviewRestore(plan, storage = localStorage) {
  const added = [];
  let skipped = plan.conflicts;
  try {
    for (const write of plan.writes) {
      // Recheck because another tab may have saved a note after the preview.
      if (storage.getItem(write.key) !== null) {
        skipped++;
        continue;
      }
      storage.setItem(write.key, write.value);
      added.push(write);
    }
  } catch (error) {
    let rollbackFailed = false;
    for (const write of added) {
      try {
        if (storage.getItem(write.key) === write.value)
          storage.removeItem(write.key);
      } catch {
        rollbackFailed = true;
      }
    }
    throw new Error(
      rollbackFailed
        ? 'Storage failed; some notes may have been restored. Check the review before retrying.'
        : 'Storage failed. No imported notes were kept.'
    );
  }
  return { restored: added.length, skipped };
}
