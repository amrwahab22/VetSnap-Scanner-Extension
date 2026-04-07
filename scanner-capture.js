/**
 * Scanner Keystroke Capture
 * Detects rapid HID keyboard-wedge barcode scanner input vs. human typing.
 * Buffers keystrokes and emits parsed scan events.
 */

const ScannerCapture = (() => {
  // Config
  const MAX_KEYSTROKE_GAP_MS = 50;  // Max ms between keystrokes to be considered scanner input
  const MIN_SCAN_LENGTH = 8;        // Minimum characters for a valid scan
  const FLUSH_TIMEOUT_MS = 100;     // Wait this long after last keystroke before processing

  let buffer = '';
  let lastKeystrokeTime = 0;
  let flushTimer = null;
  let listeners = [];
  let active = false;

  /**
   * Start capturing scanner input on the document.
   */
  function start() {
    if (active) return;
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

  function onKeyDown(e) {
    const now = performance.now();
    const gap = now - lastKeystrokeTime;
    lastKeystrokeTime = now;

    // If gap is too large, this is likely human typing — reset buffer
    if (buffer.length > 0 && gap > MAX_KEYSTROKE_GAP_MS) {
      resetBuffer();
    }

    // Handle Enter as scan terminator
    if (e.key === 'Enter' && buffer.length >= MIN_SCAN_LENGTH) {
      e.preventDefault();
      e.stopImmediatePropagation();
      flushBuffer();
      return;
    }

    // Only capture printable characters and GS (Group Separator)
    if (e.key.length === 1) {
      // Prevent character from reaching focused input during fast scan
      if (gap < MAX_KEYSTROKE_GAP_MS || buffer.length === 0) {
        buffer += e.key;

        // Reset flush timer
        if (flushTimer) clearTimeout(flushTimer);
        flushTimer = setTimeout(() => {
          if (buffer.length >= MIN_SCAN_LENGTH) {
            flushBuffer();
          } else {
            resetBuffer();
          }
        }, FLUSH_TIMEOUT_MS);
      }
    }

    // Suppress keystroke from reaching DOM if we're buffering scanner input
    if (buffer.length > 1 && gap < MAX_KEYSTROKE_GAP_MS) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }

  function flushBuffer() {
    if (flushTimer) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    const scan = buffer;
    buffer = '';
    if (scan.length >= MIN_SCAN_LENGTH) {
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

  return { start, stop, onScan, offScan };
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ScannerCapture;
}
