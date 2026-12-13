// 추출한 숫자 + 달력 -> 사이트에 그릴 보고서(report) 객체
// 휴일·조업일수 판정, 가게 vs 공장, 반도체 가격/물량/재고, 자동차·선박, 경기지수 해설을 만든다.

const MAJOR = ["설날", "추석"];
const WEEK = "월화수목금토일";

const r1 = (x) => (x === null || x === undefined || Number.isNaN(x) ? null : Math.round((x + 0) * 10) / 10);
const chg = (cur, prev) => (cur === null || cur === undefined || !prev ? null : r1((cur / prev - 1) * 100));
export const f = (x, unit = "%") => (x === null || x === undefined ? "—" : (x > 0 ? "+" : "") + x.toFixed(1) + unit);
export function ymAdd(ym, k) {
  let [y, m] = ym.split("-").map(Number);
  m += k;
  while (m <= 0) { y -= 1; m += 12; }
  while (m > 12) { y += 1; m -= 12; }
  return `${y}-${String(m).padStart(2, "0")}`;
}
export const label = (ym) => { const [y, m] = ym.split("-"); return `${y.slice(2)}.${+m}월`; };

// ---------- 달력 ----------
export function buildCalendar(months, holidayTable, extra = {}) {
  const h = { ...holidayTable };
  for (const d of extra.remove || []) delete h[d];
  for (const [d, n] of Object.entries(extra.add || {})) h[d] = n;
  const cal = {};
  for (const ym of months) {
    const [y, m] = ym.split("-").map(Number);
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let wk = 0, sat = 0, wkHol = 0, satHol = 0;
    const hol = [];
    for (let d = 1; d <= days; d++) {
      const iso = `${ym}-${String(d).padStart(2, "0")}`;
      const wd = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; // 월=0
      const name = h[iso];
      if (name) hol.push({ date: iso, dow: WEEK[wd], name });
      if (wd < 5) { wk++; if (name) wkHol++; } else if (wd === 5) { sat++; if (name) satHol++; }
    }
    const major = MAJOR.filter((k) => hol.some((x) => x.name.includes(k)));
    cal[ym] = { month: ym, weekdays: wk, weekday_holidays: wkHol, factory_days: wk - wkHol, saturdays: sat - satHol,
      export_workdays_rule: (wk - wkHol) + 0.5 * (sat - satHol), holidays: hol, major };
  }
  return cal;
}

export function workdayVerdict(raw, daily) {
  if (raw === null || raw === undefined || daily === null || daily === undefined) return { tag: "na", text: "판정 불가" };
  const eff = r1(raw - daily);
  const up = daily > 0;
  if ((raw > 0) !== (daily > 0) && Math.abs(daily) >= 0.5) return { tag: "warn", text: "휴일 착시: 조업일수를 빼면 방향이 반대", effect: eff };
  if (Math.abs(daily) < 1 && Math.abs(raw) >= 2) return { tag: "warn", text: "대부분 조업일수 효과(실제는 제자리)", effect: eff };
  if (Math.abs(eff) < Math.max(1.5, 0.15 * Math.abs(raw))) return { tag: up ? "ok" : "bad", text: `실제 ${up ? "증가" : "감소"}(휴일 영향 작음)`, effect: eff };
  if (Math.abs(daily) > Math.abs(raw)) return { tag: up ? "ok" : "bad", text: `조업일수를 빼면 실제 ${up ? "증가" : "감소"}가 더 큼`, effect: eff };
  return { tag: "info", text: "조업일수가 일부 부풀림", effect: eff };
}

// ---------- 수출 ----------
function tradeSection(T, cal) {
  const months = T.months, cur = months[12], prev = months[11], ago = months[0];
  const ex = T.export, prec = ex.precise_total_musd || {};
  const wd = {};
  months.forEach((m, i) => {
    const amt = prec[m] ? prec[m] / 100 : ex.amount[i];
    const d = ex.daily[i];
    const derived = amt && d ? Math.round((amt / d) * 2) / 2 : null;
    const rule = cal[m].export_workdays_rule;
    wd[m] = { derived, rule, used: derived || rule, match: derived === null || Math.abs(derived - rule) < 0.01 };
  });
  const total = (m) => (prec[m] ? prec[m] / 100 : ex.amount[months.indexOf(m)]);
  const dailyChg = (aCur, mCur, aPrev, mPrev) => chg(aCur / wd[mCur].used, aPrev / wd[mPrev].used);
  const tot = {
    cur: total(cur), prev: total(prev), ago: total(ago),
    mom: chg(total(cur), total(prev)), mom_daily: dailyChg(total(cur), cur, total(prev), prev),
    yoy: ex.yoy[12], yoy_daily: chg(ex.daily[12], ex.daily[0]),
    wd_cur: wd[cur].used, wd_prev: wd[prev].used, wd_ago: wd[ago].used,
  };
  tot.mom_verdict = workdayVerdict(tot.mom, tot.mom_daily);
  tot.yoy_verdict = workdayVerdict(tot.yoy, tot.yoy_daily);

  const items = T.items.map((it) => {
    const a = it.amount;
    const row = { name: it.name, amount: a, yoy_series: it.yoy, share: it.share ? it.share[12] : null,
      cur: a[12], prev: a[11], ago: a[0], mom: chg(a[12], a[11]), mom_daily: dailyChg(a[12], cur, a[11], prev),
      yoy: it.yoy[12], yoy_daily: dailyChg(a[12], cur, a[0], ago), yoy_prev_month: it.yoy[11], note: T.notes[it.name] || null };
    row.mom_verdict = workdayVerdict(row.mom, row.mom_daily);
    return row;
  });
  const regions = T.regions.map((r) => {
    const a = r.amount;
    return { name: r.name, cur: a[12], prev: a[11], yoy: r.yoy[12], mom: chg(a[12], a[11]), mom_daily: dailyChg(a[12], cur, a[11], prev),
      amount: a, yoy_series: r.yoy, note: T.notes[r.name] || null };
  });
  const vi = ex.value_index || [], qi = ex.volume_index || [];
  const unit = vi.map((v, i) => (v && qi[i] ? r1((v / qi[i]) * 100) : null));
  const crude = T.price_volume["원유수입추이"] || [];
  crude.forEach((c) => (c["단가_달러_per_톤"] = c["물량_십만톤"] ? Math.round((c["금액"] * 1e8) / (c["물량_십만톤"] * 1e5) * 10) / 10 : null));
  return { months, workdays: wd, total: tot, items, regions, import: T.import, export_series: ex,
    price_volume: { value_yoy: ex.yoy, volume_yoy: ex.volume_yoy, volume: ex.volume, unit_value_index: unit, fx: T.fx, items: T.price_volume } };
}

// ---------- 산업활동 ----------
const IND_SPECS = [
  ["전산업생산", "전체", ["allind_sa", "전산업_mom"], ["allind_raw", "전산업_yoy"]],
  ["광공업생산", "공장", ["allind_sa", "광공업_mom"], ["allind_raw", "광공업_yoy"]],
  ["제조업생산", "공장", ["mfg_sa", "제조업_mom"], ["mfg_raw", "제조업_yoy"]],
  ["광공업출하", "공장", ["mining_sa", "출하_mom"], ["mining_raw", "출하_yoy"]],
  ["제조업재고", "공장", ["mining_sa", "재고_mom"], ["mining_raw", "재고_yoy"]],
  ["서비스업생산", "가게", ["allind_sa", "서비스업_mom"], ["allind_raw", "서비스업_yoy"]],
  ["도소매", "가게", ["svc_sa1", "도소매_mom"], ["svc_raw1", "도소매_yoy"]],
  ["숙박음식", "가게", ["svc_sa1", "숙박음식_mom"], ["svc_raw1", "숙박음식_yoy"]],
  ["소매판매", "가게", ["retail_sa", "소매판매_mom"], ["retail_raw", "소매판매_yoy"]],
  ["내구재", "가게", ["retail_sa", "내구재_mom"], ["retail_raw", "내구재_yoy"]],
  ["준내구재", "가게", ["retail_sa", "준내구재_mom"], ["retail_raw", "준내구재_yoy"]],
  ["비내구재", "가게", ["retail_sa", "비내구재_mom"], ["retail_raw", "비내구재_yoy"]],
  ["대형마트", "가게", ["retail_type_sa", "대형마트_mom"], ["retail_type_raw", "대형마트_yoy"]],
  ["백화점", "가게", ["retail_type_sa", "백화점_mom"], ["retail_type_raw", "백화점_yoy"]],
  ["설비투자", "투자", ["facility_sa", "설비투자_mom"], ["facility_raw", "설비투자_yoy"]],
  ["건설기성", "투자", ["constr_sa", "건설기성_mom"], ["constr_raw", "건설기성_yoy"]],
];

function industrySection(I, cal) {
  const months = I.months, tb = I.tables, cur = months[months.length - 1];
  const get = (t, c, m) => ((tb[t] || {})[m] || {})[c] ?? null;
  const rows = IND_SPECS.map(([name, group, [ts, cs], [tr, cr]]) => {
    const mom = {}, yoy = {};
    for (const m of months) { mom[m] = get(ts, cs, m); yoy[m] = get(tr, cr, m); }
    let cum3 = null;
    if ([0, 1, 2].every((k) => mom[ymAdd(cur, -k)] !== null)) {
      let p = 1;
      for (const k of [0, 1, 2]) p *= 1 + mom[ymAdd(cur, -k)] / 100;
      cum3 = r1((p - 1) * 100);
    }
    const y2 = [yoy[cur], yoy[ymAdd(cur, -1)]];
    return { name, group, mom, yoy, cum3, yoy_avg2: y2.includes(null) ? null : r1((y2[0] + y2[1]) / 2) };
  });
  const by = Object.fromEntries(rows.map((r) => [r.name, r]));
  const major = (m) => (cal[m] ? cal[m].major : []);
  const prev = ymAdd(cur, -1), ago = ymAdd(cur, -12), agoPrev = ymAdd(cur, -13);
  const ctx = { cur, prev, ago, cur_major: major(cur), prev_major: major(prev), ago_major: major(ago), ago_prev_major: major(agoPrev), factory_days: {} };
  for (const m of [cur, prev, ago, agoPrev]) if (cal[m]) ctx.factory_days[m] = cal[m].factory_days;
  const notes = [];
  if (ctx.prev_major.length && !ctx.cur_major.length) notes.push(`지난달(${label(prev)})에 ${ctx.prev_major.join("·")}이 있었다. 명절 달엔 공장은 덜 돌고 가게는 붐비므로, 이번 달 전월비는 공장은 좋아 보이고 가게는 나빠 보이기 쉽다. (전월비는 계절조정으로 명절 효과를 상당 부분 걸러낸 값)`);
  if (ctx.cur_major.length && !ctx.prev_major.length) notes.push(`이번 달(${label(cur)})에 ${ctx.cur_major.join("·")}이 있다. 공장 생산은 눌리고 가게 판매는 늘어나 보이기 쉽다.`);
  if (ctx.ago_major.length && !ctx.cur_major.length) notes.push(`작년 같은 달(${label(ago)})에 ${ctx.ago_major.join("·")} 연휴가 있었다. 그래서 이번 달 전년비는 공장(생산)은 부풀려지고 가게(판매)는 낮게 나온다. 두 달 평균 전년비로 보는 것이 정확하다.`);
  if (ctx.cur_major.length && !ctx.ago_major.length) notes.push(`올해 명절이 이번 달에 있고 작년 같은 달엔 없었다. 공장 전년비는 낮게, 가게 전년비는 높게 나온다.`);
  if (!notes.length) notes.push("이번 달·지난달·작년 같은 달 모두 설·추석이 없어 명절 왜곡은 작다.");
  ctx.notes = notes;

  const sf = [ago, ymAdd(cur, -2), prev, cur].filter((m) => months.includes(m)).map((m) => {
    const r = { month: m, label: label(m), major: major(m), factory_days: cal[m] ? cal[m].factory_days : null,
      holidays: (cal[m] ? cal[m].holidays : []).map((h) => h.name),
      factory_mom: by["광공업생산"].mom[m], store_mom: by["소매판매"].mom[m], factory_yoy: by["광공업생산"].yoy[m], store_yoy: by["소매판매"].yoy[m] };
    for (const k of ["mom", "yoy"]) {
      const a = r["factory_" + k], b = r["store_" + k];
      r["opposite_" + k] = a !== null && b !== null && (a > 0) !== (b > 0);
    }
    return r;
  });
  const pick = (t, c) => Object.fromEntries(months.map((m) => [m, get(t, c, m)]));
  const cli = Object.fromEntries(months.map((m) => [m, { 동행: get("cli", "동행순환", m), 선행: get("cli", "선행순환", m),
    동행_diff: get("cli", "동행순환_diff", m), 선행_diff: get("cli", "선행순환_diff", m),
    확산_광공업: get("cli", "생산확산광공업", m), 확산_서비스: get("cli", "생산확산서비스업", m) }]));
  return { months, rows, context: ctx, store_factory: sf, capacity: pick("capacity", "평균가동률"), inventory_ratio: pick("mining_sa", "재고율"),
    cli, cli_components: I.cli_components, industry: I.industry, semi_inventory: I.semi_inventory,
    retail_car: { mom: pick("retail_sa", "승용차_mom"), yoy: pick("retail_raw", "승용차_yoy") } };
}

// ---------- 반도체 ----------
function semiSection(tr, ind, T) {
  const s = T.semi, it = tr.items.find((i) => i.name === "반도체");
  const out = { export: it, prices: s, industry_month: ind.months[ind.months.length - 1] };
  const texts = [];
  const d5 = s.ddr5 || [], nd = s.nand || [];
  const ddr5Mom = d5.length > 1 ? chg(d5[d5.length - 1], d5[d5.length - 2]) : null;
  const nandMom = nd.length > 1 ? chg(nd[nd.length - 1], nd[nd.length - 2]) : null;
  out.ddr5_mom = ddr5Mom; out.nand_mom = nandMom;
  const vy = it.yoy, py = s.ddr5_yoy;
  if (vy !== null && py !== undefined && py !== null) {
    let t = `수출 ${f(vy)}. 같은 기간 DDR5 고정가 ${f(py)}, NAND ${f(s.nand_yoy)}.`;
    if (s.memory && s.system) t += ` 가격이 급등한 메모리는 ${f(s.memory.yoy)}, 가격 급등이 없는 시스템반도체는 ${f(s.system.yoy)}에 그쳐 증가분 대부분이 메모리 값에서 나왔다.`;
    texts.push({ tag: "ok", title: `작년 대비: ${py >= 0.5 * vy ? "가격이 주도" : "물량이 주도"}`, text: t });
  }
  const dm = it.mom_daily;
  if (dm !== null && ddr5Mom !== null) {
    const avgp = nandMom !== null ? (ddr5Mom + nandMom) / 2 : ddr5Mom;
    let title, tag, why;
    if (dm > 0 && avgp < dm) { title = "지난달 대비: 물량이 주도"; tag = "ok"; why = "가격 상승이 둔화되거나 일부 내렸는데도 늘었으니 물량(출하) 덕이다."; }
    else if (dm > 0) { title = "지난달 대비: 가격이 주도"; tag = "ok"; why = "가격 상승률이 수출 증가율보다 커서 단가 효과가 컸다."; }
    else if (avgp < 0) { title = "지난달 대비: 가격 하락 영향"; tag = "bad"; why = "가격이 내리며 수출이 줄었다."; }
    else { title = "지난달 대비: 물량 감소"; tag = "bad"; why = "가격은 버텼는데 수출이 줄어 덜 팔린 것이다."; }
    texts.push({ tag, title, text: `수출 ${f(it.mom)}(조업일수 보정 일평균 ${f(dm)}). DDR5 ${f(ddr5Mom)}, NAND ${f(nandMom)}. ${why}` });
  }
  const sem = ind.industry["반도체"];
  if (sem) {
    const im = label(ind.months[ind.months.length - 1]);
    let title, tag, why;
    if (sem["재고_mom"] > 0 && sem["출하_mom"] < 0) { title = `${im}: 재고↑ · 출하↓`; tag = "bad"; why = "만든 것보다 덜 팔려 창고에 쌓였다."; }
    else if (sem["재고_mom"] > 0) { title = `${im}: 재고↑ · 출하↑`; tag = "warn"; why = "팔리는 것보다 더 많이 만들고 있다."; }
    else { title = `${im}: 재고↓`; tag = "ok"; why = "재고가 줄어 수급이 빡빡하다."; }
    let t = `생산 ${f(sem["생산_mom"])}, 출하 ${f(sem["출하_mom"])}, 재고 ${f(sem["재고_mom"])}(전년비 ${f(sem["재고_yoy"])}). ${why}`;
    if (sem["재고_yoy"] > sem["출하_yoy"]) t += ` 재고 전년비가 출하 전년비(${f(sem["출하_yoy"])})보다 빠르다: 재고 순환이 나빠지는 신호.`;
    const mi = tr.months, k = mi.indexOf(ind.months[ind.months.length - 1]);
    if (k > 0) {
      const exm = chg(it.amount[k] / tr.workdays[mi[k]].used, it.amount[k - 1] / tr.workdays[mi[k - 1]].used);
      t += ` 같은 달 반도체 수출은 일평균 ${f(exm)}.`;
      out.export_daily_mom_industry_month = exm;
    }
    texts.push({ tag, title, text: t });
  }
  out.texts = texts;
  return out;
}

// ---------- 자동차·선박 ----------
function autoShipSection(tr, ind, T) {
  const a = T.auto, it = tr.items.find((i) => i.name === "자동차"), ship = tr.items.find((i) => i.name === "선박");
  const texts = [];
  if (a["신차"] && a["중고차"]) {
    const dNew = a["신차"].cur - a["신차"].prev, dUsed = a["중고차"].cur - a["중고차"].prev;
    const main = Math.abs(dUsed) > Math.abs(dNew) ? "중고차" : "신차";
    texts.push({ tag: "info", title: `신차 ${f(a["신차"].yoy)} · 중고차 ${f(a["중고차"].yoy)}`,
      text: `전체 ${f(it.yoy)}. 금액 변화는 신차 ${(dNew > 0 ? "+" : "") + dNew.toFixed(1)}억 달러, 중고차 ${(dUsed > 0 ? "+" : "") + dUsed.toFixed(1)}억 달러로 ${main}가 전체 방향을 정했다.` });
  }
  const fuels = ["내연기관", "하이브리드", "전기"].filter((k) => a[k]);
  if (fuels.length) {
    const sum = (key, ks) => ks.reduce((s, k) => s + (a[k] ? a[k][key] : 0), 0);
    const totCur = sum("cur", fuels), totPrev = sum("prev", fuels), eco = sum("cur", ["하이브리드", "전기"]), ecoPrev = sum("prev", ["하이브리드", "전기"]);
    texts.push({ tag: "info", title: "연료별: " + fuels.map((k) => `${k} ${f(a[k].yoy)}`).join(" · "),
      text: `하이브리드+전기 비중 ${Math.round((eco / totCur) * 100)}% (작년 ${Math.round((ecoPrev / totPrev) * 100)}%). 연료별 세 항목 합(${totCur.toFixed(1)})이 전체와 같아 중고차도 연료별 숫자 안에 들어 있다. 중고차 대부분이 내연기관이라면 내연기관 감소의 상당 부분은 중고차 몫이다(추정).` });
  }
  const v = it.mom_verdict;
  texts.push({ tag: v.tag, title: `지난달 대비 ${f(it.mom)} → 일평균 ${f(it.mom_daily)}`, text: `조업일수 ${tr.total.wd_prev}일 → ${tr.total.wd_cur}일. 판정: ${v.text}.` });
  const car = ind.industry["자동차"];
  const im = ind.months[ind.months.length - 1];
  if (car) texts.push({ tag: "info", title: `국내 공장(${label(im)})`,
    text: `자동차 생산 ${f(car["생산_mom"])}(전년비 ${f(car["생산_yoy"])}), 출하 ${f(car["출하_mom"])}, 재고 ${f(car["재고_mom"])}. 내수 승용차 판매 전월비 ${f(ind.retail_car.mom[im])}.` });
  const shipTexts = [
    { tag: "info", title: "인도(통관)되는 날 수출로 잡힌다", text: "배 한 척이 수억 달러라 그달에 몇 척이 인도됐는지가 실적을 좌우한다. 조업일수(일평균) 보정은 의미가 작다. 보도자료엔 인도 척수가 없어 관세청 확정치나 조선사 공시로 확인해야 한다." },
    { tag: ship.yoy > 0 ? "ok" : "bad", title: `전년비 ${f(ship.yoy)} · 전월비 ${f(ship.mom)}`, text: ship.note ? ship.note.headline : "" },
  ];
  const big = tr.months.map((m, i) => [m, ship.yoy_series[i]]).filter(([, y]) => y !== null && Math.abs(y) >= 40);
  if (big.length) shipTexts.push({ tag: "warn", title: "출렁임이 큰 달", text: big.map(([m, y]) => `${label(m)} ${f(y)}`).join(", ") + ". 한두 척의 인도 시점과 작년 같은 달 기저 때문인 경우가 많다." });
  return { auto: a, auto_item: it, auto_texts: texts, ship, ship_texts: shipTexts };
}

// ---------- 카드·경기 ----------
function summaryCards(tr, ind, semi) {
  const t = tr.total, by = Object.fromEntries(ind.rows.map((r) => [r.name, r])), cur = ind.months[ind.months.length - 1], ctx = ind.context;
  const cards = [];
  cards.push({ tab: "mom", tag: t.mom_verdict.tag, verdict: t.mom_verdict.text, title: `${label(tr.months[12])} 수출, 지난달 대비`, value: f(t.mom), text: `조업일수 ${t.wd_prev}일 → ${t.wd_cur}일. 하루 평균으로는 ${f(t.mom_daily)}.` });
  const vl = tr.price_volume.volume_yoy;
  cards.push({ tab: "yoy", tag: t.yoy_verdict.tag, verdict: t.yoy_verdict.text, title: `${label(tr.months[12])} 수출, 작년 대비`, value: f(t.yoy), text: `조업일수 ${t.wd_ago}일 → ${t.wd_cur}일. 일평균 ${f(t.yoy_daily)}. 물량(톤)은 ${f(vl ? vl[12] : null)}.` });
  let r = by["전산업생산"];
  cards.push({ tab: "mom", tag: ctx.prev_major.length || ctx.cur_major.length ? "warn" : r.mom[cur] >= 0 ? "ok" : "bad",
    verdict: ctx.prev_major.length ? "명절 전후 되돌림" : ctx.cur_major.length ? "이번 달 명절 영향" : "실제 변화",
    title: `${label(cur)} 전산업생산, 지난달 대비`, value: f(r.mom[cur]), text: `최근 3개월 누적 ${f(r.cum3)}. ` + (ctx.prev_major.length ? "지난달 명절·반등의 되돌림 성격." : "") });
  r = by["광공업생산"];
  const shift = !!ctx.ago_major.length !== !!ctx.cur_major.length;
  cards.push({ tab: "yoy", tag: shift ? "warn" : "ok", verdict: ctx.ago_major.length && !ctx.cur_major.length ? "작년 명절 기저 → 부풀려짐" : shift ? "명절 이동 영향" : "실제 변화",
    title: `${label(cur)} 광공업생산, 작년 대비`, value: f(r.yoy[cur]), text: shift ? `두 달 평균 전년비 ${f(r.yoy_avg2)}.` : "" });
  r = by["소매판매"];
  cards.push({ tab: "yoy", tag: (r.yoy_avg2 ?? 0) < 0 ? "bad" : "ok", verdict: (r.yoy_avg2 ?? 0) < 0 ? "소비 부진은 실체" : "소비 회복",
    title: `${label(cur)} 소매판매`, value: f(r.mom[cur]), text: `전년비 ${f(r.yoy[cur])}, 명절 이동을 상쇄한 두 달 평균 ${f(r.yoy_avg2)}.` });
  for (const s of semi.texts.slice(0, 3)) cards.push({ tab: "semi", tag: s.tag, verdict: "반도체", title: s.title, value: "", text: s.text });
  const c = ind.cli[cur];
  cards.push({ tab: "mood", tag: (c["선행_diff"] ?? 0) < 0 ? "warn" : "ok", verdict: "경기종합지수",
    title: `동행 ${c["동행"]} (${f(c["동행_diff"], "p")}) · 선행 ${c["선행"]} (${f(c["선행_diff"], "p")})`, value: "", text: "100 위면 추세보다 나은 국면. 선행지수가 내리면 몇 달 뒤 둔화 신호." });
  return cards;
}

function cliTexts(ind) {
  const months = ind.months, cur = months[months.length - 1];
  return ["동행", "선행"].map((k) => {
    const seq = months.map((m) => ind.cli[m][k + "_diff"]).filter((d) => d !== null);
    let n = 0;
    for (let i = seq.length - 1; i >= 0 && seq[i] < 0; i--) n++;
    const lvl = ind.cli[cur][k];
    const comps = ind.cli_components.filter((c) => c["지수"] === k);
    const val = (c) => c.values[cur] ?? 0;
    const neg = [...comps].sort((a, b) => val(a) - val(b)).slice(0, 3);
    const pos = [...comps].sort((a, b) => val(b) - val(a)).slice(0, 2);
    const fmt = (c) => `${c["구성지표"]} ${val(c) > 0 ? "+" : ""}${val(c)}${c["단위"]}`;
    const text = `${lvl} (${f(ind.cli[cur][k + "_diff"], "p")}). ` + (n > 1 ? `${n}개월 연속 하락. ` : n === 1 ? "이번 달 하락 전환. " : "상승 또는 보합. ") +
      (lvl >= 100 ? "100 위: 추세보다 나은 수준. " : "100 아래: 추세보다 약한 수준. ") +
      "끌어내린 것: " + neg.map(fmt).join(", ") + ". 받친 것: " + pos.map(fmt).join(", ") + ".";
    return { tag: n ? "warn" : "ok", title: `${k}지수 순환변동치`, text };
  });
}

export function analyze(T, I, holidayTable, holidayExtra = {}, extra = {}) {
  const months = [...new Set([...T.months, ...I.months, ymAdd(I.months[0], -1)])].sort();
  const cal = buildCalendar(months, holidayTable, holidayExtra);
  const tr = tradeSection(T, cal);
  const ind = industrySection(I, cal);
  const semi = semiSection(tr, ind, T);
  const autoShip = autoShipSection(tr, ind, T);
  const warnings = [...(T.warnings || []), ...(I.warnings || [])];
  const gap = (T.year * 12 + T.month) - (I.year * 12 + I.month);
  if (gap !== 1) warnings.push(`보통은 산업활동 ${I.month}월과 수출입 ${I.month % 12 + 1}월을 함께 봅니다. 올린 파일은 산업활동 ${I.year}.${I.month}월, 수출입 ${T.year}.${T.month}월입니다.`);
  const bad = Object.entries(tr.workdays).filter(([, w]) => !w.match);
  if (bad.length) warnings.push("달력 규칙과 보도자료 역산 조업일수가 다른 달: " + bad.map(([m, w]) => `${label(m)}(달력 ${w.rule}일 / 보도자료 ${w.derived}일)`).join(", ") + ". 임시공휴일이면 data/holidays_extra.json 에 추가하세요.");
  return {
    id: `${T.year}-${String(T.month).padStart(2, "0")}`,
    title: `${I.year}년 ${I.month}월 산업활동 · ${T.year}년 ${T.month}월 수출입`,
    industry_month: I.months[I.months.length - 1], trade_month: T.months[12],
    calendar: cal, trade: tr, industry: ind, semi, auto_ship: autoShip,
    cli_texts: cliTexts(ind), cards: summaryCards(tr, ind, semi), extra,
    sources: [`${T.source} (${T.year}.${T.month})`, `${I.source} (${I.year}.${I.month})`],
    workday_check: Object.entries(tr.workdays).map(([month, v]) => ({ month, ...v })),
    warnings, created: new Date().toISOString(),
  };
}
