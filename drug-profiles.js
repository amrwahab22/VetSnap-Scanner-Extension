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
   * Save or update a drug profile.
   * @param {string} name
   * @param {DrugProfile} profile
   */
  async function save(name, profile) {
    const profiles = await getAll();
    profiles[name] = { ...profile, name };
    return new Promise((resolve) => {
      chrome.storage.sync.set({ [STORAGE_KEY]: profiles }, resolve);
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

  return { getAll, get, save, remove, detectActiveProfile };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = DrugProfiles;
}
