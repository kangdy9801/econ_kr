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
        if (meta.hidden || (meta.type !== "bar" && !(meta.type === "line" && opts.lines))) return;
        meta.data.forEach((bar, j) => {
          const v = ds.data[j];
          if (v === null || v === undefined) return;
          const lv = ds.rawLabels ? ds.rawLabels[j] : v;
          const txt = opts.fmt ? opts.fmt(lv) : String(lv);
          if (meta.type === "line") {
            ctx.textAlign = "center"; ctx.textBaseline = "bottom";
            ctx.fillText(txt, bar.x, bar.y - 6);
          } else if (ch.options.indexAxis === "y") {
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
    const inv = D.investor || [];
    $("#home-inv").replaceChildren(...inv.map((t) => el("div", { class: "inv " + t.tag }, el("div", { class: "inv-t", text: t.title }), el("p", { text: t.text }),
      t.watch ? el("p", { class: "inv-w" }, el("b", { text: "체크할 것 " }), t.watch) : null)));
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
    ${EASY_HTML(k)}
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
      <div class="detail" id="${k}-region-detail" hidden></div></div>
    </div>`;

  R.mom = () => renderComp("mom");
  R.yoy = () => renderComp("yoy");

  function renderComp(k) {
    const panel = document.getElementById("tab-" + k);
    panel.innerHTML = COMP_HTML(k);
    wireSub(k);
    easySections(k);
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


  // ---------- ①②③ 쉬운 설명 섹션 (지난달/작년 탭 공통) ----------
  const KW = { mom: "지난달", yoy: "작년 같은 달" };
  const EASY_HTML = (k) => `
    <nav class="subtabs" id="${k}-subtabs">
      <button data-sub="wd">일한 날</button><button data-sub="factor">수출 요인</button><button data-sub="items">품목 세부</button><button data-sub="ind">산업활동(가게·공장)</button><button data-sub="stock">생산·출하·재고</button><button data-sub="detail">지표·품목·지역</button>
    </nav>
    <div class="sub" data-sub="wd">
    <h2 class="sec">① 일한 날(조업일수) — 명절·휴일부터 따져 봐요</h2>
    <div class="box"><p class="hint">조업일수 = 일한 날. 수출은 평일 1일 + 토요일 0.5일로 세고(공휴일은 빼요), 공장은 쉬지 않은 평일만 세요. 일한 날이 많으면 같은 속도로 일해도 숫자가 커져요.</p>
      <div id="${k}-wd"></div></div>
    </div>
    <div class="sub" data-sub="factor" hidden>
    <h2 class="sec">② 수출은 왜 변했나: 일한 날 · 값(가격) · 양(물량) · 무게(톤)</h2>
    <div class="box"><h2>품목 한 줄 요약: 가격 · 조업일수 · 물량 중 무엇 때문이었나</h2><p class="hint">'물량(공장 출하 ○%)'은 보도자료에 물량 숫자가 없을 때 산업활동동향의 공장 출하(한 달 앞선 달)로 물량을 어림한 거예요.</p><div class="oneline" id="${k}-oneline"></div></div>
    <div class="box"><h2>수출 변화를 조각으로 나누기</h2><div class="chart"><canvas id="c-${k}-fparts"></canvas></div><p class="hint" id="${k}-fparts-hint"></p></div>
    <div class="box"><h2>4가지 비교표: 일한 날 · 값 · 양 · 무게</h2><div class="scroll"><table class="tbl" id="${k}-ftable"></table></div></div>
    <div class="cards" id="${k}-fcards"></div>
    <div class="box"><h2 id="${k}-fpv-h"></h2><div class="chart tall"><canvas id="c-${k}-fpv"></canvas></div><p class="hint" id="${k}-fpv-hint"></p></div>
    <div class="box"><h2>품목별: 무엇 때문에 변했나</h2>
      <p class="hint" id="${k}-fitems-hint"></p>
      <div class="scroll"><table class="tbl" id="${k}-fitems"></table></div></div>
    <div class="box"><h2>반도체: 수출액 · 값 · 추정한 양 (7월 = 100)</h2><div class="chart"><canvas id="c-${k}-fsemi"></canvas></div>
      <p class="hint">하루 평균 수출액을 D램 값으로 나누면 '판 양'을 어림할 수 있어요. 검은 선(수출액)이 주황 선(값)보다 훨씬 높으면 값만 오른 게 아니라 양도 늘어난 거예요.</p></div>
    </div>
    <div class="sub" data-sub="items" hidden>
    <h2 class="sec">품목 세부: 전체 → 세부 → 더 세부로 내려가 보기</h2>
    <p class="hint" id="${k}-dt-hint"></p>
    <div class="box"><h2>가격 한눈에: 품목별 가격이 얼마나 변했나</h2><div class="chart"><canvas id="c-${k}-pall"></canvas></div>
      <p class="hint">보도자료에 실린 가격을 '처음 시점 → 지금'으로 비교했어요. 시점은 가격마다 달라요(막대에 마우스를 올리면 나와요). 품목을 펼치면 가격마다 그래프가 있어요.</p></div>
    <div id="${k}-dt"></div>
    </div>
    <div class="sub" data-sub="ind" hidden>
    <h2 class="sec" id="${k}-ind-h"></h2>
    <div class="cards one" id="${k}-indstory"></div>
    <div class="box"><h2 id="${k}-sf2-h"></h2><div class="chart"><canvas id="c-${k}-sf2"></canvas></div><p class="hint" id="${k}-sf2-hint"></p></div>
    </div>
    <div class="sub" data-sub="stock" hidden>
    <h2 class="sec">③ 공장 창고: 만든 것(생산) → 내보낸 것(출하) → 남은 것(재고)</h2>
    <div class="cards" id="${k}-scards"></div>
    <div class="grid2">
      <div class="box"><h2 id="${k}-slevel-h"></h2><div class="chart"><canvas id="c-${k}-slevel"></canvas></div><p class="hint" id="${k}-slevel-hint"></p></div>
      <div class="box"><h2>반도체: 만든 양과 창고에 남은 양</h2><div class="chart"><canvas id="c-${k}-ssemi"></canvas></div><p class="hint">반도체 재고는 산업활동동향 본문 숫자(최근 6개월)예요.</p></div>
    </div>
    <div class="box"><h2>광공업 전체: 달마다 어떤 흐름이었나</h2><p class="hint">특정 품목이 아니라 광업+제조업 전체를 합친 숫자예요. 업종별 세부는 아래 '업종별 창고 흐름'에서 봐요(업종별 숫자는 보도자료에 이번 달 것만 있어요).</p><div class="scroll"><table class="tbl" id="${k}-smonths"></table></div></div>
    <div class="box"><h2>업종별 창고 흐름 (제조업 → 업종 → 세부 업종)</h2><div class="chart tall"><canvas id="c-${k}-sind"></canvas></div>
      <div class="scroll"><table class="tbl" id="${k}-sind"></table></div></div>
    <div class="box"><h2>판정 읽는 법</h2><ul class="notes">
      <li>생산↓ 출하↓ 재고↑ → <b>덜 팔려서 쌓임</b> (사 가는 사람이 줄었어요)</li>
      <li>생산↑ 출하↓ 재고↑ → <b>많이 만들었는데 덜 팔려 쌓임</b></li>
      <li>생산↑ 출하↑ 재고↑, 생산이 더 많이 늘면 → <b>많이 만들어서 쌓임</b></li>
      <li>생산↑ 출하↑ 재고↓ → <b>많이 만들고 더 많이 팔아 재고 감소</b> (잘 팔리는 중)</li>
      <li>생산↓ 출하↑ 재고↓ → <b>덜 만들었는데 잘 팔려 재고 소진</b></li>
      <li>생산↓ 출하↓ 재고↓, 생산이 더 많이 줄면 → <b>덜 만들어서 출하·재고 모두 감소</b></li>
      <li>생산↓ 출하↓ 재고↓, 출하가 더 많이 줄면 → <b>덜 팔렸지만 생산을 줄여 재고 감소</b> (재고 정리)</li>
      <li>±0.5% 안쪽은 '그대로'로 봐요. 산업활동은 수출보다 한 달 앞선 달이에요.</li></ul></div>
    </div>
    <div class="sub" data-sub="detail" hidden>
    <h2 class="sec">④ 더 자세히: 산업활동 지표 · 품목 · 지역</h2>`;

  state.sub = state.sub || { mom: "wd", yoy: "wd" };
  function wireSub(k) {
    const panel = document.getElementById("tab-" + k);
    const go = (name) => {
      state.sub[k] = name;
      panel.querySelectorAll(".sub").forEach((d) => (d.hidden = d.dataset.sub !== name));
      panel.querySelectorAll(".subtabs button").forEach((b) => b.classList.toggle("on", b.dataset.sub === name));
      // 숨겨져 있던 그래프 크기 맞추기
      requestAnimationFrame(() => Object.entries(charts).forEach(([id, ch]) => { if (id.includes(k)) ch.resize(); }));
    };
    panel.querySelectorAll(".subtabs button").forEach((b) => b.addEventListener("click", () => { go(b.dataset.sub); b.scrollIntoView({ block: "nearest" }); }));
    go(state.sub[k]);
  }

  const FCOL = () => { const c = C(); return { wd: c.gray, ton: c.blue, volume: c.blue, price: c.warn, rest: "#9aa5b1" }; };

  function itemDetails(k) {
    const box = $(`#${k}-dt`), list = D.item_details;
    if (!list) { box.replaceChildren(el("p", { text: "예전에 저장된 결과라 품목 세부가 없어요. PDF를 다시 올려 주세요." })); return; }
    const isM = k === "mom";
    $(`#${k}-dt-hint`).textContent = (isM
      ? "지난달 대비 숫자는 품목 전체만 나와요. 품목 안의 세부(신차·중고차, 메모리·시스템 등)는 보도자료에 작년 대비로만 실려 있어서, 아래 세부 표는 작년 같은 달과 비교한 거예요. "
      : "") + "품목을 누르면 펼쳐져요. '기여도'는 세부 항목이 품목 전체 증감률을 몇 %p 움직였는지예요(합치면 전체 증감률).";
    const bar = (v, max) => { const w = Math.min(100, (Math.abs(v || 0) / (max || 1)) * 100);
      return el("span", { class: "cbar" }, el("span", { class: "cbar-in " + (v >= 0 ? "pos" : "neg"), style: `width:${w / 2}%;${v >= 0 ? "left:50%" : "right:50%"}` })); };
    const allP = [];
    for (const d of list) for (const g of d.groups) if (g.kind === "price") for (const p of g.rows) allP.push({ item: d.name, ...p });
    if (allP.length) {
      const c = C();
      allP.sort((a, b) => b.change - a.change);
      chart(`c-${k}-pall`, { type: "bar", data: { labels: allP.map((p) => `${p.item} · ${p.name}`), datasets: [{ label: "처음 대비 변화(%)", data: allP.map((p) => p.change),
        backgroundColor: allP.map((p) => (p.change >= 0 ? c.up : c.down)) }] },
        options: { indexAxis: "y", plugins: { legend: { display: false }, valueLabels: { on: true, fmt: (v) => pct(v) },
          tooltip: { callbacks: { afterLabel: (x) => { const p = allP[x.dataIndex]; return `${p.points[0].label} ${p.points[0].value} → ${p.points[p.points.length - 1].label} ${p.points[p.points.length - 1].value} (${p.unit})`; } } } },
          scales: { x: { grace: "12%", ticks: { callback: (v) => v + "%" } } } } });
      document.getElementById(`c-${k}-pall`).parentElement.style.height = Math.max(240, allP.length * 30 + 60) + "px";
      charts[`c-${k}-pall`].resize();
    }
    box.replaceChildren(...list.map((d, idx) => {
      const pending = [];
      const ch = isM ? d.mom : d.yoy, one = d.oneline[k] || "";
      const head = el("summary", {}, el("span", { class: "dt-name", text: d.name }), el("span", { class: "dt-amt", text: `${n1(d.total.cur)}억$` }),
        el("span", { class: "dt-ch " + cls(ch), text: pct(ch) }), el("span", { class: "dt-one", text: one }));
      const body = el("div", { class: "dt-body" });
      body.append(el("p", { class: "dt-sum" }, ...d.summary.map((x) => el("span", { text: x + " " }))));
      if (d.story.length) body.append(el("h4", { text: "보도자료가 말한 이유" }), el("ul", { class: "notes" }, ...d.story.map((x) => el("li", {}, el("b", { class: x.dir > 0 ? "up" : x.dir < 0 ? "down" : "", text: x.dir > 0 ? "↑ " : x.dir < 0 ? "↓ " : "· " }), x.text))));
      for (const g of d.groups) {
        if (g.kind === "split") {
          const mx = Math.max(...g.rows.map((r) => Math.abs(r.contrib || 0)), 1);
          const t = el("table", { class: "tbl" });
          t.append(el("thead", {}, el("tr", {}, ...["세부", "작년(억$)", "올해(억$)", "작년 대비", "기여도", "", "비중"].map((h, i) => el("th", { class: i === 0 ? "l" : "", text: h })))),
            el("tbody", {}, ...g.rows.map((r) => el("tr", {}, el("td", { class: "l", text: "└ " + r.name + (r.derived ? " (계산)" : "") }), el("td", { text: n1(r.ago) }), el("td", { text: n1(r.cur) }),
              el("td", { class: cls(r.yoy), text: pct(r.yoy) }), el("td", { class: cls(r.contrib), text: pct(r.contrib, "%p") }), el("td", {}, bar(r.contrib, mx)), el("td", { text: r.share === null ? "—" : r.share + "%" })))));
          body.append(el("h4", { text: `나눠 보기: ${g.title}` }), el("div", { class: "scroll" }, t), el("p", { class: "hint", text: g.verdict }));
        } else if (g.kind === "price") {
          const grid = el("div", { class: "pgrid" });
          g.rows.forEach((p, j) => {
            const id = `c-${k}-pr-${idx}-${j}`;
            grid.append(el("div", { class: "pbox" }, el("div", { class: "pt" }, el("b", { text: p.name }), ` (${p.unit}) `, el("span", { class: cls(p.change), text: pct(p.change) })),
              el("div", { class: "chart small" }, el("canvas", { id }))));
            pending.push(() => {
              const c = C(), two = p.points.length === 2;
              const vals = p.points.map((q) => q.value), mn = Math.min(...vals), mx = Math.max(...vals);
              const fmt = (v) => (v >= 1000 ? Math.round(v).toLocaleString("ko-KR") : String(+v.toFixed(2)));
              chart(id, { type: two ? "bar" : "line", data: { labels: p.points.map((q) => q.label || ""), datasets: [{ label: p.name, data: vals,
                backgroundColor: two ? [c.gray, p.change >= 0 ? c.up : c.down] : c.warn, borderColor: c.warn, tension: 0, pointRadius: 4,
                pointBackgroundColor: p.points.map((q) => (p.peak && q === p.peak ? c.down : c.warn)) }] },
                options: { plugins: { legend: { display: false }, valueLabels: { on: true, lines: true, fmt } },
                  layout: { padding: { top: 18 } },
                  scales: { y: two ? { beginAtZero: true, grace: "15%" } : { suggestedMin: mn - (mx - mn) * 0.15, suggestedMax: mx + (mx - mn) * 0.2 },
                    x: { ticks: { maxRotation: 0, autoSkip: false, font: { size: 10 } } } } } });
            });
          });
          body.append(el("h4", { text: "값(가격) 흐름" }), grid, el("ul", { class: "notes" }, ...g.rows.map((p) => el("li", {},
            el("b", { text: p.name + " " }), p.points.map((q) => `${q.label} ${q.value.toLocaleString("ko-KR")}`).join(" → ") + ` (${p.unit}) `,
            el("span", { class: cls(p.change), text: `처음 대비 ${pct(p.change)}` }), p.from_peak !== null && p.from_peak !== undefined && p.from_peak < -3 ? ` · 가장 비쌌던 ${p.peak.label}보다 ${pct(p.from_peak)}` : ""))));
        } else if (g.kind === "region") {
          body.append(el("h4", { text: g.title }), el("div", { class: "scroll" }, (() => { const t = el("table", { class: "tbl" });
            t.append(el("thead", {}, el("tr", {}, ...["지역", "올해(억$)", "작년 대비"].map((h, i) => el("th", { class: i === 0 ? "l" : "", text: h })))),
              el("tbody", {}, ...g.rows.map((r) => el("tr", {}, el("td", { class: "l", text: "└ " + r.name }), el("td", { text: n1(r.cur) }), el("td", { class: cls(r.yoy), text: pct(r.yoy) })))));
            return t; })()), el("p", { class: "hint", text: g.verdict }));
        }
      }
      if (d.factory) {
        const fk = d.factory[k];
        body.append(el("h4", { text: `공장에서는 (산업활동 '${d.factory.industry}', ${lab(D.industry_month)}, ${isM ? "지난달" : "작년"} 대비)` }),
          el("p", {}, `만든 양 ${pct(fk.생산)} · 내보낸 양 ${pct(fk.출하)} · 창고 ${pct(fk.재고)} → `, el("b", { class: "flow " + fk.flow.tag, text: fk.flow.label }), ` ${fk.flow.text}`),
          ...(isM && d.factory.notes.length ? [el("p", { class: "hint", text: "세부(산업활동 본문): " + d.factory.notes.join("; ") })] : []));
      }
      const det = el("details", { class: "dt" }, head, body);
      let done = false;
      det.addEventListener("toggle", () => { if (det.open && !done) { done = true; pending.forEach((fn) => fn()); } });
      return det;
    }));
  }

  function indStory(k) {
    const st = D.industry_story; if (!st) return;
    const c = C(), isM = k === "mom";
    $(`#${k}-ind-h`).textContent = isM ? "산업활동 지난달 대비: 휴일엔 가게와 공장이 반대로 움직여요" : "산업활동 작년 대비: 숫자 그대로 읽기";
    cards(`${k}-indstory`, st[k].map((t) => ({ tag: t.tag, verdict: t.title, text: t.text })));
    const sf = D.industry.store_factory;
    $(`#${k}-sf2-h`).textContent = isM ? "공장 vs 가게 (지난달 대비, 명절 달 표시)" : "공장 vs 가게 (작년 대비)";
    chart(`c-${k}-sf2`, { type: "bar", data: { labels: sf.map((r) => r.label + (r.major.length ? ` [${r.major.join("·")}]` : "")),
      datasets: [{ label: "공장(광공업생산)", data: sf.map((r) => r["factory_" + k]), backgroundColor: c.blue }, { label: "가게(소매판매)", data: sf.map((r) => r["store_" + k]), backgroundColor: c.warn }] },
      options: { plugins: { valueLabels: { on: true, fmt: (v) => pct(v) } }, scales: { y: { ticks: { callback: (v) => v + "%" } } } } });
    $(`#${k}-sf2-hint`).textContent = isM ? "명절 달엔 공장(파랑)↓ 가게(주황)↑, 그 다음 달엔 반대가 '정상'이에요. 공식과 다르게 움직인 달이 진짜 변화예요." : "작년 대비는 휴일 공식 없이 숫자 그대로 봐요.";
  }

  function easySections(k) {
    const F = D.factors && D.factors[k], S = D.stock;
    if (!F || !S) { $(`#${k}-wd`).replaceChildren(el("p", { text: "예전에 저장된 결과라 이 부분이 없어요. 이 달의 PDF 두 개를 다시 올려 분석해 주세요." })); return; }
    const c = C(), col = FCOL(), isM = k === "mom";
    // ① 일한 날
    $(`#${k}-wd`).replaceChildren(...F.workdays.lines.map((l) => el("div", { class: "wd-line" },
      el("p", {}, el("b", { text: l.who === "수출" ? "수출 " : "공장 " }), tag(l.diff > 0 ? "warn" : l.diff < 0 ? "warn" : "ok", l.diff === 0 ? "차이 없음" : `${l.diff > 0 ? "+" : ""}${l.diff}일 → 약 ${pct(l.effect)} 효과`)),
      el("p", { text: l.text.replace(/^(수출|공장\(산업활동\)): /, "") }),
      el("ul", { class: "notes" }, ...l.detail.map((d) => el("li", { text: d }))))));

    // ② 네 조각
    const r = F.total, names = { wd: "일한 날", ton: "실어 보낸 무게(하루)", price: "톤당 값" };
    chart(`c-${k}-fparts`, { type: "bar", data: { labels: [...["wd", "ton", "price"].map((x) => names[x]), "= 수출 금액 변화"], datasets: [
      { label: "%p", data: [r.parts.wd, r.parts.ton, r.parts.price, r.raw], backgroundColor: [col.wd, col.ton, col.price, c.fg] }] },
      options: { indexAxis: "y", plugins: { legend: { display: false }, valueLabels: { on: true, fmt: (v) => pct(v, "%p") } },
        scales: { x: { grace: "18%", ticks: { callback: (v) => v + "%p" } } } } });
    $(`#${k}-fparts-hint`).textContent = `세 조각을 더하면 수출 금액 변화(${pct(r.raw)})가 돼요. ` +
      (r.main ? `가장 큰 조각: ${r.main.name}${r.main.share ? ` (${r.main.share}%)` : " (반대쪽 조각을 메우고도 남았어요)"}.` : "조각들이 서로 반대로 움직였어요.");
    const b = F.bok, fa = D.factors.factory;
    const cl = (v) => ({ t: pct(v), cls: cls(v) });
    table(`${k}-ftable`, [{ t: "요인", l: 1 }, { t: `${KW[k]} 대비` }, { t: "쉽게 말하면", l: 1 }], [
      { cells: ["① 일한 날", `${r.wd_from}일 → ${r.wd_to}일 (${pct(r.wd)})`, "일한 날만큼 저절로 늘어난 몫"] },
      { cells: ["② 값: 1톤당 수출액", `${n1(r.usd_per_ton_from)} → ${n1(r.usd_per_ton_to)}달러 (${pct(r.price_per_ton)})`, "값이 오름 + 비싼 물건(반도체)을 더 많이 판 효과"] },
      { cells: ["② 값: 단가지수(한국은행)", b.raw !== undefined ? `${lab(b.to)} ${pct(b.unit_price)}` : `아직 없음(${lab(b.missing_month)}분 미발표)`, "같은 물건의 값만 비교한 숫자"] },
      { cells: ["③ 양: 물량지수(한국은행)", b.raw !== undefined ? `${lab(b.to)} ${pct(b.volume_index)}` : "아직 없음", "몇 개(얼마어치) 팔았나"] },
      { cells: ["③ 양: 공장에서 만든 양", { t: `${lab(fa.month)} ${pct(fa["생산_" + k])}`, cls: cls(fa["생산_" + k]) }, "얼마나 만들었나"] },
      { cells: ["③ 양: 공장에서 수출로 내보낸 양", { t: `${lab(fa.month)} ${pct(fa["수출출하_" + k])}`, cls: cls(fa["수출출하_" + k]) }, "얼마나 팔렸나(내보냈나)"] },
      { cells: ["④ 무게(톤)", `${n1(r.ton_from)} → ${n1(r.ton_to)}만톤 (${pct(r.ton_total)}, 하루 ${pct(r.ton_daily)})`, "석유·철강처럼 무거운 물건이 좌우"] },
      { cells: [{ t: "= 수출 금액" }, cl(r.raw), `하루 평균으로는 ${pct(r.daily_value)}`] }]);
    cards(`${k}-fcards`, F.text.map((t) => ({ tag: t.tag, verdict: t.title, text: t.text })));

    // 값과 양을 한 그래프에
    const ch = D.factors.chart, L = ch.months.map(lab);
    const ln = (label, data, color, dash, axis) => ({ type: "line", label, data, borderColor: color, backgroundColor: color, tension: 0, borderDash: dash || [], yAxisID: axis || "y" });
    if (isM) {
      $(`#${k}-fpv-h`).textContent = "값(가격)과 양(물량)을 한 그래프에 (첫 달 = 100)";
      chart(`c-${k}-fpv`, { data: { labels: L, datasets: [
        ln("수출 금액", ch.금액, c.fg), ln("무게(톤)", ch.톤, c.blue), ln("양: 물량지수(한은)", ch.물량지수, c.blue, [5, 4]),
        ln("값: 1톤당 금액", ch.톤당가격, c.warn), ln("값: 단가지수(한은)", ch.단가지수, c.warn, [5, 4]),
        { type: "bar", label: "일한 날(오른쪽)", data: ch.조업일수, backgroundColor: c.line, yAxisID: "y1", order: 9 }] },
        options: { interaction: { mode: "index", intersect: false }, scales: { y: { title: { display: true, text: "첫 달 = 100" } },
          y1: { position: "right", min: 0, max: 30, grid: { drawOnChartArea: false }, title: { display: true, text: "일" } } } } });
      $(`#${k}-fpv-hint`).textContent = "검은 선(금액)이 파란 선(양)보다 위로 벌어지면 '비싸게 팔아서' 늘어난 수출, 같이 오르면 '많이 팔아서' 늘어난 수출이에요. 회색 막대는 그달 일한 날이에요.";
    } else {
      $(`#${k}-fpv-h`).textContent = "작년 같은 달보다 얼마나 변했나: 금액 · 무게 · 1톤당 값 (%)";
      chart(`c-${k}-fpv`, { data: { labels: L, datasets: [
        ln("수출 금액", ch.yoy_금액, c.fg), ln("무게(톤)", ch.yoy_톤, c.blue), ln("1톤당 값", ch.yoy_톤당가격, c.warn)] },
        options: { interaction: { mode: "index", intersect: false }, scales: { y: { ticks: { callback: (v) => v + "%" } } } } });
      $(`#${k}-fpv-hint`).textContent = "파란 선(무게)은 0% 근처인데 검은 선(금액)과 주황 선(값)이 높이 올라가 있으면, 같은 양을 훨씬 비싸게 팔았다는 뜻이에요.";
    }

    // 품목별
    const its = F.items.filter((i) => i.raw !== null);
    $(`#${k}-fitems-hint`).textContent = isM
      ? "지난달 비교는 보도자료에 품목별 값·양 숫자가 없어서, 반도체(D램 값)만 값과 양을 나눠요. 다른 품목은 '일한 날'과 '하루 평균'으로 나누고 공장 출하를 같이 봐요."
      : "숫자가 있는 품목(반도체·석유제품·석유화학·철강)은 값과 양을 계산해서 나누고, 나머지는 보도자료 문장('단가 상승' = 값↑, '물량 증가' = 양↑)을 화살표로 표시해요.";
    const ar = (d) => (d === 1 ? "↑" : d === -1 ? "↓" : d === 2 ? "↕" : "");
    const priceCell = (o) => o.price !== null ? { t: pct(o.price) + (o.price2 !== null && o.price2 !== undefined ? ` (낸드 ${pct(o.price2)})` : ""), cls: cls(o.price) }
      : o.clue && o.clue.price ? { t: ar(o.clue.price) + " 보도자료", cls: o.clue.price === 1 ? "up" : o.clue.price === -1 ? "down" : "" } : "—";
    const volCell = (o) => o.volume !== null ? cl(o.volume)
      : o.clue && o.clue.volume ? { t: ar(o.clue.volume) + " 보도자료", cls: o.clue.volume === 1 ? "up" : o.clue.volume === -1 ? "down" : "" } : "—";
    table(`${k}-fitems`, [{ t: "품목", l: 1 }, { t: "수출 금액" }, { t: "일한 날" }, { t: "하루 평균" }, { t: "값" }, { t: "양" }, { t: "무게(톤)" }, { t: "공장 생산" }, { t: "공장 출하" }, { t: "공장 재고" }, { t: "한 줄 요약", l: 1 }, { t: "쉽게 풀면", l: 1 }],
      its.map((o) => { const fi = o.factory || {};
        return { cells: [o.name, cl(o.raw), cl(o.wd), cl(o.daily), priceCell(o), volCell(o), o.ton === null || o.ton === undefined ? "—" : cl(o.ton),
          cl(fi.생산), cl(fi.출하), cl(fi.재고), { t: o.oneline, cls: "flow" }, o.easy + (o.clue && o.clue.evidence.length ? ` [보도자료: ${o.clue.evidence.map((e) => `"…${e.text}…"`).join(" ")}]` : "")] }; }));

    $(`#${k}-oneline`).replaceChildren(...its.map((o) => {
      const t = o.main ? o.main.key : o.clue && (o.clue.price || o.clue.volume) ? "clue" : "daily";
      const m = o.oneline.match(/^(.*?(?:좋았어요|나빴어요|제자리예요)\.)(.*)$/) || [null, o.oneline, ""];
      const tone = /좋았어요/.test(m[1]) ? "good" : /나빴어요/.test(m[1]) ? "bad" : "flat";
      return el("div", { class: "ol-row " + tone }, el("span", { class: "ol-v " + cls(o.raw), text: pct(o.raw) }),
        el("span", { class: "ol-t" }, el("b", { text: m[1] }), el("span", { class: "ol-sub", text: m[2] })));
    }));
    const sc = D.factors.semi_chart;
    if (sc) chart(`c-${k}-fsemi`, { type: "line", data: { labels: sc.months.map(lab), datasets: [
      ln("하루 평균 수출액", sc.하루수출액, c.fg), ln("값: D램(DDR5)", sc.DDR5, c.warn), ln("값: 낸드", sc.NAND, c.warn, [5, 4]), ln("추정한 양(D램 기준)", sc.추정물량, c.blue)] },
      options: { interaction: { mode: "index", intersect: false } } });

    // ③ 생산·출하·재고
    const cur = S.current, fl = cur["flow_" + k];
    const top = Object.entries(S.counts[k]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([x, v]) => `${x} ${v}개`).join(", ");
    cards(`${k}-scards`, [
      { tag: fl.tag, verdict: `광공업 전체 ${lab(cur.month)} · ${KW[k]} 대비`, title: fl.label, text: `만든 양 ${pct(cur["생산_" + k])} · 내보낸 양 ${pct(cur["출하_" + k])} · 창고 ${pct(cur["재고_" + k])}. ${fl.text}` },
      { tag: "info", verdict: "업종별로 세어 보면", title: top, text: "아래 업종 표에서 업종마다 어떤 흐름인지 볼 수 있어요." },
      { tag: "info", verdict: "재고율", title: `${n1(cur.재고율)}`, text: "재고율 = 창고에 남은 양 ÷ 내보낸 양. 오르면 파는 속도보다 쌓이는 속도가 빠르다는 뜻이에요." }]);
    const sr = S.series.filter((x) => x["생산_" + k] !== null);
    if (isM) {
      $(`#${k}-slevel-h`).textContent = "광공업 생산·출하·재고 수준 (계절조정 지수)";
      chart(`c-${k}-slevel`, { type: "line", data: { labels: sr.map((x) => lab(x.month)), datasets: [
        ln("만든 양(생산)", sr.map((x) => x.생산), c.blue), ln("내보낸 양(출하)", sr.map((x) => x.출하), c.up), ln("창고(재고)", sr.map((x) => x.재고), c.down),
        ln("재고율(오른쪽)", sr.map((x) => x.재고율), c.gray, [5, 4], "y1")] },
        options: { interaction: { mode: "index", intersect: false }, scales: { y: { position: "left" }, y1: { position: "right", grid: { drawOnChartArea: false } } } } });
      $(`#${k}-slevel-hint`).textContent = "파란 선(생산)이 초록 선(출하)보다 위로 멀어지고 빨간 선(재고)이 오르면, 만든 게 안 팔리고 쌓이는 중이에요.";
    } else {
      $(`#${k}-slevel-h`).textContent = "작년 같은 달보다 생산·출하·재고 (%)";
      chart(`c-${k}-slevel`, { type: "bar", data: { labels: sr.map((x) => lab(x.month)), datasets: [
        { label: "만든 양(생산)", data: sr.map((x) => x.생산_yoy), backgroundColor: c.blue },
        { label: "내보낸 양(출하)", data: sr.map((x) => x.출하_yoy), backgroundColor: c.up },
        { label: "창고(재고)", data: sr.map((x) => x.재고_yoy), backgroundColor: c.down }] },
        options: { interaction: { mode: "index", intersect: false }, plugins: { tooltip: { callbacks: { footer: (x) => sr[x[0].dataIndex].flow_yoy.label } } }, scales: { y: { ticks: { callback: (v) => v + "%" } } } } });
      $(`#${k}-slevel-hint`).textContent = "작년에 명절이 있던 달(예: 작년 10월 추석)은 올해 숫자가 크게 좋아 보이는 기저효과가 있어요.";
    }
    const sm = S.semi || [];
    chart(`c-${k}-ssemi`, { type: "bar", data: { labels: sm.map((x) => lab(x.month)), datasets: [
      { label: "만든 양(생산)", data: sm.map((x) => x["생산_" + k]), backgroundColor: c.blue },
      { label: "창고(재고)", data: sm.map((x) => x["재고_" + k]), backgroundColor: c.down }] },
      options: { plugins: { valueLabels: { on: true, fmt: (v) => pct(v) } }, scales: { y: { ticks: { callback: (v) => v + "%" } } } } });
    itemDetails(k);
    indStory(k);
    table(`${k}-smonths`, [{ t: "달", l: 1 }, { t: "만든 양" }, { t: "내보낸 양" }, { t: "창고" }, { t: "재고율" }, { t: "흐름", l: 1 }, { t: "풀이", l: 1 }],
      [...S.series].reverse().filter((x) => x["생산_" + k] !== null).map((x) => { const f2 = x["flow_" + k];
        return { cells: [lab(x.month), cl(x["생산_" + k]), cl(x["출하_" + k]), cl(x["재고_" + k]), n1(x.재고율), { t: f2.label, cls: "flow " + f2.tag }, f2.text] }; }));
    const rows = S.industries.filter((x) => x["생산_" + k] !== null && x["생산_" + k] !== undefined).sort((a, b2) => (b2.weight || 0) - (a.weight || 0));
    const big = rows.filter((x) => !["광업", "제조업"].includes(x.name)).slice(0, 12);
    chart(`c-${k}-sind`, { type: "bar", data: { labels: big.map((x) => x.name), datasets: [
      { label: "만든 양(생산)", data: big.map((x) => x["생산_" + k]), backgroundColor: c.blue },
      { label: "내보낸 양(출하)", data: big.map((x) => x["출하_" + k]), backgroundColor: c.up },
      { label: "창고(재고)", data: big.map((x) => x["재고_" + k]), backgroundColor: c.down }] },
      options: { indexAxis: "y", interaction: { mode: "index", intersect: false },
        plugins: { tooltip: { callbacks: { footer: (x) => big[x[0].dataIndex]["flow_" + k].label } } }, scales: { x: { ticks: { callback: (v) => v + "%" } } } } });
    table(`${k}-sind`, [{ t: "업종", l: 1 }, { t: "만든 양" }, { t: "내보낸 양" }, { t: "창고" }, { t: "흐름", l: 1 }, { t: "풀이", l: 1 }],
      S.industries.filter((x) => x["생산_" + k] !== null && x["생산_" + k] !== undefined).map((x) => { const f2 = x["flow_" + k];
        const nm = (x.level === 2 ? "　　└ " : x.level === 1 ? "　└ " : "") + x.name;
        return { _attrs: { class: "lv" + (x.level ?? 1) }, cells: [nm, cl(x["생산_" + k]), cl(x["출하_" + k]), cl(x["재고_" + k]), { t: f2.label, cls: "flow " + f2.tag },
          f2.text + (k === "mom" && x.notes && x.notes.length ? ` [세부: ${x.notes.join("; ")}]` : "")] }; }));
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
    const sa = D.auto_ship.ship_analysis;
    cards("ship-cards", (sa ? sa.texts : D.auto_ship.ship_texts).map((t) => ({ tag: t.tag, verdict: t.title, text: t.text })));
    if (sa) chart("c-ship-wd", { data: { labels: ms.map(lab), datasets: [
      { type: "bar", label: "선박 수출(억 달러)", data: sa.amount, backgroundColor: c.blue, yAxisID: "y" },
      { type: "line", label: "수출일수(일, 오른쪽)", data: sa.workdays, borderColor: c.warn, backgroundColor: c.warn, tension: 0, yAxisID: "y1" }] },
      options: { interaction: { mode: "index", intersect: false }, plugins: { valueLabels: { on: true, fmt: (v) => v.toFixed(0) } },
        scales: { y1: { position: "right", min: 15, max: 25, grid: { drawOnChartArea: false } } } } });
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
