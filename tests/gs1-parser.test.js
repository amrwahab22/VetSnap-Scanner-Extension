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

// --- Summary ---
console.log(`\n${'='.repeat(40)}`);
console.log(`Results: ${passed} passed, ${failed} failed`);
console.log('='.repeat(40));
process.exit(failed > 0 ? 1 : 0);
