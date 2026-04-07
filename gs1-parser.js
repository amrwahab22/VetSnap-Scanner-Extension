/**
 * GS1 Data Matrix Parser
 * Parses GS1 Application Identifiers from Data Matrix barcode payloads.
 *
 * Supported AIs:
 *   (01) GTIN - 14 digits, fixed length
 *   (10) Batch/Lot Number - variable length, up to 20 chars
 *   (11) Production Date - 6 digits YYMMDD
 *   (17) Expiration Date - 6 digits YYMMDD
 *   (21) Serial Number - variable length, up to 20 chars
 */

const GS1Parser = (() => {
  // Group Separator (ASCII 29) used as delimiter for variable-length fields
  const GS = '\x1d';
  // FNC1 is represented as GS in HID keyboard-wedge scanners
  const FNC1 = GS;

  // AI definitions: { ai, label, fixed, length }
  // fixed=true means the field has a fixed length (no GS terminator needed)
  const AI_DEFS = [
    { ai: '01', label: 'gtin',           fixed: true,  length: 14 },
    { ai: '17', label: 'expirationDate', fixed: true,  length: 6  },
    { ai: '11', label: 'productionDate', fixed: true,  length: 6  },
    { ai: '10', label: 'lot',            fixed: false, length: 20 },
    { ai: '21', label: 'serial',         fixed: false, length: 20 },
  ];

  /**
   * Parse a raw barcode payload string into structured fields.
   * @param {string} raw - The raw barcode string (may start with ]d2 symbology prefix)
   * @returns {{ gtin?: string, lot?: string, expirationDate?: string, productionDate?: string, serial?: string }}
   */
  function parse(raw) {
    if (typeof raw !== 'string' || raw.length === 0) {
      return {};
    }

    let data = raw;

    // Strip ]d2 symbology identifier if present
    if (data.startsWith(']d2')) {
      data = data.slice(3);
    }

    // Strip leading FNC1/GS if present
    if (data.startsWith(GS)) {
      data = data.slice(1);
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
   * @param {string} yymmdd - 6-digit date string
   * @returns {string} ISO-style date string (YYYY-MM-DD)
   */
  function parseGS1Date(yymmdd) {
    if (!/^\d{6}$/.test(yymmdd)) return yymmdd;

    const yy = parseInt(yymmdd.slice(0, 2), 10);
    const mm = parseInt(yymmdd.slice(2, 4), 10);
    let dd = parseInt(yymmdd.slice(4, 6), 10);

    // GS1 spec: years 00-49 map to 2000-2049, 50-99 map to 1950-1999
    const yyyy = yy <= 49 ? 2000 + yy : 1900 + yy;

    // Day 00 means last day of the month
    if (dd === 0) {
      dd = new Date(yyyy, mm, 0).getDate();
    }

    const pad = (n) => String(n).padStart(2, '0');
    return `${yyyy}-${pad(mm)}-${pad(dd)}`;
  }

  return { parse, parseGS1Date };
})();

// Export for both browser and Node.js test environments
if (typeof module !== 'undefined' && module.exports) {
  module.exports = GS1Parser;
}
