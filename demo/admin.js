const storageKey = 'campus-bike-repair.manuals';
const form = document.querySelector('#manual-form');
const preview = document.querySelector('#manual-preview');
const previewFields = [...preview.querySelectorAll('[data-preview]')];
const savedList = document.querySelector('#saved-list');
const status = document.querySelector('#save-status');
const placeholders = {
  title: 'Your repair title',
  summary: 'Your description will appear here.',
  supplies: 'Add tools and parts to get started.',
  steps: 'Add your first instruction.',
  checks: 'Add a final check.',
};

function readManuals() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(saved) ? saved.filter(manual => manual && typeof manual.title === 'string') : [];
  } catch {
    return [];
  }
}

function currentManual() {
  return Object.fromEntries(
    [...new FormData(form)].map(([name, value]) => [name, value.trim()])
  );
}

function renderPreview(manual) {
  for (const field of previewFields) {
    const name = field.dataset.preview;
    const content = manual[name] || placeholders[name] || '';
    if (field.matches('ol, ul')) {
      const items = content.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
        const item = document.createElement('li');
        item.textContent = line;
        return item;
      });
      field.replaceChildren(...items);
    } else {
      field.textContent = content;
    }
  }
  preview.querySelector('[data-preview="fit"]').hidden = !manual.fit;
  document.querySelector('#preview-help').hidden = !manual.help;
}

function renderSavedManuals(manuals) {
  document.querySelector('#empty-manuals').hidden = manuals.length > 0;
  savedList.replaceChildren(...manuals.map(manual => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = manual.title;
    button.addEventListener('click', () => {
      renderPreview(manual);
      preview.focus();
    });
    item.append(button);
    return item;
  }));
}

let unsavedToBrowser = [];
renderSavedManuals(readManuals());

form.addEventListener('input', event => {
  event.target.setCustomValidity('');
  status.textContent = '';
  renderPreview(currentManual());
});

form.addEventListener('submit', event => {
  event.preventDefault();
  const manual = currentManual();
  const missingField = [...form.querySelectorAll('[required]')].find(field => !manual[field.name]);
  if (missingField) {
    missingField.setCustomValidity('Please enter text in this field.');
    missingField.reportValidity();
    return;
  }

  const manuals = [manual, ...unsavedToBrowser, ...readManuals()];
  try {
    localStorage.setItem(storageKey, JSON.stringify(manuals));
    unsavedToBrowser = [];
    status.textContent = 'Manual saved in this browser.';
  } catch {
    unsavedToBrowser.unshift(manual);
    status.textContent = 'Manual saved for this visit. Browser storage is unavailable.';
  }
  renderSavedManuals(manuals);
  renderPreview(manual);
  form.reset();
});
