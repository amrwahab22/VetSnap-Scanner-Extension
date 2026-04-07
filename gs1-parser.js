/**
 * GS1 Data Matrix Parser
 * Parses GS1 Application Identifiers from Data Matrix barcode payloads.
 *
 * Supported AIs:
 *   (00) SSCC - 18 digits, fixed length
 *   (01) GTIN - 14 digits, fixed length
 *   (10) Batch/Lot Number - variable length, up to 20 chars
 *   (11) Production Date - 6 digits YYMMDD
 *   (17) Expiration Date - 6 digits YYMMDD
 *   (21) Serial Number - variable length, up to 20 chars
 *   (30) Count/Quantity - variable length, up to 8 digits
 */

const GS1Parser = (() => {
  // Group Separator (ASCII 29) used as delimiter for variable-length fields
  const GS = '\x1d';
  // FNC1 is represented as GS in HID keyboard-wedge scanners
  const FNC1 = GS;

  // AI definitions: { ai, label, fixed, length }
  // fixed=true means the field has a fixed length (no GS terminator needed)
  // Order matters: longer AI codes must come before shorter ones that share a prefix
  // (e.g. '00' before '01' is not an issue, but '30' before '3x' would be)
  const AI_DEFS = [
    { ai: '00', label: 'sscc',           fixed: true,  length: 18 },
    { ai: '01', label: 'gtin',           fixed: true,  length: 14 },
    { ai: '17', label: 'expirationDate', fixed: true,  length: 6  },
    { ai: '11', label: 'productionDate', fixed: true,  length: 6  },
    { ai: '10', label: 'lot',            fixed: false, length: 20 },
    { ai: '21', label: 'serial',         fixed: false, length: 20 },
    { ai: '30', label: 'count',          fixed: false, length: 8  },
  ];

  /**
   * Convert parenthesized AI format to standard GS1 format with GS delimiters.
   * "(01)00363391105502(17)260930(10)LOT99(21)SER001"
   *  -> "010036339110550217260930\x1d10LOT99\x1d21SER001"
   *
   * Parentheses act as visual delimiters in human-readable GS1 strings.
   * When converting, we insert a GS character before each AI (except the first)
   * to properly terminate any preceding variable-length field. Fixed-length fields
   * don't need the GS, but an extra GS before a fixed field is harmless — the
   * parser consumes optional GS after fixed fields already.
   *
   * @param {string} data - Raw barcode string with parenthesized AIs
   * @returns {string} Standard GS1 format string with GS delimiters
   */
  function stripParenthesizedAIs(data) {
    // Split on parenthesized AI pattern, capturing the AI digits
    // e.g. "(01)12345(17)260930" -> ["", "01", "12345", "17", "260930"]
    const parts = data.split(/\((\d{2,4})\)/);

    if (parts.length <= 1) {
      // No parenthesized AIs found, return as-is
      return data;
    }

    // parts[0] is text before first '(' (usually empty)
    // then alternating: AI code, data value, AI code, data value, ...
    let result = parts[0]; // leading text (if any)
    for (let i = 1; i < parts.length; i += 2) {
      const aiCode = parts[i];
      const value = (i + 1 < parts.length) ? parts[i + 1] : '';
      if (i > 1) {
        // Insert GS before subsequent AIs to terminate prior variable-length field
        result += GS;
      }
      result += aiCode + value;
    }
    return result;
  }

  /**
   * Parse a raw barcode payload string into structured fields.
   * @param {string} raw - The raw barcode string (may start with ]d2 symbology prefix)
   * @returns {{ sscc?: string, gtin?: string, lot?: string, expirationDate?: string, productionDate?: string, serial?: string, count?: string }}
   */
  function parse(raw) {
    if (typeof raw !== 'string' || raw.length === 0) {
      return {};
    }

    let data = raw;

    // Strip trailing whitespace, \r, and \n
    data = data.replace(/[\s\r\n]+$/, '');

    // Strip ]d2 or ]C1 symbology identifiers if present
    if (data.startsWith(']d2') || data.startsWith(']C1')) {
      data = data.slice(3);
    }

    // Strip leading FNC1/GS if present
    if (data.startsWith(GS)) {
      data = data.slice(1);
    }

    // Handle parenthesized AI format: (01)1234... -> 011234...
    if (data.includes('(')) {
      data = stripParenthesizedAIs(data);
    }

    const result = {};
    let pos = 0;

    while (pos < data.length) {
      let matched = false;

      for (const def of AI_DEFS) {
        if (data.startsWith(def.ai, pos)) {
          pos += def.ai.length;

          if (def.fixed) {
            // Fixed-length field: take exactly `length` characters
            const value = data.slice(pos, pos + def.length);
            if (value.length === def.length) {
              result[def.label] = value;
              pos += def.length;
              // Consume optional GS after fixed field
              if (pos < data.length && data[pos] === GS) {
                pos++;
              }
            }
          } else {
            // Variable-length field: read until GS or end of string
            const gsIndex = data.indexOf(GS, pos);
            const end = gsIndex !== -1 ? gsIndex : data.length;
            const value = data.slice(pos, end);
            if (value.length > 0 && value.length <= def.length) {
              result[def.label] = value;
            }
            pos = gsIndex !== -1 ? gsIndex + 1 : data.length;
          }

          matched = true;
          break;
        }
      }

      if (!matched) {
        // Unknown AI — skip to next GS or end
        const gsIndex = data.indexOf(GS, pos);
        pos = gsIndex !== -1 ? gsIndex + 1 : data.length;
      }
    }

    // Post-process dates from YYMMDD to human-readable format
    if (result.expirationDate) {
      result.expirationDate = parseGS1Date(result.expirationDate);
    }
    if (result.productionDate) {
      result.productionDate = parseGS1Date(result.productionDate);
    }

    return result;
  }

  /**
   * Parse a GS1 YYMMDD date string into YYYY-MM-DD format.
   * Day 00 means last day of the month.
   * Returns the raw string if the date is invalid (month > 12 or day > 31).
   * @param {string} yymmdd - 6-digit date string
   * @returns {string} ISO-style date string (YYYY-MM-DD), or the raw input if invalid
   */
  function parseGS1Date(yymmdd) {
    if (!/^\d{6}$/.test(yymmdd)) return yymmdd;

    const yy = parseInt(yymmdd.slice(0, 2), 10);
    const mm = parseInt(yymmdd.slice(2, 4), 10);
    let dd = parseInt(yymmdd.slice(4, 6), 10);

    // Validate month: must be 1-12 (month 00 is technically not valid in GS1 General Spec)
    if (mm < 1 || mm > 12) {
      return yymmdd;
    }

    // GS1 spec: years 00-49 map to 2000-2049, 50-99 map to 1950-1999
    const yyyy = yy <= 49 ? 2000 + yy : 1900 + yy;

    // Day 00 means last day of the month
    if (dd === 0) {
      dd = new Date(yyyy, mm, 0).getDate();
    }

    // Validate day: must be 1-31 after resolving day-00
    if (dd > 31) {
      return yymmdd;
    }

    const pad = (n) => String(n).padStart(2, '0');
    return `${yyyy}-${pad(mm)}-${pad(dd)}`;
  }

  return { parse, parseGS1Date, stripParenthesizedAIs };
})();

// Export for both browser and Node.js test environments
if (typeof module !== 'undefined' && module.exports) {
  module.exports = GS1Parser;
}
