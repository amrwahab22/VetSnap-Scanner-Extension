/**
 * VetSnap Content Script
 * Orchestrates scanner capture, GS1 parsing, profile detection, and field auto-filling.
 * Runs on vetsnap.com/portal/a/controlled/counts pages.
 */

(() => {
  let initialized = false;

  /** Maximum number of retries when a target DOM element is not found */
  const FILL_MAX_RETRIES = 3;
  /** Delay in ms between fillField retries */
  const FILL_RETRY_DELAY_MS = 500;

  function init() {
    if (initialized) return;
    initialized = true;

    console.log('[VetSnap Scanner] Content script loaded');

    // Start scanner capture
    ScannerCapture.start();

    // Handle scan events from the physical scanner
    ScannerCapture.onScan((rawScan) => {
      processScan(rawScan);
    });

    // Listen for INJECT_SCAN messages from background.js (test scan feature from popup)
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === 'INJECT_SCAN' && typeof message.payload === 'string') {
        console.log('[VetSnap Scanner] Injected test scan received');
        processScan(message.payload);
        sendResponse({ ok: true });
      }
    });

    // Watch for dynamically loaded form fields — VetSnap likely loads content
    // async via an SPA framework. MutationObserver lets us react when new
    // form elements appear in the DOM after initial page load.
    observeDynamicContent();
  }

  /**
   * Set up a MutationObserver that watches for new form fields being added
   * to the DOM. When VetSnap loads drug-specific form content asynchronously,
   * this ensures we can detect it and re-evaluate active profiles.
   */
  function observeDynamicContent() {
    let debounceTimer = null;
    const observer = new MutationObserver((mutations) => {
      // Check if any mutation added input/select/textarea elements
      const hasNewFormFields = mutations.some((mutation) =>
        Array.from(mutation.addedNodes).some((node) => {
          if (node.nodeType !== Node.ELEMENT_NODE) return false;
          // Check the node itself and its descendants for form elements
          return node.matches?.('input, select, textarea') ||
            node.querySelector?.('input, select, textarea');
        })
      );

      if (hasNewFormFields) {
        // Debounce — SPA frameworks often add many nodes in quick succession
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          console.log('[VetSnap Scanner] New form fields detected in DOM');
        }, 300);
      }
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });
  }

  /**
   * Process a raw scan payload: parse GS1 data, detect profile, fill fields.
   * Used by both the physical scanner callback and injected test scans.
   * @param {string} rawScan - Raw barcode payload string
   */
  async function processScan(rawScan) {
    console.log('[VetSnap Scanner] Scan received:', rawScan);

    // Parse GS1 data
    const parsed = GS1Parser.parse(rawScan);
    console.log('[VetSnap Scanner] Parsed data:', parsed);

    if (Object.keys(parsed).length === 0) {
      showNotification('Could not parse barcode data', 'error');
      return;
    }

    // Detect active drug profile
    const profile = await DrugProfiles.detectActiveProfile();
    if (!profile) {
      showNotification('No matching drug profile found. Configure profiles in the extension popup.', 'warning');
      return;
    }

    console.log('[VetSnap Scanner] Using profile:', profile.name);

    // Fill fields based on profile mapping
    let filledCount = 0;
    const fillPromises = [];

    for (const [gs1Field, selector] of Object.entries(profile.fieldMap)) {
      if (parsed[gs1Field] != null && selector) {
        fillPromises.push(
          fillFieldWithRetry(selector, parsed[gs1Field], profile.dateFormat).then((success) => {
            if (success) filledCount++;
          })
        );
      }
    }

    await Promise.all(fillPromises);

    if (filledCount > 0) {
      showNotification(`${profile.name}: Filled ${filledCount} field(s)`, 'success');
    } else {
      showNotification(`${profile.name}: No fields could be filled`, 'warning');
    }
  }

  /**
   * Attempt to fill a field, retrying up to FILL_MAX_RETRIES times if the
   * element is not found. VetSnap's DOM may not be fully rendered yet when
   * a scan arrives (SPA async loading).
   * @param {string} selector - CSS selector for the target element
   * @param {string} value - Value to set
   * @param {string} [dateFormat] - Date format from profile (e.g. 'MM/DD/YYYY')
   * @returns {Promise<boolean>} Whether the field was ultimately found and filled
   */
  async function fillFieldWithRetry(selector, value, dateFormat) {
    for (let attempt = 0; attempt <= FILL_MAX_RETRIES; attempt++) {
      const success = fillField(selector, value, dateFormat);
      if (success) return true;

      // Only retry if the element was not found (not if filling itself failed)
      const el = document.querySelector(selector);
      if (el) return false; // Element exists but fill failed — don't retry

      if (attempt < FILL_MAX_RETRIES) {
        console.log(`[VetSnap Scanner] Retry ${attempt + 1}/${FILL_MAX_RETRIES} for ${selector} in ${FILL_RETRY_DELAY_MS}ms`);
        await new Promise((resolve) => setTimeout(resolve, FILL_RETRY_DELAY_MS));
      }
    }

    console.warn(`[VetSnap Scanner] Field not found after ${FILL_MAX_RETRIES} retries: ${selector}`);
    return false;
  }

  /**
   * Fill a DOM field with a value, dispatching proper events for framework reactivity.
   * Handles <input>, <textarea>, and <select> elements. For date inputs, formats
   * the value appropriately based on the input type and profile dateFormat.
   * @param {string} selector - CSS selector for the target element
   * @param {string} value - Value to set
   * @param {string} [dateFormat] - Date format from profile (e.g. 'MM/DD/YYYY')
   * @returns {boolean} Whether the field was found and filled
   */
  function fillField(selector, value, dateFormat) {
    try {
      const el = document.querySelector(selector);
      if (!el) {
        return false;
      }

      const tagName = el.tagName.toLowerCase();

      // Handle <select> dropdowns — find the matching <option> by value or text
      if (tagName === 'select') {
        return fillSelectField(el, value);
      }

      // Handle date formatting for input fields
      let formattedValue = value;
      if (isDateField(el, selector)) {
        formattedValue = formatDateForInput(value, el, dateFormat);
      }

      // Handle <input> and <textarea> elements
      // Use native value setter to bypass framework getters (React, Angular, Vue)
      const prototype = tagName === 'textarea'
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;

      const nativeValueSetter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;

      if (nativeValueSetter) {
        nativeValueSetter.call(el, formattedValue);
      } else {
        el.value = formattedValue;
      }

      // Dispatch events to trigger framework change detection
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));

      console.log(`[VetSnap Scanner] Filled ${selector} = ${formattedValue}`);
      return true;
    } catch (err) {
      console.error(`[VetSnap Scanner] Error filling ${selector}:`, err);
      return false;
    }
  }

  /**
   * Fill a <select> element by finding an <option> whose value or text matches.
   * Tries exact value match first, then case-insensitive text match.
   * @param {HTMLSelectElement} el
   * @param {string} value
   * @returns {boolean}
   */
  function fillSelectField(el, value) {
    const options = Array.from(el.options);

    // Try exact value match first
    let match = options.find((opt) => opt.value === value);

    // Try case-insensitive text match
    if (!match) {
      const lowerValue = value.toLowerCase();
      match = options.find((opt) => opt.textContent.trim().toLowerCase() === lowerValue);
    }

    // Try partial text match (value contained in option text)
    if (!match) {
      const lowerValue = value.toLowerCase();
      match = options.find((opt) => opt.textContent.trim().toLowerCase().includes(lowerValue));
    }

    if (!match) {
      console.warn(`[VetSnap Scanner] No matching <option> for value "${value}" in <select>`);
      return false;
    }

    el.value = match.value;
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));

    console.log(`[VetSnap Scanner] Selected option: "${match.textContent.trim()}" (value="${match.value}")`);
    return true;
  }

  /**
   * Determine if a field is a date field based on its input type or selector name.
   * @param {HTMLElement} el
   * @param {string} selector
   * @returns {boolean}
   */
  function isDateField(el, selector) {
    if (el.type === 'date') return true;
    // Heuristic: check if the selector or field name suggests a date
    const datePatterns = /date|expir|exp[-_]|expiry/i;
    return datePatterns.test(selector) || datePatterns.test(el.name || '') || datePatterns.test(el.id || '');
  }

  /**
   * Format a date value appropriately for the target input element.
   * - For <input type="date">, always use YYYY-MM-DD (the HTML5 date input spec).
   * - For regular text inputs, use the profile's dateFormat (default MM/DD/YYYY).
   * @param {string} value - Date string, expected in YYYY-MM-DD format from GS1 parser
   * @param {HTMLInputElement} el
   * @param {string} [dateFormat] - Target format from profile (e.g. 'MM/DD/YYYY')
   * @returns {string} Formatted date string
   */
  function formatDateForInput(value, el, dateFormat) {
    // Validate that the value looks like a date (YYYY-MM-DD from GS1 parser)
    const dateMatch = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!dateMatch) return value; // Not a parseable date — return as-is

    const [, yyyy, mm, dd] = dateMatch;

    // <input type="date"> requires YYYY-MM-DD per HTML spec
    if (el.type === 'date') {
      return `${yyyy}-${mm}-${dd}`;
    }

    // For regular text inputs, format according to profile's dateFormat
    const fmt = (dateFormat || 'MM/DD/YYYY').toUpperCase();
    return fmt
      .replace('YYYY', yyyy)
      .replace('MM', mm)
      .replace('DD', dd);
  }

  /**
   * Show a temporary notification banner on the page.
   * @param {string} message
   * @param {'success'|'warning'|'error'} type
   */
  function showNotification(message, type = 'success') {
    const existing = document.getElementById('vetsnap-scanner-notification');
    if (existing) existing.remove();

    const colors = {
      success: { bg: '#10b981', text: '#fff' },
      warning: { bg: '#f59e0b', text: '#fff' },
      error:   { bg: '#ef4444', text: '#fff' },
    };
    const color = colors[type] || colors.success;

    const div = document.createElement('div');
    div.id = 'vetsnap-scanner-notification';
    div.textContent = message;
    Object.assign(div.style, {
      position: 'fixed',
      top: '16px',
      right: '16px',
      padding: '12px 20px',
      borderRadius: '8px',
      backgroundColor: color.bg,
      color: color.text,
      fontFamily: 'system-ui, sans-serif',
      fontSize: '14px',
      fontWeight: '600',
      zIndex: '999999',
      boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
      transition: 'opacity 0.3s ease',
    });

    document.body.appendChild(div);
    setTimeout(() => {
      div.style.opacity = '0';
      setTimeout(() => div.remove(), 300);
    }, 3000);
  }

  // Initialize when DOM is ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
