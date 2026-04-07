/**
 * VetSnap Content Script
 * Orchestrates scanner capture, GS1 parsing, profile detection, and field auto-filling.
 * Runs on vetsnap.com/portal/a/controlled/counts pages.
 */

(() => {
  let initialized = false;

  function init() {
    if (initialized) return;
    initialized = true;

    console.log('[VetSnap Scanner] Content script loaded');

    // Start scanner capture
    ScannerCapture.start();

    // Handle scan events
    ScannerCapture.onScan(async (rawScan) => {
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
      for (const [gs1Field, selector] of Object.entries(profile.fieldMap)) {
        if (parsed[gs1Field] && selector) {
          const success = fillField(selector, parsed[gs1Field]);
          if (success) filledCount++;
        }
      }

      if (filledCount > 0) {
        showNotification(`${profile.name}: Filled ${filledCount} field(s)`, 'success');
      } else {
        showNotification(`${profile.name}: No fields could be filled`, 'warning');
      }
    });
  }

  /**
   * Fill a DOM field with a value, dispatching proper events for framework reactivity.
   * @param {string} selector - CSS selector for the target input
   * @param {string} value - Value to set
   * @returns {boolean} Whether the field was found and filled
   */
  function fillField(selector, value) {
    try {
      const el = document.querySelector(selector);
      if (!el) {
        console.warn(`[VetSnap Scanner] Field not found: ${selector}`);
        return false;
      }

      // Use native input value setter to bypass framework getters
      const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, 'value'
      )?.set;

      if (nativeInputValueSetter) {
        nativeInputValueSetter.call(el, value);
      } else {
        el.value = value;
      }

      // Dispatch events to trigger framework change detection (React, Angular, Vue)
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));

      console.log(`[VetSnap Scanner] Filled ${selector} = ${value}`);
      return true;
    } catch (err) {
      console.error(`[VetSnap Scanner] Error filling ${selector}:`, err);
      return false;
    }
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
