/**
 * Drug Profile System
 * Manages per-drug field mappings stored in chrome.storage.sync.
 * Each profile maps GS1 parsed fields to VetSnap DOM selectors.
 */

const DrugProfiles = (() => {
  const STORAGE_KEY = 'vetsnap_drug_profiles';

  /**
   * @typedef {Object} DrugProfile
   * @property {string} name - Drug name (e.g., "Ketamine")
   * @property {string} drugDetector - CSS selector or text to identify when this drug is active
   * @property {Object} fieldMap - Maps GS1 fields to DOM selectors
   * @property {string} [fieldMap.lot] - Selector for lot/batch field
   * @property {string} [fieldMap.expirationDate] - Selector for expiration date field
   * @property {string} [fieldMap.serial] - Selector for serial number field
   * @property {string} [fieldMap.gtin] - Selector for GTIN/NDC field
   */

  /**
   * Get all saved drug profiles.
   * @returns {Promise<Object<string, DrugProfile>>}
   */
  async function getAll() {
    return new Promise((resolve) => {
      chrome.storage.sync.get(STORAGE_KEY, (data) => {
        resolve(data[STORAGE_KEY] || {});
      });
    });
  }

  /**
   * Get a single profile by drug name.
   * @param {string} name
   * @returns {Promise<DrugProfile|null>}
   */
  async function get(name) {
    const profiles = await getAll();
    return profiles[name] || null;
  }

  /**
   * Validate that a profile has at least one non-empty selector in its fieldMap.
   * @param {DrugProfile} profile
   * @returns {{ valid: boolean, reason?: string }}
   */
  function validate(profile) {
    if (!profile.name || typeof profile.name !== 'string' || profile.name.trim().length === 0) {
      return { valid: false, reason: 'Drug name is required.' };
    }
    const map = profile.fieldMap || {};
    const hasSelector = Object.values(map).some((v) => typeof v === 'string' && v.trim().length > 0);
    if (!hasSelector) {
      return { valid: false, reason: 'At least one field mapping selector must be filled.' };
    }
    return { valid: true };
  }

  /**
   * Save or update a drug profile.
   * Validates the profile before saving.
   * @param {string} name
   * @param {DrugProfile} profile
   * @returns {Promise<{ success: boolean, reason?: string }>}
   */
  async function save(name, profile) {
    const check = validate(profile);
    if (!check.valid) {
      return check;
    }
    const profiles = await getAll();
    profiles[name] = { ...profile, name };
    return new Promise((resolve) => {
      chrome.storage.sync.set({ [STORAGE_KEY]: profiles }, () => {
        resolve({ success: true });
      });
    });
  }

  /**
   * Delete a drug profile.
   * @param {string} name
   */
  async function remove(name) {
    const profiles = await getAll();
    delete profiles[name];
    return new Promise((resolve) => {
      chrome.storage.sync.set({ [STORAGE_KEY]: profiles }, resolve);
    });
  }

  /**
   * Detect which drug profile matches the current page state.
   * Checks each profile's drugDetector against the DOM.
   * @returns {Promise<DrugProfile|null>}
   */
  async function detectActiveProfile() {
    const profiles = await getAll();
    for (const [, profile] of Object.entries(profiles)) {
      if (profile.drugDetector) {
        // Try as CSS selector first
        try {
          const el = document.querySelector(profile.drugDetector);
          if (el) return profile;
        } catch {
          // Not a valid selector — try as text match
          if (document.body.innerText.includes(profile.drugDetector)) {
            return profile;
          }
        }
      }
    }
    return null;
  }

  /**
   * Export all profiles as a JSON string.
   * @returns {Promise<string>} JSON string of all profiles
   */
  async function exportAll() {
    const profiles = await getAll();
    return JSON.stringify(profiles, null, 2);
  }

  /**
   * Import profiles from a JSON string, merging with existing profiles.
   * Imported profiles overwrite existing ones with the same name.
   * Each imported profile is validated before merging.
   * @param {string} json - JSON string of profiles to import
   * @returns {Promise<{ success: boolean, imported: number, skipped: string[], reason?: string }>}
   */
  async function importAll(json) {
    let incoming;
    try {
      incoming = JSON.parse(json);
    } catch {
      return { success: false, imported: 0, skipped: [], reason: 'Invalid JSON.' };
    }

    if (typeof incoming !== 'object' || incoming === null || Array.isArray(incoming)) {
      return { success: false, imported: 0, skipped: [], reason: 'JSON must be an object keyed by drug name.' };
    }

    const existing = await getAll();
    let importedCount = 0;
    const skipped = [];

    for (const [key, profile] of Object.entries(incoming)) {
      const candidate = { ...profile, name: profile.name || key };
      const check = validate(candidate);
      if (!check.valid) {
        skipped.push(`${key}: ${check.reason}`);
        continue;
      }
      existing[key] = candidate;
      importedCount++;
    }

    return new Promise((resolve) => {
      chrome.storage.sync.set({ [STORAGE_KEY]: existing }, () => {
        resolve({ success: true, imported: importedCount, skipped });
      });
    });
  }

  return { getAll, get, save, remove, detectActiveProfile, validate, exportAll, importAll };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = DrugProfiles;
}
