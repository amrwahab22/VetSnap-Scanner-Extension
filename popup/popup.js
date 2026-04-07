/**
 * VetSnap Scanner - Popup UI
 * Profile management, test scanning, and status display.
 */

const STORAGE_KEY = 'vetsnap_drug_profiles';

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
  elements.testInput = document.getElementById('test-input');
  elements.testScanBtn = document.getElementById('test-scan-btn');
  elements.testOutput = document.getElementById('test-output');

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

  // Check tab status
  checkTabStatus();

  // Load profiles
  loadProfiles();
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
  elements.profilesSection.classList.add('hidden');
  elements.profileEditor.classList.remove('hidden');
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
}

function hideEditor() {
  elements.profileEditor.classList.add('hidden');
  elements.profilesSection.classList.remove('hidden');
  clearForm();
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

  const name = elements.profileName.value.trim();
  if (!name) return;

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

function testScan() {
  const raw = elements.testInput.value;
  if (!raw) return;

  const parsed = GS1Parser.parse(raw);
  elements.testOutput.textContent = JSON.stringify(parsed, null, 2);
  elements.testOutput.classList.remove('hidden');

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
