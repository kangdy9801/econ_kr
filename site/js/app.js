/* 산업활동 · 수출입 동향 분석 사이트 — data/report.json 을 읽어 그린다. */
(() => {
  let D = null;
  const charts = {};
  const drawn = {};
  const state = { indPick: "광공업생산" };

  // ---------- 도구 ----------
  const $ = (s) => document.querySelector(s);
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const C = () => ({ blue: css("--blue"), gray: css("--gray"), up: css("--up"), down: css("--down"), warn: css("--warn"), fg: css("--fg"), muted: css("--muted"), line: css("--line") });
  const pct = (x, u = "%") => (x === null || x === undefined || isNaN(x) ? "—" : (x > 0 ? "+" : "") + (+x).toFixed(1) + u);
  const n1 = (x) => (x === null || x === undefined ? "—" : (+x).toLocaleString("ko-KR", { maximumFractionDigits: 1 }));
  const lab = (ym) => { const [y, m] = ym.split("-"); return `${y.slice(2)}.${+m}월`; };
  const cls = (x) => (x > 0 ? "up" : x < 0 ? "down" : "");
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "class") e.className = v; else if (k === "text") e.textContent = v; else e.setAttribute(k, v);
    }
    for (const k of kids) if (k !== null && k !== undefined) e.append(k);
    return e;
  };
  const tag = (t, text) => el("span", { class: "tag " + (t || "info"), text });

  function chart(id, cfg) {
    if (charts[id]) charts[id].destroy();
    const c = C();
    Chart.defaults.color = c.muted;
    Chart.defaults.borderColor = c.line;
    Chart.defaults.font.family = "Pretendard, -apple-system, sans-serif";
    cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false, animation: false,
      plugins: { legend: { labels: { boxWidth: 12 } } } }, cfg.options || {});
    charts[id] = new Chart(document.getElementById(id), cfg);
  }

  // 막대 끝 값 표시
  const valueLabels = {
    id: "valueLabels",
    afterDatasetsDraw(ch, _a, opts) {
      if (!opts || !opts.on) return;
      const { ctx } = ch;
      ctx.save();
      ctx.font = "11px Pretendard, sans-serif";
      ctx.fillStyle = C().muted;
      ch.data.datasets.forEach((ds, i) => {
        const meta = ch.getDatasetMeta(i);
        if (meta.hidden || meta.type !== "bar") return;
        meta.data.forEach((bar, j) => {
          const v = ds.data[j];
          if (v === null || v === undefined) return;
          const lv = ds.rawLabels ? ds.rawLabels[j] : v;
          const txt = opts.fmt ? opts.fmt(lv) : String(lv);
          if (ch.options.indexAxis === "y") {
            ctx.textAlign = v >= 0 ? "left" : "right"; ctx.textBaseline = "middle";
            ctx.fillText(txt, bar.x + (v >= 0 ? 4 : -4), bar.y);
          } else {
            ctx.textAlign = "center"; ctx.textBaseline = v >= 0 ? "bottom" : "top";
            ctx.fillText(txt, bar.x, bar.y + (v >= 0 ? -2 : 2));
          }
        });
      });
      ctx.restore();
    },
  };
  Chart.register(valueLabels);

  function table(id, head, rows) {
    const t = document.getElementById(id);
    t.replaceChildren(el("thead", {}, el("tr", {}, ...head.map((h) => el("th", { class: h.l ? "l" : "", text: h.t })))),
      el("tbody", {}, ...rows.map((r) => {
        const tr = el("tr", r._attrs || {});
        r.cells.forEach((c, i) => tr.append(el("td", { class: (head[i].l ? "l " : "") + (c.cls || ""), text: c.t ?? c })));
        return tr;
      })));
    return t;
  }

  function cards(id, list, withGo) {
    const box = document.getElementById(id);
    box.replaceChildren(...list.map((c) => {
      const a = withGo && c.tab ? { class: "card", "data-go": c.tab } : { class: "card" };
      return el("div", a, tag(c.tag, c.verdict || c.title), c.verdict ? el("div", { class: "t", text: c.title }) : null,
        c.value ? el("div", { class: "v", text: c.value }) : null, c.text ? el("p", { text: c.text }) : null);
    }));
    if (withGo) box.querySelectorAll("[data-go]").forEach((n) => n.addEventListener("click", () => show(n.dataset.go)));
  }

  // ---------- 탭 ----------
  function show(name) {
    document.querySelectorAll(".panel").forEach((p) => (p.hidden = p.id !== "tab-" + name));
    document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === name));
    if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
    if (!drawn[name]) { drawn[name] = true; R[name](); }
    window.scrollTo({ top: 0 });
  }

  // ---------- 렌더러 ----------
  const R = {};

  R.home = () => {
    const t = D.trade.total, ind = D.industry;
    $("#home-lede").textContent =
      `${lab(D.trade_month)} 수출은 ${n1(t.cur)}억 달러(작년 대비 ${pct(t.yoy)}), ${lab(D.industry_month)} 전산업생산은 지난달 대비 ` +
      `${pct(ind.rows[0].mom[D.industry_month])}. 카드를 누르면 해당 탭으로 갑니다.`;
    cards("home-cards", D.cards, true);
    const wd = D.trade.workdays, ms = D.trade.months;
    const cur = ms[ms.length - 1], prev = ms[ms.length - 2], ago = ms[0];
    const cal = D.calendar, im = D.industry_month;
    const imPrev = ind.months[ind.months.length - 2], imAgo = ind.context.ago;
    $("#home-days").replaceChildren(
      el("span", { class: "chip" }, `수출 ${lab(cur)} `, el("b", { text: wd[cur].used + "일" }), ` · 전월 ${wd[prev].used}일 · 작년 ${wd[ago].used}일`),
      el("span", { class: "chip" }, `공장 가동일 ${lab(im)} `, el("b", { text: cal[im].factory_days + "일" }), ` · 전월 ${cal[imPrev].factory_days}일 · 작년 ${cal[imAgo].factory_days}일`),
      ...[imAgo, imPrev, im, cur].filter((m, i, a) => a.indexOf(m) === i && cal[m].major.length).map((m) => el("span", { class: "chip", text: `${lab(m)}: ${cal[m].major.join("·")}` })));
  };

  R.holiday = () => {
    const ind = D.industry, cal = D.calendar, wd = D.trade.workdays;
    const im = D.industry_month, tm = D.trade_month;
    const roles = {};
    const add = (m, r) => { (roles[m] = roles[m] || []).push(r); };
    add(ind.context.ago, "산업활동 작년 비교월"); add(ind.context.prev, "산업활동 지난달"); add(im, "산업활동 기준월");
    add(D.trade.months[0], "수출 작년 비교월"); add(D.trade.months[D.trade.months.length - 2], "수출 지난달"); add(tm, "수출 기준월");
    const ms = Object.keys(roles).sort();
    table("cal-table", [{ t: "월" }, { t: "쓰임", l: 1 }, { t: "공휴일", l: 1 }, { t: "공장 가동일" }, { t: "수출 조업일수" }],
      ms.map((m) => ({ cells: [lab(m), roles[m].join(", "),
        cal[m].holidays.map((h) => `${+h.date.slice(8)}일(${h.dow}) ${h.name}`).join(", ") || "없음",
        cal[m].factory_days + "일", (wd[m] ? wd[m].used : cal[m].export_workdays_rule) + "일"] })));
    const tms = D.trade.months, c = C();
    chart("c-days", { type: "bar", data: { labels: tms.map(lab), datasets: [{ label: "수출 조업일수", data: tms.map((m) => wd[m].used),
      backgroundColor: tms.map((m) => (cal[m].major.length ? c.warn : c.blue)) }] },
      options: { plugins: { legend: { display: false }, valueLabels: { on: true, fmt: (v) => v },
        tooltip: { callbacks: { afterLabel: (x) => cal[tms[x.dataIndex]].holidays.map((h) => h.name).join(", ") } } },
        scales: { y: { min: 15 } } } });
    const bad = D.workday_check.filter((w) => !w.match);
    $("#days-check").textContent = "주황 막대 = 설·추석이 낀 달. 보도자료 수출액÷일평균으로 역산한 값" +
      (bad.length ? ` (달력 규칙과 다른 달: ${bad.map((w) => lab(w.month)).join(", ")})` : "이 달력 규칙과 모두 일치.");
  };

  // ---------- 지난달 대비 / 작년 대비 공통 ----------
  const COMP_HTML = (k) => `
    <div class="box"><h2 id="${k}-h"></h2><ul class="notes" id="${k}-banner"></ul></div>
    <div class="box"><h2>산업활동 주요 지표</h2><p class="hint" id="${k}-ind-hint"></p>
      <div class="chart tall"><canvas id="c-${k}-ind"></canvas></div>
      <div class="scroll"><table class="tbl" id="${k}-ind-table"></table></div></div>
    <div class="grid2">
      <div class="box"><h2>가게 vs 공장</h2><p class="hint">명절 달엔 공장(광공업생산)은 쉬어서 줄고 가게(소매판매)는 장보기로 는다. 막대가 반대 방향이면 그 공식이 나타난 달.</p>
        <div class="chart"><canvas id="c-${k}-sf"></canvas></div><ul class="notes" id="${k}-sf-notes"></ul></div>
      <div class="box"><h2>업종별 생산·출하·재고 (상·하위)</h2><div class="scroll"><table class="tbl" id="${k}-ind-industry"></table></div></div>
    </div>
    <div class="kpis" id="${k}-kpis"></div>
    <div class="grid2">
      <div class="box"><h2 id="${k}-exp-h"></h2><div class="chart"><canvas id="c-${k}-exp"></canvas></div><p class="hint" id="${k}-exp-hint"></p></div>
      <div class="box"><h2 id="${k}-side-h"></h2><div id="${k}-side"></div></div>
    </div>
    <div class="box"><h2>20대 주요 품목</h2><p class="hint" id="${k}-items-hint"></p>
      <div class="chart tall"><canvas id="c-${k}-items"></canvas></div>
      <div class="scroll"><table class="tbl click" id="${k}-items-table"></table></div>
      <div class="detail" id="${k}-item-detail" hidden></div></div>
    <div class="box"><h2>지역별</h2><div class="scroll"><table class="tbl click" id="${k}-region-table"></table></div>
      <div class="detail" id="${k}-region-detail" hidden></div></div>`;

  R.mom = () => renderComp("mom");
  R.yoy = () => renderComp("yoy");

  function renderComp(k) {
    const panel = document.getElementById("tab-" + k);
    panel.innerHTML = COMP_HTML(k);
    const isM = k === "mom", c = C(), cal = D.calendar;
    const ind = D.industry, ims = ind.months, icur = ims[ims.length - 1], iprev = ims[ims.length - 2], iago = ind.context.ago;
    const tr = D.trade, tms = tr.months, t = tr.total, tcur = tms[tms.length - 1], tprev = tms[tms.length - 2], tago = tms[0];
    const ibase = isM ? iprev : iago, tbase = isM ? tprev : tago;
    const maj = (m) => (cal[m].major.length ? ` [${cal[m].major.join("·")}]` : "");

    // 머리말: 비교 대상 달과 휴일 차이
    $(`#${k}-h`).textContent = isM
      ? `지난달과 비교 — 산업활동 ${lab(iprev)}→${lab(icur)}, 수출 ${lab(tprev)}→${lab(tcur)}`
      : `작년 같은 달과 비교 — 산업활동 ${lab(iago)}→${lab(icur)}, 수출 ${lab(tago)}→${lab(tcur)}`;
    const banner = [
      `공장 가동일: ${lab(ibase)}${maj(ibase)} ${cal[ibase].factory_days}일 → ${lab(icur)}${maj(icur)} ${cal[icur].factory_days}일`,
      `수출 조업일수: ${lab(tbase)}${maj(tbase)} ${tr.workdays[tbase].used}일 → ${lab(tcur)}${maj(tcur)} ${tr.workdays[tcur].used}일`,
      ...ind.context.notes.filter((n) => (isM ? n.startsWith("지난달") || n.startsWith("이번 달") : n.startsWith("작년") || n.startsWith("올해"))),
      isM ? `수출 ${pct(t.mom)} 중 하루 평균 변화는 ${pct(t.mom_daily)} → ${t.mom_verdict.text}`
          : `수출 ${pct(t.yoy)}, 하루 평균 ${pct(t.yoy_daily)} → ${t.yoy_verdict.text}`];
    $(`#${k}-banner`).replaceChildren(...banner.map((n) => el("li", { text: n })));

    // 산업활동 지표
    const rows = ind.rows, gc = { 공장: c.blue, 가게: c.warn, 투자: c.up, 전체: c.fg };
    const prevKey = isM ? iprev : iprev;
    $(`#${k}-ind-hint`).textContent = isM
      ? `계절조정 전월비. 회색 = 지난달(${lab(iprev)})의 전월비, 색 막대 = 이번 달. 파랑=공장, 주황=가게, 초록=투자.`
      : `원계열 전년동월비. 회색 = 명절 이동을 상쇄한 ${lab(iprev)}·${lab(icur)} 두 달 평균, 색 막대 = 이번 달. 차이가 크면 휴일 기저효과.`;
    const base = isM ? rows.map((r) => r.mom[prevKey]) : rows.map((r) => r.yoy_avg2);
    chart(`c-${k}-ind`, { type: "bar", data: { labels: rows.map((r) => r.name), datasets: [
      { label: isM ? lab(iprev) + " 전월비" : "두 달 평균 전년비", data: base, backgroundColor: c.gray },
      { label: lab(icur) + (isM ? " 전월비" : " 전년비"), data: rows.map((r) => r[k][icur]), backgroundColor: rows.map((r) => gc[r.group]) }] },
      options: { indexAxis: "y", plugins: { valueLabels: { on: true, fmt: (v) => pct(v) } }, scales: { x: { ticks: { callback: (v) => v + "%" }, grace: "15%" } } } });
    table(`${k}-ind-table`, isM
      ? [{ t: "지표" }, { t: "구분" }, { t: lab(iprev) }, { t: lab(icur) }, { t: "3개월 누적" }, { t: lab(iago) + "(작년 같은 달)" }]
      : [{ t: "지표" }, { t: "구분" }, { t: lab(iprev) }, { t: lab(icur) }, { t: "두 달 평균" }, { t: lab(iago) + " 전년비" }],
      rows.map((r) => ({ cells: [r.name, r.group, ...(isM ? [r.mom[iprev], r.mom[icur], r.cum3, r.mom[iago]] : [r.yoy[iprev], r.yoy[icur], r.yoy_avg2, r.yoy[iago]]).map((v) => ({ t: pct(v), cls: cls(v) }))] })));

    // 가게 vs 공장
    const sf = ind.store_factory;
    chart(`c-${k}-sf`, { type: "bar", data: { labels: sf.map((r) => r.label + (r.major.length ? `(${r.major.join("·")})` : "")),
      datasets: [{ label: "공장(광공업생산)", data: sf.map((r) => r["factory_" + k]), backgroundColor: c.blue },
        { label: "가게(소매판매)", data: sf.map((r) => r["store_" + k]), backgroundColor: c.warn }] },
      options: { plugins: { valueLabels: { on: true, fmt: (v) => pct(v) } }, scales: { y: { ticks: { callback: (v) => v + "%" } } } } });
    $(`#${k}-sf-notes`).replaceChildren(...sf.map((r) => el("li", { text:
      `${r.label}${r.major.length ? " [" + r.major.join("·") + "]" : ""}: 공장 ${pct(r["factory_" + k])}, 가게 ${pct(r["store_" + k])} → ${r["opposite_" + k] ? "반대로 움직임" : "같은 방향"} (가동일 ${r.factory_days}일)` })));

    // 업종별
    const col = isM ? "_mom" : "_yoy";
    const list = Object.entries(ind.industry).filter(([n]) => !["총지수", "광업", "제조업", "전기·가스업"].includes(n))
      .sort((a, b) => b[1]["생산" + col] - a[1]["생산" + col]);
    table(`${k}-ind-industry`, [{ t: "업종" }, { t: "생산" }, { t: "출하" }, { t: "재고" }],
      [...list.slice(0, 6), ...list.slice(-6)].map(([n, v]) => ({ cells: [n, ...["생산", "출하", "재고"].map((x) => ({ t: pct(v[x + col]), cls: cls(v[x + col]) }))] })));

    // 수출 KPI
    const pv = tr.price_volume, vlast = pv.volume_yoy[pv.volume_yoy.length - 1];
    const kpi = (l, n, s2, kc) => el("div", { class: "kpi" }, el("div", { class: "l", text: l }), el("div", { class: "n " + (kc || ""), text: n }), el("div", { class: "s", text: s2 }));
    $(`#${k}-kpis`).replaceChildren(
      kpi(`${lab(tcur)} 수출`, n1(t.cur) + "억 달러", `${lab(tbase)} ${n1(isM ? t.prev : t.ago)}억 달러`),
      kpi("겉보기 증감", pct(isM ? t.mom : t.yoy), `조업일수 ${tr.workdays[tbase].used}일 → ${t.wd_cur}일`, cls(isM ? t.mom : t.yoy)),
      kpi("하루 평균 증감", pct(isM ? t.mom_daily : t.yoy_daily), (isM ? t.mom_verdict : t.yoy_verdict).text, cls(isM ? t.mom_daily : t.yoy_daily)),
      isM ? kpi("반도체 비중", (tr.items[0].share ?? "—") + "%", "반도체가 전체 방향을 좌우")
          : kpi("수출 물량(톤)", pct(vlast), "금액은 늘어도 물량이 제자리면 가격 효과", cls(vlast)));

    const ex = tr.export_series;
    if (isM) {
      $(`#${k}-exp-h`).textContent = "월별 수출액과 하루 평균";
      chart(`c-${k}-exp`, { data: { labels: tms.map(lab), datasets: [
        { type: "bar", label: "수출액(억 달러)", data: ex.amount, backgroundColor: tms.map((m) => (cal[m].major.length ? c.warn : c.blue)), yAxisID: "y" },
        { type: "line", label: "일평균(억 달러)", data: ex.daily, borderColor: c.fg, backgroundColor: c.fg, yAxisID: "y1", tension: 0 }] },
        options: { scales: { y1: { position: "right", grid: { drawOnChartArea: false } } } } });
      $(`#${k}-exp-hint`).textContent = "주황 막대 = 설·추석이 낀 달. 막대(월 합계)보다 선(하루 평균)이 실제 속도.";
      $(`#${k}-side-h`).textContent = "지표 흐름(14개월)";
      const sel = el("select", { class: "sel" }, ...rows.map((r) => el("option", { value: r.name, text: `${r.name} (${r.group})` })));
      sel.value = state.indPick;
      const cv = el("div", { class: "chart" }, el("canvas", { id: "c-mom-line" }));
      $(`#${k}-side`).replaceChildren(sel, cv);
      const drawLine = () => {
        const r = rows.find((x) => x.name === sel.value);
        chart("c-mom-line", { type: "line", data: { labels: ims.map(lab), datasets: [
          { label: "전월비", data: ims.map((m) => r.mom[m]), borderColor: c.blue, backgroundColor: c.blue, tension: 0 },
          { label: "전년비", data: ims.map((m) => r.yoy[m]), borderColor: c.warn, backgroundColor: c.warn, tension: 0 }] },
          options: { plugins: { tooltip: { callbacks: { afterLabel: (x) => cal[ims[x.dataIndex]]?.major.join("·") || "" } } }, scales: { y: { ticks: { callback: (v) => v + "%" } } } } });
      };
      sel.onchange = () => { state.indPick = sel.value; drawLine(); };
      drawLine();
    } else {
      $(`#${k}-exp-h`).textContent = "금액 vs 물량 (전년비)";
      chart(`c-${k}-exp`, { type: "line", data: { labels: tms.map(lab), datasets: [
        { label: "금액 전년비", data: pv.value_yoy, borderColor: c.blue, backgroundColor: c.blue, tension: 0 },
        { label: "물량(톤) 전년비", data: pv.volume_yoy, borderColor: c.gray, backgroundColor: c.gray, tension: 0 }] },
        options: { scales: { y: { ticks: { callback: (v) => v + "%" } } } } });
      $(`#${k}-exp-hint`).textContent = "두 선 사이가 벌어질수록 '비싸게 팔아서' 늘어난 것. 톤 기준이라 가볍고 비싼 반도체 물량은 덜 잡힌다.";
      $(`#${k}-side-h`).textContent = "가격·물량 상세";
      const it = pv.items, prow = [];
      for (const n of ["석유제품", "석유화학"]) if (it[n]) prow.push({ cells: [n, { t: pct(it[n].amount_yoy), cls: cls(it[n].amount_yoy) }, { t: pct(it[n].price_yoy), cls: cls(it[n].price_yoy) }, { t: pct(it[n].volume_yoy), cls: cls(it[n].volume_yoy) }, `${n1(it[n].unit_price)} $/톤`] });
      if (it["철강"]) prow.push({ cells: ["철강", "—", { t: pct(it["철강"].price_yoy), cls: cls(it["철강"].price_yoy) }, "—", `${n1(it["철강"].unit_price)} $/톤 (1~25일)`] });
      const sp = D.semi.prices;
      if (sp.ddr5_yoy !== undefined) prow.push({ cells: ["반도체(DDR5)", { t: pct(D.semi.export.yoy), cls: "up" }, { t: pct(sp.ddr5_yoy), cls: cls(sp.ddr5_yoy) }, "—", `${sp.ddr5_last} $`] });
      if (it["원유수입"]) prow.push({ cells: ["원유 수입", { t: pct(it["원유수입"].amount_yoy), cls: cls(it["원유수입"].amount_yoy) }, "—", "—", it["두바이유"] ? `두바이유 ${it["두바이유"].price} $/b (${pct(it["두바이유"].price_yoy)})` : ""] });
      prow.push({ cells: ["총수출", { t: pct(t.yoy), cls: cls(t.yoy) }, "—", { t: pct(vlast), cls: cls(vlast) }, ""] });
      const tb = el("table", { class: "tbl", id: "yoy-pv" }), cv = el("div", { class: "chart" }, el("canvas", { id: "c-yoy-unit" }));
      $(`#${k}-side`).replaceChildren(el("div", { class: "scroll" }, tb), cv);
      table("yoy-pv", [{ t: "품목" }, { t: "금액" }, { t: "가격(단가)" }, { t: "물량" }, { t: "수준", l: 1 }], prow);
      chart("c-yoy-unit", { type: "line", data: { labels: tms.map(lab), datasets: [
        { label: "수출 단가지수(금액지수÷물량지수)", data: pv.unit_value_index, borderColor: c.blue, backgroundColor: c.blue, tension: 0 }] },
        options: { plugins: { title: { display: true, text: "오를수록 같은 물량을 더 비싸게 판 것" } } } });
    }

    // 20대 품목
    const items = tr.items.slice().sort((a, b) => (isM ? b.mom_daily - a.mom_daily : b.yoy - a.yoy));
    $(`#${k}-items-hint`).textContent = isM
      ? `${lab(tprev)}(${t.wd_prev}일) 대비. 회색 = 겉보기, 파랑 = 조업일수로 나눈 일평균. 둘이 다르면 휴일 착시. 행을 누르면 추이와 보도자료 설명.`
      : `${lab(tago)}(${t.wd_ago}일) 대비. 회색 = 지난달의 전년비, 파랑 = 이번 달. 120% 넘는 품목(반도체·컴퓨터)은 막대를 잘라 표시, 정확한 값은 표에서.`;
    const capv = (v) => (!isM && v !== null ? Math.max(-60, Math.min(120, v)) : v);
    const raw = (i) => (isM ? [i.mom, i.mom_daily] : [i.yoy_prev_month, i.yoy]);
    chart(`c-${k}-items`, { type: "bar", data: { labels: items.map((i) => i.name), datasets: isM
      ? [{ label: "겉보기 전월비", data: items.map((i) => i.mom), backgroundColor: c.gray }, { label: "일평균 전월비", data: items.map((i) => i.mom_daily), backgroundColor: c.blue }]
      : [{ label: "지난달의 전년비", data: items.map((i) => capv(i.yoy_prev_month)), rawLabels: items.map((i) => i.yoy_prev_month), backgroundColor: c.gray }, { label: "이번 달 전년비", data: items.map((i) => capv(i.yoy)), rawLabels: items.map((i) => i.yoy), backgroundColor: c.blue }] },
      options: { indexAxis: "y", plugins: { valueLabels: { on: true, fmt: (v) => pct(v) },
        tooltip: { callbacks: { label: (x) => `${x.dataset.label}: ${pct(raw(items[x.dataIndex])[x.datasetIndex])}` } } },
        scales: { x: { ticks: { callback: (v) => v + "%" }, grace: "12%", max: isM ? undefined : 140 } } } });
    const head = isM
      ? [{ t: "품목" }, { t: lab(tprev) + "(백만$)" }, { t: lab(tcur) }, { t: "겉보기" }, { t: "일평균" }, { t: "판정", l: 1 }]
      : [{ t: "품목" }, { t: lab(tago) + "(백만$)" }, { t: lab(tcur) }, { t: "비중" }, { t: lab(tprev) + " 전년비" }, { t: lab(tcur) + " 전년비" }, { t: "일평균 전년비" }];
    table(`${k}-items-table`, head, tr.items.map((i, idx) => ({ _attrs: { "data-i": idx }, cells: isM
      ? [i.name, n1(i.prev), n1(i.cur), { t: pct(i.mom), cls: cls(i.mom) }, { t: pct(i.mom_daily), cls: cls(i.mom_daily) }, i.mom_verdict.text]
      : [i.name, n1(i.ago), n1(i.cur), i.share == null ? "—" : (+i.share).toFixed(1) + "%", { t: pct(i.yoy_prev_month), cls: cls(i.yoy_prev_month) }, { t: pct(i.yoy), cls: cls(i.yoy) }, { t: pct(i.yoy_daily), cls: cls(i.yoy_daily) }] })));
    document.querySelectorAll(`#${k}-items-table tbody tr`).forEach((row) => row.addEventListener("click", () => itemDetail(k, +row.dataset.i, row)));

    // 지역
    table(`${k}-region-table`, [{ t: "지역" }, { t: lab(tcur) + "(백만$)" }, ...(isM ? [{ t: "겉보기 전월비" }, { t: "일평균 전월비" }] : [{ t: "전년비" }, { t: lab(tprev) + " 전년비" }])],
      tr.regions.map((r, i) => ({ _attrs: { "data-i": i }, cells: [r.name, n1(r.cur), ...(isM
        ? [{ t: pct(r.mom), cls: cls(r.mom) }, { t: pct(r.mom_daily), cls: cls(r.mom_daily) }]
        : [{ t: pct(r.yoy), cls: cls(r.yoy) }, { t: pct(r.yoy_series[r.yoy_series.length - 2]), cls: cls(r.yoy_series[r.yoy_series.length - 2]) }])] })));
    document.querySelectorAll(`#${k}-region-table tbody tr`).forEach((row) => row.addEventListener("click", () => {
      const r = tr.regions[+row.dataset.i], d = $(`#${k}-region-detail`);
      d.hidden = false;
      d.replaceChildren(el("h3", { text: `${r.name} 전년비 ${pct(r.yoy)} · 전월비 ${pct(r.mom)}` }), el("p", { text: r.note ? r.note.headline : "보도자료 설명 없음" }),
        ...(r.note ? r.note.notes.slice(0, 3).map((n) => el("p", { class: "hint", text: "· " + n })) : []));
    }));
  }

  function itemDetail(k, i, row) {
    const it = D.trade.items[i], ms = D.trade.months, d = $(`#${k}-item-detail`), c = C();
    document.querySelectorAll(`#${k}-items-table tr`).forEach((r) => r.classList.toggle("sel-row", r === row));
    d.hidden = false;
    d.replaceChildren(el("h3", { text: `${it.name}: 작년 대비 ${pct(it.yoy)}, 지난달 대비 ${pct(it.mom)} (일평균 ${pct(it.mom_daily)})` }),
      el("p", { text: it.note ? it.note.headline : "" }),
      ...(it.note ? it.note.notes.slice(0, 4).map((n) => el("p", { class: "hint", text: "· " + n })) : []),
      el("div", { class: "chart" }, el("canvas", { id: `c-${k}-item` })));
    chart(`c-${k}-item`, { data: { labels: ms.map(lab), datasets: [
      { type: "bar", label: "수출액(백만$)", data: it.amount, backgroundColor: c.blue, yAxisID: "y" },
      { type: "line", label: "전년비(%)", data: it.yoy_series, borderColor: c.warn, backgroundColor: c.warn, yAxisID: "y1", tension: 0 }] },
      options: { scales: { y1: { position: "right", grid: { drawOnChartArea: false } } } } });
    d.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  R.semi = () => {
    const s = D.semi, c = C(), ms = D.trade.months, ex = s.export;
    cards("semi-cards", s.texts.map((t) => ({ tag: t.tag, verdict: t.title, text: t.text })));
    chart("c-semi-exp", { data: { labels: ms.map(lab), datasets: [
      { type: "bar", label: "반도체 수출(억 달러)", data: ex.amount.map((v) => v / 100), backgroundColor: c.blue, yAxisID: "y" },
      { type: "line", label: "전년비(%)", data: ex.yoy_series, borderColor: c.warn, backgroundColor: c.warn, yAxisID: "y1", tension: 0 }] },
      options: { scales: { y1: { position: "right", grid: { drawOnChartArea: false } } } } });
    const p = s.prices;
    chart("c-semi-price", { type: "line", data: { labels: (p.price_months || []).map(lab), datasets: [
      { label: "DDR5 16Gb", data: p.ddr5, borderColor: c.blue, backgroundColor: c.blue, tension: 0, yAxisID: "y" },
      { label: "NAND 128Gb", data: p.nand, borderColor: c.warn, backgroundColor: c.warn, tension: 0, yAxisID: "y1" }] },
      options: { scales: { y: { title: { display: true, text: "DDR5 $" } }, y1: { position: "right", title: { display: true, text: "NAND $" }, grid: { drawOnChartArea: false } } } } });
    $("#semi-price-hint").textContent = `지난달 대비 DDR5 ${pct(s.ddr5_mom)}, NAND ${pct(s.nand_mom)} · 작년 대비 DDR5 ${pct(p.ddr5_yoy)}, NAND ${pct(p.nand_yoy)}` +
      (p.memory ? ` · 메모리 수출 ${pct(p.memory.yoy)} vs 시스템반도체 ${pct(p.system.yoy)}` : "");
    const inv = D.industry.semi_inventory || {}, im = Object.keys(inv);
    chart("c-semi-inv", { type: "bar", data: { labels: im.map(lab), datasets: [
      { label: "재고 전월비", data: im.map((m) => inv[m]["재고_mom"]), backgroundColor: c.gray },
      { label: "재고 전년비", data: im.map((m) => inv[m]["재고_yoy"]), backgroundColor: c.down }] },
      options: { plugins: { valueLabels: { on: true, fmt: (v) => pct(v) } }, scales: { y: { ticks: { callback: (v) => v + "%" } } } } });
    const sem = D.industry.industry["반도체"] || {};
    chart("c-semi-psi", { type: "bar", data: { labels: ["생산", "출하", "재고"], datasets: [
      { label: "전월비", data: [sem["생산_mom"], sem["출하_mom"], sem["재고_mom"]], backgroundColor: c.blue },
      { label: "전년비", data: [sem["생산_yoy"], sem["출하_yoy"], sem["재고_yoy"]], backgroundColor: c.gray }] },
      options: { plugins: { valueLabels: { on: true, fmt: (v) => pct(v) }, title: { display: true, text: lab(D.industry_month) + " 기준 (수출 기준월보다 한 달 앞)" } }, scales: { y: { ticks: { callback: (v) => v + "%" } } } } });
    const nt = ex.note;
    $("#semi-notes").replaceChildren(...(nt ? [nt.headline, ...nt.notes] : []).map((n) => el("li", { text: n })));
  };

  R.auto = () => {
    const a = D.auto_ship.auto, c = C(), ms = D.trade.months;
    const segs = ["신차", "중고차", "내연기관", "하이브리드", "전기"].filter((k) => a[k]);
    chart("c-auto-seg", { type: "bar", data: { labels: segs.map((k) => `${k} (${pct(a[k].yoy)})`), datasets: [
      { label: "작년 같은 달", data: segs.map((k) => a[k].prev), backgroundColor: c.gray },
      { label: "이번 달", data: segs.map((k) => a[k].cur), backgroundColor: segs.map((k) => (["신차", "중고차"].includes(k) ? c.blue : c.warn)) }] },
      options: { indexAxis: "y", plugins: { valueLabels: { on: true, fmt: (v) => v.toFixed(1) },
        title: { display: true, text: "파랑 = 신차/중고차 구분, 주황 = 연료별 구분 (두 구분은 같은 전체를 다르게 나눈 것)" } }, scales: { x: { grace: "10%" } } } });
    cards("auto-cards", D.auto_ship.auto_texts.map((t) => ({ tag: t.tag, verdict: t.title, text: t.text })));
    const it = D.auto_ship.auto_item, sh = D.auto_ship.ship;
    chart("c-auto-m", { data: { labels: ms.map(lab), datasets: [
      { type: "bar", label: "자동차(억 달러)", data: it.amount.map((v) => v / 100), backgroundColor: c.blue, yAxisID: "y" },
      { type: "line", label: "전년비(%)", data: it.yoy_series, borderColor: c.warn, backgroundColor: c.warn, yAxisID: "y1", tension: 0 }] },
      options: { scales: { y1: { position: "right", grid: { drawOnChartArea: false } } } } });
    chart("c-ship", { type: "bar", data: { labels: ms.map(lab), datasets: [
      { label: "선박(억 달러)", data: sh.amount.map((v) => v / 100), backgroundColor: sh.yoy_series.map((y) => (y < 0 ? c.gray : c.blue)) }] },
      options: { plugins: { legend: { display: false }, valueLabels: { on: true, fmt: (v) => v.toFixed(0) },
        tooltip: { callbacks: { afterLabel: (x) => "전년비 " + pct(sh.yoy_series[x.dataIndex]) } } } } });
    cards("ship-cards", D.auto_ship.ship_texts.map((t) => ({ tag: t.tag, verdict: t.title, text: t.text })));
  };

  R.mood = () => {
    const ind = D.industry, ms = ind.months, c = C();
    chart("c-cap", { type: "line", data: { labels: ms.map(lab), datasets: [
      { label: "제조업 평균가동률(%)", data: ms.map((m) => ind.capacity[m]), borderColor: c.blue, backgroundColor: c.blue, tension: 0, yAxisID: "y" },
      { label: "재고율(%)", data: ms.map((m) => ind.inventory_ratio[m]), borderColor: c.down, backgroundColor: c.down, tension: 0, yAxisID: "y1" }] },
      options: { scales: { y1: { position: "right", grid: { drawOnChartArea: false } } } } });
    const ex = D.extra || {}, box = $("#mood-extra");
    const esi = ind.cli_components.find((x) => x["구성지표"] === "경제심리지수");
    const cur = D.industry_month;
    const kids = [];
    if (ex.sentiment && ex.sentiment.length) {
      const t = el("table", { class: "tbl", id: "mood-tbl" });
      kids.push(el("div", { class: "scroll" }, t));
      setTimeout(() => table("mood-tbl", [{ t: "지표" }, { t: "이전" }, { t: "현재" }, { t: "변화" }, { t: "출처", l: 1 }],
        ex.sentiment.map((s) => { const d = s["현재"] - s["이전"]; return { cells: [s["지표"], s["이전"], s["현재"], { t: pct(d, "p"), cls: cls(d) }, s["출처"] || ""] }; })));
      if (ex.sentiment_note) kids.push(el("p", { class: "hint", text: ex.sentiment_note }));
    } else {
      kids.push(el("p", { class: "hint", text: "PDF 올려 분석 화면의 '심리지수 직접 입력'에 한국은행 기업·소비자 심리지수를 넣으면 여기에 표시됩니다." }));
    }
    const sp = ind.cli[cur];
    kids.push(el("p", { text: `PDF 안의 체감 지표(${lab(cur)}): 경제심리지수 전월차 ${esi ? pct(esi.values[cur], "p") : "—"}, 생산확산지수 광공업 ${sp["확산_광공업"] ?? "—"} · 서비스업 ${sp["확산_서비스"] ?? "—"} (50 미만이면 생산이 줄어든 업종이 더 많다).` }));
    box.replaceChildren(...kids);
    chart("c-cli", { type: "line", data: { labels: ms.map(lab), datasets: [
      { label: "동행(현재)", data: ms.map((m) => ind.cli[m]["동행"]), borderColor: c.blue, backgroundColor: c.blue, tension: 0 },
      { label: "선행(앞으로)", data: ms.map((m) => ind.cli[m]["선행"]), borderColor: c.warn, backgroundColor: c.warn, tension: 0 },
      { label: "100 = 추세", data: ms.map(() => 100), borderColor: c.gray, borderDash: [4, 4], pointRadius: 0 }] } });
    cards("cli-cards", D.cli_texts.map((t) => ({ tag: t.tag, verdict: t.title, text: t.text })));
    const comp = ind.cli_components, cm = comp.length ? Object.keys(comp[0].values) : [];
    table("cli-table", [{ t: "지수" }, { t: "구성지표", l: 1 }, ...cm.map((m) => ({ t: lab(m) }))],
      comp.map((x) => ({ cells: [x["지수"], `${x["구성지표"]} (${x["단위"]})`, ...cm.map((m) => ({ t: (x.values[m] > 0 ? "+" : "") + x.values[m], cls: cls(x.values[m]) }))] })));
  };

  // ---------- 바깥(main.js)에서 부르는 입구 ----------
  let wired = false;
  window.KC = {
    render(report) {
      D = report;
      for (const id of Object.keys(charts)) { charts[id].destroy(); delete charts[id]; }
      for (const k of Object.keys(drawn)) delete drawn[k];
      ["tab-mom", "tab-yoy"].forEach((id) => { const p = document.getElementById(id); if (p) p.replaceChildren(); });
      $("#title").textContent = D.title + " 분석";
      $("#foot").textContent = "자료: " + D.sources.join(" · ") + ". 판정 문구는 수치 규칙으로 자동 생성되며, 품목·지역 설명은 보도자료 본문에서 가져왔습니다.";
      const w = $("#warnings");
      w.hidden = !(D.warnings && D.warnings.length);
      w.replaceChildren(...(D.warnings || []).map((t) => el("li", { text: t })));
      if (!wired) {
        wired = true;
        document.querySelectorAll("#tabs button").forEach((b) => b.addEventListener("click", () => show(b.dataset.tab)));
        matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (D) KC.render(D); });
      }
      const h = location.hash.slice(1);
      show(R[h] ? h : "home");
    },
    hasReport: () => !!D,
  };
})();
