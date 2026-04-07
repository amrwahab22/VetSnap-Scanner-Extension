/**
 * GS1 Parser Tests
 * Run with: node tests/gs1-parser.test.js
 */

const GS1Parser = require('../gs1-parser');

const GS = '\x1d'; // Group Separator

let passed = 0;
let failed = 0;

function assert(description, actual, expected) {
  const actualStr = JSON.stringify(actual);
  const expectedStr = JSON.stringify(expected);
  if (actualStr === expectedStr) {
    passed++;
    console.log(`  PASS: ${description}`);
  } else {
    failed++;
    console.error(`  FAIL: ${description}`);
    console.error(`    Expected: ${expectedStr}`);
    console.error(`    Actual:   ${actualStr}`);
  }
}

function suite(name, fn) {
  console.log(`\n${name}`);
  fn();
}

// --- Tests ---

suite('Basic GTIN parsing', () => {
  const result = GS1Parser.parse('0100363391105502');
  assert('parses AI (01) GTIN', result.gtin, '00363391105502');
});

suite('Full barcode with all fields', () => {
  const raw = `010036339110550217260930${GS}10ABC123${GS}21SER456`;
  const result = GS1Parser.parse(raw);
  assert('GTIN', result.gtin, '00363391105502');
  assert('Expiration date', result.expirationDate, '2026-09-30');
  assert('Lot number', result.lot, 'ABC123');
  assert('Serial number', result.serial, 'SER456');
});

suite('Symbology prefix ]d2', () => {
  const raw = `]d2010036339110550217260930${GS}10LOT1`;
  const result = GS1Parser.parse(raw);
  assert('strips ]d2 prefix', result.gtin, '00363391105502');
  assert('parses lot after prefix', result.lot, 'LOT1');
});

suite('Leading FNC1/GS character', () => {
  const raw = `${GS}010036339110550210MYBATCH`;
  const result = GS1Parser.parse(raw);
  assert('strips leading GS', result.gtin, '00363391105502');
  assert('parses lot', result.lot, 'MYBATCH');
});

suite('Date parsing - day 00 (last day of month)', () => {
  assert('Feb 2026 -> 28', GS1Parser.parseGS1Date('260200'), '2026-02-28');
  assert('Feb 2024 (leap) -> 29', GS1Parser.parseGS1Date('240200'), '2024-02-29');
  assert('Dec 2025 -> 31', GS1Parser.parseGS1Date('251200'), '2025-12-31');
  assert('Apr 2026 -> 30', GS1Parser.parseGS1Date('260400'), '2026-04-30');
});

suite('Date parsing - normal dates', () => {
  assert('260115 -> 2026-01-15', GS1Parser.parseGS1Date('260115'), '2026-01-15');
  assert('990731 -> 1999-07-31', GS1Parser.parseGS1Date('990731'), '1999-07-31');
  assert('500101 -> 1950-01-01', GS1Parser.parseGS1Date('500101'), '1950-01-01');
  assert('491231 -> 2049-12-31', GS1Parser.parseGS1Date('491231'), '2049-12-31');
});

suite('Production date (AI 11)', () => {
  const raw = `010036339110550211260301${GS}10LOT1`;
  const result = GS1Parser.parse(raw);
  assert('parses production date', result.productionDate, '2026-03-01');
});

suite('Variable-length field at end (no trailing GS)', () => {
  const raw = '010036339110550210FINALLOT';
  const result = GS1Parser.parse(raw);
  assert('lot at end without GS', result.lot, 'FINALLOT');
});

suite('Empty / invalid input', () => {
  assert('empty string', GS1Parser.parse(''), {});
  assert('null', GS1Parser.parse(null), {});
  assert('undefined', GS1Parser.parse(undefined), {});
});

suite('Unknown AI skipping', () => {
  const raw = `99UNKNOWN${GS}010036339110550210LOT1`;
  const result = GS1Parser.parse(raw);
  assert('skips unknown AI, parses known ones', result.gtin, '00363391105502');
  assert('parses lot after unknown', result.lot, 'LOT1');
});

// --- New tests ---

suite('Parenthesized AI format', () => {
  const raw = '(01)00363391105502(17)260930(10)ABC123';
  const result = GS1Parser.parse(raw);
  assert('parses GTIN from parenthesized format', result.gtin, '00363391105502');
  assert('parses expiry from parenthesized format', result.expirationDate, '2026-09-30');
  assert('parses lot from parenthesized format', result.lot, 'ABC123');
});

suite('Parenthesized AI format - all fields', () => {
  const raw = '(01)00363391105502(17)260930(10)LOT99(21)SER001(11)260301';
  const result = GS1Parser.parse(raw);
  assert('GTIN', result.gtin, '00363391105502');
  assert('Expiry', result.expirationDate, '2026-09-30');
  assert('Lot', result.lot, 'LOT99');
  assert('Serial', result.serial, 'SER001');
  assert('Production date', result.productionDate, '2026-03-01');
});

suite('Parenthesized AI format - with ]d2 prefix', () => {
  const raw = ']d2(01)00363391105502(10)MYLOT';
  const result = GS1Parser.parse(raw);
  assert('strips ]d2 and parses parenthesized', result.gtin, '00363391105502');
  assert('parses lot after ]d2 + parens', result.lot, 'MYLOT');
});

suite('Parenthesized AI format - mixed with GS delimiters', () => {
  // Some scanners might mix: parens for some AIs, GS for variable-length termination
  const raw = `(01)00363391105502(10)LOT1${GS}(21)SER2`;
  const result = GS1Parser.parse(raw);
  assert('GTIN from mixed format', result.gtin, '00363391105502');
  assert('Lot from mixed format', result.lot, 'LOT1');
  assert('Serial from mixed format', result.serial, 'SER2');
});

suite('stripParenthesizedAIs utility', () => {
  assert(
    'converts parens to GS-delimited format',
    GS1Parser.stripParenthesizedAIs('(01)12345(17)260930'),
    `0112345${GS}17260930`
  );
  assert(
    'no parens = no change',
    GS1Parser.stripParenthesizedAIs('011234517260930'),
    '011234517260930'
  );
  assert(
    'single AI - no GS inserted',
    GS1Parser.stripParenthesizedAIs('(01)12345678901234'),
    '0112345678901234'
  );
  assert(
    'handles 3-digit AI in parens',
    GS1Parser.stripParenthesizedAIs('(310)123456'),
    '310123456'
  );
  assert(
    'handles 4-digit AI in parens',
    GS1Parser.stripParenthesizedAIs('(3103)123456'),
    '3103123456'
  );
  assert(
    'does not strip non-AI parens (letters inside)',
    GS1Parser.stripParenthesizedAIs('(AB)12345'),
    '(AB)12345'
  );
  assert(
    'three AIs get GS between each',
    GS1Parser.stripParenthesizedAIs('(01)AAAA(10)BBBB(21)CCCC'),
    `01AAAA${GS}10BBBB${GS}21CCCC`
  );
});

suite('AI (00) SSCC - 18 digit fixed length', () => {
  const raw = '00123456789012345678';
  const result = GS1Parser.parse(raw);
  assert('parses SSCC', result.sscc, '123456789012345678');
});

suite('AI (00) SSCC with other fields', () => {
  const raw = `0012345678901234567801003633911055021726093010BATCH1`;
  const result = GS1Parser.parse(raw);
  assert('SSCC', result.sscc, '123456789012345678');
  assert('GTIN', result.gtin, '00363391105502');
  assert('Expiry', result.expirationDate, '2026-09-30');
  assert('Lot', result.lot, 'BATCH1');
});

suite('AI (00) SSCC parenthesized', () => {
  const raw = '(00)123456789012345678(01)00363391105502';
  const result = GS1Parser.parse(raw);
  assert('SSCC from parenthesized', result.sscc, '123456789012345678');
  assert('GTIN from parenthesized after SSCC', result.gtin, '00363391105502');
});

suite('AI (30) Count/Quantity - variable length', () => {
  const raw = `010036339110550217260930${GS}10LOT1${GS}3050`;
  const result = GS1Parser.parse(raw);
  assert('parses count', result.count, '50');
  assert('GTIN still parsed', result.gtin, '00363391105502');
  assert('Lot still parsed', result.lot, 'LOT1');
});

suite('AI (30) Count - at end of string', () => {
  const raw = `010036339110550230100`;
  const result = GS1Parser.parse(raw);
  assert('count at end', result.count, '100');
  assert('GTIN before count', result.gtin, '00363391105502');
});

suite('AI (30) Count - single digit', () => {
  const raw = `0100363391105502${GS}301`;
  const result = GS1Parser.parse(raw);
  assert('single digit count', result.count, '1');
});

suite('AI (30) Count - max 8 digits', () => {
  const raw = `0100363391105502${GS}3012345678`;
  const result = GS1Parser.parse(raw);
  assert('8-digit count', result.count, '12345678');
});

suite('AI (30) Count - parenthesized', () => {
  const raw = '(01)00363391105502(30)25';
  const result = GS1Parser.parse(raw);
  assert('count from parenthesized', result.count, '25');
  assert('GTIN from parenthesized', result.gtin, '00363391105502');
});

suite('Trailing whitespace handling', () => {
  const raw = '0100363391105502   ';
  const result = GS1Parser.parse(raw);
  assert('strips trailing spaces', result.gtin, '00363391105502');
});

suite('Trailing \\r\\n handling', () => {
  const raw = '0100363391105502\r\n';
  const result = GS1Parser.parse(raw);
  assert('strips trailing CRLF', result.gtin, '00363391105502');
});

suite('Trailing \\n handling', () => {
  const raw = '0100363391105502\n';
  const result = GS1Parser.parse(raw);
  assert('strips trailing LF', result.gtin, '00363391105502');
});

suite('Trailing \\r handling', () => {
  const raw = '0100363391105502\r';
  const result = GS1Parser.parse(raw);
  assert('strips trailing CR', result.gtin, '00363391105502');
});

suite('Trailing mixed whitespace and newlines', () => {
  const raw = `010036339110550210LOT1${GS}21SER1  \r\n  `;
  const result = GS1Parser.parse(raw);
  assert('GTIN with trailing mess', result.gtin, '00363391105502');
  assert('Lot with trailing mess', result.lot, 'LOT1');
  assert('Serial with trailing mess', result.serial, 'SER1');
});

suite('Trailing tab characters', () => {
  const raw = '0100363391105502\t\t';
  const result = GS1Parser.parse(raw);
  assert('strips trailing tabs', result.gtin, '00363391105502');
});

suite('Date parsing - invalid month > 12', () => {
  assert('month 13 returns raw', GS1Parser.parseGS1Date('261315'), '261315');
  assert('month 99 returns raw', GS1Parser.parseGS1Date('269901'), '269901');
  assert('month 00 returns raw', GS1Parser.parseGS1Date('260015'), '260015');
});

suite('Date parsing - invalid day > 31', () => {
  assert('day 32 returns raw', GS1Parser.parseGS1Date('260132'), '260132');
  assert('day 50 returns raw', GS1Parser.parseGS1Date('260150'), '260150');
  assert('day 99 returns raw', GS1Parser.parseGS1Date('260199'), '260199');
});

suite('Date parsing - invalid month in full barcode', () => {
  const raw = `010036339110550217261400`;
  const result = GS1Parser.parse(raw);
  assert('invalid month preserved as raw YYMMDD', result.expirationDate, '261400');
});

suite('Date parsing - invalid day in full barcode', () => {
  const raw = `010036339110550217260932`;
  const result = GS1Parser.parse(raw);
  assert('invalid day preserved as raw YYMMDD', result.expirationDate, '260932');
});

suite('Date parsing - month 12 is valid', () => {
  assert('month 12 is fine', GS1Parser.parseGS1Date('261215'), '2026-12-15');
});

suite('Date parsing - day 31 is valid', () => {
  assert('day 31 is fine', GS1Parser.parseGS1Date('260131'), '2026-01-31');
});

suite(']C1 symbology prefix', () => {
  const raw = ']C10100363391105502';
  const result = GS1Parser.parse(raw);
  assert('strips ]C1 prefix', result.gtin, '00363391105502');
});

// --- Summary ---
console.log(`\n${'='.repeat(40)}`);
console.log(`Results: ${passed} passed, ${failed} failed`);
console.log('='.repeat(40));
process.exit(failed > 0 ? 1 : 0);
