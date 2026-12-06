/**
 * ui.js — connects the page to the pure logic in calc.js (window.SubnetCalc).
 * Responsibilities: live recalculation, showing validation errors, rendering
 * results and binary bits, and the persisted light/dark theme toggle.
 */
(function () {
  'use strict';

  const { parseCidr, calculateSubnet, splitBinary, prefixToMask } = window.SubnetCalc;

  const THEME_KEY = 'subnet-calc-theme';
  // Delay before showing an error while the user is still typing,
  // so "192.168." does not flash red on every keystroke.
  const ERROR_DELAY_MS = 600;

  const $ = (id) => document.getElementById(id);
  const form = $('cidr-form');
  const input = $('cidr-input');
  const errorBox = $('cidr-error');
  const resultsCard = $('results');
  const binaryCard = $('binary');
  const hostFormatter = new Intl.NumberFormat('en-US');

  let errorTimer = null;

  // -------------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------------

  /** Writes a value into a result cell; `null` is shown as a muted "None". */
  function setValue(id, value) {
    const el = $(id);
    el.textContent = value === null ? 'None' : value;
    el.classList.toggle('is-none', value === null);
  }

  /**
   * Renders one binary row: four octets, network bits and host bits styled
   * differently. The dot is real text inside its octet (not CSS), so copied
   * text reads "11000000.10101000..." and a line never starts with a dot.
   */
  function renderBits(id, value, prefix) {
    const container = $(id);
    container.replaceChildren(
      ...splitBinary(value, prefix).map(({ network, host }, index) => {
        const octet = document.createElement('span');
        octet.className = 'octet';
        if (network) octet.append(makeSpan('bits-net', network));
        if (host) octet.append(makeSpan('bits-host', host));
        if (index < 3) octet.append(makeSpan('bits-dot', '.'));
        return octet;
      })
    );
  }

  function makeSpan(className, text) {
    const span = document.createElement('span');
    span.className = className;
    span.textContent = text;
    return span;
  }

  /** Explains why a subnet has no broadcast address. */
  function noteFor(prefix) {
    if (prefix === 31) {
      return '/31 is a point-to-point link (RFC 3021): both addresses are usable hosts and there is no broadcast address.';
    }
    if (prefix === 32) {
      return '/32 describes a single host: the address itself is the only usable address and there is no broadcast address.';
    }
    return '';
  }

  /** Renders a successful calculation. ip is an unsigned 32-bit integer. */
  function renderResult(ip, prefix) {
    const r = calculateSubnet(ip, prefix);

    $('result-cidr').textContent = `${r.address}/${r.prefix}`;
    setValue('r-network', r.network);
    setValue('r-broadcast', r.broadcast);
    setValue('r-mask', r.mask);
    setValue('r-hosts', hostFormatter.format(r.usableHosts));
    setValue('r-first', r.firstHost);
    setValue('r-last', r.lastHost);

    const note = noteFor(prefix);
    $('r-note').textContent = note;
    $('r-note').hidden = note === '';

    // The binary rows use the same split so the network/host boundary lines up.
    const network = (ip & prefixToMask(prefix)) >>> 0;
    renderBits('b-ip', ip, prefix);
    renderBits('b-mask', prefixToMask(prefix), prefix);
    renderBits('b-network', network, prefix);

    setStale(false);
  }

  /** Dims old results while the input is invalid, so they are not mistaken for current ones. */
  function setStale(stale) {
    resultsCard.classList.toggle('is-stale', stale);
    binaryCard.classList.toggle('is-stale', stale);
  }

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
    input.setAttribute('aria-invalid', 'true');
  }

  function clearError() {
    clearTimeout(errorTimer);
    errorBox.hidden = true;
    errorBox.textContent = '';
    input.removeAttribute('aria-invalid');
  }

  // -------------------------------------------------------------------------
  // Input handling
  // -------------------------------------------------------------------------

  /**
   * Validates and recalculates.
   * @param {boolean} immediate show an error right away (blur / Enter)
   *                            instead of waiting for the user to pause typing
   */
  function update(immediate) {
    const parsed = parseCidr(input.value);

    if (parsed.ok) {
      clearError();
      renderResult(parsed.ip, parsed.prefix);
      return;
    }

    setStale(true);
    clearTimeout(errorTimer);
    if (immediate) {
      showError(parsed.error.message);
    } else {
      errorTimer = setTimeout(() => showError(parsed.error.message), ERROR_DELAY_MS);
    }
  }

  input.addEventListener('input', () => update(false));
  input.addEventListener('blur', () => update(true));
  form.addEventListener('submit', (event) => {
    event.preventDefault(); // no page reload on Enter
    update(true);
  });

  // -------------------------------------------------------------------------
  // Theme
  // -------------------------------------------------------------------------

  const toggle = $('theme-toggle');
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  function readSavedTheme() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved === 'light' || saved === 'dark' ? saved : null;
    } catch {
      return null; // storage blocked (e.g. some privacy modes)
    }
  }

  function saveTheme(theme) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* the choice just won't persist */
    }
  }

  /** Applies a theme and keeps the toggle's label in sync. */
  function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
    const next = theme === 'dark' ? 'light' : 'dark';
    toggle.setAttribute('aria-label', `Switch to ${next} theme`);
    toggle.title = `Switch to ${next} theme`;
  }

  toggle.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    saveTheme(next);
  });

  // Until the user picks a theme, follow the operating system setting.
  systemDark.addEventListener('change', (event) => {
    if (!readSavedTheme()) applyTheme(event.matches ? 'dark' : 'light');
  });

  applyTheme(readSavedTheme() || (systemDark.matches ? 'dark' : 'light'));

  // Initial calculation for the pre-filled example.
  update(true);
})();
