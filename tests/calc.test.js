// Unit tests for calc.js — run with `npm test` (Node's built-in test runner, no dependencies).
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseIPv4,
  intToIPv4,
  prefixToMask,
  toBinary,
  calculateSubnet,
  parseCidr,
  splitBinary,
} = require('../calc.js');

// Helper: parse "a.b.c.d/n" and calculate, failing loudly if parsing fails.
function calc(input) {
  const parsed = parseCidr(input);
  assert.equal(parsed.ok, true, `expected "${input}" to parse, got ${JSON.stringify(parsed.error)}`);
  return calculateSubnet(parsed.ip, parsed.prefix);
}

// Helper: assert that input is rejected with the given error code.
function rejects(input, code) {
  const parsed = parseCidr(input);
  assert.equal(parsed.ok, false, `expected "${input}" to be rejected`);
  assert.equal(parsed.error.code, code);
  assert.equal(typeof parsed.error.message, 'string');
  assert.ok(parsed.error.message.length > 0);
}

// ---------------------------------------------------------------------------
// Conversion helpers
// ---------------------------------------------------------------------------

test('parseIPv4 / intToIPv4 round-trip', () => {
  for (const ip of ['0.0.0.0', '10.0.0.1', '192.168.1.10', '255.255.255.255', '172.16.254.3']) {
    const parsed = parseIPv4(ip);
    assert.equal(parsed.ok, true);
    assert.equal(intToIPv4(parsed.value), ip);
  }
  assert.equal(parseIPv4('255.255.255.255').value, 4294967295);
  assert.equal(parseIPv4('192.168.1.10').value, 3232235786);
});

test('prefixToMask covers every prefix 0..32', () => {
  assert.equal(intToIPv4(prefixToMask(0)), '0.0.0.0');
  assert.equal(intToIPv4(prefixToMask(1)), '128.0.0.0');
  assert.equal(intToIPv4(prefixToMask(8)), '255.0.0.0');
  assert.equal(intToIPv4(prefixToMask(20)), '255.255.240.0');
  assert.equal(intToIPv4(prefixToMask(24)), '255.255.255.0');
  assert.equal(intToIPv4(prefixToMask(31)), '255.255.255.254');
  assert.equal(intToIPv4(prefixToMask(32)), '255.255.255.255');
  // Every mask must be an unsigned 32-bit integer with exactly `prefix` leading ones.
  for (let p = 0; p <= 32; p++) {
    const mask = prefixToMask(p);
    assert.ok(mask >= 0 && mask <= 0xffffffff, `mask for /${p} out of range`);
    assert.equal(toBinary(mask).replace(/\./g, ''), '1'.repeat(p) + '0'.repeat(32 - p));
  }
});

test('toBinary pads every octet to 8 bits', () => {
  assert.equal(toBinary(parseIPv4('192.168.1.10').value), '11000000.10101000.00000001.00001010');
  assert.equal(toBinary(0), '00000000.00000000.00000000.00000000');
  assert.equal(toBinary(0xffffffff), '11111111.11111111.11111111.11111111');
});

// ---------------------------------------------------------------------------
// Subnet calculation by prefix
// ---------------------------------------------------------------------------

test('/24 — typical LAN', () => {
  const r = calc('192.168.1.10/24');
  assert.equal(r.network, '192.168.1.0');
  assert.equal(r.broadcast, '192.168.1.255');
  assert.equal(r.mask, '255.255.255.0');
  assert.equal(r.firstHost, '192.168.1.1');
  assert.equal(r.lastHost, '192.168.1.254');
  assert.equal(r.usableHosts, 254);
  assert.deepEqual(r.binary, {
    ip: '11000000.10101000.00000001.00001010',
    mask: '11111111.11111111.11111111.00000000',
    network: '11000000.10101000.00000001.00000000',
  });
});

test('/8 — class A sized network', () => {
  const r = calc('10.20.30.40/8');
  assert.equal(r.network, '10.0.0.0');
  assert.equal(r.broadcast, '10.255.255.255');
  assert.equal(r.mask, '255.0.0.0');
  assert.equal(r.firstHost, '10.0.0.1');
  assert.equal(r.lastHost, '10.255.255.254');
  assert.equal(r.usableHosts, 16777214);
});

test('/0 — the whole IPv4 space (mask must not wrap around)', () => {
  const r = calc('203.0.113.7/0');
  assert.equal(r.network, '0.0.0.0');
  assert.equal(r.broadcast, '255.255.255.255');
  assert.equal(r.mask, '0.0.0.0');
  assert.equal(r.firstHost, '0.0.0.1');
  assert.equal(r.lastHost, '255.255.255.254');
  assert.equal(r.usableHosts, 4294967294);
});

test('/30 — classic point-to-point with 2 usable hosts', () => {
  const r = calc('10.0.0.5/30');
  assert.equal(r.network, '10.0.0.4');
  assert.equal(r.broadcast, '10.0.0.7');
  assert.equal(r.mask, '255.255.255.252');
  assert.equal(r.firstHost, '10.0.0.5');
  assert.equal(r.lastHost, '10.0.0.6');
  assert.equal(r.usableHosts, 2);
});

test('/31 — RFC 3021: both addresses usable, no broadcast', () => {
  const r = calc('10.0.0.5/31');
  assert.equal(r.network, '10.0.0.4');
  assert.equal(r.broadcast, null);
  assert.equal(r.mask, '255.255.255.254');
  assert.equal(r.firstHost, '10.0.0.4');
  assert.equal(r.lastHost, '10.0.0.5');
  assert.equal(r.usableHosts, 2);
});

test('/32 — single host, no broadcast', () => {
  const r = calc('8.8.8.8/32');
  assert.equal(r.network, '8.8.8.8');
  assert.equal(r.broadcast, null);
  assert.equal(r.mask, '255.255.255.255');
  assert.equal(r.firstHost, '8.8.8.8');
  assert.equal(r.lastHost, '8.8.8.8');
  assert.equal(r.usableHosts, 1);
});

test('non-octet-aligned prefix (/20) and top-of-range address', () => {
  const r = calc('172.16.254.3/20');
  assert.equal(r.network, '172.16.240.0');
  assert.equal(r.broadcast, '172.16.255.255');
  assert.equal(r.mask, '255.255.240.0');
  assert.equal(r.firstHost, '172.16.240.1');
  assert.equal(r.lastHost, '172.16.255.254');
  assert.equal(r.usableHosts, 4094);

  const top = calc('255.255.255.255/24');
  assert.equal(top.network, '255.255.255.0');
  assert.equal(top.broadcast, '255.255.255.255');
});

test('usable host count for every prefix', () => {
  for (let p = 0; p <= 32; p++) {
    const expected = p === 32 ? 1 : p === 31 ? 2 : 2 ** (32 - p) - 2;
    assert.equal(calculateSubnet(0, p).usableHosts, expected, `/${p}`);
  }
});

// ---------------------------------------------------------------------------
// Input validation
// ---------------------------------------------------------------------------

test('surrounding whitespace is trimmed, including around the slash', () => {
  assert.equal(calc('  192.168.1.10/24  ').network, '192.168.1.0');
  assert.equal(calc('192.168.1.10 / 24').network, '192.168.1.0');
  assert.equal(calc('\t10.0.0.1/8\n').network, '10.0.0.0');
});

test('empty or whitespace-only input', () => {
  rejects('', 'EMPTY');
  rejects('   ', 'EMPTY');
  rejects(undefined, 'EMPTY');
  rejects(null, 'EMPTY');
});

test('missing or empty prefix', () => {
  rejects('192.168.1.10', 'PREFIX_MISSING');
  rejects('192.168.1.10/', 'PREFIX_MISSING');
  rejects('192.168.1.10/  ', 'PREFIX_MISSING');
});

test('an invalid address is reported before a missing prefix', () => {
  rejects('abc', 'IP_OCTET_COUNT');
  rejects('192.168.1.300', 'IP_OCTET_RANGE');
});

test('too many slashes', () => {
  rejects('192.168.1.10/24/8', 'FORMAT');
});

test('missing IP before the slash', () => {
  rejects('/24', 'IP_MISSING');
});

test('wrong number of octets', () => {
  rejects('192.168.1/24', 'IP_OCTET_COUNT');
  rejects('192.168.1.1.1/24', 'IP_OCTET_COUNT');
  rejects('192.168.1./24', 'IP_OCTET_EMPTY');
  rejects('192..1.1/24', 'IP_OCTET_EMPTY');
});

test('non-numeric octets and inner spaces', () => {
  rejects('192.168.one.1/24', 'IP_OCTET_NOT_NUMBER');
  rejects('192.168.1.-1/24', 'IP_OCTET_NOT_NUMBER');
  rejects('192.168.1.+1/24', 'IP_OCTET_NOT_NUMBER');
  rejects('192.168.1.1e1/24', 'IP_OCTET_NOT_NUMBER');
  rejects('192.168. 1.1/24', 'IP_OCTET_NOT_NUMBER');
  rejects('192 .168.1.1/24', 'IP_OCTET_NOT_NUMBER');
  rejects('0x0A.0.0.1/8', 'IP_OCTET_NOT_NUMBER');
});

test('octet greater than 255', () => {
  rejects('256.0.0.1/24', 'IP_OCTET_RANGE');
  rejects('192.168.1.300/24', 'IP_OCTET_RANGE');
  rejects('192.168.1.99999999999/24', 'IP_OCTET_RANGE');
  // The message names the offending octet so the user can find it quickly.
  assert.match(parseCidr('192.168.1.300/24').error.message, /300/);
});

test('leading zeros are rejected (ambiguous: some tools read them as octal)', () => {
  rejects('192.168.01.1/24', 'IP_OCTET_LEADING_ZERO');
  rejects('010.0.0.1/8', 'IP_OCTET_LEADING_ZERO');
  rejects('192.168.1.00/24', 'IP_OCTET_LEADING_ZERO');
  rejects('192.168.1.1/024', 'PREFIX_LEADING_ZERO');
  // A single zero is fine.
  assert.equal(calc('0.0.0.0/0').network, '0.0.0.0');
});

test('prefix outside 0..32 or not a number', () => {
  rejects('192.168.1.10/33', 'PREFIX_RANGE');
  rejects('192.168.1.10/100', 'PREFIX_RANGE');
  rejects('192.168.1.10/-1', 'PREFIX_NOT_NUMBER');
  rejects('192.168.1.10/abc', 'PREFIX_NOT_NUMBER');
  rejects('192.168.1.10/2 4', 'PREFIX_NOT_NUMBER');
  rejects('192.168.1.10/24.5', 'PREFIX_NOT_NUMBER');
});

test('calculateSubnet guards against bad direct calls', () => {
  assert.throws(() => calculateSubnet(0, 33), RangeError);
  assert.throws(() => calculateSubnet(0, -1), RangeError);
  assert.throws(() => calculateSubnet(-1, 24), RangeError);
  assert.throws(() => calculateSubnet(2 ** 32, 24), RangeError);
});

// ---------------------------------------------------------------------------
// Binary split into network / host bits (used by the UI to highlight bits)
// ---------------------------------------------------------------------------

test('splitBinary splits each octet at the prefix boundary', () => {
  const ip = parseIPv4('192.168.1.10').value;
  assert.deepEqual(splitBinary(ip, 24), [
    { network: '11000000', host: '' },
    { network: '10101000', host: '' },
    { network: '00000001', host: '' },
    { network: '', host: '00001010' },
  ]);
  // /20: the boundary falls inside the third octet.
  assert.deepEqual(splitBinary(ip, 20)[2], { network: '0000', host: '0001' });
});

test('splitBinary edge prefixes /0 and /32', () => {
  const ip = parseIPv4('10.0.0.5').value;
  assert.ok(splitBinary(ip, 0).every((o) => o.network === '' && o.host.length === 8));
  assert.ok(splitBinary(ip, 32).every((o) => o.host === '' && o.network.length === 8));
});

test('splitBinary always rebuilds the same bits as toBinary', () => {
  const ip = parseIPv4('172.16.254.3').value;
  for (let p = 0; p <= 32; p++) {
    const octets = splitBinary(ip, p);
    assert.equal(octets.map((o) => o.network + o.host).join('.'), toBinary(ip));
    assert.equal(octets.map((o) => o.network).join(''), toBinary(ip).replace(/\./g, '').slice(0, p));
  }
  assert.throws(() => splitBinary(ip, 33), RangeError);
});
