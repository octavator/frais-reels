/*
 * Frais réels engine: pure functions, no DOM, no clock.
 * Dates are 'YYYY-MM-DD' strings, weekdays are 0 = Monday to 6 = Sunday.
 *
 * Official sources, read on 30 December 2026:
 *  [A] Barème 2026 (2025 income), cars, motorbikes, mopeds
 *      https://www.service-public.gouv.fr/particuliers/actualites/A14686
 *  [B] Electric tables as printed in the 2026 tax return notice (2041-ALK)
 *      https://www.impots.gouv.fr/sites/default/files/formulaires/2041-alk/2026/2041-alk_5508.pdf
 *  [C] 10% deduction: 509 € minimum (never more than the salary), 14,555 € maximum
 *      https://www.impots.gouv.fr/particulier/questions/comment-puis-je-beneficier-de-la-deduction-forfaitaire-de-10
 *  [D] Employer refunds are added to taxable pay when frais réels are chosen; frais réels are never
 *      taken off the salary by the taxpayer
 *      https://www.service-public.gouv.fr/particuliers/vosdroits/F1989
 *  [E] 40 km one way, one round trip a day, tolls and parking on top of the barème
 *      https://www.impots.gouv.fr/particulier/frais-de-transport
 *  [F] 7 CV cap (§ 450), barème applied per vehicle, loan interest on top (§ 410)
 *      https://bofip.impots.gouv.fr/bofip/2161-PGP.html
 *  [G] Meals: 5.45 € home meal for 2025, employer share of meal vouchers taken off, boxes 1AJ and 1AK
 *      https://www.impots.gouv.fr/particulier/questions/je-suis-salarie-et-oblige-de-prendre-mes-repas-lexterieur-de-mon-domicile-que
 *  [H] Income tax on 2025 income: scale 0/11/30/41/45 %
 *      https://www.service-public.gouv.fr/particuliers/vosdroits/F1419
 *  [I] Low-income reduction (décote): 897 € alone, 1,483 € for a joint return, minus 45.25% of the tax;
 *      nothing to pay under 61 €
 *      https://www.service-public.gouv.fr/particuliers/vosdroits/F34328
 *  [J] Family quotient cap: 1,807 € per extra half share, 4,262 € for the first child of a lone parent
 *      https://bofip.impots.gouv.fr/bofip/2494-PGP.html/identifiant=BOI-IR-LIQ-20-20-20-20260407
 *  [K] Shares: half a share for each of the first two children, one from the third, half more for a lone parent
 *      https://www.service-public.gouv.fr/particuliers/vosdroits/F2705 and /F35120
 *  [L] Scale, low-income reduction and family caps for 2026 income: finance law for 2027, article 2
 *      (law 2026-1330 of 30 December 2026), read in the text adopted by Parliament. The kilometre scale, the
 *      10% limits, the home meal, the 61 € floor and the apprentice limit for 2026 are not out: 2025 is used.
 *  [M] Apprentices: pay up to 21,622 € is exempt for 2025, only the rest is declared
 *      https://www.service-public.gouv.fr/particuliers/vosdroits/F11249
 *  [N] Union dues: 66% credit up to 1% of the pay, only for employees who did not choose frais réels
 *      https://www.service-public.gouv.fr/particuliers/vosdroits/F1
 *  [O] Carpooling: only the share left to the driver counts; the choice covers all of one person's pay: see [D]
 */
(function (root) {
  'use strict';

  // Each band: [up to km, € per km, fixed €]. The formula covers the whole yearly distance, not a slice of it.
  const band = (l1, a, l2, b, c, d) => [[l1, a, 0], [l2, b, c], [Infinity, d, 0]];
  const car = (a, b, c, d) => band(5000, a, 20000, b, c, d);
  const two = (a, b, c, d) => band(3000, a, 6000, b, c, d);
  const RATES = {
    2025: {
      thermal: { // [A]
        car: { 3: car(0.529, 0.316, 1065, 0.370), 4: car(0.606, 0.340, 1330, 0.407), 5: car(0.636, 0.357, 1395, 0.427), 6: car(0.665, 0.374, 1457, 0.447), 7: car(0.697, 0.394, 1515, 0.470) },
        moto: { 1: two(0.395, 0.099, 891, 0.248), 3: two(0.468, 0.082, 1158, 0.275), 6: two(0.606, 0.079, 1583, 0.343) },
        moped: { 0: two(0.315, 0.079, 711, 0.198) },
      },
      electric: { // [B]
        car: { 3: car(0.635, 0.379, 1278, 0.444), 4: car(0.727, 0.408, 1596, 0.488), 5: car(0.763, 0.428, 1674, 0.512), 6: car(0.798, 0.449, 1748, 0.536), 7: car(0.836, 0.473, 1818, 0.564) },
        moto: { 1: two(0.474, 0.119, 1069, 0.298), 3: two(0.562, 0.098, 1390, 0.330), 6: two(0.727, 0.095, 1900, 0.412) },
        moped: { 0: two(0.378, 0.095, 853, 0.238) },
      },
      flat: { rate: 0.10, min: 509, max: 14555 }, // [C]
      homeMeal: 5.45, // [G]
      apprentice: 21622, // [M]
      tax: { bands: [[11600, 0], [29579, 0.11], [84577, 0.30], [181917, 0.41], [Infinity, 0.45]], // [H]
        relief: { rate: 0.4525, alone: 897, couple: 1483 }, floor: 61, // [I]
        cap: { half: 1807, lone: 4262 } }, // [J]
    },
  };
  // The tax scale of a year is voted months before its kilometre scale is published.
  const TAX = {
    2025: RATES[2025].tax,
    2026: { bands: [[11855, 0], [30230, 0.11], [86438, 0.30], [185919, 0.41], [Infinity, 0.45]], relief: { rate: 0.4525, alone: 915, couple: 1513 }, floor: 61, cap: { half: 1847, lone: 4356 } }, // [L]
  };
  const UNION = { rate: 0.66, most: 0.01 }; // [N]
  const LATEST_RATES = 2025;
  const COMMUTE_CAP_KM = 40; // [E]

  const DAY = 86400000;
  const toMs = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const toIso = (ms) => new Date(ms).toISOString().slice(0, 10); // ms is always a UTC midnight
  const weekday = (iso) => (new Date(toMs(iso)).getUTCDay() + 6) % 7;
  const addDays = (iso, n) => toIso(toMs(iso) + n * DAY);
  const isIso = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && toIso(toMs(s)) === s;
  const cents = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

  /** Easter Sunday, Gregorian calendar (Meeus, Jones, Butcher). */
  function easter(y) {
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
    const g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    return `${y}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
  }
  /** Public holidays of mainland France, plus the two of Alsace-Moselle when asked. */
  function holidays(y, alsace) {
    const e = easter(y);
    const h = { [`${y}-01-01`]: 'Jour de l’An', [addDays(e, 1)]: 'Lundi de Pâques', [`${y}-05-01`]: 'Fête du Travail', [`${y}-05-08`]: 'Victoire de 1945', [addDays(e, 39)]: 'Ascension', [addDays(e, 50)]: 'Lundi de Pentecôte', [`${y}-07-14`]: 'Fête nationale', [`${y}-08-15`]: 'Assomption', [`${y}-11-01`]: 'Toussaint', [`${y}-11-11`]: 'Armistice de 1918', [`${y}-12-25`]: 'Noël' };
    if (alsace) { h[addDays(e, -2)] = 'Vendredi saint'; h[`${y}-12-26`] = 'Saint-Étienne'; }
    return h;
  }

  const num = (v) => { const n = typeof v === 'string' ? parseFloat(v.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')) : Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  const text = (v, d) => (typeof v === 'string' ? v.slice(0, 200) : d || '');
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').slice(0, 2000) : []);
  const pick = (v, all, d) => (all.includes(v) ? v : d);
  const days = (v) => [...new Set(Array.isArray(v) ? v.filter((d) => Number.isInteger(d) && d >= 0 && d < 7) : [])].sort();
  const STATUS = ['trip', 'remote', 'leave', 'off'];
  const COSTS = ['toll', 'parking', 'interest', 'other'];

  /** Who is on the tax return. null: not asked yet. partner null: their income is not known. */
  const household = (h) => (h && typeof h === 'object' ? { couple: !!h.couple, children: Math.min(12, Math.round(num(h.children))), lone: !h.couple && !!h.lone && num(h.children) >= 1, partner: h.couple && h.partner !== null && h.partner !== undefined ? num(h.partner) : null } : null);

  /** Makes any saved or imported value safe to compute with. Unknown keys are dropped. */
  function normalize(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const year = Number.isInteger(r.year) && r.year >= 2020 && r.year <= 2100 ? r.year : LATEST_RATES;
    const start = `${year}-01-01`;
    const inYear = (d) => isIso(d) && d.slice(0, 4) === String(year);
    const id = (x, i, p) => (typeof x.id === 'string' && /^[\w-]{1,40}$/.test(x.id) ? x.id : p + i);
    let vehicles = list(r.vehicles).map((v, i) => ({ id: id(v, i, 'v'), name: text(v.name), type: pick(v.type, ['car', 'moto', 'moped'], 'car'), cv: Math.min(99, Math.round(num(v.cv)) || 5), electric: !!v.electric, cvUnknown: !!v.cvUnknown }));
    if (!vehicles.length) vehicles = [{ id: 'v0', name: 'Ma voiture', type: 'car', cv: 5, electric: false, cvUnknown: false }];
    const veh = (v) => (vehicles.some((x) => x.id === v) ? v : vehicles[0].id);
    let periods = list(r.periods).map((p, i) => ({ id: id(p, i, 'p'), from: inYear(p.from) ? p.from : start, km: num(p.km), vehicleId: veh(p.vehicleId), days: days(p.days), remote: days(p.remote), perWeek: num(p.perWeek) ? Math.min(7, num(p.perWeek)) : null, special: !!p.special, reason: text(p.reason) })).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
    if (!periods.length) periods = [{ id: 'p0', from: start, km: 0, vehicleId: vehicles[0].id, days: [0, 1, 2, 3, 4], remote: [], perWeek: null, special: false, reason: '' }];
    const overrides = {};
    if (r.overrides && typeof r.overrides === 'object') for (const [d, s] of Object.entries(r.overrides)) if (inYear(d) && STATUS.includes(s)) overrides[d] = s;
    const m = r.meals || {}, f = r.refunds || {};
    return {
      version: 2, year, alsace: !!r.alsace, name: text(r.name), salary: num(r.salary), benefits: num(r.benefits), apprentice: num(r.apprentice), dues: num(r.dues), carpool: num(r.carpool), weeksOff: Math.min(52, num(r.weeksOff)), weeksBefore: r.weeksBefore === null || r.weeksBefore === undefined ? null : Math.min(52, num(r.weeksBefore)), household: household(r.household), vehicles, periods,
      leave: list(r.leave).filter((l) => isIso(l.from) && isIso(l.to)).map((l, i) => ({ id: id(l, i, 'l'), from: l.from < l.to ? l.from : l.to, to: l.from < l.to ? l.to : l.from })),
      overrides,
      trips: list(r.trips).map((t, i) => ({ id: id(t, i, 't'), date: inYear(t.date) ? t.date : start, label: text(t.label), km: num(t.km), vehicleId: veh(t.vehicleId) })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
      costs: list(r.costs).map((c, i) => ({ id: id(c, i, 'c'), label: text(c.label), kind: pick(c.kind, COSTS, 'other'), amount: num(c.amount), per: pick(c.per, ['year', 'month', 'day'], 'year') })),
      meals: { mode: pick(m.mode, ['none', 'flat', 'receipts'], 'none'), canteen: !!m.canteen, price: num(m.price), employer: num(m.employer), count: m.count === null || m.count === undefined || m.count === '' ? null : Math.min(366, Math.round(num(m.count))) },
      refunds: { amount: num(f.amount), taxedWithFlat: !!f.taxedWithFlat },
    };
  }

  /** Days a week with a commute, for a usual week of this period. */
  const perWeek = (p) => (p.perWeek !== null ? p.perWeek : p.days.filter((d) => !p.remote.includes(d)).length);

  /** One entry per day of the year, with the reason for its status. `usual` ignores leave and hand edits.
   *  A period known only as "3 days a week" has no dated trips: its weekdays are 'flex'. */
  function buildDays(input) {
    const hol = holidays(input.year, input.alsace), out = [];
    for (let d = `${input.year}-01-01`; d.slice(0, 4) === String(input.year); d = addDays(d, 1)) {
      const w = weekday(d);
      // The first period also covers the days before it: a commute has to start somewhere.
      const period = input.periods.filter((p) => p.from <= d).pop() || input.periods[0];
      const flex = period.perWeek !== null;
      let usual = 'off';
      if (flex ? w < 5 : period.days.includes(w)) usual = hol[d] ? 'holiday' : flex ? 'flex' : period.remote.includes(w) ? 'remote' : 'trip';
      const auto = usual !== 'off' && usual !== 'holiday' && input.leave.some((l) => l.from <= d && d <= l.to) ? 'leave' : usual;
      const status = (!flex && input.overrides[d]) || auto;
      out.push({ date: d, weekday: w, usual, auto, status, edited: status !== auto, holiday: hol[d] || null, period, km: status === 'trip' ? roundTripKm(period) : 0 });
    }
    return out;
  }
  /** Km counted for one working day: one round trip, 40 km each way at most unless circumstances justify more. */
  const roundTripKm = (p) => cents(2 * (p.special ? p.km : Math.min(p.km, COMMUTE_CAP_KM)));

  /**
   * Commuting days per period once the weeks off are taken out.
   * Weeks off are only a number: "5 weeks" at 4 days a week is 20 days. Days switched off one by one in the
   * calendar, and leave ranges, come off as well: they are never absorbed by the weeks.
   * After a change in the year, `weeksBefore` says how many of the weeks fell before it. Without it they are
   * shared in proportion to the length of each period.
   */
  function commuteDays(input, calendar) {
    const rows = input.periods.map((period) => {
      const own = calendar.filter((d) => d.period === period), week = perWeek(period), flex = period.perWeek !== null, share = flex ? week / 5 : 1;
      const count = (f) => own.filter(f).length;
      return {
        period, week, flex, span: week ? own.length : 0,
        dated: flex ? Math.round(count((d) => d.status === 'flex') * share) : count((d) => d.status === 'trip'),
        removed: flex ? [] : own.filter((d) => d.usual === 'trip' && d.status !== 'trip').map((d) => d.date),
      };
    });
    const sum = (k) => rows.reduce((s, r) => s + r[k], 0), span = sum('span');
    const split = input.weeksBefore !== null && rows.length === 2 && rows[0].week && rows[1].week ? Math.min(input.weeksBefore, input.weeksOff) : null;
    rows.forEach((r, i) => { r.weeks = split !== null ? (i ? input.weeksOff - split : split) : span ? (input.weeksOff * r.span) / span : 0; r.exact = r.weeks * r.week; r.undated = Math.floor(r.exact + 1e-9); });
    // Whole days, largest remainders first.
    const target = Math.round(sum('exact'));
    let rest = target - sum('undated');
    for (const r of [...rows].sort((a, b) => (b.exact % 1) - (a.exact % 1))) if (rest > 0 && r.week) { r.undated++; rest--; }
    for (const r of rows) { r.undated = Math.min(r.undated, r.dated); r.days = r.dated - r.undated; r.km = cents(r.days * roundTripKm(r.period)); }
    return { rows, target, removed: rows.flatMap((r) => r.removed), undated: sum('undated'), days: sum('days'), flex: rows.some((r) => r.flex && r.dated) };
  }

  const powerBand = (v) => (v.type === 'car' ? Math.min(7, Math.max(3, v.cv)) : v.type === 'moped' ? 0 : v.cv <= 2 ? 1 : v.cv <= 5 ? 3 : 6);
  /** Barème for one vehicle and its whole yearly distance. */
  function allowance(vehicle, km, ratesYear) {
    const table = RATES[ratesYear || LATEST_RATES][vehicle.electric ? 'electric' : 'thermal'][vehicle.type][powerBand(vehicle)];
    const index = table.findIndex((b) => km <= b[0]);
    const [limit, rate, fixed] = table[index];
    return { km, index, rate, fixed, from: index ? table[index - 1][0] : 0, to: limit, power: powerBand(vehicle), amount: km ? cents(km * rate + fixed) : 0 };
  }

  /** Meals: only the extra cost compared with eating at home. */
  function mealCost(meals, tripDays, homeMeal) {
    const count = meals.count === null ? tripDays : meals.count;
    let each = 0;
    if (meals.mode === 'flat') each = meals.canteen ? 0 : homeMeal - meals.employer;
    if (meals.mode === 'receipts') each = meals.price - homeMeal - meals.employer;
    each = cents(Math.max(0, each));
    return { count: meals.mode === 'none' ? 0 : count, each, amount: meals.mode === 'none' ? 0 : cents(each * count) };
  }
  function flatDeduction(pay, flat) { return cents(Math.min(pay, flat.max, Math.max(flat.min, pay * flat.rate))); }

  /** Family quotient shares: { base, parts }. [K] */
  function shares(h) {
    const base = h.couple ? 2 : 1;
    return { base, parts: base + Math.min(2, h.children) * 0.5 + Math.max(0, h.children - 2) + (h.lone ? 0.5 : 0) };
  }
  const relief = (gross, couple, t) => Math.min(gross, Math.max(0, (couple ? t.relief.couple : t.relief.alone) - t.relief.rate * gross));
  /** Income tax on a household's net taxable income, before any credit. */
  function incomeTax(income, h, taxYear) {
    const t = TAX[taxYear || LATEST_RATES], { base, parts } = shares(h);
    const scale = (n) => { let sum = 0, from = 0; const q = income / n; for (const [to, rate] of t.bands) { if (q > from) sum += (Math.min(q, to) - from) * rate; from = to; } return sum * n; };
    const halves = (parts - base) * 2, most = h.lone ? t.cap.lone + (halves - 2) * t.cap.half : halves * t.cap.half;
    const gross = cents(Math.max(scale(parts), scale(base) - most)), off = cents(relief(gross, h.couple, t)), net = cents(gross - off);
    return { parts, gross, relief: off, due: net < t.floor ? 0 : Math.round(net) };
  }
  /** Tax with the 10%, tax with frais réels. `credit` is lost with frais réels, so it counts for the 10%.
   *  Partner's income unknown: lowest and highest saving up to 100,000 €. */
  function taxEffect(h, taxedFlat, taxedReal, rates, taxYear, credit) {
    if (!h) return null;
    const at = (partner) => { const other = partner - flatDeduction(partner, rates.flat), flat = incomeTax(taxedFlat + other, h, taxYear), real = incomeTax(taxedReal + other, h, taxYear); return { flat: flat.due, real: real.due, saved: flat.due - credit - real.due, parts: flat.parts }; };
    if (!h.couple || h.partner !== null) { const one = at(h.couple ? h.partner : 0); return { ...one, low: one.saved, high: one.saved, range: false }; }
    const all = Array.from({ length: 201 }, (_, i) => at(i * 500)), by = all.map((x) => x.saved);
    const low = Math.min(...by), high = Math.max(...by);
    return { flat: null, real: null, saved: null, parts: all[0].parts, low, high, range: low !== high };
  }
  /** Rough yearly taxable pay from the monthly amount that reaches the bank account. Adds back the tax already
   *  withheld (estimated for one person) and the part of CSG and CRDS that is taxable, about 3.7% of net pay. */
  function fromTakeHome(monthly, taxYear) {
    const want = 12 * num(monthly), f = RATES[LATEST_RATES].flat; let lo = 0, hi = want * 3 + 1;
    for (let i = 0; i < 60; i++) { const pay = (lo + hi) / 2; if (pay / 1.037 - incomeTax(pay - flatDeduction(pay, f), { couple: false, children: 0, lone: false }, taxYear).due < want) lo = pay; else hi = pay; }
    return want ? Math.round(hi / 100) * 100 : 0;
  }

  /** Everything the screens need, from raw input. */
  function compute(raw) {
    const input = normalize(raw);
    const ratesYear = RATES[input.year] ? input.year : LATEST_RATES;
    const rates = RATES[ratesYear], taxYear = TAX[input.year] ? input.year : LATEST_RATES;
    const calendar = buildDays(input);
    const commute = commuteDays(input, calendar);
    const allDated = !commute.undated && !commute.flex; // every commuting day has a date

    // Every km in date order, to know the vehicle's total and the day it changes band.
    const legs = [];
    for (const d of calendar) if (d.km) legs.push({ date: d.date, vehicleId: d.period.vehicleId, km: d.km, commute: true });
    for (const t of input.trips) if (t.km) legs.push({ date: t.date, vehicleId: t.vehicleId, km: t.km, commute: false });
    legs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const vehicles = input.vehicles.map((v) => {
      const mine = legs.filter((l) => l.vehicleId === v.id);
      const sum = (f) => cents(mine.filter(f).reduce((s, l) => s + l.km, 0));
      const crossings = [];
      let run = 0, at = 0;
      if (allDated) for (const l of mine) { run = cents(run + l.km); const now = allowance(v, run, ratesYear).index; if (now > at) crossings.push({ date: l.date, index: now }); at = now; }
      const commuteKm = cents(commute.rows.reduce((s, r) => s + (r.period.vehicleId === v.id ? r.km : 0), 0)), tripKm = sum((l) => !l.commute);
      return { vehicle: v, commuteKm, tripKm, crossings, ...allowance(v, cents(commuteKm + tripKm), ratesYear) };
    });

    const months = Array.from({ length: 12 }, (_, i) => {
      const own = calendar.filter((d) => +d.date.slice(5, 7) === i + 1), count = (s) => own.filter((d) => d.status === s).length;
      return { month: i + 1, trip: count('trip'), remote: count('remote'), leave: count('leave'), km: cents(own.reduce((s, d) => s + d.km, 0)) };
    });
    const tripDays = commute.days;
    const carTotal = cents(vehicles.reduce((s, v) => s + v.amount, 0));
    const workMonths = new Set(calendar.filter((d) => perWeek(d.period)).map((d) => d.date.slice(0, 7))).size;
    const costs = input.costs.map((c) => ({ ...c, total: cents(c.amount * (c.per === 'day' ? tripDays : c.per === 'month' ? workMonths : 1)) }));
    const costTotal = cents(costs.reduce((s, c) => s + c.total, 0));
    const meals = mealCost(input.meals, tripDays, rates.homeMeal);
    const shared = Math.min(input.carpool, cents(carTotal + costs.reduce((s, c) => s + (c.kind === 'other' ? 0 : c.total), 0)));
    const real = cents(carTotal + costTotal - shared + meals.amount + input.dues);

    // Refunds always join the pay with frais réels; with the 10% only when the user says they are taxed there too.
    const refund = input.refunds.amount;
    const exempt = Math.min(input.apprentice, input.salary, rates.apprentice), work = cents(input.salary - exempt + input.benefits);
    const payReal = cents(work + refund);
    const payFlat = cents(work + (input.refunds.taxedWithFlat ? refund : 0));
    const flat = flatDeduction(payFlat, rates.flat);
    const taxedReal = cents(Math.max(0, payReal - real)), taxedFlat = cents(payFlat - flat);
    const gain = cents(taxedFlat - taxedReal);
    const credit = Math.round(UNION.rate * Math.min(input.dues, UNION.most * payFlat));
    const tax = taxEffect(input.household, taxedFlat, taxedReal, rates, taxYear, credit);
    // Losing the union credit can cost more than the extra deduction brings.
    const wins = gain > 0 && !(credit && tax && tax.high <= 0);
    const boxes = (pay) => ({ pay: Math.round(pay - input.benefits), ...(input.benefits ? { benefits: Math.round(input.benefits) } : {}) });
    return {
      input, ratesYear, taxYear, exempt, shared, credit, provisional: ratesYear !== input.year, homeMeal: rates.homeMeal, calendar, commute, allDated, months, workMonths, tripDays, vehicles, carTotal, costs, costTotal, meals, real,
      refund, flat, payReal, payFlat, taxedReal, taxedFlat, gain, winner: wins ? 'real' : gain === 0 && !credit ? 'tie' : 'flat', overPay: real > payReal, tax,
      capped: input.periods.filter((p) => !p.special && p.km > COMMUTE_CAP_KM).map((p) => p.id),
      // What to type in the return: pay in 1AJ (1BJ), costs in 1AK (1BK), never subtracted by hand.
      declare: wins ? { ...boxes(payReal), costs: Math.round(real) } : { ...boxes(payFlat), costs: null },
    };
  }

  /** The same year with another vehicle, for each candidate: what the answer would be if the power were known. */
  function alternatives(raw, vehicleId, patches) {
    const input = normalize(raw);
    return patches.map((patch) => {
      const r = compute({ ...input, vehicles: input.vehicles.map((v) => (v.id === vehicleId ? { ...v, ...patch } : v)) });
      return { patch, real: r.real, gain: r.gain, wins: r.winner === 'real' };
    });
  }

  /** A year worked out from take-home pay can be off: a 13th month, exempt overtime, meal vouchers, the tax rate
   *  of a couple. The same year with the lowest and the highest pay found on ordinary payslips. */
  const payRange = (raw) => { const input = normalize(raw); return [0.85, 1.2].map((k) => compute({ ...input, salary: input.salary * k })); };

  const api = { RATES, LATEST_RATES, COMMUTE_CAP_KM, STATUS, easter, holidays, weekday, addDays, isIso, num, normalize, buildDays, perWeek, commuteDays, roundTripKm, allowance, mealCost, flatDeduction, shares, incomeTax, fromTakeHome, compute, alternatives, payRange, TAX };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FraisReels = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
