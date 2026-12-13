// 올리기 → PDF 읽기 → 추출 → 분석 → 저장 → 그리기
import { pdfToPages } from "./pdflines.js";
import { detectKind, extractTrade, extractIndustry } from "./extract.js";
import { analyze, label } from "./analyze.js";

// pdf.js 위치. 기본은 site/vendor 의 파일, index.html 에서 window.KC_LIB 로 바꿀 수 있다(예: CDN).
const LIB = Object.assign({
  pdf: new URL("../vendor/pdfjs/pdf.min.mjs", import.meta.url).href,
  worker: new URL("../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href,
  cmaps: null, // 한글 보도자료는 글자 대응표(cmaps) 없이 읽힘. 필요하면 vendor/pdfjs/cmaps/ 를 넣고 주소를 적는다
  workerFromBlob: false,
}, window.KC_LIB || {});
let pdfjsLib = null;
async function loadPdfjs() {
  if (pdfjsLib) return pdfjsLib;
  pdfjsLib = await import(LIB.pdf);
  if (LIB.workerFromBlob) {
    // 다른 주소의 워커는 직접 띄울 수 없어, 그 파일을 불러오는 작은 모듈 워커를 만든다
    const src = URL.createObjectURL(new Blob([`import ${JSON.stringify(LIB.worker)};`], { type: "text/javascript" }));
    pdfjsLib.GlobalWorkerOptions.workerPort = new Worker(src, { type: "module" });
  } else {
    pdfjsLib.GlobalWorkerOptions.workerSrc = LIB.worker;
  }
  return pdfjsLib;
}
const STORE = "kc-reports-v1";
const $ = (s) => document.querySelector(s);

// ---------- 저장소: 저장소에 올린 공유 결과(reports/) + 이 브라우저의 결과(localStorage) ----------
let shared = {};   // id -> {title, file}
let local = {};    // id -> report
const cache = {};  // id -> report (shared 불러온 것)

function loadLocal() {
  try { local = JSON.parse(localStorage.getItem(STORE) || "{}") || {}; } catch { local = {}; }
}
function saveLocal() {
  try { localStorage.setItem(STORE, JSON.stringify(local)); return true; }
  catch (e) { log("이 브라우저 저장 공간이 부족해 결과를 저장하지 못했습니다. 오래된 달을 지우거나 결과 파일을 내려받아 두세요.", "bad"); return false; }
}
async function loadShared() {
  try {
    const r = await fetch("reports/index.json", { cache: "no-cache" });
    if (r.ok) for (const it of (await r.json()).reports || []) shared[it.id] = it;
  } catch { /* 공유 목록 없음 */ }
}

function refreshPicker(selectId) {
  const pick = $("#month-pick");
  const ids = [...new Set([...Object.keys(shared), ...Object.keys(local)])].sort().reverse();
  pick.replaceChildren(...ids.map((id) => {
    const rep = local[id] || shared[id];
    const o = document.createElement("option");
    o.value = id;
    o.textContent = `${label(id)} 수출입 · ${rep.industry_month ? label(rep.industry_month) : ""} 산업활동` + (local[id] ? " (내 브라우저)" : "");
    return o;
  }));
  pick.disabled = !ids.length;
  if (selectId) pick.value = selectId;
  $("#empty").hidden = !!ids.length;
  return ids;
}

async function getReport(id) {
  if (local[id]) return local[id];
  if (cache[id]) return cache[id];
  const r = await fetch("reports/" + shared[id].file, { cache: "no-cache" });
  cache[id] = await r.json();
  return cache[id];
}

async function showReport(id) {
  if (!id) return;
  const rep = await getReport(id);
  window.KC.render(rep);
  try {
    const u = new URL(location.href);
    u.searchParams.set("m", id);
    history.replaceState(null, "", u.pathname + u.search + location.hash);
  } catch { /* 주소를 바꿀 수 없는 환경(미리보기 등) */ }
}

// ---------- 올리기 화면 ----------
let files = [];
const SENT = [["기업심리지수(CBSI)", "한국은행 기업경기조사"], ["경제심리지수(ESI)", "한국은행 기업경기조사"], ["소비자심리지수(CCSI)", "한국은행 소비자동향조사"]];

function buildExtraForm() {
  const g = $("#extra-grid");
  g.replaceChildren();
  for (const [name] of SENT) {
    const row = document.createElement("div");
    row.className = "extra-row";
    row.innerHTML = `<span></span><label>지난달 <input type="number" step="0.1" inputmode="decimal"></label><label>이번 달 <input type="number" step="0.1" inputmode="decimal"></label>`;
    row.querySelector("span").textContent = name;
    g.append(row);
  }
  const note = document.createElement("label");
  note.className = "extra-note";
  note.innerHTML = `한 줄 메모(선택) <input type="text" maxlength="200" placeholder="예: 수출기업 체감은 꺾이고 내수기업은 개선">`;
  g.append(note);
}

function readExtra(monthId) {
  const rows = [...document.querySelectorAll(".extra-row")];
  const sentiment = [];
  rows.forEach((row, i) => {
    const [a, b] = [...row.querySelectorAll("input")].map((x) => x.value.trim());
    if (a !== "" && b !== "") sentiment.push({ 지표: SENT[i][0], 이전: +a, 현재: +b, 기준월: monthId, 출처: SENT[i][1] + " (직접 입력)" });
  });
  const note = document.querySelector(".extra-note input").value.trim();
  return sentiment.length || note ? { sentiment, sentiment_note: note } : {};
}

function log(text, tag = "") {
  const li = document.createElement("li");
  li.textContent = text;
  if (tag) li.className = tag;
  $("#log").append(li);
}

function setFiles(list) {
  files = [...list].filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
  $("#drop-files").textContent = files.length ? files.map((f) => `· ${f.name}`).join("  ") : "";
  $("#run").disabled = files.length !== 2;
  $("#log").replaceChildren();
  if (files.length && files.length !== 2) log(`PDF ${files.length}개를 골랐습니다. 산업활동동향 1개와 수출입 동향 1개, 모두 2개가 필요합니다.`, "warn");
}

let holidays = null, holidayExtra = {};
async function loadHolidays() {
  if (holidays) return;
  holidays = (await (await fetch("data/holidays_kr.json")).json()).days;
  try { holidayExtra = await (await fetch("data/holidays_extra.json", { cache: "no-cache" })).json(); } catch { holidayExtra = {}; }
}

async function run() {
  $("#run").disabled = true;
  $("#log").replaceChildren();
  const bar = $("#progress-bar");
  $("#progress").hidden = false;
  try {
    await loadHolidays();
    const pdfjs = await loadPdfjs();
    const parsed = {};
    let done = 0;
    for (const file of files) {
      log(`${file.name} 읽는 중…`);
      const data = new Uint8Array(await file.arrayBuffer());
      const pages = await pdfToPages(pdfjs, data, {
        cMapUrl: LIB.cmaps || undefined,
        onProgress: (p, n) => { bar.style.width = `${Math.round(((done + p / n) / files.length) * 90)}%`; },
      });
      done++;
      const kind = detectKind(pages);
      if (!kind) throw new Error(`${file.name}: 산업활동동향이나 수출입 동향 보도자료가 아닌 것 같습니다(첫 쪽 제목을 찾지 못함).`);
      if (parsed[kind]) throw new Error(`같은 종류 보도자료가 두 개입니다(${kind === "trade" ? "수출입 동향" : "산업활동동향"}).`);
      parsed[kind] = kind === "trade" ? extractTrade(pages) : extractIndustry(pages);
      const p = parsed[kind];
      log(`${file.name} → ${kind === "trade" ? "수출입 동향" : "산업활동동향"} ${p.year}년 ${p.month}월`, "ok");
    }
    if (!parsed.trade || !parsed.industry) throw new Error("산업활동동향과 수출입 동향이 하나씩 있어야 합니다.");
    const T = parsed.trade;
    const id = `${T.year}-${String(T.month).padStart(2, "0")}`;
    const report = analyze(parsed.trade, parsed.industry, holidays, holidayExtra, readExtra(id));
    bar.style.width = "100%";
    for (const w of report.warnings) log("확인 필요: " + w, "warn");
    local[report.id] = report;
    if (saveLocal()) log(`분석 완료. '${label(report.id)} 수출입 · ${label(report.industry_month)} 산업활동'으로 이 브라우저에 저장했습니다.`, "ok");
    refreshPicker(report.id);
    await showReport(report.id);
    setTimeout(() => { $("#upload").hidden = true; }, report.warnings.length ? 4000 : 1200);
  } catch (e) {
    console.error(e);
    log("분석하지 못했습니다: " + (e.message || e), "bad");
  } finally {
    $("#run").disabled = files.length !== 2;
    setTimeout(() => { $("#progress").hidden = true; bar.style.width = "0"; }, 800);
  }
}

function download(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------- 연결 ----------
function wire() {
  const drop = $("#drop");
  $("#open-upload").onclick = () => { $("#upload").hidden = false; $("#upload").scrollIntoView({ behavior: "smooth" }); };
  $("#close-upload").onclick = () => { $("#upload").hidden = true; };
  $("#file").onchange = (e) => setFiles(e.target.files);
  ["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => setFiles(e.dataTransfer.files));
  $("#run").onclick = run;
  $("#month-pick").onchange = (e) => showReport(e.target.value);
  $("#export").onclick = async () => {
    const id = $("#month-pick").value;
    if (!id) return;
    download(`report-${id}.json`, JSON.stringify(await getReport(id)));
  };
  $("#import").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const rep = JSON.parse(await f.text());
      if (!rep.id || !rep.trade || !rep.industry) throw new Error("이 사이트에서 내려받은 결과 파일이 아닙니다.");
      local[rep.id] = rep;
      saveLocal();
      refreshPicker(rep.id);
      await showReport(rep.id);
      log(`${f.name} 를 불러왔습니다.`, "ok");
    } catch (err) { log("불러오지 못했습니다: " + err.message, "bad"); }
    e.target.value = "";
  };
  $("#delete").onclick = async () => {
    const id = $("#month-pick").value;
    if (!id || !local[id]) { log("이 달은 저장소에 올린 공유 결과라 여기서 지울 수 없습니다.", "warn"); return; }
    delete local[id];
    saveLocal();
    log(`${label(id)} 결과를 이 브라우저에서 지웠습니다.`, "ok");
    const ids = refreshPicker();
    if (ids.length) await showReport(ids[0]);
    else location.reload();
  };
}

async function start() {
  buildExtraForm();
  wire();
  loadLocal();
  await loadShared();
  const ids = refreshPicker();
  let want = null;
  try { want = new URLSearchParams(location.search).get("m"); } catch { /* 없음 */ }
  const first = ids.includes(want) ? want : ids[0];
  if (first) { $("#month-pick").value = first; await showReport(first); }
  else { $("#upload").hidden = false; document.querySelectorAll(".panel").forEach((p) => (p.hidden = true)); }
}

start();
