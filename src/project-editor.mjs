import { coordinationChecklist, deliveryPurpose } from './delivery-review.mjs';
import { categories, normalizeRequirements } from './project-rules.mjs';
import { parseReviewBackup, REVIEW_BACKUP_LIMIT } from './review-backup.mjs';
export function createProjectEditor(root, disabled = false) {
  const key = 'bimcheck_projects_v1';
  let profiles = [],
    rules = [],
    purpose = '';
  const el = (tag, text) => {
    const item = document.createElement(tag);
    if (text) item.textContent = text;
    return item;
  };
  const select = el('select');
  select.id = 'project-profile';
  select.setAttribute('aria-label', 'Saved project');
  const name = el('input');
  name.id = 'project-name';
  name.placeholder = 'Project name';
  name.maxLength = 100;
  name.setAttribute('aria-label', 'Project name');
  const feedback = el('p');
  feedback.setAttribute('role', 'status');
  const list = el('div');
  list.id = 'requirements-list';
  const add = el('button', 'Add requirement');
  add.type = 'button';
  add.className = 'btn btn-outline';
  add.id = 'add-requirement';
  const save = el('button', 'Save project');
  save.type = 'button';
  save.className = 'btn btn-outline';
  save.id = 'save-project';
  const fresh = el('button', 'New project');
  fresh.type = 'button';
  fresh.className = 'btn btn-outline';
  const restore = el('details');
  restore.append(el('summary', 'Load project checks from a review backup'));
  const backupInput = el('input');
  backupInput.type = 'file';
  backupInput.accept = '.json,application/json';
  backupInput.id = 'review-config-file';
  backupInput.setAttribute('aria-label', 'Review backup configuration');
  const backupStatus = el('p');
  backupStatus.setAttribute('role', 'status');
  const applyBackup = el('button', 'Use backup checks');
  applyBackup.type = 'button';
  applyBackup.className = 'btn btn-outline';
  applyBackup.hidden = true;
  applyBackup.id = 'apply-backup-checks';
  restore.append(
    el(
      'p',
      'Load checks before analysing the original IFC. This replaces the current unsaved check form, not your saved projects. Restore notes in the IFC inspector afterwards.'
    ),
    backupInput,
    backupStatus,
    applyBackup
  );
  root.append(restore);
  let pendingConfig,
    configVersion = 0;
  backupInput.onchange = async () => {
    const version = ++configVersion;
    pendingConfig = null;
    applyBackup.hidden = true;
    const file = backupInput.files[0];
    if (!file) return;
    try {
      if (file.size > REVIEW_BACKUP_LIMIT)
        throw new Error('Choose a review backup up to 10 MiB.');
      const backup = parseReviewBackup(await file.text());
      if (version !== configVersion) return;
      pendingConfig = backup.configuration;
      backupStatus.textContent = `Checks for ${backup.model.fileName}: ${pendingConfig.customRules.length} project requirements. Select Use backup checks, then analyse the original IFC.`;
      applyBackup.hidden = false;
    } catch (error) {
      if (version === configVersion) backupStatus.textContent = error.message;
    }
  };
  applyBackup.onclick = () => {
    if (!pendingConfig || disabled) return;
    select.value = '';
    name.value = pendingConfig.projectName;
    rules = pendingConfig.customRules;
    purpose = pendingConfig.deliveryPurpose;
    for (const [key, checked] of Object.entries(pendingConfig.rules)) {
      const input = document.getElementById('rule-' + key);
      if (input) input.checked = checked;
    }
    deliveryStatus.textContent = purpose || 'Custom project requirements.';
    render();
    applyBackup.hidden = true;
    pendingConfig = null;
    backupStatus.textContent =
      'Backup checks applied to this form. Analyse the original IFC, then restore the review in the inspector.';
  };
  const renderProfiles = () => {
    select.replaceChildren(new Option('Unsaved project', ''));
    for (const p of profiles) select.add(new Option(p.name, p.id));
  };
  function field(row, label, tag = 'input') {
    const wrap = el('label', label);
    const input = el(tag);
    input.setAttribute('aria-label', label);
    wrap.append(input);
    row.append(wrap);
    return input;
  }
  function render() {
    list.replaceChildren();
    for (const rule of rules) {
      const row = el('div');
      row.className = 'requirement-row';
      const entity = field(row, 'IFC category', 'select');
      for (const code of categories) entity.add(new Option(code, code));
      entity.value = rule.entity;
      entity.onchange = () => (rule.entity = entity.value);
      for (const [key, label] of [
        ['pset', 'Property set'],
        ['property', 'Property'],
      ]) {
        const input = field(row, label);
        input.value = rule[key];
        input.maxLength = 120;
        input.oninput = () => (rule[key] = input.value);
      }
      const allowed = field(row, 'Allowed values (separate with |)');
      allowed.value = rule.allowed.join(' | ');
      allowed.oninput = () =>
        (rule.allowed = allowed.value
          .split('|')
          .map((v) => v.trim())
          .filter(Boolean));
      const required = field(row, 'Required');
      required.type = 'checkbox';
      required.checked = rule.required;
      required.onchange = () => (rule.required = required.checked);
      for (const [key, label] of [
        ['source', 'Requirement source / reference'],
        ['rationale', 'Why is this required?'],
      ]) {
        const input = field(row, label);
        input.value = rule[key] || '';
        input.maxLength = 500;
        input.oninput = () => (rule[key] = input.value);
      }
      const priority = field(row, 'Review priority', 'select');
      for (const value of ['High', 'Normal', 'Low'])
        priority.add(new Option(value, value));
      priority.value = rule.priority || 'Normal';
      priority.onchange = () => (rule.priority = priority.value);
      const remove = el('button', 'Remove');
      remove.type = 'button';
      remove.className = 'btn btn-outline';
      remove.onclick = () => {
        rules = rules.filter((r) => r !== rule);
        render();
      };
      row.append(remove);
      list.append(row);
    }
  }
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '[]');
    if (Array.isArray(saved))
      profiles = saved
        .filter(
          (p) => p?.id && typeof p.name === 'string' && Array.isArray(p.rules)
        )
        .slice(0, 20);
  } catch {
    feedback.textContent = 'Saved projects could not be read.';
  }
  renderProfiles();
  select.onchange = () => {
    const p = profiles.find((p) => p.id === select.value);
    name.value = p?.name || '';
    rules = normalizeRequirements(p?.rules || []);
    purpose = p?.purpose || '';
    if (p?.checks)
      for (const [key, value] of Object.entries(p.checks)) {
        const input = document.getElementById('rule-' + key);
        if (input && typeof value === 'boolean') input.checked = value;
      }
    deliveryStatus.textContent = purpose
      ? 'Active purpose: ' + purpose
      : 'Custom project requirements.';
    render();
    feedback.textContent =
      'Project loaded. Run an analysis to apply its requirements.';
  };
  add.onclick = () => {
    if (rules.length >= 50) {
      feedback.textContent = 'Maximum 50 requirements.';
      return;
    }
    rules.push({
      id: crypto.randomUUID(),
      entity: 'IFCWALL',
      pset: 'Pset_WallCommon',
      property: 'FireRating',
      required: true,
      allowed: [],
    });
    render();
  };
  fresh.onclick = () => {
    select.value = '';
    name.value = '';
    rules = [];
    purpose = '';
    deliveryStatus.textContent = 'Choose requirements to prepare a delivery.';
    render();
    feedback.textContent = 'New project configuration.';
  };
  save.onclick = () => {
    try {
      if (!name.value.trim()) throw new Error('Enter a project name.');
      const id = select.value || crypto.randomUUID();
      const p = {
        id,
        name: name.value.trim(),
        rules: normalizeRequirements(rules),
        purpose,
        checks: Object.fromEntries(
          ['material', 'classification', 'fireRating'].map((key) => [
            key,
            !!document.getElementById('rule-' + key)?.checked,
          ])
        ),
      };
      const next = [p, ...profiles.filter((p) => p.id !== id)].slice(0, 20);
      localStorage.setItem(key, JSON.stringify(next));
      profiles = next;
      renderProfiles();
      select.value = id;
      feedback.textContent = 'Project saved on this device.';
    } catch (error) {
      feedback.textContent = error.message;
    }
  };

  const preparation = el('section');
  preparation.className = 'delivery-setup';
  preparation.id = 'delivery-setup';
  preparation.append(
    el('p', '01 / DEFINE THE DELIVERY'),
    el('h3', 'Prepare an architecture delivery'),
    el('p', 'Purpose: ' + deliveryPurpose),
    el(
      'p',
      'This starter checklist is a suggested starting point, not a standard or a verified project specification. Select only requirements relevant to your delivery, then adapt their source, values and priority. Existing wall checks remain selected separately.'
    )
  );
  const choices = [];
  for (const candidate of coordinationChecklist) {
    const label = el('label');
    label.className = 'delivery-choice';
    const checkbox = el('input');
    checkbox.type = 'checkbox';
    checkbox.value = candidate.id;
    checkbox.dataset.deliveryCandidate = candidate.id;
    const description = el(
      'span',
      candidate.entity + ' · ' + candidate.pset + '.' + candidate.property
    );
    description.append(el('small', candidate.rationale));
    label.append(checkbox, description);
    preparation.append(label);
    choices.push(checkbox);
  }
  const deliveryStatus = el('p', 'Choose requirements to prepare a delivery.');
  deliveryStatus.id = 'delivery-status';
  deliveryStatus.setAttribute('role', 'status');
  const apply = el('button', 'Use selected requirements');
  apply.id = 'apply-delivery';
  apply.type = 'button';
  apply.className = 'btn btn-primary';
  apply.onclick = () => {
    const selected = choices.filter((c) => c.checked).map((c) => c.value);
    if (!selected.length) {
      deliveryStatus.textContent = 'Select at least one requirement.';
      return;
    }
    const additions = coordinationChecklist.filter(
      (r) =>
        selected.includes(r.id) &&
        !rules.some((existing) => existing.id === r.id)
    );
    if (rules.length + additions.length > 50) {
      deliveryStatus.textContent =
        'Maximum 50 requirements. Remove a requirement before adding this checklist.';
      return;
    }
    rules.push(...structuredClone(additions));
    purpose = deliveryPurpose;
    render();
    deliveryStatus.textContent =
      'Architecture coordination selected. Review the requirements below, save your project if needed, then select an IFC file. No model has been analysed yet.';
  };
  preparation.append(apply, deliveryStatus);
  root.append(
    preparation,
    el('p', '02 / ADAPT REQUIREMENTS → 03 / SELECT YOUR IFC')
  );

  root.append(
    el('h3', 'Project requirements'),
    el(
      'p',
      'Check single-value properties by IFC category. Names and allowed values are case-sensitive. Blank allowed values means presence only. Element properties take precedence over type properties. These are project information checks, not regulatory certification.'
    ),
    select,
    name,
    list,
    add,
    save,
    fresh,
    feedback
  );
  if (disabled) {
    root.hidden = true;
    return () => ({ customRules: [], projectName: '' });
  }
  return () => ({
    customRules: normalizeRequirements(rules),
    projectName: name.value.trim(),
    deliveryPurpose: purpose,
  });
}
