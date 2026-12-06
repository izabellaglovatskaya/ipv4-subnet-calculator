/**
 * calc.js — pure IPv4 subnet logic. No DOM access, so it runs both in the
 * browser (exposed as `window.SubnetCalc`) and in Node (via `require`) for tests.
 *
 * Addresses are handled as unsigned 32-bit integers and every calculation uses
 * bitwise operators. JavaScript bitwise operators return *signed* 32-bit
 * results, so each result is passed through `>>> 0` to turn it back into an
 * unsigned value in the range 0 .. 2^32 - 1.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api; // Node / tests
  } else {
    root.SubnetCalc = api; // Browser global
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_UINT32 = 0xffffffff;

  /** Builds a validation result for failed input. */
  function fail(code, message) {
    return { ok: false, error: { code, message } };
  }

  /**
   * Parses a dotted-decimal IPv4 address ("192.168.1.10") into an unsigned
   * 32-bit integer. Strict: exactly four decimal octets 0..255, no signs,
   * no hex, no inner spaces and no leading zeros (e.g. "010" is rejected
   * because some tools read it as octal, which would silently change the address).
   *
   * @param {string} text
   * @returns {{ok: true, value: number} | {ok: false, error: {code: string, message: string}}}
   */
  function parseIPv4(text) {
    const parts = text.split('.');
    if (parts.length !== 4) {
      return fail(
        'IP_OCTET_COUNT',
        `An IPv4 address has 4 numbers separated by dots, but "${text}" has ${parts.length}.`
      );
    }

    let value = 0;
    for (let i = 0; i < 4; i++) {
      const part = parts[i];
      const position = i + 1;

      if (part === '') {
        return fail('IP_OCTET_EMPTY', `Octet ${position} is empty. Example of a valid address: 192.168.1.10.`);
      }
      if (!/^\d+$/.test(part)) {
        return fail(
          'IP_OCTET_NOT_NUMBER',
          `Octet ${position} ("${part}") must contain digits only (no spaces, signs or letters).`
        );
      }
      if (part.length > 1 && part[0] === '0') {
        return fail(
          'IP_OCTET_LEADING_ZERO',
          `Octet ${position} ("${part}") has a leading zero. Write it as ${Number(part)}.`
        );
      }
      const octet = Number(part);
      if (octet > 255) {
        return fail('IP_OCTET_RANGE', `Octet ${position} is ${part}, but each octet must be between 0 and 255.`);
      }

      // Shift previous octets left by 8 bits and append this one.
      value = ((value << 8) | octet) >>> 0;
    }
    return { ok: true, value };
  }

  /** Converts an unsigned 32-bit integer into dotted-decimal notation. */
  function intToIPv4(value) {
    return [
      (value >>> 24) & 0xff,
      (value >>> 16) & 0xff,
      (value >>> 8) & 0xff,
      value & 0xff,
    ].join('.');
  }

  /**
   * Returns the subnet mask for a prefix length as an unsigned integer.
   * /0 is a special case: in JavaScript `x << 32` equals `x << 0`
   * (the shift count is taken modulo 32), so the formula would give
   * 255.255.255.255 instead of 0.0.0.0.
   */
  function prefixToMask(prefix) {
    if (prefix === 0) return 0;
    return (MAX_UINT32 << (32 - prefix)) >>> 0;
  }

  /** Formats an unsigned 32-bit integer as four 8-bit binary groups. */
  function toBinary(value) {
    return value
      .toString(2)
      .padStart(32, '0')
      .match(/.{8}/g)
      .join('.');
  }

  /**
   * Splits the binary form of a value into its four octets and, inside each
   * octet, into network bits (the first `prefix` bits overall) and host bits.
   * The UI uses this to highlight where the network part ends.
   *
   * @param {number} value unsigned 32-bit integer
   * @param {number} prefix integer 0..32
   * @returns {{network: string, host: string}[]} four octets, 8 bits each
   */
  function splitBinary(value, prefix) {
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
      throw new RangeError(`prefix must be an integer 0..32, got ${prefix}`);
    }
    return toBinary(value)
      .split('.')
      .map((bits, index) => {
        // How many bits of this octet belong to the network part (0..8).
        const networkBitCount = Math.min(8, Math.max(0, prefix - index * 8));
        return { network: bits.slice(0, networkBitCount), host: bits.slice(networkBitCount) };
      });
  }

  /**
   * Parses the prefix part of CIDR notation ("24").
   * @param {string} text already trimmed
   */
  function parsePrefix(text) {
    if (!/^\d+$/.test(text)) {
      return fail('PREFIX_NOT_NUMBER', `The prefix "${text}" must be a whole number from 0 to 32.`);
    }
    if (text.length > 1 && text[0] === '0') {
      return fail('PREFIX_LEADING_ZERO', `The prefix "${text}" has a leading zero. Write it as ${Number(text)}.`);
    }
    const prefix = Number(text);
    if (prefix > 32) {
      return fail('PREFIX_RANGE', `The prefix is ${text}, but an IPv4 prefix must be between 0 and 32.`);
    }
    return { ok: true, value: prefix };
  }

  /**
   * Parses user input in CIDR notation, e.g. "192.168.1.10/24".
   * Whitespace around the whole input and around the slash is ignored;
   * whitespace inside the address or the prefix is an error.
   *
   * @param {string} input
   * @returns {{ok: true, ip: number, prefix: number} | {ok: false, error: {code: string, message: string}}}
   */
  function parseCidr(input) {
    const text = typeof input === 'string' ? input.trim() : '';
    if (text === '') {
      return fail('EMPTY', 'Enter an IPv4 address with a prefix, for example 192.168.1.10/24.');
    }

    const pieces = text.split('/');
    if (pieces.length > 2) {
      return fail('FORMAT', 'Use exactly one slash between the address and the prefix, for example 192.168.1.10/24.');
    }

    const ipText = pieces[0].trim();
    const prefixText = pieces.length === 2 ? pieces[1].trim() : '';

    if (ipText === '') {
      return fail('IP_MISSING', 'Enter an IPv4 address before the slash, for example 192.168.1.10/24.');
    }

    // Validate the address first, so "abc" is reported as a bad address
    // rather than as a missing prefix.
    const ip = parseIPv4(ipText);
    if (!ip.ok) return ip;

    if (prefixText === '') {
      return fail('PREFIX_MISSING', 'Add a prefix after a slash, for example /24.');
    }

    const prefix = parsePrefix(prefixText);
    if (!prefix.ok) return prefix;

    return { ok: true, ip: ip.value, prefix: prefix.value };
  }

  /**
   * Calculates subnet details for an address and a prefix length.
   *
   * Host rules:
   *   /0../30 — first and last addresses are reserved (network and broadcast),
   *             usable hosts = 2^(32 - prefix) - 2.
   *   /31     — RFC 3021 point-to-point link: both addresses are usable,
   *             there is no broadcast address.
   *   /32     — a single host route: 1 usable address, no broadcast.
   *
   * @param {number} ip unsigned 32-bit integer
   * @param {number} prefix integer 0..32
   */
  function calculateSubnet(ip, prefix) {
    if (!Number.isInteger(ip) || ip < 0 || ip > MAX_UINT32) {
      throw new RangeError(`ip must be an unsigned 32-bit integer, got ${ip}`);
    }
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) {
      throw new RangeError(`prefix must be an integer 0..32, got ${prefix}`);
    }

    const mask = prefixToMask(prefix);
    const network = (ip & mask) >>> 0; // keep the network bits, clear host bits
    const lastAddress = (network | ~mask) >>> 0; // set all host bits to 1

    let broadcast;
    let firstHost;
    let lastHost;
    let usableHosts;

    if (prefix === 32) {
      broadcast = null;
      firstHost = network;
      lastHost = network;
      usableHosts = 1;
    } else if (prefix === 31) {
      broadcast = null;
      firstHost = network;
      lastHost = lastAddress;
      usableHosts = 2;
    } else {
      broadcast = lastAddress;
      firstHost = network + 1;
      lastHost = lastAddress - 1;
      // 2 ** n instead of 1 << n: for /0 and /1 the shift would overflow 32 bits.
      usableHosts = 2 ** (32 - prefix) - 2;
    }

    return {
      address: intToIPv4(ip),
      prefix,
      network: intToIPv4(network),
      broadcast: broadcast === null ? null : intToIPv4(broadcast),
      mask: intToIPv4(mask),
      firstHost: intToIPv4(firstHost),
      lastHost: intToIPv4(lastHost),
      usableHosts,
      binary: {
        ip: toBinary(ip),
        mask: toBinary(mask),
        network: toBinary(network),
      },
    };
  }

  return { parseIPv4, intToIPv4, prefixToMask, toBinary, splitBinary, parseCidr, calculateSubnet };
});
