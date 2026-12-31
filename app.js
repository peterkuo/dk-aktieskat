'use strict';

(() => {
  const el = id => document.getElementById(id);
  const STORAGE_KEY = 'dk-aktieskat.state.v1';
  const LANG_KEY = 'dk-aktieskat.language';

  const DEFAULT_INPUT = Object.freeze({
    taxYear: '2026',
    married: false,
    principalOre: 15_000_000, // 150,000 DKK
    returnBps: 800,           // 8.0%
    years: 10,
    otherIncomeOre: 0,
    usedAskOre: 0,
    frieMode: 'realisation'
  });

  const SAMPLE_INPUT = Object.freeze({
    taxYear: '2025',
    married: true,
    principalOre: 22_000_000, // 220,000 DKK (exceeds 166,200 DKK ASK cap)
    returnBps: 850,           // 8.5%
    years: 12,
    otherIncomeOre: 4_000_000,
    usedAskOre: 0,
    frieMode: 'realisation'
  });

  let state = loadInitialState();
  let showAllSchedule = false;
  let undoSnapshot = null;
  let toastTimer = 0;

  const language = el('language');
  const dialog = document.querySelector('dialog');
  const toast = el('toast');
  const toastText = el('toastText');
  const toastUndo = el('toastUndo');

  let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
  try { choice ||= matchLanguage(localStorage.getItem(LANG_KEY)); } catch {}

  function currentLang() {
    return choice || detectLanguage(navigator.languages, navigator.language);
  }

  function hasNonDefaultEdits() {
    return (
      state.taxYear !== DEFAULT_INPUT.taxYear ||
      state.married !== DEFAULT_INPUT.married ||
      state.principalOre !== DEFAULT_INPUT.principalOre ||
      state.returnBps !== DEFAULT_INPUT.returnBps ||
      state.years !== DEFAULT_INPUT.years ||
      state.otherIncomeOre !== DEFAULT_INPUT.otherIncomeOre ||
      state.usedAskOre !== DEFAULT_INPUT.usedAskOre ||
      state.frieMode !== DEFAULT_INPUT.frieMode
    );
  }
  globalThis.hasActiveEdits = hasNonDefaultEdits;

  function showToast(message, options = {}) {
    if (!toast || !toastText) return;
    clearTimeout(toastTimer);
    toastText.textContent = String(message ?? '');
    if (options.canUndo && toastUndo) {
      toastUndo.hidden = false;
    } else if (toastUndo) {
      toastUndo.hidden = true;
    }
    if (typeof toast.showPopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      try { toast.showPopover(); } catch {}
    }
    toast.classList.add('show');
    const ms = options.durationMs ?? (options.canUndo ? 4200 : 1800);
    toastTimer = setTimeout(() => {
      toast.classList.remove('show');
      if (toastUndo) toastUndo.hidden = true;
      if (typeof toast.hidePopover === 'function') {
        try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
      }
    }, ms);
  }

  function parseHashState() {
    const rawHash = String(location.hash || '');
    if (!rawHash.startsWith('#s=')) return null;
    const parts = rawHash.slice(3).split('.');
    if (parts.length < 8) return null;
    return normalizeConfig({
      taxYear: parts[0],
      married: parts[1] === '1',
      principalOre: Number(parts[2]),
      returnBps: Number(parts[3]),
      years: Number(parts[4]),
      otherIncomeOre: Number(parts[5]),
      usedAskOre: Number(parts[6]),
      frieMode: parts[7] === 'l' ? 'lager' : 'realisation'
    });
  }

  function encodeHashState(cfg) {
    return '#s=' + [
      cfg.taxYear,
      cfg.married ? '1' : '0',
      cfg.principalOre,
      cfg.returnBps,
      cfg.years,
      cfg.otherIncomeOre,
      cfg.usedAskOre,
      cfg.frieMode === 'lager' ? 'l' : 'r'
    ].join('.');
  }

  function loadInitialState() {
    const fromHash = parseHashState();
    if (fromHash) return fromHash;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return normalizeConfig(DEFAULT_INPUT);
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return normalizeConfig(DEFAULT_INPUT);
      return normalizeConfig(parsed);
    } catch {
      return normalizeConfig(DEFAULT_INPUT);
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: 1, ...state }));
    } catch {
      // Ignore storage restrictions cleanly.
    }
  }

  function formatDkk(ore, lang = currentLang(), showDecimals = false) {
    const dkk = ore / 100;
    const decimals = showDecimals ? 2 : 0;
    try {
      const formatted = new Intl.NumberFormat(lang === 'da' ? 'da-DK' : 'en-GB', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
      }).format(Math.round(dkk));
      return lang === 'da' ? `${formatted} kr.` : `DKK ${formatted}`;
    } catch {
      const rounded = Math.round(dkk);
      return lang === 'da' ? `${rounded} kr.` : `DKK ${rounded}`;
    }
  }

  function formatSignedDkk(ore, lang = currentLang()) {
    const sign = ore > 0 ? '+' : ore < 0 ? '−' : '';
    return sign + formatDkk(Math.abs(ore), lang);
  }

  function formatPct(pct, lang = currentLang()) {
    const fixed = Number(pct || 0).toFixed(1);
    return lang === 'da' ? fixed.replace('.', ',') + '%' : fixed + '%';
  }

  function syncInputsFromState() {
    el('principalInput').value = String(Math.round(state.principalOre / 100));
    el('returnInput').value = String(+(state.returnBps / 100).toFixed(2));
    el('yearsInput').value = String(state.years);
    el('otherIncomeInput').value = String(Math.round(state.otherIncomeOre / 100));
    el('usedAskInput').value = String(Math.round(state.usedAskOre / 100));
  }

  function formatTpl(template, vars) {
    let out = String(template || '');
    for (const [k, v] of Object.entries(vars)) {
      out = out.replaceAll('{' + k + '}', String(v));
    }
    return out;
  }

  function buildVerdictTexts(sim, t, lang) {
    const h = sim.horizon;
    const rateStr = (sim.config.returnBps / 100).toFixed(1);
    const meta = formatTpl(t.verdictMeta, {
      years: h.years,
      rate: lang === 'da' ? rateStr.replace('.', ',') : rateStr,
      year: sim.config.taxYear
    });
    const absDiff = formatDkk(Math.abs(h.advantageAskOre), lang);
    let winnerLabel = t.verdictWinnerTie;
    let subText = t.verdictSubTie;
    if (h.winner === 'ask') {
      winnerLabel = t.verdictWinnerAsk;
      subText = formatTpl(t.verdictSubAsk, { diff: absDiff });
    } else if (h.winner === 'frie') {
      winnerLabel = t.verdictWinnerFrie;
      subText = formatTpl(t.verdictSubFrie, { diff: absDiff });
    }
    return { meta, winnerLabel, subText, diffText: formatSignedDkk(h.advantageAskOre, lang) };
  }

  function render() {
    const lang = currentLang();
    const t = messages[lang];
    const sim = simulateComparison(state);
    state = sim.config;
    const h = sim.horizon;
    const v = buildVerdictTexts(sim, t, lang);

    // Review-due yellow banner (R130)
    const banner = el('lawReviewBanner');
    if (sim.reviewDue) {
      el('lawReviewText').textContent = formatTpl(t.reviewBanner, { due: LAW_META.reviewDue });
      banner.hidden = false;
    } else {
      banner.hidden = true;
    }

    // Active segmented states
    el('year2025Btn').setAttribute('aria-pressed', String(state.taxYear === '2025'));
    el('year2026Btn').setAttribute('aria-pressed', String(state.taxYear === '2026'));
    el('statusSingleBtn').setAttribute('aria-pressed', String(!state.married));
    el('statusMarriedBtn').setAttribute('aria-pressed', String(state.married));
    el('frieRealBtn').setAttribute('aria-pressed', String(state.frieMode === 'realisation'));
    el('frieLagerBtn').setAttribute('aria-pressed', String(state.frieMode === 'lager'));

    for (const btn of document.querySelectorAll('[data-principal]')) {
      btn.classList.toggle('is-active', Number(btn.dataset.principal) * 100 === state.principalOre);
    }
    for (const btn of document.querySelectorAll('[data-return]')) {
      btn.classList.toggle('is-active', Math.round(Number(btn.dataset.return) * 100) === state.returnBps);
    }
    for (const btn of document.querySelectorAll('[data-years]')) {
      btn.classList.toggle('is-active', Number(btn.dataset.years) === state.years);
    }

    el('principalHint').textContent = formatTpl(t.principalHint, {
      cap: formatDkk(sim.askCapOre, lang),
      rem: formatDkk(sim.remainingAskCapOre, lang)
    });

    // Mobile & Desktop Hero Verdict
    const mvBadge = el('mvBadge');
    const winBadge = el('winnerBadge');
    mvBadge.textContent = v.winnerLabel;
    winBadge.textContent = v.winnerLabel;
    mvBadge.classList.toggle('is-frie', h.winner === 'frie');
    winBadge.classList.toggle('is-frie', h.winner === 'frie');

    el('mvMeta').textContent = v.meta;
    el('heroMeta').textContent = v.meta;
    el('mvDiff').textContent = v.diffText;
    el('heroDiff').textContent = v.diffText;
    el('mvSub').textContent = v.subText;
    el('heroSub').textContent = v.subText;
    el('mvAskNet').textContent = formatDkk(h.askStrategyNetOre, lang);
    el('mvFrieNet').textContent = formatDkk(h.frieStrategyNetOre, lang);

    const overflowNote = el('overflowNote');
    if (sim.hasOverflow) {
      overflowNote.textContent = formatTpl(t.verdictOverflow, {
        over: formatDkk(sim.overflowFrieOre, lang),
        ask: formatDkk(sim.askAllocatedOre, lang)
      });
      overflowNote.hidden = false;
      el('askBoxTitle').textContent = t.cardAskMixed;
    } else {
      overflowNote.hidden = true;
      el('askBoxTitle').textContent = t.cardAskTitle;
    }

    // Strategy boxes
    el('askNetOut').textContent = formatDkk(h.askStrategyNetOre, lang);
    el('askNetGainOut').textContent = formatDkk(h.askNetGainOre, lang);
    el('askTaxOut').textContent = formatDkk(h.askStrategyTaxOre, lang);
    el('askEffOut').textContent = formatPct(h.askEffectiveOnGainPct, lang);

    el('frieNetOut').textContent = formatDkk(h.frieStrategyNetOre, lang);
    el('frieNetGainOut').textContent = formatDkk(h.frieNetGainOre, lang);
    el('frieTaxOut').textContent = formatDkk(h.frieStrategyTaxOre, lang);
    el('frieEffOut').textContent = formatPct(h.frieEffectiveOnGainPct, lang);

    // SVG Stacked Bar Chart
    el('barChartTitle').textContent = formatTpl(t.barChartTitle, {
      years: h.years,
      gross: formatDkk(h.grossFinalOre, lang)
    });
    const maxScale = Math.max(1, h.grossFinalOre, h.askStrategyNetOre + h.askStrategyTaxOre, h.frieStrategyNetOre + h.frieStrategyTaxOre);
    const trackW = 560;
    const askNetW = Math.max(0, Math.round((h.askStrategyNetOre / maxScale) * trackW));
    const askTaxW = Math.max(0, Math.min(trackW - askNetW, Math.round((h.askStrategyTaxOre / maxScale) * trackW)));
    const frieNetW = Math.max(0, Math.round((h.frieStrategyNetOre / maxScale) * trackW));
    const frieTaxW = Math.max(0, Math.min(trackW - frieNetW, Math.round((h.frieStrategyTaxOre / maxScale) * trackW)));

    el('svgAskNet').setAttribute('width', String(askNetW));
    el('svgAskTax').setAttribute('x', String(askNetW));
    el('svgAskTax').setAttribute('width', String(askTaxW));
    el('svgAskVal').textContent = formatDkk(h.askStrategyNetOre, lang);

    el('svgFrieNet').setAttribute('width', String(frieNetW));
    el('svgFrieTax').setAttribute('x', String(frieNetW));
    el('svgFrieTax').setAttribute('width', String(frieTaxW));
    el('svgFrieVal').textContent = formatDkk(h.frieStrategyNetOre, lang);

    // Meters
    el('askCapLabel').textContent = formatTpl(t.askCapMeter, { cap: formatDkk(sim.askCapOre, lang) });
    const askCombinedOre = state.usedAskOre + state.principalOre;
    el('askCapMeta').textContent = `${formatDkk(askCombinedOre, lang)} / ${formatDkk(sim.askCapOre, lang)}`;
    const askPct = sim.askCapOre > 0 ? Math.min(100, Math.round((askCombinedOre / sim.askCapOre) * 100)) : 100;
    const askBar = el('askCapBar');
    askBar.style.width = askPct + '%';
    askBar.classList.toggle('is-over', sim.hasOverflow || askCombinedOre > sim.askCapOre);

    el('bracketLabel').textContent = formatTpl(t.bracketMeter, { limit: formatDkk(sim.progressionLimitOre, lang) });
    const frieTaxableGain = Math.max(0, h.frieBracketBaseOre);
    const totalUsedBracket = state.otherIncomeOre + frieTaxableGain;
    el('bracketMeta').textContent = `${formatDkk(totalUsedBracket, lang)} / ${formatDkk(sim.progressionLimitOre, lang)}`;
    const bracketPct = sim.progressionLimitOre > 0 ? Math.min(100, Math.round((totalUsedBracket / sim.progressionLimitOre) * 100)) : 100;
    const bracketBar = el('bracketBar');
    bracketBar.style.width = bracketPct + '%';
    bracketBar.classList.toggle('is-over', totalUsedBracket > sim.progressionLimitOre);
    el('bracketSplit').textContent = formatTpl(t.bracketBreakdown, {
      low: formatDkk(h.frieLowTaxOre, lang),
      high: formatDkk(h.frieHighTaxOre, lang)
    });

    // 1-year snapshot
    const y1 = sim.oneYear;
    el('oneYearTitle').textContent = formatTpl(t.oneYearTitle, { gain: formatDkk(y1.grossGainOre, lang) });
    el('oneYearText').textContent = formatTpl(t.oneYearText, {
      askTax: formatDkk(y1.askTaxOre, lang),
      askPct: formatPct(y1.askEffectivePct, lang).replace('%', ''),
      frieTax: formatDkk(y1.frieTaxOre, lang),
      friePct: formatPct(y1.frieEffectivePct, lang).replace('%', '')
    });

    // Year-by-year schedule (compact 4 milestones on desktop/default so table stays above the fold)
    const rows = sim.schedule;
    let visibleRows = rows;
    if (!showAllSchedule && rows.length > 4) {
      const picks = new Set([1, Math.max(2, Math.round(rows.length * 0.5)), rows.length]);
      visibleRows = rows.filter(r => picks.has(r.year));
    }
    const tbody = el('scheduleBody');
    tbody.textContent = '';
    for (const r of visibleRows) {
      const tr = document.createElement('tr');
      const cells = [
        String(r.year),
        formatDkk(r.grossFinalOre, lang),
        formatDkk(r.askStrategyNetOre, lang),
        formatDkk(r.frieStrategyNetOre, lang),
        formatSignedDkk(r.advantageAskOre, lang)
      ];
      cells.forEach((val, idx) => {
        const td = document.createElement('td');
        if (idx > 0) td.className = 'num';
        td.textContent = val;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    }
    const toggleBtn = el('toggleScheduleBtn');
    toggleBtn.hidden = rows.length <= 4;
    toggleBtn.textContent = showAllSchedule ? t.toggleKeyYears : t.toggleAllYears;
  }

  function translate() {
    const code = currentLang();
    const t = messages[code];
    document.documentElement.lang = code;
    document.documentElement.dir = 'ltr';
    document.title = t.appTitle;
    language.options[0].textContent = t.auto;
    language.value = choice || 'auto';
    for (const id of ['language', 'help', 'close']) {
      const node = el(id);
      if (node) node.setAttribute('aria-label', t[id]);
    }
    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (Object.hasOwn(t, key)) node.textContent = t[key];
    }
    const moreApps = el('moreApps');
    if (moreApps) moreApps.setAttribute('aria-label', t.moreAppsAria);
    const fb = el('feedback');
    if (fb) {
      const ver = typeof RELEASE === 'string' ? RELEASE : '';
      const params = new URLSearchParams({ app: 'dk-aktieskat', v: ver, lang: code });
      fb.setAttribute('href', 'https://peterkuo.github.io/webApps/feedback/?' + params.toString());
    }
    render();
  }

  function switchTab(target) {
    const showDetails = target === 'details';
    el('tabCompare').setAttribute('aria-selected', String(!showDetails));
    el('tabDetails').setAttribute('aria-selected', String(showDetails));
    el('panelInputs').classList.toggle('is-active', !showDetails);
    el('panelResults').classList.toggle('is-active', showDetails);
  }

  function updateAndSave(patch) {
    state = normalizeConfig({ ...state, ...patch });
    saveState();
    render();
  }

  function buildShareSummary(sim, lang, includeUrl = true) {
    const t = messages[lang];
    const h = sim.horizon;
    const v = buildVerdictTexts(sim, t, lang);
    const rateStr = (sim.config.returnBps / 100).toFixed(1);
    const text = formatTpl(t.shareTextTemplate, {
      winner: v.winnerLabel,
      diff: v.diffText,
      principal: formatDkk(sim.config.principalOre, lang),
      rate: lang === 'da' ? rateStr.replace('.', ',') : rateStr,
      years: h.years,
      year: sim.config.taxYear
    });
    if (!includeUrl) return text;
    const base = /^https?:$/.test(location.protocol) ? location.origin + location.pathname : '';
    const hash = encodeHashState(sim.config);
    return base ? `${text} — ${base}${hash}` : text;
  }

  function buildDetailedSummary(sim, lang) {
    const t = messages[lang];
    const h = sim.horizon;
    const v = buildVerdictTexts(sim, t, lang);
    const rateStr = (sim.config.returnBps / 100).toFixed(1);
    return formatTpl(t.summaryTemplate, {
      year: sim.config.taxYear,
      status: sim.config.married ? t.statusMarried : t.statusSingle,
      principal: formatDkk(sim.config.principalOre, lang),
      rate: lang === 'da' ? rateStr.replace('.', ',') : rateStr,
      years: h.years,
      gross: formatDkk(h.grossFinalOre, lang),
      askNet: formatDkk(h.askStrategyNetOre, lang),
      askTax: formatDkk(h.askStrategyTaxOre, lang),
      askPct: formatPct(h.askEffectiveOnGainPct, lang).replace('%', ''),
      frieNet: formatDkk(h.frieStrategyNetOre, lang),
      frieTax: formatDkk(h.frieStrategyTaxOre, lang),
      friePct: formatPct(h.frieEffectiveOnGainPct, lang).replace('%', ''),
      winner: v.winnerLabel,
      diff: v.diffText
    });
  }

  async function copyWithFallback(text, okMsg, failMsg) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        showToast(okMsg);
        return true;
      } catch {
        // Fall through to execCommand fallback (e.g. file:// offline.html).
      }
    }
    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.append(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      showToast(ok ? okMsg : failMsg);
      return ok;
    } catch {
      showToast(failMsg);
      return false;
    }
  }

  async function handleShare() {
    const lang = currentLang();
    const t = messages[lang];
    const sim = simulateComparison(state);
    const hash = encodeHashState(sim.config);
    const shareUrl = /^https?:$/.test(location.protocol) ? location.origin + location.pathname + hash : '';
    const line = buildShareSummary(sim, lang, false);
    const full = buildShareSummary(sim, lang, true);

    if (typeof navigator.share === 'function') {
      try {
        await navigator.share(shareUrl ? { title: document.title, text: line, url: shareUrl } : { title: document.title, text: line });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    await copyWithFallback(full, t.shareCopied, t.shareFailed);
  }

  function escapeCsvCell(val) {
    const s = String(val ?? '');
    const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
    if (/[",\r\n]/.test(safe)) return '"' + safe.replaceAll('"', '""') + '"';
    return safe;
  }

  function exportCsv() {
    const lang = currentLang();
    const t = messages[lang];
    const sim = simulateComparison(state);
    const header = [t.colYear, t.colGross, t.colAsk, t.colFrie, t.colDiff].map(escapeCsvCell).join(',');
    const lines = [header];
    for (const r of sim.schedule) {
      lines.push([
        r.year,
        Math.round(r.grossFinalOre / 100),
        Math.round(r.askStrategyNetOre / 100),
        Math.round(r.frieStrategyNetOre / 100),
        Math.round(r.advantageAskOre / 100)
      ].map(escapeCsvCell).join(','));
    }
    const csv = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.setAttribute('href', url);
    a.setAttribute('download', `dk-aktieskat-${sim.config.taxYear}.csv`);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(t.csvExported);
  }

  // Initialization & Listeners
  el('version').textContent = RELEASE;
  language.add(new Option('', 'auto'));
  for (const [code, text] of Object.entries(messages)) language.add(new Option(text.name, code));

  language.onchange = () => {
    choice = matchLanguage(language.value);
    try {
      if (choice) localStorage.setItem(LANG_KEY, choice);
      else localStorage.removeItem(LANG_KEY);
    } catch {}
    if (location.protocol !== 'file:') {
      const url = new URL(location.href);
      url.searchParams.delete('lang');
      history.replaceState(null, '', url);
    }
    translate();
  };

  window.addEventListener('languagechange', () => { if (!choice) translate(); });
  el('help').onclick = () => dialog.showModal();

  el('tabCompare').onclick = () => switchTab('compare');
  el('tabDetails').onclick = () => switchTab('details');
  el('goDetailsBtn').onclick = () => switchTab('details');

  el('year2025Btn').onclick = () => updateAndSave({ taxYear: '2025' });
  el('year2026Btn').onclick = () => updateAndSave({ taxYear: '2026' });
  el('statusSingleBtn').onclick = () => updateAndSave({ married: false });
  el('statusMarriedBtn').onclick = () => updateAndSave({ married: true });
  el('frieRealBtn').onclick = () => updateAndSave({ frieMode: 'realisation' });
  el('frieLagerBtn').onclick = () => updateAndSave({ frieMode: 'lager' });

  el('principalInput').addEventListener('input', e => {
    updateAndSave({ principalOre: parseDkkToOre(e.target.value) });
  });
  el('returnInput').addEventListener('input', e => {
    const val = Number.parseFloat(e.target.value);
    updateAndSave({ returnBps: Number.isFinite(val) ? Math.round(val * 100) : 0 });
  });
  el('yearsInput').addEventListener('input', e => {
    updateAndSave({ years: clampYears(e.target.value, 1) });
  });
  el('otherIncomeInput').addEventListener('input', e => {
    updateAndSave({ otherIncomeOre: parseDkkToOre(e.target.value) });
  });
  el('usedAskInput').addEventListener('input', e => {
    updateAndSave({ usedAskOre: parseDkkToOre(e.target.value) });
  });

  for (const btn of document.querySelectorAll('[data-principal]')) {
    btn.onclick = () => {
      const val = Number(btn.dataset.principal);
      updateAndSave({ principalOre: clampOre(val * 100, 0) });
      syncInputsFromState();
    };
  }
  for (const btn of document.querySelectorAll('[data-return]')) {
    btn.onclick = () => {
      const val = Number(btn.dataset.return);
      updateAndSave({ returnBps: clampReturnBps(val * 100, 800) });
      syncInputsFromState();
    };
  }
  for (const btn of document.querySelectorAll('[data-years]')) {
    btn.onclick = () => {
      const val = Number(btn.dataset.years);
      updateAndSave({ years: clampYears(val, 10) });
      syncInputsFromState();
    };
  }

  el('loadSampleBtn').onclick = () => {
    const t = messages[currentLang()];
    undoSnapshot = { ...state };
    state = normalizeConfig(SAMPLE_INPUT);
    saveState();
    syncInputsFromState();
    render();
    showToast(t.sampleLoaded, { canUndo: true });
  };

  el('resetBtn').onclick = () => {
    const t = messages[currentLang()];
    undoSnapshot = { ...state };
    state = normalizeConfig(DEFAULT_INPUT);
    saveState();
    syncInputsFromState();
    render();
    showToast(t.resetDone, { canUndo: true });
  };

  toastUndo.onclick = () => {
    if (!undoSnapshot) return;
    state = normalizeConfig(undoSnapshot);
    undoSnapshot = null;
    saveState();
    syncInputsFromState();
    render();
    toast.classList.remove('show');
    toastUndo.hidden = true;
    if (typeof toast.hidePopover === 'function') {
      try { if (toast.matches(':popover-open')) toast.hidePopover(); } catch {}
    }
  };

  el('shareBtn').onclick = handleShare;
  el('mobileShareBtn').onclick = handleShare;
  el('copySummaryBtn').onclick = () => {
    const lang = currentLang();
    const t = messages[lang];
    copyWithFallback(buildDetailedSummary(simulateComparison(state), lang), t.copied, t.copyFailed);
  };
  el('printBtn').onclick = () => window.print();
  el('exportCsvBtn').onclick = exportCsv;
  el('toggleScheduleBtn').onclick = () => {
    showAllSchedule = !showAllSchedule;
    render();
  };

  syncInputsFromState();
  translate();
})();

;(() => {
  const b = typeof document !== 'undefined' && document.getElementById('helpShareApp');
  if (!b || b.dataset.boundShareApp) return;
  b.dataset.boundShareApp = '1';
  b.addEventListener('click', async () => {
    const u = (location.protocol === 'http:' || location.protocol === 'https:') ? (location.origin + location.pathname) : location.href;
    const title = document.title || '';
    try {
      if (navigator.share) { await navigator.share({ title, url: u }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(u); } catch { window.prompt('URL', u); }
  });
})();
