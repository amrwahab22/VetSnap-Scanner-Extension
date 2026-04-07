/**
 * VetSnap Scanner - Popup UI
 * Profile management, test scanning, and status display.
 */

const STORAGE_KEY = 'vetsnap_drug_profiles';
const CONFIG_KEY = 'vetsnap_scanner_config';

const elements = {};
let editingProfile = null;

document.addEventListener('DOMContentLoaded', () => {
  // Cache DOM elements
  elements.statusBadge = document.getElementById('status-badge');
  elements.profilesList = document.getElementById('profiles-list');
  elements.addProfileBtn = document.getElementById('add-profile-btn');
  elements.profilesSection = document.getElementById('profiles-section');
  elements.profileEditor = document.getElementById('profile-editor');
  elements.editorTitle = document.getElementById('editor-title');
  elements.profileForm = document.getElementById('profile-form');
  elements.cancelEditBtn = document.getElementById('cancel-edit-btn');
  elements.deleteProfileBtn = document.getElementById('delete-profile-btn');
  elements.formError = document.getElementById('form-error');
  elements.testInput = document.getElementById('test-input');
  elements.testScanBtn = document.getElementById('test-scan-btn');
  elements.testOutput = document.getElementById('test-output');

  // Import/Export
  elements.exportBtn = document.getElementById('export-profiles-btn');
  elements.importBtn = document.getElementById('import-profiles-btn');
  elements.importContainer = document.getElementById('import-container');
  elements.importArea = document.getElementById('import-area');
  elements.importConfirmBtn = document.getElementById('import-confirm-btn');
  elements.importCancelBtn = document.getElementById('import-cancel-btn');
  elements.importStatus = document.getElementById('import-status');

  // Scanner settings
  elements.settingGapMs = document.getElementById('setting-gap-ms');
  elements.settingMinLength = document.getElementById('setting-min-length');

  // Inputs
  elements.profileName = document.getElementById('profile-name');
  elements.profileDetector = document.getElementById('profile-detector');
  elements.mapLot = document.getElementById('map-lot');
  elements.mapExpiration = document.getElementById('map-expiration');
  elements.mapSerial = document.getElementById('map-serial');
  elements.mapGtin = document.getElementById('map-gtin');

  // Event listeners
  elements.addProfileBtn.addEventListener('click', showNewProfileEditor);
  elements.cancelEditBtn.addEventListener('click', hideEditor);
  elements.deleteProfileBtn.addEventListener('click', deleteCurrentProfile);
  elements.profileForm.addEventListener('submit', saveProfile);
  elements.testScanBtn.addEventListener('click', testScan);

  // Import/Export listeners
  elements.exportBtn.addEventListener('click', exportProfiles);
  elements.importBtn.addEventListener('click', showImportArea);
  elements.importConfirmBtn.addEventListener('click', importProfiles);
  elements.importCancelBtn.addEventListener('click', hideImportArea);

  // Scanner settings listeners — save on change
  elements.settingGapMs.addEventListener('change', saveScannerSettings);
  elements.settingMinLength.addEventListener('change', saveScannerSettings);

  // Check tab status
  checkTabStatus();

  // Load profiles and settings
  loadProfiles();
  loadScannerSettings();
});

function checkTabStatus() {
  chrome.runtime.sendMessage({ type: 'GET_TAB_STATUS' }, (response) => {
    if (response?.isVetSnap) {
      elements.statusBadge.textContent = 'Active';
      elements.statusBadge.className = 'badge badge-active';
    } else {
      elements.statusBadge.textContent = 'Inactive';
      elements.statusBadge.className = 'badge badge-inactive';
    }
  });
}

async function loadProfiles() {
  chrome.storage.sync.get(STORAGE_KEY, (data) => {
    const profiles = data[STORAGE_KEY] || {};
    elements.profilesList.innerHTML = '';

    const names = Object.keys(profiles);
    if (names.length === 0) {
      elements.profilesList.innerHTML = '<p style="color:#9ca3af;font-size:12px;">No profiles configured yet.</p>';
      return;
    }

    names.forEach((name) => {
      const profile = profiles[name];
      const fieldCount = Object.values(profile.fieldMap || {}).filter(Boolean).length;

      const card = document.createElement('div');
      card.className = 'profile-card';
      card.innerHTML = `
        <div>
          <div class="name">${escapeHtml(profile.name)}</div>
          <div class="fields">${fieldCount} field mapping(s)</div>
        </div>
        <span style="color:#9ca3af;">&#9654;</span>
      `;
      card.addEventListener('click', () => editProfile(profile));
      elements.profilesList.appendChild(card);
    });
  });
}

function showNewProfileEditor() {
  editingProfile = null;
  elements.editorTitle.textContent = 'New Profile';
  elements.deleteProfileBtn.classList.add('hidden');
  clearForm();
  hideFormError();
  elements.profilesSection.classList.add('hidden');
  elements.profileEditor.classList.remove('hidden');
  elements.profileEditor.classList.add('section-enter');
}

function editProfile(profile) {
  editingProfile = profile.name;
  elements.editorTitle.textContent = `Edit: ${profile.name}`;
  elements.deleteProfileBtn.classList.remove('hidden');

  elements.profileName.value = profile.name;
  elements.profileDetector.value = profile.drugDetector || '';
  elements.mapLot.value = profile.fieldMap?.lot || '';
  elements.mapExpiration.value = profile.fieldMap?.expirationDate || '';
  elements.mapSerial.value = profile.fieldMap?.serial || '';
  elements.mapGtin.value = profile.fieldMap?.gtin || '';

  elements.profilesSection.classList.add('hidden');
  elements.profileEditor.classList.remove('hidden');
  elements.profileEditor.classList.add('section-enter');
}

function hideEditor() {
  elements.profileEditor.classList.add('hidden');
  elements.profilesSection.classList.remove('hidden');
  elements.profilesSection.classList.add('section-enter');
  clearForm();
  hideFormError();
  editingProfile = null;
}

function clearForm() {
  elements.profileName.value = '';
  elements.profileDetector.value = '';
  elements.mapLot.value = '';
  elements.mapExpiration.value = '';
  elements.mapSerial.value = '';
  elements.mapGtin.value = '';
}

function saveProfile(e) {
  e.preventDefault();
  hideFormError();

  const name = elements.profileName.value.trim();
  if (!name) {
    showFormError('Drug name is required.');
    return;
  }

  const profile = {
    name,
    drugDetector: elements.profileDetector.value.trim(),
    fieldMap: {
      lot: elements.mapLot.value.trim(),
      expirationDate: elements.mapExpiration.value.trim(),
      serial: elements.mapSerial.value.trim(),
      gtin: elements.mapGtin.value.trim(),
    },
  };

  // Validate at least one field mapping is filled
  const hasMapping = Object.values(profile.fieldMap).some((v) => v.length > 0);
  if (!hasMapping) {
    showFormError('At least one field mapping selector must be filled.');
    return;
  }

  chrome.storage.sync.get(STORAGE_KEY, (data) => {
    const profiles = data[STORAGE_KEY] || {};

    // If renaming, remove old key
    if (editingProfile && editingProfile !== name) {
      delete profiles[editingProfile];
    }

    profiles[name] = profile;

    chrome.storage.sync.set({ [STORAGE_KEY]: profiles }, () => {
      hideEditor();
      loadProfiles();
    });
  });
}

/**
 * Show a validation error message on the profile form.
 * @param {string} msg
 */
function showFormError(msg) {
  elements.formError.textContent = msg;
  elements.formError.classList.remove('hidden');
}

/** Hide the form validation error. */
function hideFormError() {
  elements.formError.textContent = '';
  elements.formError.classList.add('hidden');
}

function deleteCurrentProfile() {
  if (!editingProfile) return;
  if (!confirm(`Delete profile "${editingProfile}"?`)) return;

  chrome.storage.sync.get(STORAGE_KEY, (data) => {
    const profiles = data[STORAGE_KEY] || {};
    delete profiles[editingProfile];

    chrome.storage.sync.set({ [STORAGE_KEY]: profiles }, () => {
      hideEditor();
      loadProfiles();
    });
  });
}

/** Human-readable labels for each parsed field. */
const FIELD_LABELS = {
  gtin: 'GTIN / NDC',
  lot: 'Lot / Batch',
  expirationDate: 'Expiration Date',
  productionDate: 'Production Date',
  serial: 'Serial Number',
  sscc: 'SSCC',
  count: 'Count / Quantity',
};

function testScan() {
  const raw = elements.testInput.value;
  if (!raw) return;

  const parsed = GS1Parser.parse(raw);
  const outputEl = elements.testOutput;

  // Clear previous state
  outputEl.innerHTML = '';
  outputEl.classList.remove('hidden', 'scan-success', 'scan-error');

  const fieldKeys = Object.keys(FIELD_LABELS);
  const hasAnyValue = fieldKeys.some((key) => parsed[key] != null);

  if (!hasAnyValue) {
    outputEl.classList.add('scan-error');
    outputEl.innerHTML = '<div style="color:#f87171;font-weight:600;">No GS1 fields parsed. Check the barcode payload.</div>';
  } else {
    outputEl.classList.add('scan-success');
    fieldKeys.forEach((key) => {
      const value = parsed[key];
      const row = document.createElement('div');
      row.className = 'parsed-field';

      const labelSpan = document.createElement('span');
      labelSpan.className = 'field-label';
      labelSpan.textContent = FIELD_LABELS[key];

      const valueSpan = document.createElement('span');
      valueSpan.className = value != null ? 'field-value' : 'field-value empty';
      valueSpan.textContent = value != null ? value : '--';

      row.appendChild(labelSpan);
      row.appendChild(valueSpan);
      outputEl.appendChild(row);
    });
  }

  // Also send to content script if on VetSnap page
  chrome.runtime.sendMessage({
    type: 'TEST_SCAN',
    payload: raw,
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// --- Import / Export ---

/** Export all profiles as JSON to the clipboard. */
function exportProfiles() {
  chrome.storage.sync.get(STORAGE_KEY, (data) => {
    const profiles = data[STORAGE_KEY] || {};
    const json = JSON.stringify(profiles, null, 2);
    navigator.clipboard.writeText(json).then(() => {
      showImportStatus('Profiles copied to clipboard.', 'success');
    }).catch(() => {
      // Fallback: show JSON in import area so user can copy manually
      elements.importArea.value = json;
      elements.importContainer.classList.remove('hidden');
      showImportStatus('Could not access clipboard. JSON shown below for manual copy.', 'error');
    });
  });
}

/** Show the import text area. */
function showImportArea() {
  elements.importArea.value = '';
  elements.importStatus.innerHTML = '';
  elements.importContainer.classList.remove('hidden');
  elements.importContainer.classList.add('section-enter');
  elements.importArea.focus();
}

/** Hide the import text area. */
function hideImportArea() {
  elements.importContainer.classList.add('hidden');
  elements.importContainer.classList.remove('section-enter');
  elements.importArea.value = '';
  elements.importStatus.innerHTML = '';
}

/** Parse and import profiles from the import textarea. */
function importProfiles() {
  const json = elements.importArea.value.trim();
  if (!json) {
    showImportStatus('Paste JSON to import.', 'error');
    return;
  }

  let incoming;
  try {
    incoming = JSON.parse(json);
  } catch {
    showImportStatus('Invalid JSON. Check the pasted data.', 'error');
    return;
  }

  if (typeof incoming !== 'object' || incoming === null || Array.isArray(incoming)) {
    showImportStatus('JSON must be an object keyed by drug name.', 'error');
    return;
  }

  chrome.storage.sync.get(STORAGE_KEY, (data) => {
    const existing = data[STORAGE_KEY] || {};
    let importedCount = 0;
    const skipped = [];

    for (const [key, profile] of Object.entries(incoming)) {
      const candidate = { ...profile, name: profile.name || key };
      // Validate: needs at least one field mapping
      const map = candidate.fieldMap || {};
      const hasSelector = Object.values(map).some((v) => typeof v === 'string' && v.trim().length > 0);
      if (!candidate.name || !hasSelector) {
        skipped.push(key);
        continue;
      }
      existing[key] = candidate;
      importedCount++;
    }

    chrome.storage.sync.set({ [STORAGE_KEY]: existing }, () => {
      let msg = `Imported ${importedCount} profile(s).`;
      if (skipped.length > 0) {
        msg += ` Skipped ${skipped.length}: ${skipped.join(', ')}`;
      }
      showImportStatus(msg, importedCount > 0 ? 'success' : 'error');
      loadProfiles();
    });
  });
}

/**
 * Show a status message in the import area.
 * @param {string} msg
 * @param {'success'|'error'} type
 */
function showImportStatus(msg, type) {
  elements.importStatus.innerHTML = `<div class="status-msg ${type}">${escapeHtml(msg)}</div>`;
  // Auto-clear success messages after 3 seconds
  if (type === 'success') {
    setTimeout(() => {
      elements.importStatus.innerHTML = '';
    }, 3000);
  }
}

// --- Scanner Settings ---

/** Load scanner settings from storage and populate inputs. */
function loadScannerSettings() {
  chrome.storage.sync.get(CONFIG_KEY, (data) => {
    const config = data[CONFIG_KEY] || {};
    elements.settingGapMs.value = config.MAX_KEYSTROKE_GAP_MS ?? 50;
    elements.settingMinLength.value = config.MIN_SCAN_LENGTH ?? 8;
  });
}

/** Save scanner settings to storage on input change. */
function saveScannerSettings() {
  const gapMs = parseInt(elements.settingGapMs.value, 10);
  const minLength = parseInt(elements.settingMinLength.value, 10);

  // Clamp to reasonable bounds
  const config = {
    MAX_KEYSTROKE_GAP_MS: Math.max(10, Math.min(200, isNaN(gapMs) ? 50 : gapMs)),
    MIN_SCAN_LENGTH: Math.max(1, Math.min(100, isNaN(minLength) ? 8 : minLength)),
  };

  // Update inputs to clamped values
  elements.settingGapMs.value = config.MAX_KEYSTROKE_GAP_MS;
  elements.settingMinLength.value = config.MIN_SCAN_LENGTH;

  chrome.storage.sync.set({ [CONFIG_KEY]: config });
}
