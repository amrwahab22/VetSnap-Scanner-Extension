/**
 * Scanner Keystroke Capture
 * Detects rapid HID keyboard-wedge barcode scanner input vs. human typing.
 * Buffers keystrokes and emits parsed scan events.
 *
 * Configurable via chrome.storage.sync under 'vetsnap_scanner_config':
 *   - maxKeystrokeGapMs: Max ms between keystrokes to be considered scanner input (default 50)
 *   - minScanLength: Minimum characters for a valid scan (default 8)
 *   - flushTimeoutMs: Wait after last keystroke before processing (default 100)
 *   - suffixKey: Key that terminates a scan sequence (default 'Enter')
 */

const ScannerCapture = (() => {
  const STORAGE_KEY = 'vetsnap_scanner_config';

  // Default config — overridable via chrome.storage.sync
  let config = {
    maxKeystrokeGapMs: 50,
    minScanLength: 8,
    flushTimeoutMs: 100,
    suffixKey: 'Enter',
  };

  let buffer = '';
  let lastKeystrokeTime = 0;
  let flushTimer = null;
  let listeners = [];
  let active = false;

  /**
   * Load scanner config from chrome.storage.sync.
   * Falls back to defaults if nothing is stored or chrome.storage is unavailable.
   * @returns {Promise<void>}
   */
  async function loadConfig() {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      return new Promise((resolve) => {
        chrome.storage.sync.get(STORAGE_KEY, (data) => {
          if (data[STORAGE_KEY]) {
            config = { ...config, ...data[STORAGE_KEY] };
          }
          resolve();
        });
      });
    }
  }

  /**
   * Get the current scanner configuration.
   * @returns {{ maxKeystrokeGapMs: number, minScanLength: number, flushTimeoutMs: number, suffixKey: string }}
   */
  function getConfig() {
    return { ...config };
  }

  /**
   * Update scanner configuration and persist to chrome.storage.sync.
   * Only the provided keys are updated; others remain unchanged.
   * @param {Partial<{ maxKeystrokeGapMs: number, minScanLength: number, flushTimeoutMs: number, suffixKey: string }>} newConfig
   * @returns {Promise<void>}
   */
  async function setConfig(newConfig) {
    config = { ...config, ...newConfig };
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.sync) {
      return new Promise((resolve) => {
        chrome.storage.sync.set({ [STORAGE_KEY]: config }, resolve);
      });
    }
  }

  /**
   * Start capturing scanner input on the document.
   * Loads config from storage before attaching the listener.
   */
  async function start() {
    if (active) return;
    await loadConfig();
    active = true;
    document.addEventListener('keydown', onKeyDown, true);
  }

  /**
   * Stop capturing scanner input.
   */
  function stop() {
    active = false;
    document.removeEventListener('keydown', onKeyDown, true);
    resetBuffer();
  }

  /**
   * Register a callback for scan events.
   * @param {function} fn - Called with the raw scan string
   */
  function onScan(fn) {
    listeners.push(fn);
  }

  /**
   * Remove a scan event listener.
   * @param {function} fn
   */
  function offScan(fn) {
    listeners = listeners.filter(l => l !== fn);
  }

  /**
   * Core keydown handler. Distinguishes rapid scanner input from human typing
   * by measuring inter-keystroke timing. Buffers scanner characters and suppresses
   * them from reaching focused DOM fields.
   * @param {KeyboardEvent} e
   */
  function onKeyDown(e) {
    const now = performance.now();
    const gap = now - lastKeystrokeTime;
    lastKeystrokeTime = now;

    // If gap is too large, this is likely human typing — reset buffer
    if (buffer.length > 0 && gap > config.maxKeystrokeGapMs) {
      resetBuffer();
    }

    // Determine if this keystroke is part of a rapid (scanner-speed) sequence.
    // The first keystroke always starts a potential scan; subsequent ones must
    // arrive within maxKeystrokeGapMs to continue the sequence.
    const isRapid = buffer.length === 0 || gap <= config.maxKeystrokeGapMs;

    // Handle scan terminator (Enter or configurable suffix key)
    if (e.key === config.suffixKey && buffer.length >= config.minScanLength) {
      e.preventDefault();
      e.stopImmediatePropagation();
      flushBuffer();
      return;
    }

    // Handle Group Separator (ASCII 29 / GS) — scanners send this for FNC1
    // delimiters in GS1 barcodes. Pass it through to the buffer since the
    // GS1 parser needs it to delimit variable-length fields.
    if (e.key === 'GroupSeparator' || e.keyCode === 29) {
      if (isRapid) {
        buffer += '\x1d';
        suppressAndScheduleFlush(e);
      }
      return;
    }

    // Handle Tab key — some scanners send Tab between fields. Treat it as a
    // regular buffered character during a scan sequence rather than allowing
    // it to move focus away.
    if (e.key === 'Tab' && isRapid && buffer.length > 0) {
      buffer += '\t';
      suppressAndScheduleFlush(e);
      return;
    }

    // Capture printable characters (key.length === 1 covers letters, digits, symbols)
    if (e.key.length === 1 && isRapid) {
      buffer += e.key;
      suppressAndScheduleFlush(e);
      return;
    }
  }

  /**
   * Suppress a keystroke event from reaching focused DOM elements and
   * (re)schedule the flush timer. Called for every character that is
   * added to the scan buffer.
   * @param {KeyboardEvent} e
   */
  function suppressAndScheduleFlush(e) {
    // Suppress ALL buffered keystrokes from the very first character.
    // Scanners type so fast that even the first character should not leak
    // into a focused form field.
    e.preventDefault();
    e.stopImmediatePropagation();

    // Reset flush timer — if no more keystrokes arrive within flushTimeoutMs,
    // decide whether the buffer is long enough to be a valid scan.
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(() => {
      if (buffer.length >= config.minScanLength) {
        flushBuffer();
      } else {
        resetBuffer();
      }
    }, config.flushTimeoutMs);
  }

  function flushBuffer() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    const scan = buffer;
    buffer = '';
    if (scan.length >= config.minScanLength) {
      listeners.forEach(fn => fn(scan));
    }
  }

  function resetBuffer() {
    buffer = '';
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
  }

  return { start, stop, onScan, offScan, getConfig, setConfig };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ScannerCapture;
}
