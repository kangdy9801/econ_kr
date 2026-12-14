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
  const report = {
    id: `${T.year}-${String(T.month).padStart(2, "0")}`,
    title: `${I.year}년 ${I.month}월 산업활동 · ${T.year}년 ${T.month}월 수출입`,
    industry_month: I.months[I.months.length - 1], trade_month: T.months[12],
    calendar: cal, trade: tr, industry: ind, semi, auto_ship: autoShip,
    cli_texts: cliTexts(ind), cards: summaryCards(tr, ind, semi), extra,
    sources: [`${T.source} (${T.year}.${T.month})`, `${I.source} (${I.year}.${I.month})`],
    workday_check: Object.entries(tr.workdays).map(([month, v]) => ({ month, ...v })),
    warnings, created: new Date().toISOString(),
  };
  enrich(report, T, I);
  buildItemDetails(report, T, I);
  report.auto_ship.ship_analysis = shipAnalysis(report);
  applyCauseLines(report);
  report.industry_story = industryStories(report);
  report.investor = investorNotes(report);
  return report;
}

// =====================================================================
// 쉬운 설명용 분석: ① 일한 날(조업일수) ② 수출 요인(조업일수·가격·물량·톤) ③ 생산·출하·재고
// =====================================================================
const ln = Math.log;
// 받침에 따라 조사 고르기: josa("한글날", "이", "가")
export const josa = (w, a, b) => { const t = String(w).replace(/\([^)]*\)|['"’]/g, "").trim(); const c = t.charCodeAt(t.length - 1);
  if (c < 0xac00 || c > 0xd7a3) return w + b; return w + ((c - 0xac00) % 28 ? a : b); };
const pctOf = (ratio) => (ratio === null || ratio === undefined || !Number.isFinite(ratio) ? null : r1((ratio - 1) * 100));
const KIND = { mom: "지난달", yoy: "작년 같은 달" };

function split(rawPct, logs) {
  const total = Object.values(logs).reduce((s, v) => s + (v ?? 0), 0);
  const out = {};
  for (const [k, v] of Object.entries(logs)) out[k] = v === null || total === 0 ? null : r1((rawPct * v) / total);
  return out;
}
function mainDriver(rawPct, parts, names) {
  const same = Object.entries(parts).filter(([k, v]) => v !== null && k !== "rest" && Math.sign(v) === Math.sign(rawPct || 0));
  if (!same.length) return null;
  same.sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const [k, v] = same[0];
  let share = Math.abs(rawPct) > 0 ? Math.round((Math.abs(v) / Math.abs(rawPct)) * 100) : 0;
  if (share > 100) share = null;
  return { key: k, name: names[k], share };
}
const NAMES = { wd: "일한 날(조업일수)", ton: "실어 보낸 무게(톤)", volume: "파는 양(물량)", price: "값(가격)" };

// ---------- ① 일한 날 이야기 ----------
const dowName = (d) => d.dow;
function monthDays(m, cal, wdUsed) {
  const c = cal[m];
  if (!c) return null;
  const wkHol = c.holidays.filter((h) => !["토", "일"].includes(h.dow));
  const satHol = c.holidays.filter((h) => h.dow === "토");
  return { m, weekdays: c.weekdays, off: wkHol, satOff: satHol, sats: c.saturdays, factory: c.factory_days, export: wdUsed ?? c.export_workdays_rule, major: c.major };
}
function describeMonth(d, forExport) {
  const offTxt = d.off.length ? `평일에 쉰 날 ${d.off.length}일(${d.off.map((h) => `${+h.date.slice(8)}일 ${h.name}`).join(", ")})` : "평일에 쉰 날 없음";
  if (!forExport) return `${label(d.m)}: 평일 ${d.weekdays}일 − ${offTxt} = 공장 가동일 ${d.factory}일`;
  return `${label(d.m)}: 평일 ${d.weekdays - d.off.length}일(${offTxt}) + 토요일 ${d.sats}번×0.5일 = ${d.export}일` +
    (d.satOff.length ? ` (토요일 ${d.satOff.map((h) => h.name).join("·")}은 빠짐)` : "");
}
export function workdayStory(kind, tr, ind, cal) {
  const tms = tr.months, tcur = tms[12], tbase = kind === "mom" ? tms[11] : tms[0];
  const ims = ind.months, icur = ims[ims.length - 1], ibase = kind === "mom" ? ims[ims.length - 2] : ind.context.ago;
  const e1 = monthDays(tcur, cal, tr.workdays[tcur].used), e0 = monthDays(tbase, cal, tr.workdays[tbase].used);
  const f1 = monthDays(icur, cal), f0 = monthDays(ibase, cal);
  const ed = e1.export - e0.export, fd = f1.factory - f0.factory;
  const effE = pctOf(e1.export / e0.export), effF = f0.factory ? pctOf(f1.factory / f0.factory) : null;
  const holi = (d) => (d.major.length ? `${d.major.join("·")} 연휴` : d.off.length ? d.off.map((h) => h.name).join("·") : null);
  const lines = [];
  // 수출
  let s = ed === 0 ? `수출: ${label(tcur)}과 ${label(tbase)}의 일한 날이 ${e1.export}일로 같아요. 그래서 일한 날 때문에 생긴 차이는 없어요.`
    : `수출: ${label(tcur)}은 ${e1.export}일, ${label(tbase)}은 ${e0.export}일이라 ${Math.abs(ed)}일 ${ed > 0 ? "더 많아요" : "더 적어요"}. ` +
      `가게 문을 ${ed > 0 ? "더 오래" : "덜"} 연 것처럼, 하는 일이 같아도 수출이 약 ${f(effE)} ${ed > 0 ? "늘어 보여요" : "줄어 보여요"}.`;
  const why = [];
  if (holi(e0) && !holi(e1)) why.push(`${label(tbase)}에는 ${josa(holi(e0), "이", "가")} 있었고 ${label(tcur)}에는 평일 휴일이 없어서예요.`);
  else if (holi(e1) && !holi(e0)) why.push(`${label(tcur)}에 ${josa(holi(e1), "이", "가")} 끼어서 쉬는 날이 많았어요.`);
  else if (holi(e1) && holi(e0)) why.push(`두 달 모두 휴일이 있었어요(${label(tbase)} ${holi(e0)}, ${label(tcur)} ${holi(e1)}).`);
  if (e1.sats !== e0.sats) why.push(`토요일 수가 ${e0.sats}번 → ${e1.sats}번으로 달라요(토요일은 반나절로 셈).`);
  if (e1.weekdays !== e0.weekdays) why.push(`달력의 평일 수도 ${e0.weekdays}일 → ${e1.weekdays}일로 달라요.`);
  lines.push({ who: "수출", text: s + (why.length ? " " + why.join(" ") : ""), detail: [describeMonth(e0, true), describeMonth(e1, true)], diff: ed, effect: effE });
  // 공장
  let t = fd === 0 ? `공장(산업활동): ${label(icur)}과 ${label(ibase)} 모두 ${f1.factory}일 돌았어요. 일한 날 차이는 없어요.`
    : `공장(산업활동): ${label(icur)}은 ${f1.factory}일, ${label(ibase)}은 ${f0.factory}일이라 ${Math.abs(fd)}일 ${fd > 0 ? "더 돌았어요" : "덜 돌았어요"}. 생산이 약 ${f(effF)} ${fd > 0 ? "늘어 보이는" : "줄어 보이는"} 효과예요.`;
  const w2 = [];
  if (f0.major.length && !f1.major.length) w2.push(`${label(ibase)}에 ${f0.major.join("·")} 연휴가 있어서 공장이 쉬었어요. 그래서 ${label(icur)} 숫자가 ${kind === "yoy" ? "크게 좋아 보이는 '기저효과'가 있어요(작년이 낮았던 탓)" : "좋아 보일 수 있어요"}.`);
  if (f1.major.length && !f0.major.length) w2.push(`${label(icur)}에 ${f1.major.join("·")} 연휴가 있어 공장이 쉬었어요. 숫자가 나빠 보여도 휴일 탓일 수 있어요.`);
  if (f1.major.length && f0.major.length) w2.push(`두 달 모두 ${f1.major.join("·")} 연휴가 있었어요.`);
  if (kind === "mom") w2.push("※ 산업활동의 지난달 대비는 '계절조정' 숫자라 명절 효과를 상당히 걸러낸 값이에요.");
  lines.push({ who: "공장", text: t + (w2.length ? " " + w2.join(" ") : ""), detail: [describeMonth(f0, false), describeMonth(f1, false)], diff: fd, effect: effF });
  return { kind, export_from: e0.export, export_to: e1.export, factory_from: f0.factory, factory_to: f1.factory, lines };
}

// ---------- 보도자료 문장에서 '단가(가격)'·'물량' 단서 뽑기 ----------
const KW = /(단가|가격|물량|출하량|수요|판매)/g;
const UPW = /(상승|증가|확대|호조|회복|강세|늘|높은|높아|급등|최대|플러스)/;
const DNW = /(하락|감소|부진|저조|약세|줄|급감|위축|마이너스)/;
export function textClues(headline) {
  if (!headline) return { price: 0, volume: 0, evidence: [] };
  const hits = [];
  let m; KW.lastIndex = 0;
  const all = [];
  while ((m = KW.exec(headline))) all.push({ word: m[1], idx: m.index });
  all.forEach((h, i) => {
    const start = h.idx + h.word.length;
    const stopAt = Math.min(i + 1 < all.length ? all[i + 1].idx : headline.length, start + 14);
    let win = headline.slice(start, stopAt);
    const cut = win.search(/[①②③,，]/);
    if (cut >= 0) win = win.slice(0, cut);
    let d = UPW.test(win) && !DNW.test(win) ? 1 : DNW.test(win) && !UPW.test(win) ? -1 : 0;
    if (UPW.test(win) && DNW.test(win)) d = win.search(UPW) < win.search(DNW) ? 1 : -1;   // 먼저 나온 말
    const before = headline.slice(Math.max(0, h.idx - 22), h.idx);
    if (!d && /높은|비싼/.test(before.split(/[①②③]/).pop())) d = 1;
    h.dir = d; h.win = win.trim();
    hits.push(h);
  });
  // "단가·물량 모두 감소" 처럼 가운뎃점으로 묶인 경우: 다음 단어 방향을 물려받음
  for (let i = hits.length - 2; i >= 0; i--) if (!hits[i].dir && /^[·ㆍ]/.test(hits[i].win)) hits[i].dir = hits[i + 1].dir;
  const kind = (w) => (w === "단가" || w === "가격" ? "price" : "volume");
  const agg = { price: [], volume: [] };
  const evidence = [];
  for (const h of hits) {
    if (!h.dir) continue;
    agg[kind(h.word)].push(h.dir);
    const s = Math.max(0, h.idx - 6), e = Math.min(headline.length, h.idx + h.word.length + 10);
    evidence.push({ kind: kind(h.word), dir: h.dir, text: headline.slice(s, e).replace(/\s+/g, " ").trim() });
  }
  const sum = (a) => (!a.length ? 0 : a.every((x) => x > 0) ? 1 : a.every((x) => x < 0) ? -1 : 2); // 2 = 엇갈림
  return { price: sum(agg.price), volume: sum(agg.volume), evidence };
}
const arrow = (d) => (d === 1 ? "↑" : d === -1 ? "↓" : d === 2 ? "↕" : "");
const clueWord = { price: { 1: "값이 올랐어요", "-1": "값이 내렸어요", 2: "값은 올라간 것과 내려간 것이 섞여 있어요" },
  volume: { 1: "파는 양이 늘었어요", "-1": "파는 양이 줄었어요", 2: "파는 양은 늘어난 것과 줄어든 것이 섞여 있어요" } };

// ---------- ② 수출 요인 ----------
const ITEM_TO_INDUSTRY = { 반도체: "반도체", 자동차: "자동차", 일반기계: "기계장비", 석유제품: "석유정제", 석유화학: "화학제품", 선박: "기타운송장비",
  철강: "1차금속", 디스플레이: "전자부품", 무선통신기기: "통신·방송장비", 컴퓨터: "컴퓨터", 전기기기: "전기장비", 바이오헬스: "의약품",
  섬유: "섬유제품", 비철금속: "1차금속", 이차전지: "전기장비", 자동차부품: "자동차" };

function totalFactor(kind, tr) {
  const ms = tr.months, cur = ms[12], base = kind === "mom" ? ms[11] : ms[0], ex = tr.export_series, wd = tr.workdays;
  const a1 = tr.total.cur, a0 = kind === "mom" ? tr.total.prev : tr.total.ago;
  const w1 = wd[cur].used, w0 = wd[base].used, t1 = ex.volume[12], t0 = ex.volume[kind === "mom" ? 11 : 0];
  const raw = kind === "mom" ? tr.total.mom : tr.total.yoy;
  const r = { kind, base, raw, wd_from: w0, wd_to: w1, wd: pctOf(w1 / w0), ton_from: t0, ton_to: t1, ton_total: pctOf(t1 / t0), ton_daily: pctOf((t1 / w1) / (t0 / w0)),
    price_per_ton: pctOf((a1 / t1) / (a0 / t0)), usd_per_ton_from: Math.round((a0 * 1e8) / (t0 * 1e4)), usd_per_ton_to: Math.round((a1 * 1e8) / (t1 * 1e4)),
    daily_value: pctOf((a1 / w1) / (a0 / w0)) };
  r.parts = split(raw, { wd: ln(w1 / w0), ton: ln((t1 / w1) / (t0 / w0)), price: ln((a1 / t1) / (a0 / t0)) });
  r.main = mainDriver(raw, r.parts, { wd: NAMES.wd, ton: NAMES.ton, price: "톤당 값" });
  return r;
}

function bokFactor(kind, tr) {
  const ms = tr.months, ex = tr.export_series, wd = tr.workdays, vi = ex.value_index || [], qi = ex.volume_index || [];
  let k = -1;
  for (let i = vi.length - 1; i > 0; i--) if (vi[i] && qi[i]) { k = i; break; }
  const j = kind === "mom" ? k - 1 : k - 12;
  if (k < 0 || j < 0 || !vi[j] || !qi[j]) return { latest: k >= 0 ? ms[k] : null, missing_month: ms[12] };
  const w1 = wd[ms[k]].used, w0 = wd[ms[j]].used, p1 = vi[k] / qi[k], p0 = vi[j] / qi[j];
  const raw = pctOf(vi[k] / vi[j]);
  const o = { from: ms[j], to: ms[k], raw, wd: pctOf(w1 / w0), volume_index: pctOf(qi[k] / qi[j]), volume_daily: pctOf((qi[k] / w1) / (qi[j] / w0)), unit_price: pctOf(p1 / p0), missing_month: ms[12] };
  o.parts = split(raw, { wd: ln(w1 / w0), volume: ln((qi[k] / w1) / (qi[j] / w0)), price: ln(p1 / p0) });
  o.main = mainDriver(raw, o.parts, NAMES);
  return o;
}

function itemFactor(kind, it, tr, T, ind) {
  const ms = tr.months, cur = ms[12], b = kind === "mom" ? ms[11] : ms[0], wd = tr.workdays;
  const a1 = it.cur, a0 = kind === "mom" ? it.prev : it.ago, w1 = wd[cur].used, w0 = wd[b].used;
  const raw = kind === "mom" ? it.mom : it.yoy;
  const o = { raw, wd: pctOf(w1 / w0), daily: pctOf((a1 / w1) / (a0 / w0)), price: null, price2: null, volume: null, ton: null, price_src: null };
  const pv = T.price_volume;
  if (it.name === "반도체") {
    const d5 = T.semi.ddr5 || [], nd = T.semi.nand || [];
    if (kind === "mom" && d5.length > 1) { o.price = pctOf(d5[d5.length - 1] / d5[d5.length - 2]); o.price2 = pctOf(nd[nd.length - 1] / nd[nd.length - 2]); }
    if (kind === "yoy" && T.semi.ddr5_yoy !== undefined) { o.price = T.semi.ddr5_yoy; o.price2 = T.semi.nand_yoy ?? null; }
    o.price_src = "D램(DDR5) 고정가격";
  } else if (kind === "yoy" && pv[it.name] && pv[it.name].price_yoy !== undefined) {
    o.price = pv[it.name].price_yoy; o.price_src = "수출단가($/톤)";
    if (pv[it.name].volume_yoy !== undefined) o.ton = pv[it.name].volume_yoy;
  }
  if (o.price !== null) o.volume = pctOf((1 + o.daily / 100) / (1 + o.price / 100));
  o.parts = o.price !== null
    ? split(raw, { wd: ln(w1 / w0), price: ln(1 + o.price / 100), volume: ln((1 + o.daily / 100) / (1 + o.price / 100)) })
    : split(raw, { wd: ln(w1 / w0), rest: ln(1 + o.daily / 100) });
  o.main = o.price !== null ? mainDriver(raw, o.parts, NAMES) : null;
  // 보도자료 문장 단서(작년 같은 달 대비 설명이라 '작년 대비'에만 사용)
  o.clue = kind === "yoy" ? textClues(it.note ? it.note.headline : "") : { price: 0, volume: 0, evidence: [] };
  const indName = ITEM_TO_INDUSTRY[it.name], fi = indName ? ind.industry[indName] : null;
  if (fi) o.factory = { industry: indName, 생산: fi[`생산_${kind}`], 출하: fi[`출하_${kind}`], 재고: fi[`재고_${kind}`] };
  o.easy = itemEasy(kind, it.name, o);
  o.oneline = itemOneLine(o);
  return o;
}

function itemEasy(kind, name, o) {
  if (o.raw === null) return "—";
  const base = KIND[kind];
  const parts = [];
  parts.push(`${base}보다 ${f(o.raw)}.`);
  if (Math.abs(o.wd) >= 0.5) parts.push(`일한 날이 ${o.wd > 0 ? "많아" : "적어"} ${f(o.wd)}는 그냥 따라온 몫이고, 하루 평균으로는 ${f(o.daily)}예요.`);
  const words = [];
  if (o.price !== null) words.push(`값이 ${f(o.price)}${o.price2 !== null && o.price2 !== undefined ? `(낸드 ${f(o.price2)})` : ""}`);
  else if (o.clue && o.clue.price) words.push(`보도자료상 ${clueWord.price[o.clue.price]}`);
  if (o.volume !== null) words.push(`파는 양이 약 ${f(o.volume)}`);
  else if (o.clue && o.clue.volume) words.push(`보도자료상 ${clueWord.volume[o.clue.volume]}`);
  if (o.ton !== null && o.ton !== undefined) words.push(`무게(톤)는 ${f(o.ton)}`);
  if (words.length) parts.push(words.join(", ") + (words[words.length - 1].endsWith("요") ? "." : "예요."));
  if (o.main) parts.push(`→ 주로 '${o.main.name}' 때문이에요${o.main.share ? `(${o.main.share}%)` : ""}.`);
  else if (o.clue && (o.clue.price === 1 || o.clue.volume === 1) && o.raw > 0) parts.push(`→ ${o.clue.price === 1 && o.clue.volume === 1 ? "값도 오르고 양도 늘어서" : o.clue.price === 1 ? "주로 값이 올라서" : "주로 많이 팔아서"} 늘었어요.`);
  else if (o.clue && (o.clue.price === -1 || o.clue.volume === -1) && o.raw < 0) parts.push(`→ ${o.clue.price === -1 && o.clue.volume === -1 ? "값도 내리고 양도 줄어서" : o.clue.price === -1 ? "주로 값이 내려서" : "주로 덜 팔려서"} 줄었어요.`);
  else if (Math.abs(o.daily) < 1 && Math.abs(o.raw) >= 2) parts.push("→ 하루 평균은 거의 그대로라, 대부분 일한 날 차이 때문이에요.");
  else if (o.daily !== null && Math.abs(o.daily) >= 1) parts.push(`→ 일한 날 차이를 빼고 봐도 실제로 ${o.daily > 0 ? "늘었어요" : "줄었어요"}${o.raw * o.daily < 0 ? "(겉보기와 방향이 반대예요!)" : ""}. 값과 양을 나눌 숫자는 보도자료에 없어요.`);
  if (o.factory && o.factory.출하 !== null && o.factory.출하 !== undefined) parts.push(`(공장 출하 ${f(o.factory.출하)}, 한 달 전 기준)`);
  return parts.join(" ");
}

// 품목 한 줄 요약
function itemOneLine(o) {
  if (o.raw === null) return "자료 없음";
  const up = o.raw > 0, d = up ? "늘었어요" : "줄었어요";
  if (o.main) {
    const why = { price: up ? "값이 올라서" : "값이 내려서", volume: up ? "많이 팔아서" : "덜 팔려서", wd: up ? "일한 날이 많아서" : "일한 날이 적어서" }[o.main.key];
    const side = o.main.key === "price" && o.volume !== null && Math.abs(o.volume) >= 1 ? ` (양도 ${o.volume > 0 ? "늘었어요" : "줄었어요"}: ${f(o.volume)})` : "";
    return `${why} ${d}${side}`;
  }
  const c = o.clue || {};
  if (up && (c.price === 1 || c.volume === 1)) return `${c.price === 1 && c.volume === 1 ? "값도 오르고 많이 팔아서" : c.price === 1 ? "값이 올라서" : "많이 팔아서"} ${d} (보도자료)`;
  if (!up && (c.price === -1 || c.volume === -1)) return `${c.price === -1 && c.volume === -1 ? "값도 내리고 덜 팔려서" : c.price === -1 ? "값이 내려서" : "덜 팔려서"} ${d} (보도자료)`;
  if (Math.abs(o.daily) < 1 && Math.abs(o.raw) >= 2) return `${up ? "늘어 보이지만" : "줄어 보이지만"} 일한 날 차이 때문이고 실제로는 제자리예요`;
  if (o.raw * o.daily < 0) return `겉으론 ${up ? "늘었" : "줄었"}지만, 일한 날을 빼면 실제로는 ${o.daily > 0 ? "늘었어요" : "줄었어요"} (${f(o.daily)})`;
  return `일한 날을 빼도 실제로 ${d} (하루 평균 ${f(o.daily)})`;
}

function factorTexts(kind, r, bok, fac, im) {
  const t = [];
  const won = (x) => x.toLocaleString("ko-KR");
  t.push({ tag: "info", title: "쉽게 말하면", text: "수출 금액은 '일한 날 × 하루에 판 양 × 하나당 값'이에요. 셋 중 무엇이 많이 변했는지 보면 수출이 왜 늘었는지(줄었는지) 알 수 있어요." });
  t.push({ tag: r.main && r.main.key === "wd" ? "warn" : "ok", title: `${KIND[kind]} 대비 수출 ${f(r.raw)}: 이렇게 나뉘어요`,
    text: `일한 날 ${f(r.parts.wd, "%p")} + 실어 보낸 무게 ${f(r.parts.ton, "%p")} + 톤당 값 ${f(r.parts.price, "%p")}. ` +
      `일한 날은 ${r.wd_from}일 → ${r.wd_to}일, 하루에 실어 보낸 무게는 ${f(r.ton_daily)}, 1톤에 ${won(r.usd_per_ton_from)}달러 → ${won(r.usd_per_ton_to)}달러(${f(r.price_per_ton)}). ` +
      (r.main ? `가장 큰 이유는 '${r.main.name}'이에요${r.main.share ? `(${r.main.share}%)` : "(반대로 끌어내린 요인을 메우고도 남았어요)"}.` : "여러 이유가 서로 반대로 움직였어요.") });
  if (bok.raw !== undefined) t.push({ tag: "info", title: `한국은행 물량지수로 다시 보기 (${label(bok.from)} → ${label(bok.to)})`,
    text: `금액 ${f(bok.raw)} = 일한 날 ${f(bok.parts.wd, "%p")} + 파는 양 ${f(bok.parts.volume, "%p")} + 값 ${f(bok.parts.price, "%p")}. 물량지수 ${f(bok.volume_index)}, 단가지수 ${f(bok.unit_price)}. ` +
      `물량지수는 무게가 아니라 '얼마어치를 몇 개' 팔았는지라서, 가볍고 비싼 반도체의 양도 잘 잡아요. ${label(bok.missing_month)} 지수는 아직 발표 전이에요.` });
  else t.push({ tag: "info", title: "한국은행 물량지수", text: `${label(bok.missing_month)} 물량·단가지수는 한 달 늦게 나와 아직 없어요. 최근 값은 ${bok.latest ? label(bok.latest) : "—"}까지예요.` });
  const pp = fac[`생산_${kind}`], ss = fac[`수출출하_${kind}`];
  if (pp !== null) t.push({ tag: "info", title: `공장에서 본 양 (${label(im)})`, text: `공장 생산 ${f(pp)}, 수출로 내보낸 양(수출출하) ${f(ss)}. 얼마나 만들고 얼마나 팔았는지를 직접 센 숫자예요(수출보다 한 달 앞).` });
  t.push({ tag: "info", title: "톤(무게)과 물량(양)이 다른 이유", text: "톤은 무게라서 석유·철강처럼 무거운 물건이 크게 좌우해요. 반도체는 아주 가볍지만 비싸서, 반도체가 많이 팔리면 '톤당 값'이 올라가요. 그래서 톤당 값이 오른 건 진짜 값 상승 + 비싼 물건 비중 증가가 섞인 거예요." });
  return t;
}

// ---------- ③ 생산 · 출하 · 재고 ----------
const TH = 0.5;
const dir = (x) => (x === null || x === undefined ? null : x > TH ? 1 : x < -TH ? -1 : 0);
export function stockFlow(p, s, i) {
  const P = dir(p), S = dir(s), I = dir(i);
  if (P === null || S === null) return { tag: "na", label: "자료 없음", text: "" };
  if (I === null) {
    const lb = P > 0 && S > 0 ? "더 만들고 더 내보냄" : P < 0 && S < 0 ? "덜 만들고 덜 내보냄" : P > 0 && S < 0 ? "더 만들었지만 덜 내보냄" : P < 0 && S > 0 ? "덜 만들었지만 더 내보냄" : P || S ? (P ? (P > 0 ? "더 만듦" : "덜 만듦") : (S > 0 ? "더 내보냄" : "덜 내보냄")) : "큰 변화 없음";
    return { tag: "info", label: lb, text: "이 업종은 재고 숫자가 발표되지 않아 만든 양과 내보낸 양만 비교했어요." };
  }
  const pa = Math.abs(p), sa = Math.abs(s);
  if (I > 0) {
    if (S < 0 && P < 0) return { tag: "bad", label: "덜 팔려서 쌓임", text: "덜 만들었는데도 팔리는 게 더 줄어서 창고에 남았어요(사 가는 사람이 줄었어요)." };
    if (S < 0) return { tag: "bad", label: "많이 만들었는데 덜 팔려 쌓임", text: "더 만들었는데 덜 팔려서 창고에 쌓였어요." };
    if (S > 0 && P > 0) return pa > sa
      ? { tag: "warn", label: "많이 만들어서 쌓임", text: "잘 팔리긴 했지만 그보다 더 많이 만들어서 남은 게 창고로 갔어요(미리 쌓아 두는 중일 수도 있어요)." }
      : { tag: "warn", label: "잘 팔리는데도 쌓임", text: "많이 만들고 많이 팔았는데 재고도 늘었어요. 앞으로 팔 물건을 미리 쌓는 중일 수 있어요." };
    if (S > 0) return { tag: "info", label: "더 팔렸는데 재고도 늘어남", text: "덜 만들고 더 팔았는데 재고가 늘어난 드문 경우예요. 계산 방식 차이일 수 있어요." };
    return P > 0 ? { tag: "warn", label: "더 만든 만큼 쌓임", text: "파는 양은 그대로인데 더 만들어서 쌓였어요." }
                 : { tag: "bad", label: "안 팔려서 쌓임", text: "파는 양이 늘지 않아 쌓였어요." };
  }
  if (I < 0) {
    if (S > 0 && P > 0) return sa >= pa
      ? { tag: "ok", label: "많이 만들고 더 많이 팔아 재고 감소", text: "만든 것보다 더 많이 팔려서 창고가 비었어요(잘 팔리는 중)." }
      : { tag: "ok", label: "많이 만들고 많이 팔아 재고 감소", text: "많이 만들고 많이 팔아서 재고가 줄었어요." };
    if (S > 0) return { tag: "ok", label: "덜 만들었는데 잘 팔려 재고 소진", text: "덜 만들었는데 더 팔려서 창고에 있던 걸 꺼내 팔았어요." };
    if (S < 0 && P < 0) return pa >= sa
      ? { tag: "info", label: "덜 만들어서 출하·재고 모두 감소", text: "만드는 양을 많이 줄여서 파는 것도, 남은 것도 줄었어요(공급을 줄인 경우)." }
      : { tag: "warn", label: "덜 팔렸지만 생산을 줄여 재고 감소", text: "덜 팔렸지만 만드는 양을 줄여 창고를 비웠어요(재고 정리)." };
    if (S < 0) return { tag: "info", label: "덜 팔렸는데 재고도 감소", text: "더 만들었는데 덜 팔리고 재고도 줄어든 드문 경우예요. 계산 방식 차이일 수 있어요." };
    return { tag: "ok", label: "재고 감소", text: P < 0 ? "만드는 양을 줄여 재고를 덜어냈어요." : "파는 양이 비슷한 가운데 재고가 줄었어요." };
  }
  if (P < 0 && S < 0) return pa >= sa ? { tag: "info", label: "덜 만들어서 덜 출하", text: "만드는 양이 줄어서 파는 양도 줄었어요(공급 쪽 이유)." }
                                      : { tag: "warn", label: "덜 팔려서 덜 만듦", text: "덜 팔려서 만드는 양도 맞춰 줄였어요(수요 쪽 이유)." };
  if (P > 0 && S > 0) return { tag: "ok", label: "만든 만큼 팔림", text: "더 만든 만큼 더 팔려서 재고는 그대로예요." };
  return { tag: "info", label: "재고 그대로", text: "창고에 남은 양이 거의 그대로예요." };
}

function stockSection(ind, tables) {
  const ms = ind.months, im = ms[ms.length - 1];
  const g = (tb, c, m) => ((tables[tb] || {})[m] || {})[c] ?? null;
  const series = ms.map((m) => ({ month: m, 생산: g("mining_sa", "생산", m), 출하: g("mining_sa", "출하", m), 재고: g("mining_sa", "재고", m), 재고율: g("mining_sa", "재고율", m),
    생산_mom: g("mining_sa", "생산_mom", m), 출하_mom: g("mining_sa", "출하_mom", m), 재고_mom: g("mining_sa", "재고_mom", m),
    생산_yoy: g("mining_raw", "생산_yoy", m), 출하_yoy: g("mining_raw", "출하_yoy", m), 재고_yoy: g("mining_raw", "재고_yoy", m) }));
  series.forEach((r) => { r.flow_mom = stockFlow(r.생산_mom, r.출하_mom, r.재고_mom); r.flow_yoy = stockFlow(r.생산_yoy, r.출하_yoy, r.재고_yoy); });
  const industries = Object.entries(ind.industry).filter(([n]) => !["총지수", "전기·가스업"].includes(n)).map(([name, v]) => ({
    name, weight: v["재고가중치"], 생산_mom: v["생산_mom"], 출하_mom: v["출하_mom"], 재고_mom: v["재고_mom"], 생산_yoy: v["생산_yoy"], 출하_yoy: v["출하_yoy"], 재고_yoy: v["재고_yoy"],
    flow_mom: stockFlow(v["생산_mom"], v["출하_mom"], v["재고_mom"]), flow_yoy: stockFlow(v["생산_yoy"], v["출하_yoy"], v["재고_yoy"]) }));
  const si = ind.semi_inventory || {};
  const semi = ms.filter((m) => si[m]).map((m) => ({ month: m, 생산_mom: g("mfg_sa", "반도체_mom", m), 생산_yoy: g("mfg_raw", "반도체_yoy", m), 재고_mom: si[m]["재고_mom"], 재고_yoy: si[m]["재고_yoy"] }));
  const counts = { mom: {}, yoy: {} };
  for (const r of industries) for (const k of ["mom", "yoy"]) { const l = r["flow_" + k].label; if (l !== "자료 없음") counts[k][l] = (counts[k][l] || 0) + 1; }
  return { month: im, series, industries, semi, current: series[series.length - 1], counts };
}

export function enrich(report, T, I) {
  const tr = report.trade, ind = report.industry;
  const fac = (() => { const m = ind.months[ind.months.length - 1], g = (t, c) => ((I.tables[t] || {})[m] || {})[c] ?? null;
    return { month: m, 생산_mom: g("mining_sa", "생산_mom"), 수출출하_mom: g("mining_sa", "수출출하_mom"), 생산_yoy: g("mining_raw", "생산_yoy"), 수출출하_yoy: g("mining_raw", "수출출하_yoy") }; })();
  const ex = tr.export_series, ms = tr.months;
  const base = (arr) => (arr && arr[0] ? arr.map((v) => (v ? r1((v / arr[0]) * 100) : null)) : null);
  const perTon = ms.map((m, i) => (ex.volume && ex.volume[i] ? ex.amount[i] / ex.volume[i] : null));
  const vi = ex.value_index || [], qi = ex.volume_index || [];
  const unitIdx = vi.map((v, i) => (v && qi[i] ? v / qi[i] : null));
  // 작년 대비 시계열(금액·톤·톤당 값)
  const yoyTon = ex.volume_yoy || [], yoyAmt = ex.yoy || [];
  const yoyPerTon = yoyAmt.map((a, i) => (a !== null && yoyTon[i] !== null && yoyTon[i] !== undefined ? pctOf((1 + a / 100) / (1 + yoyTon[i] / 100)) : null));
  const chart = { months: ms, 금액: base(ex.amount), 톤: base(ex.volume), 톤당가격: base(perTon), 물량지수: base(qi), 단가지수: base(unitIdx), 조업일수: ms.map((m) => tr.workdays[m].used),
    yoy_금액: yoyAmt, yoy_톤: yoyTon, yoy_톤당가격: yoyPerTon };
  const s = T.semi, pm = s.price_months || [], semiItem = tr.items.find((i) => i.name === "반도체");
  let semiChart = null;
  if (pm.length > 1 && semiItem) {
    const val = pm.map((m) => semiItem.amount[ms.indexOf(m)] / tr.workdays[m].used);
    const b = (arr) => arr.map((v) => r1((v / arr[0]) * 100));
    const v = b(val), d = b(s.ddr5), n = b(s.nand);
    semiChart = { months: pm, 하루수출액: v, DDR5: d, NAND: n, 추정물량: v.map((x, i) => r1((x / d[i]) * 100)) };
  }
  report.factors = { chart, semi_chart: semiChart, factory: fac };
  for (const k of ["mom", "yoy"]) {
    const r = totalFactor(k, tr), bok = bokFactor(k, tr);
    report.factors[k] = { total: r, bok, text: factorTexts(k, r, bok, fac, fac.month),
      items: tr.items.map((it) => ({ name: it.name, ...itemFactor(k, it, tr, T, ind) })),
      workdays: workdayStory(k, tr, ind, report.calendar) };
  }
  report.stock = stockSection(ind, I.tables);
  const st = report.stock.current;
  report.cards.splice(2, 0,
    ...["mom", "yoy"].map((k) => { const r = report.factors[k].total;
      return { tab: k, tag: r.main && r.main.key === "wd" ? "warn" : "info", verdict: `수출이 변한 이유(${KIND[k]} 대비)`,
        title: r.main ? `${josa(r.main.name, "이", "가")} 가장 큰 이유` : "이유가 엇갈림", value: f(r.raw),
        text: `일한 날 ${f(r.parts.wd, "%p")}, 실어 보낸 무게 ${f(r.parts.ton, "%p")}, 톤당 값 ${f(r.parts.price, "%p")}` }; }),
    { tab: "mom", tag: st.flow_mom.tag, verdict: `공장 창고(${label(st.month)}, 지난달 대비)`, title: st.flow_mom.label, value: "",
      text: `생산 ${f(st.생산_mom)}, 출하 ${f(st.출하_mom)}, 재고 ${f(st.재고_mom)}. ${st.flow_mom.text}` });
  return report;
}

// =====================================================================
// 품목 세부: 자동차 → 신차·중고차 → 내연·하이브리드·전기 처럼 아래로 내려가며 평가
// =====================================================================
const numK = (s) => { const t = String(s).replace(/,/g, "").replace(/△\s*/, "-").trim(); const v = parseFloat(t); return Number.isFinite(v) ? v : null; };
const REGION = { "美": "미국", "中": "중국", "亞": "아세안·아시아", "日": "일본", "EU": "EU", "CIS": "CIS", "중남미": "중남미", "인도": "인도", "중동": "중동" };

// "a → b(c%)" 한 조각
function seg(t) {
  const m = t.match(/([\d.,]+)\s*→\s*([\d.,]+)\s*\(\s*([△+\-]?\s*[\d.,]+)\s*%\s*\)/);
  return m ? { ago: numK(m[1]), cur: numK(m[2]), yoy: numK(m[3]) } : null;
}
function splitNames(s) {
  const parts = s.split("/").map((x) => x.trim());
  return parts;
}
function parseSplits(text) {
  const out = [];
  const re = /↳\s*([^:↳]+?)\s*수출액(?:\s*\/\s*증감률)?(?:\s*\(억 달러\))?\s*:\s*([^↳]+)/g;
  let m;
  while ((m = re.exec(text))) {
    const names = splitNames(m[1].trim());
    const segs = m[2].split(/\s\/\s/).map(seg).filter(Boolean);
    if (!segs.length) continue;
    const rows = segs.map((s, i) => ({ name: names[i] || names[names.length - 1], ...s }));
    out.push({ title: names.length > 1 ? names.join(" · ") : names[0], rows });
  }
  return out;
}
function parseTotal(text) {
  const m = text.match(/\(\s*[’‘']?\d{2}\.\d{1,2}\.?\s*\)\s*([\d.,]+)\s*\(([△+\-]?[\d.,]+)%\)\s*→\s*\(\s*[’‘']?\d{2}\.\d{1,2}\.?\s*\)\s*([\d.,]+)\s*\(([△+\-]?[\d.,]+)%\)/);
  return m ? { ago: numK(m[1]), ago_yoy: numK(m[2]), cur: numK(m[3]), yoy: numK(m[4]) } : null;
}
function parseRegions(text) {
  if (!/\d{1,2}\.1\s*[~∼]\s*\d{1,2}일/.test(text)) return null;
  const rows = [];
  const re = /\(([^()]{1,6})\)\s*([\d.,]+)\s*\(\s*([△+\-]?\s*[\d.,]+)\s*%\s*\)/g;
  let m;
  while ((m = re.exec(text))) {
    const cur = numK(m[2]), yoy = numK(m[3]);
    rows.push({ name: REGION[m[1]] || m[1], cur, yoy, ago: yoy !== null && yoy > -100 ? Math.round((cur / (1 + yoy / 100)) * 10) / 10 : null });
  }
  const p = text.match(/(\d{1,2}\.1\s*[~∼]\s*\d{1,2}일)/);
  return rows.length ? { title: `어디로 팔았나 (${p ? p[1].replace(/\s/g, "") : "월중"} 누계, 상위 지역)`, rows } : null;
}
function parsePriceChains(text) {
  const out = [];
  for (const line of text.split(/\s*\n\s*/)) {
    const re = /([가-힣A-Za-z][가-힣A-Za-z0-9\s\/·]*?)\s*\(([^)]*)\)\s*[:：]/g;
    const heads = [];
    let m;
    while ((m = re.exec(line))) heads.push({ label: m[1].trim(), unit: m[2], start: m.index, end: re.lastIndex });
    heads.forEach((h, i) => {
      const body = line.slice(h.end, i + 1 < heads.length ? heads[i + 1].start : line.length);
      if (/수출액/.test(h.label) || !body.includes("→")) return;
      if (!/가격|단가|원\/휘발/.test(h.label) && !/\$/.test(h.unit)) return;
      const chains = body.split(/\s\/\s/);
      const head = h.label.replace(/가격\s*추이|가격|수출단가|단가|고정|국제/g, "").trim();
      const names = chains.length > 1 ? head.split("/").map((x) => x.trim()) : [h.label.replace(/\s*가격\s*추이/, " 가격")];
      chains.forEach((c, j) => {
        const pts = c.split("→").map((x) => x.replace(/\(\s*[+△\-]?\s*[\d.,]+\s*%\s*\)/g, "").trim()).filter(Boolean).map((x) => {
          const nums = x.match(/\d[\d,]*\.?\d*/g) || [];
          const last = nums[nums.length - 1];
          const v = numK(last);
          const lab = x.slice(0, x.lastIndexOf(last)).replace(/[()’‘']/g, "").trim();
          return { label: lab, value: v };
        }).filter((p) => p.value !== null);
        if (pts.length < 2) return;
        const a = pts[0].value, b = pts[pts.length - 1].value;
        const peak = pts.reduce((x, y) => (y.value > x.value ? y : x));
        let nm = names[j] || names[0];
        if (chains.length > 1 && /원\/휘발\/경유/.test(h.label)) nm = ["원유", "휘발유", "경유"][j];
        out.push({ name: nm, unit: h.unit, points: pts, change: r1((b / a - 1) * 100), from_peak: peak.value !== b ? r1((b / peak.value - 1) * 100) : null, peak });
      });
    });
  }
  return out;
}
function storyPoints(headline, raw) {
  if (!headline) return [];
  const parts = headline.split(/(?=[①②③④])/).map((x) => x.trim()).filter(Boolean);
  if (parts.length < 2) return [];
  const merged = [];
  for (const p of parts) {
    const last = merged[merged.length - 1];
    if (last && last.length < 30 && !UPW.test(last) && !DNW.test(last)) merged[merged.length - 1] = last + " " + p;
    else merged.push(p);
  }
  return merged.map((p) => {
    const t = p.replace(/\s+/g, " ");
    const t2 = t.replace(/규제\s*강화/g, "규제 감소요인");
    const up = UPW.test(t2) || /강화/.test(t2), dn = DNW.test(t2) || /규제/.test(t2);
    let d = up && !dn ? 1 : dn && !up ? -1 : up && dn ? (t2.search(UPW) >= 0 && t2.search(UPW) < t2.search(DNW) ? 1 : -1) : 0;
    if (!d && /^[①②③④]/.test(t)) d = 0;
    return { text: t.replace(/\s*\(역대.*$/, "").slice(0, 110), dir: d };
  }).filter((x) => /[①②③④]/.test(x.text));
}

const DETAIL_KW = { 반도체: /반도체|D램|메모리|플래시/, 자동차: /승용차|트럭|자동차/, 선박: /선박|운반선/, 일반기계: /기계/, 석유제품: /석유|경유|휘발유/,
  석유화학: /화학|플라스틱/, 철강: /철강|강판|1차금속/, 디스플레이: /디스플레이|LCD|OLED/, 무선통신기기: /휴대폰|통신기기/, 컴퓨터: /컴퓨터|SSD/ };

function contribRows(rows, total) {
  return rows.map((r) => ({ ...r, contrib: total && total.ago ? r1(((r.cur - r.ago) / total.ago) * 100) : null, share: total && total.cur ? r1((r.cur / total.cur) * 100) : null }));
}

function groupVerdict(g, totalYoy) {
  const rs = g.rows.filter((r) => r.contrib !== null && r.contrib !== undefined);
  if (!rs.length) return "";
  const pos = rs.filter((r) => r.contrib > 0).sort((a, b) => b.contrib - a.contrib);
  const neg = rs.filter((r) => r.contrib < 0).sort((a, b) => a.contrib - b.contrib);
  const s = [];
  if (pos.length) s.push(`${josa(pos[0].name, "이", "가")} ${f(pos[0].yoy)} 늘어 전체를 ${f(pos[0].contrib, "%p")} 끌어올렸고`);
  if (neg.length) s.push(`${josa(neg[0].name, "이", "가")} ${f(neg[0].yoy)} 줄어 ${f(neg[0].contrib, "%p")} 끌어내렸어요`);
  let t = s.join(", ");
  if (s.length === 1 && pos.length) t = t.replace(/끌어올렸고$/, "끌어올렸어요");
  return t + ".";
}

function itemDetailOf(it, kindFactor, T, ind, details) {
  const note = it.note || { headline: "", notes: [] };
  const all = note.notes.join(" \n ");
  const total = parseTotal(note.notes[0] || "") || { ago: it.ago / 100, cur: it.cur / 100, yoy: it.yoy };
  const groups = [];
  // 1) 쪼개 보기
  const splits = parseSplits(all);
  const used = splits.find((g) => /중고차/.test(g.title));
  const power = splits.find((g) => /내연|하이브리드|전기/.test(g.title));
  if (used && it.name === "자동차") {
    const u = used.rows[0], n = { name: "신차", ago: r1(total.ago - u.ago), cur: r1(total.cur - u.cur) };
    n.yoy = r1((n.cur / n.ago - 1) * 100);
    groups.push({ kind: "split", title: "신차 · 중고차", rows: contribRows([n, { ...u, name: "중고차" }], total) });
  }
  for (const g of splits) {
    if (g === used && it.name === "자동차") continue;
    let rows = g.rows.map((r) => ({ ...r, name: r.name.replace(/\s*수출액.*$/, "") }));
    if (g === power) rows = rows.map((r, i) => ({ ...r, name: ["내연기관차", "하이브리드차", "전기차"][i] || r.name }));
    const sumA = rows.reduce((s, r) => s + r.ago, 0), sumC = rows.reduce((s, r) => s + r.cur, 0);
    if (total.cur - sumC > 0.3 && total.ago - sumA > 0.3) {
      const rest = { name: rows.length === 1 ? `${rows[0].name} 외` : it.name === "반도체" ? "기타 반도체" : "그 외(나머지)", ago: r1(total.ago - sumA), cur: r1(total.cur - sumC), derived: true };
      rest.yoy = r1((rest.cur / rest.ago - 1) * 100);
      rows.push(rest);
    }
    groups.push({ kind: "split", title: g === power ? "엔진(동력원)별" : rows.map((r) => r.name).join(" · "), rows: contribRows(rows, total) });
  }
  groups.forEach((g) => (g.verdict = groupVerdict(g, total.yoy)));
  // 2) 값(가격)
  const prices = parsePriceChains(all);
  if (it.name === "반도체" && T.semi && T.semi.ddr5) {
    const pm = T.semi.price_months || [];
    for (const [nm, arr] of [["D램 DDR5 16Gb", T.semi.ddr5], ["낸드 128Gb", T.semi.nand]]) if (arr && arr.length > 1)
      prices.push({ name: nm, unit: "$", points: arr.map((v, i) => ({ label: pm[i] ? label(pm[i]) : "", value: v })), change: r1((arr[arr.length - 1] / arr[0] - 1) * 100), mom: r1((arr[arr.length - 1] / arr[arr.length - 2] - 1) * 100) });
  }
  if (prices.length) groups.push({ kind: "price", title: "값(가격) 흐름", rows: prices,
    verdict: prices.map((p) => `${p.name}: ${p.points[0].label || "처음"} ${p.points[0].value.toLocaleString("ko-KR")} → ${p.points[p.points.length - 1].label || "지금"} ${p.points[p.points.length - 1].value.toLocaleString("ko-KR")} (${f(p.change)}${p.from_peak !== null && p.from_peak !== undefined && p.from_peak < -3 ? `, 가장 비쌌던 ${p.peak.label}보다는 ${f(p.from_peak)}` : ""})`).join(" · ") });
  // 3) 지역
  const reg = note.notes.map(parseRegions).find(Boolean);
  if (reg) {
    const up = reg.rows.filter((r) => r.yoy > 0).sort((a, b) => b.yoy - a.yoy), dn = reg.rows.filter((r) => r.yoy < 0).sort((a, b) => a.yoy - b.yoy);
    reg.kind = "region";
    reg.verdict = [up.length ? `${up.map((r) => `${r.name} ${f(r.yoy)}`).join(", ")} 늘었어요` : "", dn.length ? `${dn.map((r) => `${r.name} ${f(r.yoy)}`).join(", ")} 줄었어요` : ""].filter(Boolean).join(" / ") + ".";
    groups.push(reg);
  }
  // 4) 보도자료 이유(①②③)
  const story = storyPoints(note.headline, total.yoy);
  // 5) 공장(산업활동)
  const indName = ITEM_TO_INDUSTRY[it.name], fi = indName ? ind.industry[indName] : null;
  let factory = null;
  if (fi) {
    factory = { industry: indName };
    for (const k of ["mom", "yoy"]) factory[k] = { 생산: fi[`생산_${k}`], 출하: fi[`출하_${k}`], 재고: fi[`재고_${k}`], flow: stockFlow(fi[`생산_${k}`], fi[`출하_${k}`], fi[`재고_${k}`]) };
    const kw = DETAIL_KW[it.name];
    factory.notes = kw ? (details || []).filter((d) => kw.test(d.text)).map((d) => d.text) : [];
  }
  // 한 문단 평가
  const lines = [];
  const kf = kindFactor;
  lines.push(`${it.name} ${f(total.yoy)}(작년 대비), ${f(it.mom)}(지난달 대비, 하루 평균 ${f(it.mom_daily)}).`);
  for (const g of groups.filter((x) => x.kind === "split")) if (g.verdict) lines.push(`[${g.title}] ${g.verdict}`);
  if (!groups.some((x) => x.kind === "split") && story.length) lines.push(`[이유] ${story.map((x) => `${x.dir > 0 ? "↑" : x.dir < 0 ? "↓" : "·"} ${x.text.replace(/^[^①②③④]*/, "").replace(/[①②③④]/g, "").slice(0, 45)}`).join(" / ")}`);
  const pg = groups.find((x) => x.kind === "price"); if (pg) lines.push(`[값] ${pg.verdict}`);
  const rg = groups.find((x) => x.kind === "region"); if (rg) lines.push(`[지역] ${rg.verdict}`);
  if (factory) {
    const fl = (x) => `'${x.flow.label}'`;
    lines.push(`[공장 ${label(ind.months[ind.months.length - 1])}] 지난달 대비 ${fl(factory.mom)}${factory.notes.length ? `(${factory.notes.join("; ")})` : ""}, 작년 대비 ${fl(factory.yoy)}.`);
  }
  return { name: it.name, total, mom: it.mom, mom_daily: it.mom_daily, yoy: it.yoy, yoy_daily: it.yoy_daily, headline: note.headline, story, groups, factory,
    summary: lines, oneline: { mom: kf.mom ? kf.mom.oneline : "", yoy: kf.yoy ? kf.yoy.oneline : "" } };
}

export function buildItemDetails(report, T, I) {
  const tr = report.trade;
  const byName = (k) => Object.fromEntries(report.factors[k].items.map((x) => [x.name, x]));
  const m = byName("mom"), y = byName("yoy");
  report.item_details = tr.items.map((it) => itemDetailOf(it, { mom: m[it.name], yoy: y[it.name] }, T, report.industry, I.details));
  report.industry.details = I.details || [];
  const IND_KW = { 반도체: /반도체|D램|메모리|플래시/, 자동차: /승용차|트럭/, 기타운송장비: /선박/, 기계장비: /기계/, 전자부품: /디스플레이|LCD|OLED/ };
  const ELEC = ["반도체", "전자부품", "컴퓨터", "통신·방송장비", "영상·음향기기"];
  for (const r of report.stock.industries) {
    r.level = r.name === "광업" || r.name === "제조업" ? 0 : r.name === "전자·통신" ? 1 : ELEC.includes(r.name) ? 2 : 1;
    r.parent = ELEC.includes(r.name) ? "전자·통신" : r.level === 1 ? "제조업" : null;
    const kw = IND_KW[r.name];
    r.notes = kw ? (I.details || []).filter((d) => kw.test(d.text)).map((d) => d.text) : [];
  }
  const order = ["광업", "제조업", "전자·통신", ...ELEC];
  report.stock.industries.sort((a, b) => {
    const ia = order.indexOf(a.name), ib = order.indexOf(b.name);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    return (b.weight || 0) - (a.weight || 0);
  });
  return report;
}

// =====================================================================
// 품목 한 줄 판정: 가격 · 조업일수 · 물량 중 무엇 때문에 좋았나/나빴나
// =====================================================================
const UPV = { price: ["올랐지만", "올라"], volume: ["늘었지만", "늘어"] };
function causeLine(kind, name, o, det, wdDiff) {
  if (!o || o.raw === null || o.raw === undefined) return `${name}: 자료 없음`;
  const N = josa(name, "은", "는"), raw = o.raw, daily = o.daily, good = raw > 0;
  const tail = ` (${f(raw)}, 하루 평균 ${f(daily)})`;
  const wdTxt = wdDiff ? `조업일수가 ${Math.abs(wdDiff)}일 ${wdDiff > 0 ? "많아서" : "적어서"}` : "";
  if (!wdDiff) {
    if (Math.abs(daily) < 1 && Math.abs(raw) >= 1.5) return `${N} 가격·물량이 거의 그대로라 실제로는 제자리예요.${tail}`;
    if (raw * daily < 0) return `${N} 금액은 ${f(raw)}였지만 하루 평균으로는 ${f(daily)}라 실제로는 수출이 ${daily > 0 ? "좋았어요" : "나빴어요"}.${tail}`;
  }
  // 1) 조업일수 착시
  if (wdDiff && Math.abs(daily) < 1 && Math.abs(raw) >= 1.5)
    return `${N} 가격·물량은 거의 그대로이고, ${wdTxt} 수출이 ${good ? "늘어 보였을 뿐" : "줄어 보였을 뿐"} 실제로는 제자리예요.${tail}`;
  if (wdDiff && raw * daily < 0)
    return `${N} ${wdTxt} 수출이 ${good ? "늘어 보이지만" : "줄어 보이지만"}, 하루 평균으로는 ${f(daily)}라 실제로는 수출이 ${daily > 0 ? "좋았어요" : "나빴어요"}.${tail}`;
  // 2) 원인 모으기 (+는 수출을 늘린 쪽)
  const c = [];
  const word = (k, v, num) => (k === "price" ? `가격이 ${num ? f(v) + " " : ""}${v > 0 ? "올라" : "내려"}` : `물량이 ${num ? f(v) + " " : ""}${v > 0 ? "늘어" : "줄어"}`);
  const butWord = (k, v, num) => (k === "price" ? `가격은 ${num ? f(v) + " " : ""}${v > 0 ? "올랐지만" : "내렸지만"}` : `물량은 ${num ? f(v) + " " : ""}${v > 0 ? "늘었지만" : "줄었지만"}`);
  if (o.price !== null && o.price !== undefined) c.push({ k: "price", v: o.price, size: Math.abs(o.parts.price ?? o.price), txt: word("price", o.price, 1), but: butWord("price", o.price, 1) });
  else if (o.clue && (o.clue.price === 1 || o.clue.price === -1)) c.push({ k: "price", v: o.clue.price, size: 50, txt: `가격(단가)이 ${o.clue.price > 0 ? "올라" : "내려"}`, but: `가격(단가)은 ${o.clue.price > 0 ? "올랐지만" : "내렸지만"}` });
  if (o.volume !== null && o.volume !== undefined) c.push({ k: "volume", v: o.volume, size: Math.abs(o.parts.volume ?? o.volume), txt: word("volume", o.volume, 1), but: butWord("volume", o.volume, 1) });
  else if (o.clue && (o.clue.volume === 1 || o.clue.volume === -1)) c.push({ k: "volume", v: o.clue.volume, size: 50, txt: `물량이 ${o.clue.volume > 0 ? "늘어" : "줄어"}`, but: `물량은 ${o.clue.volume > 0 ? "늘었지만" : "줄었지만"}` });
  // 세부 품목(작년 대비만): 가장 크게 움직인 세부
  if (kind === "yoy" && det) {
    const rows = det.groups.filter((g) => g.kind === "split").flatMap((g) => g.rows).filter((r) => r.contrib !== null && !r.derived);
    const same = rows.filter((r) => Math.sign(r.contrib) === Math.sign(raw)).sort((a, b) => Math.abs(b.contrib) - Math.abs(a.contrib))[0];
    const opp = rows.filter((r) => Math.sign(r.contrib) === -Math.sign(raw)).sort((a, b) => Math.abs(b.contrib) - Math.abs(a.contrib))[0];
    if (same) c.push({ k: "sub", v: same.yoy, size: Math.abs(same.contrib), txt: `${same.name} 수출이 ${f(same.yoy)} ${same.yoy > 0 ? "늘어" : "줄어"}`, sub: true });
    if (opp && Math.abs(opp.contrib) >= 2) c.push({ k: "sub", v: opp.yoy, size: Math.abs(opp.contrib), txt: "", but: `${opp.name}은(는) ${f(opp.yoy)} ${opp.yoy > 0 ? "늘었지만" : "줄었지만"}`.replace(/([가-힣A-Za-z]+)은\(는\)/, (_, w) => josa(w, "은", "는")), sub: true, opp: true });
  }
  // 물량 정보가 없으면 공장 출하를 물량 대신 사용(같은 방향일 때만)
  if (!c.some((x) => x.k === "volume") && o.factory && o.factory.출하 !== null && o.factory.출하 !== undefined && Math.sign(o.factory.출하) === Math.sign(daily) && Math.abs(o.factory.출하) >= 1)
    c.push({ k: "volume", v: o.factory.출하, size: 10, txt: `물량(공장 출하 ${f(o.factory.출하)})이 ${o.factory.출하 > 0 ? "늘어" : "줄어"}`, but: "" });
  const pri = (x) => (x.k === "price" || x.k === "volume") && !/공장 출하/.test(x.txt) ? 0 : x.k === "sub" ? 1 : 2;
  const pushing = c.filter((x) => !x.opp && x.txt && Math.sign(x.v) === Math.sign(raw)).sort((a, b) => pri(a) - pri(b) || b.size - a.size);
  const against = c.filter((x) => x.but && (x.opp || (Math.sign(x.v) === -Math.sign(raw) && x.size >= 1))).sort((a, b) => b.size - a.size);
  // 조업일수가 큰 몫이면 함께 언급
  const wdBig = wdDiff && Math.sign(wdDiff) === Math.sign(raw) && Math.abs(o.parts.wd || 0) >= Math.abs(raw) * 0.35;
  const parts = [];
  if (against.length) parts.push(against[0].but);
  const main = pushing.slice(0, 2).map((x) => x.txt);
  if (wdBig) main.push(main.length ? `조업일수도 ${Math.abs(wdDiff)}일 ${wdDiff > 0 ? "많아" : "적어"}` : `조업일수가 ${Math.abs(wdDiff)}일 ${wdDiff > 0 ? "많은 덕이 크고" : "적은 탓이 크고"}, 하루 평균으로도 ${f(daily)} ${daily > 0 ? "늘어" : "줄어"}`);
  if (!main.length) main.push(`하루 평균으로도 ${f(daily)}${daily > 0 ? " 늘어" : " 줄어"}`);
  parts.push(main.join(", "));
  const notes = [];
  if (wdDiff && !wdBig) notes.push(Math.sign(wdDiff) !== Math.sign(raw)
    ? `조업일수가 ${Math.abs(wdDiff)}일 ${wdDiff > 0 ? "많아서 그나마 덜 줄어든 거예요" : "적어서 덜 늘어난 거예요"}`
    : `조업일수(${wdDiff > 0 ? "+" : ""}${wdDiff}일) 영향은 작아요`);
  if (!pushing.length) notes.push("가격·물량을 나눌 숫자는 보도자료에 없어요");
  return `${N} ${parts.join(" ")} 수출이 ${good ? "좋았어요" : "나빴어요"}.${tail}${notes.length ? " " + notes.join(" · ") + "." : ""}`;
}

function shipLine(k, o, sa, wdDiff) {
  const good = o.raw > 0, d = wdDiff;
  const same = d && Math.sign(d) === Math.sign(o.raw);
  const days = !d ? "수출일수는 같았고" : same ? `수출일수도 ${Math.abs(d)}일 ${d > 0 ? "많았지만 그 효과(" + f(o.wd) + ")는 작고" : "적었지만 그 효과(" + f(o.wd) + ")는 작고"}` : `수출일수는 ${Math.abs(d)}일 ${d > 0 ? "많았는데도" : "적었는데도"}`;
  const why = good ? "인도한 배가 많아" : "인도한 배가 적어";
  const r3 = sa && sa.r3yoy !== null ? (Math.sign(sa.r3yoy) !== Math.sign(o.raw) ? ` 다만 최근 3개월 합은 작년보다 ${f(sa.r3yoy)}라 흐름은 ${sa.r3yoy > 0 ? "괜찮아요" : "아직 약해요"}.` : ` 최근 3개월 합도 작년보다 ${f(sa.r3yoy)}예요.`) : "";
  return `선박은 ${days} ${why} 수출이 ${good ? "좋았어요" : "나빴어요"}. (${f(o.raw)}, 하루 평균 ${f(o.daily)}) 배는 인도하는 날 한 번에 잡혀서 일수보다 인도 일정이 결정해요.${r3}`;
}

export function applyCauseLines(report) {
  const tr = report.trade, ms = tr.months, wd = tr.workdays;
  const wdDiff = { mom: wd[ms[12]].used - wd[ms[11]].used, yoy: wd[ms[12]].used - wd[ms[0]].used };
  const dets = Object.fromEntries((report.item_details || []).map((d) => [d.name, d]));
  const sa = report.auto_ship.ship_analysis;
  for (const k of ["mom", "yoy"]) for (const o of report.factors[k].items) {
    // 조업일수는 선박에서만 따져요(배는 인도하는 날 한 번에 잡혀서)
    o.oneline = o.name === "선박" ? shipLine(k, o, sa, wdDiff[k]) : causeLine(k, o.name, o, dets[o.name], 0);
    if (dets[o.name]) dets[o.name].oneline[k] = o.oneline;
  }
  return report;
}

// =====================================================================
// 선박: 조업일수(수출일수)와 인도 시점
// =====================================================================
function corr(a, b) {
  const n = a.length, ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
  let sab = 0, sa = 0, sb = 0;
  for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; }
  return sa && sb ? sab / Math.sqrt(sa * sb) : null;
}
export function shipAnalysis(report) {
  const tr = report.trade, ms = tr.months, sh = tr.items.find((i) => i.name === "선박");
  if (!sh) return null;
  const amt = sh.amount.map((v) => v / 100), wd = ms.map((m) => tr.workdays[m].used);
  const daily = amt.map((v, i) => v / wd[i]);
  const ago = amt.map((v, i) => (sh.yoy_series[i] !== null && sh.yoy_series[i] > -100 ? v / (1 + sh.yoy_series[i] / 100) : null));
  const sum = (a) => a.reduce((s, x) => s + x, 0);
  const last3 = amt.slice(-3), prev3 = amt.slice(-6, -3), ago3 = ago.slice(-3);
  const r3yoy = ago3.every((x) => x) ? pctOf(sum(last3) / sum(ago3)) : null;
  const r3prev = pctOf(sum(last3) / sum(prev3));
  const rc = corr(amt, wd);
  const swings = ms.slice(-6).map((m, i) => ({ month: m, amount: r1(amt[amt.length - 6 + i]), yoy: sh.yoy_series[sh.yoy_series.length - 6 + i], mom: i === 0 ? null : pctOf(amt[amt.length - 6 + i] / amt[amt.length - 7 + i]), wd: wd[wd.length - 6 + i] }));
  const cur = ms[12], prev = ms[11], ago0 = ms[0];
  const avgAbsMom = r1(swings.slice(1).reduce((s, x) => s + Math.abs(x.mom), 0) / (swings.length - 1));
  const rTxt = rc === null ? "—" : Math.abs(rc) < 0.3 ? "거의 관계가 없어요" : Math.abs(rc) < 0.6 ? "약하게만 관계가 있어요" : "꽤 관계가 있어요";
  const texts = [
    { tag: "info", title: "배는 '인도하는 날' 한 번에 수출로 잡혀요", text: "자동차처럼 매일 조금씩 실어 보내는 게 아니라, 다 만든 배를 주인에게 넘겨주는 날(인도일) 배 한 척 값이 통째로 수출로 잡혀요. 그래서 조업일수(수출일수)가 하루 많아도 그달 넘겨줄 배가 없으면 수출이 줄고, 큰 배 한두 척이 몰리면 확 늘어요." },
    { tag: Math.sign(sh.mom) === Math.sign(tr.workdays[cur].used - tr.workdays[prev].used) ? "info" : "warn", title: `지난달 대비: 수출일수 ${tr.workdays[prev].used}일 → ${tr.workdays[cur].used}일, 선박 수출 ${f(sh.mom)}`,
      text: `수출일수는 ${r1(tr.workdays[cur].used - tr.workdays[prev].used)}일 ${tr.workdays[cur].used >= tr.workdays[prev].used ? "늘었는데" : "줄었는데"} 선박 수출은 ${n1k(amt[11])} → ${n1k(amt[12])}억 달러(${f(sh.mom)})예요. 하루 평균으로 나누면 ${f(sh.mom_daily)}. ${Math.sign(sh.mom) !== Math.sign(tr.workdays[cur].used - tr.workdays[prev].used) ? "일수와 반대로 움직였으니 일수가 아니라 인도 일정 때문이에요." : "방향은 같지만 크기 차이가 커서 인도 일정 영향이 더 커요."}` },
    { tag: sh.yoy > 0 ? "ok" : "bad", title: `작년 대비: 수출일수 ${tr.workdays[ago0].used}일 → ${tr.workdays[cur].used}일, 선박 수출 ${f(sh.yoy)}`,
      text: `일수 차이는 ${r1(tr.workdays[cur].used - tr.workdays[ago0].used)}일(약 ${f(pctOf(tr.workdays[cur].used / tr.workdays[ago0].used))})뿐인데 수출은 ${f(sh.yoy)}. ${sh.note ? sh.note.headline.replace(/\s+/g, " ") : ""}` },
    { tag: "info", title: `최근 13개월: 선박 수출과 수출일수의 상관계수 ${rc === null ? "—" : rc.toFixed(2)}`, text: `1에 가까울수록 '일수가 많으면 수출도 많다'는 뜻인데, 선박은 ${rTxt}. 최근 6개월 달마다 평균 ${avgAbsMom}%씩 출렁였어요: ${swings.slice(1).map((x) => `${label(x.month)} ${f(x.mom)}`).join(", ")}.` },
    { tag: r3yoy > 0 ? "ok" : "bad", title: `그래서 3개월 합으로 봐요: ${label(ms[10])}~${label(cur)} ${n1k(sum(last3))}억 달러`, text: `작년 같은 3개월보다 ${f(r3yoy)}, 바로 앞 3개월(${label(ms[7])}~${label(ms[9])})보다 ${f(r3prev)}. 한 달 숫자보다 이 흐름이 조선 업황을 더 잘 보여줘요.` },
  ];
  return { amount: amt.map(r1), workdays: wd, daily: daily.map((x) => r1(x * 10) / 10), corr: rc === null ? null : r1(rc * 100) / 100, r3yoy, r3prev, sum3: r1(sum(last3)), swings, texts };
}
const n1k = (x) => (Math.round(x * 10) / 10).toLocaleString("ko-KR");

// =====================================================================
// 산업활동: 지난달 대비는 '가게 vs 공장'(휴일 효과) 공식으로, 작년 대비는 그대로
// =====================================================================
function movers(ind, sign) {
  const skip = ["총지수", "광업", "제조업", "전자·통신", "전기·가스업"];
  return Object.entries(ind.industry).filter(([n, v]) => !skip.includes(n) && v["생산_mom"] !== null && Math.sign(v["생산_mom"]) === sign)
    .sort((a, b) => Math.abs(b[1]["생산_mom"] * b[1]["생산가중치"]) - Math.abs(a[1]["생산_mom"] * a[1]["생산가중치"])).slice(0, 3).map(([n, v]) => `${n} ${f(v["생산_mom"])}`).join(", ");
}
function rowOf(ind, name) { return ind.rows.find((r) => r.name === name) || { mom: {}, yoy: {} }; }
export function industryStories(report) {
  const ind = report.industry, cal = report.calendar, ms = ind.months, cur = ms[ms.length - 1], prev = ms[ms.length - 2];
  const g = (n, k) => rowOf(ind, n)[k][cur];
  const F = g("광공업생산", "mom"), S = g("소매판매", "mom"), SV = g("서비스업생산", "mom"), INV = g("설비투자", "mom"), CON = g("건설기성", "mom");
  const pM = cal[prev].major, cM = cal[cur].major, fdP = cal[prev].factory_days, fdC = cal[cur].factory_days;
  const fPrev = rowOf(ind, "광공업생산").mom[prev], sPrev = rowOf(ind, "소매판매").mom[prev];
  let expF = 0, expS = 0, why = "";
  if (pM.length && !cM.length) { expF = 1; expS = -1; why = `지난달(${label(prev)})에 ${pM.join("·")} 연휴가 있었어요. 연휴엔 공장은 쉬고(생산↓) 가게는 붐벼요(판매↑). 그래서 이번 달엔 공장은 다시 돌아 늘고(↑), 가게는 명절 특수가 끝나 줄어드는(↓) 게 '정상'이에요.`; }
  else if (cM.length && !pM.length) { expF = -1; expS = 1; why = `이번 달(${label(cur)})에 ${cM.join("·")} 연휴가 있어요. 공장은 쉬어서 생산이 줄고(↓), 가게는 장보기로 판매가 느는(↑) 게 '정상'이에요.`; }
  else why = `두 달 모두 ${pM.length ? "명절이 있어" : "큰 명절이 없어"} 휴일 효과는 크지 않아요(공장 가동일 ${fdP}일 → ${fdC}일). 그래서 이번 숫자는 대부분 '진짜 변화'로 읽어요.`;
  const judge = (exp, act, who) => {
    if (!exp) return `${who} ${f(act)}`;
    const ok = Math.sign(act) === exp;
    return `${who} ${f(act)} → ${ok ? "예상대로(휴일 효과)" : "예상과 반대(휴일 효과로 설명 안 되는 진짜 변화)"}`;
  };
  const momLines = [
    { tag: "info", title: "읽는 공식: 가게와 공장은 휴일에 반대로 움직여요", text: why },
    { tag: expF && Math.sign(F) !== expF ? "bad" : F >= 0 ? "ok" : "warn", title: `공장(광공업생산) ${f(F)}`, text: `${judge(expF, F, "공장")}. 지난달엔 ${f(fPrev)}였어요. ${expF === 1 && F < 0 ? `명절이 끝나 공장이 다시 돌았는데도 생산이 줄었어요. 휴일 탓이 아니라 실제로 일감이 줄어든 거예요(${movers(ind, -1)}).` : expF === -1 && F > 0 ? `명절인데도 생산이 늘었어요. 그만큼 일감이 많다는 뜻이에요(${movers(ind, 1)}).` : !expF ? `가장 크게 ${F < 0 ? "끌어내린" : "끌어올린"} 업종: ${movers(ind, Math.sign(F) || 1)}.` : ""}` },
    { tag: expS && Math.sign(S) === expS ? "info" : S >= 0 ? "ok" : "bad", title: `가게(소매판매) ${f(S)}`, text: `${judge(expS, S, "가게")}. 지난달엔 ${f(sPrev)}였어요. ${expS === -1 && S < 0 ? "명절 장보기가 끝난 되돌림이라 어느 정도는 자연스러워요. 다만 최근 3개월 누적 " + f(rowOf(ind, "소매판매").cum3) + "이라 되돌림만으로 보기엔 약해요." : ""}` },
  ];
  if (expF && expS) {
    const opp = Math.sign(F) !== Math.sign(S);
    momLines.push({ tag: opp ? "info" : "warn", title: opp ? "가게와 공장이 반대로 움직였어요(공식대로)" : "가게와 공장이 같이 줄었어요(공식과 달라요)",
      text: opp ? "휴일 효과로 설명되는 움직임이에요. 두 달을 합쳐 보면 실제 흐름이 보여요." : `휴일 공식대로라면 하나는 늘어야 하는데 둘 다 ${F < 0 ? "줄었어요" : "늘었어요"}. 경기가 전반적으로 ${F < 0 ? "식고" : "좋아지고"} 있다는 신호로 읽어요.` });
  }
  const sub = ["도소매", "숙박음식", "내구재", "준내구재", "비내구재", "대형마트", "백화점"].map((n) => `${n} ${f(g(n, "mom"))}`).join(", ");
  momLines.push({ tag: SV >= 0 ? "ok" : "warn", title: `가게 쪽 세부: 서비스업 ${f(SV)}`, text: `${sub}. 명절 뒤엔 숙박음식·대형마트가 특히 줄기 쉬워요.` });
  momLines.push({ tag: INV + CON >= 0 ? "ok" : "warn", title: `투자: 설비 ${f(INV)}, 건설 ${f(CON)}`, text: "투자는 휴일 영향을 적게 받아요. 공장 기계를 사는 설비투자가 줄면 앞으로 생산 계획도 조심스럽다는 뜻이에요." });
  momLines.push({ tag: "info", title: "명절 효과를 지우는 방법: 3개월 누적", text: `광공업생산 ${f(rowOf(ind, "광공업생산").cum3)}, 소매판매 ${f(rowOf(ind, "소매판매").cum3)}, 설비투자 ${f(rowOf(ind, "설비투자").cum3)}, 건설기성 ${f(rowOf(ind, "건설기성").cum3)}. 명절이 낀 달과 낀 다음 달을 함께 묶으면 휴일 효과가 상쇄돼요.` });
  // 작년 대비: 휴일 공식 없이 그대로
  const y = (n) => g(n, "yoy");
  const yoyLines = [
    { tag: y("광공업생산") >= 0 ? "ok" : "bad", title: `공장(광공업생산) 작년보다 ${f(y("광공업생산"))}`, text: `제조업생산 ${f(y("제조업생산"))}, 출하 ${f(y("광공업출하"))}, 재고 ${f(y("제조업재고"))}. 만든 양이 파는 양보다 더 늘어 재고도 함께 늘었어요.` },
    { tag: y("소매판매") >= 0 ? "ok" : "bad", title: `가게(소매판매) 작년보다 ${f(y("소매판매"))}`, text: `내구재 ${f(y("내구재"))}, 준내구재 ${f(y("준내구재"))}, 비내구재 ${f(y("비내구재"))}, 대형마트 ${f(y("대형마트"))}, 백화점 ${f(y("백화점"))}. 공장은 크게 늘었는데 가게는 줄어 '수출은 좋고 내수는 약한' 모습이에요.` },
    { tag: y("서비스업생산") >= 0 ? "ok" : "bad", title: `서비스업 작년보다 ${f(y("서비스업생산"))}`, text: `도소매 ${f(y("도소매"))}, 숙박음식 ${f(y("숙박음식"))}.` },
    { tag: y("설비투자") >= 0 ? "ok" : "bad", title: `투자: 설비 ${f(y("설비투자"))}, 건설 ${f(y("건설기성"))}`, text: y("설비투자") >= 0 ? "작년보다 기업들이 기계·설비에 쓰는 돈이 늘었어요. 앞으로 만들 수 있는 양(생산 능력)이 커진다는 뜻이에요." : "작년보다 기계·설비에 쓰는 돈이 줄었어요. 기업들이 앞으로를 조심스럽게 본다는 뜻이에요." },
  ];
  return { mom: momLines, yoy: yoyLines, expected: { factory: expF, store: expS } };
}

// =====================================================================
// 한눈에: 투자자가 알아야 할 것
// =====================================================================
export function investorNotes(report) {
  const out = [], tr = report.trade, ind = report.industry, F = report.factors, im = report.industry_month;
  const semi = tr.items.find((i) => i.name === "반도체");
  const fy = F.yoy.total, fm = F.mom.total;
  // 1. 수출의 질
  out.push({ tag: fy.main && fy.main.key === "price" ? "warn" : "ok", title: `수출 ${f(fy.raw)}: ${fy.main ? fy.main.name.replace(/\(.*\)/, "") : "여러 요인"}이 끌어올린 수출`,
    text: `작년보다 하루에 실어 보낸 무게는 ${f(fy.ton_daily)}로 거의 그대로인데 1톤당 값이 ${f(fy.price_per_ton)} 뛰었어요. 많이 팔아서가 아니라 '비싸게 팔아서' 늘어난 수출이에요.`,
    watch: "가격(특히 메모리 값)이 꺾이면 수출 증가율도 빠르게 줄 수 있어요." });
  // 2. 쏠림
  if (semi) out.push({ tag: semi.share > 40 ? "warn" : "info", title: `반도체가 수출의 ${semi.share}%`, text: `반도체 ${f(semi.yoy)}, 컴퓨터(SSD) ${f((tr.items.find((i) => i.name === "컴퓨터") || {}).yoy)}. AI·데이터센터 수요가 한국 수출을 끌고 있어요.`, watch: "한 품목에 쏠려 있어 반도체 경기가 곧 한국 수출 경기예요." });
  // 3. 메모리 가격 + 반도체 재고
  const s = report.semi, inv = ind.semi_inventory || {}, invM = Object.keys(inv);
  let up = 0; for (let i = invM.length - 1; i >= 0 && inv[invM[i]]["재고_mom"] > 0; i--) up++;
  const si = ind.industry["반도체"] || {};
  out.push({ tag: (s.nand_mom ?? 0) < 0 || up >= 3 ? "bad" : "info", title: `메모리 값과 반도체 창고: D램 ${f(s.ddr5_mom)}, 낸드 ${f(s.nand_mom)} (지난달 대비)`,
    text: `반도체 재고가 ${up}개월 연속 늘어 ${label(im)}엔 지난달보다 ${f(si["재고_mom"])}, 작년보다 ${f(si["재고_yoy"])}. 같은 달 생산은 ${f(si["생산_mom"])}, 출하는 ${f(si["출하_mom"])}로 덜 팔려서 쌓이는 모습이에요.`,
    watch: "재고가 쌓이면서 값이 내려가기 시작하면(낸드가 먼저 하락) 반도체 사이클이 꺾이는 신호일 수 있어요." });
  // 4. 제조업 재고율
  const ir = ind.inventory_ratio || {}, irv = Object.values(ir), irc = ir[im];
  if (irc) out.push({ tag: irc >= Math.max(...irv) ? "bad" : "info", title: `제조업 재고율 ${irc}${irc >= Math.max(...irv) ? " (최근 14개월 중 가장 높음)" : ""}`,
    text: "재고율 = 창고에 남은 양 ÷ 내보낸 양. 높아질수록 만든 것보다 덜 팔린다는 뜻이에요.", watch: "재고율이 계속 오르면 기업들이 생산을 줄이고(감산), 이는 실적·고용 둔화로 이어질 수 있어요." });
  // 5. 공장·가게
  const st = report.industry_story;
  if (st) { const fF = rowOf(ind, "광공업생산").mom[im], sS = rowOf(ind, "소매판매").mom[im];
    const ex = st.expected, both = fF < 0 && sS < 0;
    const t = ex.factory === 1 ? "명절 다음 달이라 공장은 다시 늘고 가게는 줄어야 '정상'인데, " : ex.factory === -1 ? "명절 달이라 공장은 줄고 가게는 늘어야 '정상'인데, " : "휴일 효과가 없는 달이라 숫자 그대로 읽으면, ";
    out.push({ tag: both ? "bad" : "info", title: `공장 ${f(fF)} · 가게 ${f(sS)} (지난달 대비)`, text: t + (both ? "둘 다 줄었어요. 휴일로 설명되지 않는 실제 둔화예요." : `공장 ${fF >= 0 ? "↑" : "↓"}, 가게 ${sS >= 0 ? "↑" : "↓"}예요.`) + ` 소매판매 3개월 누적 ${f(rowOf(ind, "소매판매").cum3)}.`,
      watch: "내수(소매판매)가 계속 약하면 유통·소비재 업종 실적에 부담이에요." }); }
  // 6. 경기지수
  const cli = ind.cli, cm = Object.keys(cli); let down = 0; for (let i = cm.length - 1; i >= 0 && cli[cm[i]]["선행_diff"] < 0; i--) down++;
  const cc = cli[im];
  if (cc) out.push({ tag: cc["선행_diff"] < 0 ? "warn" : "ok", title: `경기지수: 지금(동행) ${cc["동행"]} ${f(cc["동행_diff"], "p")}, 앞으로(선행) ${cc["선행"]} ${f(cc["선행_diff"], "p")}`,
    text: `선행지수가 ${down}개월 연속 ${down ? "하락" : "상승"}했어요. 둘 다 100보다 위라 아직 경기 수준은 괜찮지만 방향은 ${cc["선행_diff"] < 0 ? "아래로" : "위로"} 꺾였어요.`, watch: "선행지수 하락이 3개월 넘게 이어지면 경기 고점을 지났다는 해석이 많아져요." });
  // 7. 심리
  const se = report.extra && report.extra.sentiment;
  if (se && se.length) out.push({ tag: se.every((x) => x["현재"] < x["이전"]) ? "warn" : "info", title: "체감(심리)지수", text: se.map((x) => `${x["지표"].replace(/\(.*\)/, "")} ${x["이전"]}→${x["현재"]}`).join(", ") + ".", watch: report.extra.sentiment_note || "" });
  // 8. 기회·위험 품목
  const dets = report.item_details || [];
  const subs = dets.flatMap((d) => d.groups.filter((g) => g.kind === "split").flatMap((g) => g.rows.filter((r) => !r.derived).map((r) => ({ name: `${d.name}>${r.name}`, yoy: r.yoy, size: r.cur }))));
  const items = tr.items.map((i) => ({ name: i.name, yoy: i.yoy, size: i.cur / 100 }));
  const all = [...items, ...subs].filter((x) => x.size >= 3);
  const hasSub = (n) => all.some((x) => x.name.startsWith(n + ">"));
  const best = all.filter((x) => x.yoy > 0 && !(x.name.indexOf(">") < 0 && hasSub(x.name) && all.some((y) => y.name.startsWith(x.name + ">") && y.yoy > x.yoy))).sort((a, b) => b.yoy - a.yoy).slice(0, 5);
  const worst = all.filter((x) => x.yoy < 0).sort((a, b) => a.yoy - b.yoy).slice(0, 5);
  out.push({ tag: "ok", title: "강한 곳(작년 대비)", text: best.map((x) => `${x.name.replace(">", " › ")} ${f(x.yoy)}`).join(", ") + ".", watch: "수요가 구조적으로 늘어나는 곳인지(예: AI·데이터센터), 값이 올라서·작년이 낮아서 늘어난 건지 나눠 봐요." });
  out.push({ tag: "bad", title: "약한 곳(작년 대비)", text: worst.map((x) => `${x.name.replace(">", " › ")} ${f(x.yoy)}`).join(", ") + ".", watch: "일시적(작년 기저효과·인도 시점)인지, 추세적(내연기관차 감소 등)인지 나눠 봐요." });
  // 9. 가격 의존 품목
  const priceLed = F.yoy.items.filter((o) => o.main && o.main.key === "price").map((o) => o.name);
  if (priceLed.length) out.push({ tag: "warn", title: `값이 끌어올린 품목: ${priceLed.join(", ")}`, text: "이 품목들은 양보다 가격 덕에 수출이 늘었어요. 석유제품·석유화학은 유가, 반도체는 메모리 값에 달려 있어요.", watch: (() => { const oil = dets.flatMap((d) => d.groups.filter((g) => g.kind === "price").flatMap((g) => g.rows)).find((p) => p.name === "원유");
      return (oil && oil.from_peak !== null && oil.from_peak < 0 ? `유가는 ${oil.peak.label} 고점보다 ${f(oil.from_peak)} 내려왔어요. ` : "") + "가격이 빠지면 이 품목들의 수출도 같이 줄 수 있어요."; })() });
  return out;
}
