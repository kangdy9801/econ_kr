// 보도자료 텍스트(쪽별 줄 텍스트) -> 숫자 데이터
// 수출입 동향(산업통상부)과 산업활동동향(국가데이터처) 두 종류를 읽는다.

export const squash = (s) => s.replace(/\s+/g, "");

export function num(s) {
  if (s === null || s === undefined) return null;
  s = String(s).trim().replace(/^\(|\)$/g, "").replace(/[,%+]/g, "").trim();
  if (s === "" || s === "-" || s === "–") return null;
  const neg = s.startsWith("△") || s.startsWith("▽");
  s = s.replace(/^[△▽]+/, "");
  const v = Number(s);
  if (!Number.isFinite(v)) return null;
  return neg ? -v : v;
}

export function detectKind(pages) {
  const first = squash(pages.slice(0, 2).join(""));
  if (first.includes("산업활동동향")) return "industry";
  if (first.includes("수출입동향")) return "trade";
  return null;
}

export function monthsBack(year, month, n) {
  const out = [];
  let y = year, m = month;
  for (let i = 0; i < n; i++) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m -= 1;
    if (m === 0) { y -= 1; m = 12; }
  }
  return out.reverse();
}

// ---------------- 수출입 동향 ----------------
const NUM = String.raw`△?-?\d[\d,]*(?:\.\d+)?`;
const PAREN_RE = /\(\s*[+△-]?\s*\d[\d,]*(?:\.\d+)?\s*\)/g;
const ITEMS_20 = ["반도체", "자동차", "일반기계", "석유제품", "석유화학", "선박", "철강", "자동차부품",
  "무선통신기기", "디스플레이", "전기기기", "바이오헬스", "비철금속", "컴퓨터", "농수산식품",
  "화장품", "섬유", "생활용품", "가전", "이차전지"];
const ALIASES = { 무선통신: "무선통신기기", 철강제품: "철강", 차부품: "자동차부품", 컴퓨터SSD: "컴퓨터", "EU(27)": "EU" };
const alias = (n) => ALIASES[n] || n;

const esc = (c) => c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const tokens = (s) => (s.match(new RegExp(NUM + String.raw`|(?<!\S)-(?!\S)`, "g")) || []).map(num);

function findRow(lines, start, label, n, maxAhead = 40) {
  if (start === null) return null;
  const lab = new RegExp("^\\s*" + [...label].map(esc).join("\\s*") + "(\\s|$)");
  for (let i = start; i < Math.min(lines.length, start + maxAhead); i++) {
    if (lab.test(lines[i])) {
      let vals = tokens(lines[i].replace(lab, " "));
      if (vals.length < n) {
        let j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        vals = (lines[j].match(new RegExp(NUM, "g")) || []).map(num);
      }
      return vals.slice(-n);
    }
  }
  return null;
}

function sectionStart(lines, pattern, from = 0) {
  const rx = new RegExp(pattern);
  for (let i = from; i < lines.length; i++) if (rx.test(squash(lines[i]))) return i;
  return null;
}

function trendBlocks(lines, start, end, ncols) {
  const blocks = [];
  const amtRx = /(\d{1,3}(?:,\d{3})+|\d+)(?![\d.])/g;
  const amounts = (l) => (l.replace(PAREN_RE, " ").match(amtRx) || []);
  let i = start;
  while (i < end) {
    const l = lines[i];
    const am = l.includes("(") ? [] : amounts(l);
    if (am.length >= ncols && !/\d\.\d/.test(l)) {
      const nameParts = [l.replace(/[\d,()△.\s%-]+/g, "")];
      const vals = am.slice(-ncols).map(num);
      let yoy = null, share = null, j = i + 1;
      while (j < end) {
        const lj = lines[j];
        if (!lj.trim()) { j++; continue; }
        const pars = lj.match(PAREN_RE) || [];
        if (yoy === null && pars.length >= ncols) {
          yoy = pars.slice(-ncols).map(num);
          nameParts.push(lj.replace(PAREN_RE, ""));
          j++; continue;
        }
        const decs = lj.match(/\d+\.\d+/g) || [];
        if (yoy !== null && decs.length >= ncols && !lj.includes("(")) {
          share = decs.slice(-ncols).map(Number);
          nameParts.push(lj.replace(/[\d.]+/g, ""));
          j++; break;
        }
        if (yoy !== null && amounts(lj).length >= ncols) break;
        if (/^\s*[가-힣A-Za-z][가-힣A-Za-z()0-9·]*\s*$/.test(lj)) { nameParts.push(lj); j++; continue; }
        if (yoy === null) { j++; continue; }
        break;
      }
      let name = squash(nameParts.join("")).replace(/[^가-힣A-Za-z()0-9·]/g, "");
      name = alias(name);
      if (yoy) blocks.push({ name, amount: vals, yoy, share });
      i = j; continue;
    }
    i++;
  }
  return blocks;
}

function paragraphs(lines, start, end) {
  const out = {};
  let cur = null;
  for (const l of lines.slice(start, end)) {
    const s = l.trim();
    const m = s.match(/^□\s*\(([^:：]+?)\s*[:：]\s*([△+-]?[\d.]+)%\)\s*(.*)$/);
    if (m) {
      const name = alias(squash(m[1]));
      cur = { name, rate: num(m[2]), headline: m[3], notes: [] };
      out[name] = cur; continue;
    }
    if (!cur || !s || /^-\s*\d+\s*-$/.test(s)) continue;
    if (s.startsWith("*")) cur.notes.push(s.replace(/^[*\s]+/, ""));
    else if (cur.notes.length) cur.notes[cur.notes.length - 1] += " " + s;
    else cur.headline += " " + s;
  }
  for (const v of Object.values(out)) {
    v.headline = v.headline.replace(/\s+/g, " ").trim();
    v.notes = v.notes.map((n) => n.replace(/\s+/g, " "));
  }
  return out;
}

const rx = (pattern, flat) => {
  const m = flat.match(pattern);
  return m ? m.slice(1).map(num) : null;
};

export function extractTrade(pages) {
  const t = pages.join("\n");
  const lines = t.split("\n");
  const flat = squash(t);
  const m = flat.match(/(\d{4})년(\d{1,2})월수출입동향/);
  if (!m) throw new Error("수출입 동향 보도자료의 연·월을 찾지 못했습니다.");
  const year = +m[1], month = +m[2];
  const months = monthsBack(year, month, 13);
  const out = { source: "산업통상부 수출입 동향", year, month, months, warnings: [] };

  for (const [key, sec, lab] of [["export", "①월별수출실적", "수출액"], ["import", "①월별수입실적", "수입액"]]) {
    const s = sectionStart(lines, sec);
    out[key] = { amount: findRow(lines, s, lab, 13), yoy: findRow(lines, s, "증감률", 13), daily: findRow(lines, s, "일평균", 13) };
  }
  let s = sectionStart(lines, "③수출물량추이");
  Object.assign(out.export, {
    volume: findRow(lines, s, "물량", 13), volume_yoy: findRow(lines, s, "증감률", 13),
    value_index: findRow(lines, s, "금액지수", 13), volume_index: findRow(lines, s, "물량지수", 13),
  });
  s = sectionStart(lines, "③수입물량추이");
  if (s !== null) Object.assign(out.import, { volume: findRow(lines, s, "물량", 13), volume_yoy: findRow(lines, s, "증감률", 13) });
  s = sectionStart(lines, "④원화표시수출동향");
  out.fx = s !== null ? findRow(lines, s, "환율", 13) : null;
  for (const k of ["amount", "yoy", "daily"]) if (!out.export[k] || out.export[k].length < 13) out.warnings.push(`월별 수출실적(${k})을 읽지 못했습니다.`);

  // 20대 품목 추이
  s = sectionStart(lines, "②20대품목별수출추이");
  let e = sectionStart(lines, "③유망품목별수출추이", s ?? 0);
  const items = [];
  for (const b of trendBlocks(lines, s ?? 0, e ?? lines.length, 14)) {
    if (!ITEMS_20.includes(b.name)) { const idx = items.length; b.name = ITEMS_20[idx] || b.name; }
    items.push({ name: b.name, prev_year_total: b.amount[0], amount: b.amount.slice(1), yoy: b.yoy.slice(1), share: b.share ? b.share.slice(1) : null });
  }
  out.items = items;
  if (items.length < 20) out.warnings.push(`20대 품목 표에서 ${items.length}개만 읽었습니다.`);

  // 지역
  s = sectionStart(lines, "②주요지역별수출추이");
  e = sectionStart(lines, "II\\.수입동향", s ?? 0);
  out.regions = s === null ? [] : trendBlocks(lines, s, e ?? lines.length, 14).map((b) => ({ name: b.name, amount: b.amount.slice(1), yoy: b.yoy.slice(1) }));

  // 참고표 '전체'(백만 달러)
  s = sectionStart(lines, "20대주요수출품목규모및증감률");
  out.export.precise_total_musd = {};
  if (s !== null) {
    for (const l of lines.slice(s, s + 80)) {
      if (squash(l).startsWith("전체")) {
        const nums = (l.replace(PAREN_RE, " ").match(/\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?/g) || []).map(num).slice(-4);
        const m4 = [months[0], months[10], months[11], months[12]];
        if (nums.length === 4) m4.forEach((mm, i) => (out.export.precise_total_musd[mm] = nums[i]));
        break;
      }
    }
  }

  // 반도체 가격
  const semi = {};
  const im = flat.indexOf("메모리고정가격추이");
  if (im >= 0) {
    const chains = flat.slice(im, im + 400).match(/\d+\.\d+(?:→\d+\.\d+){2,}/g) || [];
    if (chains.length >= 2) {
      semi.ddr5 = chains[0].split("→").map(Number);
      semi.nand = chains[1].split("→").map(Number);
      semi.price_months = months.slice(-semi.ddr5.length);
    }
  }
  // 최근 3개월 정밀값 + 전년비: '... 51.00(+161.6) / ... 28.17(+442.9)'
  const ip = flat.search(/주요메모리제품고정가격및증감률/);
  if (ip >= 0) {
    const seg = flat.slice(ip, ip + 400);
    const ch = [...seg.matchAll(/((?:\d+\.\d+→)+\d+\.\d+)\(([+△]?[\d.]+)\)/g)];
    if (ch.length >= 2) {
      const [d, n] = ch;
      const dv = d[1].split("→").map(Number), nv = n[1].split("→").map(Number);
      if (semi.ddr5 && dv.length <= semi.ddr5.length) semi.ddr5 = semi.ddr5.slice(0, -dv.length).concat(dv);
      if (semi.nand && nv.length <= semi.nand.length) semi.nand = semi.nand.slice(0, -nv.length).concat(nv);
      semi.ddr5_last = dv[dv.length - 1]; semi.ddr5_yoy = num(d[2]);
      semi.nand_last = nv[nv.length - 1]; semi.nand_yoy = num(n[2]);
    }
  }
  let r = rx(/메모리\/시스템반도체수출액:([\d.]+)→([\d.]+)\(([+△]?[\d.]+)%\)\/([\d.]+)→([\d.]+)\(([+△]?[\d.]+)%\)/, flat);
  if (r) { semi.memory = { prev: r[0], cur: r[1], yoy: r[2] }; semi.system = { prev: r[3], cur: r[4], yoy: r[5] }; }
  const dm = flat.match(/디램고정가격\(DDR48Gb,달러\):(.*?)(?=\*|□|$)/);
  if (dm) semi.ddr4_path = dm[1];
  if (!semi.ddr5) out.warnings.push("메모리 고정가격 추이를 찾지 못했습니다.");
  out.semi = semi;

  // 자동차
  const auto = {};
  r = rx(/내연\/하이브리드\/전기차수출액:([\d.]+)→([\d.]+)\(([+△]?[\d.]+)%\)\/([\d.]+)→([\d.]+)\(([+△]?[\d.]+)%\)\/([\d.]+)→([\d.]+)\(([+△]?[\d.]+)%\)/, flat);
  if (r) [["내연기관", 0], ["하이브리드", 3], ["전기", 6]].forEach(([k, i]) => (auto[k] = { prev: r[i], cur: r[i + 1], yoy: r[i + 2] }));
  r = rx(/중고차수출액:([\d.]+)→([\d.]+)\(([+△]?[\d.]+)%\)/, flat);
  if (r) auto["중고차"] = { prev: r[0], cur: r[1], yoy: r[2] };
  const car = items.find((i) => i.name === "자동차");
  if (auto["중고차"] && car) {
    const cur = +(car.amount[12] / 100 - auto["중고차"].cur).toFixed(1), prev = +(car.amount[0] / 100 - auto["중고차"].prev).toFixed(1);
    auto["신차"] = { prev, cur, yoy: +((cur / prev - 1) * 100).toFixed(1) };
    r = rx(/신차([\d.]+)\(([+△]?[\d.]+)\)/, flat);
    if (r) auto["신차"].yoy = r[1];
  }
  out.auto = auto;

  // 가격·물량
  const pv = {};
  for (const name of ["석유제품", "석유화학"]) {
    r = rx(new RegExp(name + String.raw`수출액([\d.]+)억불\(([+△]?[\d.]+)%\)/물량([\d,]+)만톤\(([+△]?[\d.]+)%\)/단가([\d,]+)\$/톤\(([+△]?[\d.]+)%\)`), flat);
    if (r) pv[name] = { amount: r[0], amount_yoy: r[1], volume: r[2], volume_yoy: r[3], unit_price: r[4], price_yoy: r[5] };
  }
  r = rx(/철강수출단가\(\$\/톤\):\([^)]*\)([\d,]+)→\([^)]*\)([\d,]+)\(([+△]?[\d.]+)%\)/, flat);
  if (r) pv["철강"] = { unit_price_prev: r[0], unit_price: r[1], price_yoy: r[2], price_basis: "1~25일" };
  r = rx(/유가([\d.]+)\(([+△]?[\d.]+)%\)/, flat);
  if (r) pv["두바이유"] = { price: r[0], price_yoy: r[1] };
  r = rx(/원유\(([\d.]+)억달러,([+△]?[\d.]+)%\)/, flat);
  if (r) pv["원유수입"] = { amount: r[0], amount_yoy: r[1] };
  const cr = flat.match(/원유수입\(억달러,십만톤\):(.*?)(?=ㅇ|\*|$)/);
  if (cr) {
    pv["원유수입추이"] = [...cr[1].matchAll(/(\d+)월([\d.]+)\((\d+)\)/g)].map((x) => ({ 월: +x[1], 금액: +x[2], 물량_십만톤: +x[3] }));
  }
  out.price_volume = pv;

  // 품목·지역 문단
  s = sectionStart(lines, "품목별상세수출동향");
  e = sectionStart(lines, "I\\.수출동향\\(잠정치\\)", s ?? 0);
  out.notes = s === null ? {} : paragraphs(lines, s, e ?? lines.length);
  return out;
}

// ---------------- 산업활동동향 ----------------
const ROW = /^\s*(?:(\d{4})\.\s*)?(\d{1,2})(p?)\s+(.*)$/;
const TOKEN = /-?\d[\d,]*\.\d+|-?\d[\d,]*|(?<!\S)-(?!\S)/g;

const SPECS = [
  ["allind_raw", "전산업생산지수", "원지수증감률", 0, ["전산업", "전산업_yoy", "농림어업", "농림어업_yoy", "광공업", "광공업_yoy", "건설업", "건설업_yoy", "서비스업", "서비스업_yoy", "공공행정", "공공행정_yoy"]],
  ["allind_sa", "전산업생산지수", "계절조정지수증감률", 0, ["전산업", "전산업_mom", "농림어업", "농림어업_mom", "광공업", "광공업_mom", "건설업", "건설업_mom", "서비스업", "서비스업_mom", "공공행정", "공공행정_mom"]],
  ["mining_raw", "광공업생산․출하․재고", "원지수증감률", 0, ["생산", "출하", "내수출하", "수출출하", "재고", "생산_yoy", "출하_yoy", "내수출하_yoy", "수출출하_yoy", "재고_yoy"]],
  ["mining_sa", "광공업생산․출하․재고", "계절조정지수증감률", 0, ["생산", "출하", "내수출하", "수출출하", "재고", "생산_mom", "출하_mom", "내수출하_mom", "수출출하_mom", "재고_mom", "재고율"]],
  ["mfg_raw", "제조업주요분류별생산지수", "원지수증감률", 0, ["제조업", "전자통신", "반도체", "자동차", "전자통신제외", "반도체제외", "제조업_yoy", "전자통신_yoy", "반도체_yoy", "자동차_yoy", "전자통신제외_yoy", "반도체제외_yoy"]],
  ["mfg_sa", "제조업주요분류별생산지수", "계절조정지수증감률", 0, ["제조업", "전자통신", "반도체", "자동차", "전자통신제외", "반도체제외", "제조업_mom", "전자통신_mom", "반도체_mom", "자동차_mom", "전자통신제외_mom", "반도체제외_mom"]],
  ["capacity", "제조업생산능력․가동률", "", 0, ["생산능력", "생산능력_mom", "생산능력_yoy", "가동률지수", "가동률지수_yoy", "가동률지수SA", "가동률지수SA_mom", "평균가동률"]],
  ["svc_raw1", "서비스업생산지수", "불변지수증감률", 0, ["서비스업_yoy", "도소매_yoy", "운수창고_yoy", "숙박음식_yoy", "정보통신_yoy", "금융보험_yoy", "부동산_yoy"]],
  ["svc_raw2", "서비스업생산지수", "불변지수증감률", 1, ["전문과학기술_yoy", "사업시설관리_yoy", "교육_yoy", "보건사회복지_yoy", "예술스포츠여가_yoy", "협회수리개인_yoy", "수도하수폐기물_yoy"]],
  ["svc_sa1", "서비스업생산지수", "계절조정지수증감률", 0, ["서비스업_mom", "도소매_mom", "운수창고_mom", "숙박음식_mom", "정보통신_mom", "금융보험_mom", "부동산_mom", "전문과학기술_mom"]],
  ["svc_sa2", "서비스업생산지수", "계절조정지수증감률", 1, ["사업시설관리_mom", "교육_mom", "보건사회복지_mom", "예술스포츠여가_mom", "협회수리개인_mom", "수도하수폐기물_mom", "기타_mom"]],
  ["retail_raw", "소매판매액지수", "①-1불변지수증감률", 0, ["소매판매", "내구재", "승용차", "준내구재", "비내구재", "소매판매_yoy", "내구재_yoy", "승용차_yoy", "준내구재_yoy", "비내구재_yoy"]],
  ["retail_type_raw", "소매판매액지수", "①-2불변지수증감률", 0, ["백화점", "대형마트", "면세점", "승용차연료", "전문소매점", "무점포", "백화점_yoy", "대형마트_yoy", "면세점_yoy", "승용차연료_yoy", "전문소매점_yoy", "무점포_yoy"]],
  ["retail_sa", "소매판매액지수", "②-1계절조정지수증감률", 0, ["소매판매", "내구재", "승용차", "준내구재", "비내구재", "소매판매_mom", "내구재_mom", "승용차_mom", "준내구재_mom", "비내구재_mom"]],
  ["retail_type_sa", "소매판매액지수", "②-2계절조정지수증감률", 0, ["백화점", "대형마트", "면세점", "승용차연료", "전문소매점", "무점포", "백화점_mom", "대형마트_mom", "면세점_mom", "승용차연료_mom", "전문소매점_mom", "무점포_mom"]],
  ["facility_raw", "설비투자지수", "①-2설비투자원계열증감률", 0, ["설비투자_yoy", "기계류_yoy", "운송장비_yoy", "선박항공기제외_yoy", "기계류내수출하_yoy", "기계수주_yoy", "기계수주공공_yoy", "기계수주민간_yoy", "기계수주제조업_yoy", "기계수주비제조업_yoy"]],
  ["facility_sa", "설비투자지수", "①-4설비투자계절조정증감률", 0, ["설비투자_mom", "기계류_mom", "운송장비_mom", "기계류내수출하_mom", "기계수주_mom", "기계수주공공_mom", "기계수주민간_mom", "기계수주제조업_mom", "기계수주비제조업_mom"]],
  ["constr_raw", "건설투자", "②-1건설투자불변", 0, ["건설기성", "건축", "토목", "건설기성_yoy", "건축_yoy", "토목_yoy"]],
  ["constr_sa", "건설투자", "②-2건설투자불변계절조정", 0, ["건설기성", "건축", "토목", "건설기성_mom", "건축_mom", "토목_mom"]],
  ["constr_nominal", "건설투자", "②-4건설투자경상증감률", 0, ["건설기성경상_yoy", "건축경상_yoy", "토목경상_yoy", "건설기성공공_yoy", "건설기성민간_yoy", "건설수주_yoy", "수주건축_yoy", "수주토목_yoy", "수주공공_yoy", "수주민간_yoy"]],
  ["cli", "경기종합지수,생산확산지수", "", 0, ["선행지수", "선행지수_mom", "선행순환", "선행순환_diff", "동행지수", "동행지수_mom", "동행순환", "동행순환_diff", "후행지수", "후행지수_mom", "생산확산광공업", "생산확산서비스업"]],
];
const INDUSTRY_COLS = ["생산가중치", "생산_mom", "생산_yoy", "출하가중치", "출하_mom", "출하_yoy", "재고가중치", "재고_mom", "재고_yoy"];

function monthRows(pageText) {
  const rows = {};
  let year = null;
  for (const l of pageText.split("\n")) {
    const m = l.match(ROW);
    if (!m) continue;
    if (m[1]) year = +m[1];
    const mo = +m[2];
    if (year === null || mo < 1 || mo > 12) continue;
    const vals = (m[4].match(TOKEN) || []).map(num);
    if (vals.length < 3) continue;
    rows[`${year}-${String(mo).padStart(2, "0")}`] = { vals, prelim: m[3] === "p" };
  }
  return rows;
}

const pageHead = (t) => squash(t.split("\n").slice(0, 6).join(" ")).replace(/·/g, "․").replace(/[,()]/g, "");

function industryTable(pageText) {
  const out = {};
  for (const l of pageText.split("\n")) {
    let name, rest;
    const m = l.match(/^\s*([A-Z]\.|\d{2,3}\.)\s*(\d?)\s*([가-힣·․\s]+?)\s+(-?[\d.]+|-)\s+(.*)$/);
    if (m) { name = squash(m[2] + m[3]).replace(/․/g, "·"); rest = m[4] + " " + m[5]; }
    else {
      const m2 = l.match(/^\s*(총\s*지\s*수)\s+(.*)$/);
      if (!m2) continue;
      name = "총지수"; rest = m2[2];
    }
    const vals = (rest.match(TOKEN) || []).map(num);
    if (vals.length >= 9) out[name] = Object.fromEntries(INDUSTRY_COLS.map((c, i) => [c, vals[i]]));
  }
  return out;
}

const LABELS = { 광공업생산지수: "동행", 서비스업생산지수: "동행", 건설기성액: "동행", 소매판매액지수: "동행", 내수출하지수: "동행", 수입액: "동행", 비농림어업취업자수: "동행",
  재고순환지표: "선행", 경제심리지수: "선행", 기계류내수출하지수: "선행", 건설수주액: "선행", 수출입물가비율: "선행", 코스피: "선행", 장단기금리차: "선행" };

function components(lines, months) {
  const out = [];
  const seen = new Set();
  for (const l of lines) {
    const s = l.trim();
    if (!s.startsWith("․") && !s.startsWith("·")) continue;
    const body = s.replace(/^[․·]\s*/, "");
    const sp = body.match(/^(\S+)\s+(.*)$/);
    if (!sp) continue;
    const [, name, rest] = sp;
    const clean = name.replace(/\(.*?\)|\*|\d\)|\s/g, "");
    const key = Object.keys(LABELS).find((k) => clean.startsWith(k));
    if (!key || seen.has(key)) continue;
    const vals = (rest.match(TOKEN) || []).map(num);
    if (vals.length < 7) continue;
    seen.add(key);
    const unit = name.includes("%p") ? "%p" : name.includes("(p)") ? "p" : "%";
    const v6 = vals.slice(-6);
    out.push({ 지수: LABELS[key], 구성지표: key, 단위: unit, 변동폭: vals[vals.length - 7], values: Object.fromEntries(months.slice(-6).map((m, i) => [m, v6[i]])) });
  }
  return out;
}

function semiInventorySeries(pages, months) {
  for (const t of pages) {
    if (!t.includes("제조업 재고") && !squash(t.slice(0, 400)).includes("제조업재고")) continue;
    const lines = t.split("\n");
    for (let i = 0; i < lines.length; i++) {
      if (!/-\s*반\s*도\s*체/.test(lines[i])) continue;
      // (1) 전월비 줄과 동월비 줄이 '- 반도체' 위아래에 따로 있는 경우
      const six = (l) => (l.match(/-?\d+\.\d+/g) || []).map(Number);
      const pick = (idx, word) => idx.map((k) => lines[k]).find((l) => l && new RegExp(word).test(l) && six(l).length >= 6);
      const momL = pick([i - 1, i, i + 1], "전월");
      const yoyL = pick([i + 1, i, i + 2], "동월");
      if (momL && yoyL) {
        const a = six(momL).slice(-6), b = six(yoyL).slice(-6), o = {};
        months.slice(-6).forEach((m, k) => (o[m] = { 재고_mom: a[k], 재고_yoy: b[k] }));
        return o;
      }
      // (2) 전월·동월 값이 번갈아 나오는 경우
      if (/전월/.test(lines[i])) {
        let seq = [];
        for (const l2 of lines.slice(i, i + 30)) {
          if (seq.length && /-\s*[가-힣]\s*[가-힣]/.test(l2) && !l2.includes("반")) break;
          seq = seq.concat((l2.match(/-?\d+\.\d+/g) || []).map(Number));
          if (seq.length >= 12) break;
        }
        if (seq.length >= 12) {
          const o = {};
          months.slice(-6).forEach((m, k) => (o[m] = { 재고_mom: seq[2 * k], 재고_yoy: seq[2 * k + 1] }));
          return o;
        }
      }
    }
  }
  return null;
}

// 본문 각주의 세부 품목(예: "* D램, 플래시메모리 등 메모리반도체 생산 감소")
function industryDetails(pages) {
  const out = [];
  pages.forEach((t, pi) => t.split("\n").forEach((l) => {
    const m = l.match(/^\s*\*{1,3}\s+(.{4,80}?(생산|출하|재고|판매|수입|공사실적)[^\n]{0,10}(증가|감소))\s*$/);
    if (m && !/등에서\s*(증가|감소)/.test(m[1])) out.push({ page: pi + 1, text: m[1].replace(/\s+/g, " ").trim() });
  }));
  return out;
}

export function extractIndustry(pages) {
  const flat = squash(pages.slice(0, 3).join(""));
  const m = flat.match(/(\d{4})년(\d{1,2})월산업활동동향/);
  if (!m) throw new Error("산업활동동향 보도자료의 연·월을 찾지 못했습니다.");
  const year = +m[1], month = +m[2];
  const months = monthsBack(year, month, 14);
  const tables = {};
  const seen = {};
  for (const t of pages) {
    const head = pageHead(t);
    const matched = SPECS.filter((sp) => head.includes(sp[1].replace(/[,()]/g, "")) && (!sp[2] || head.includes(sp[2])));
    if (!matched.length) continue;
    const rows = monthRows(t);
    if (!Object.keys(rows).length) continue;
    const sig = matched[0][1] + "|" + matched[0][2];
    const nth = seen[sig] || 0;
    seen[sig] = nth + 1;
    const spec = matched.find((sp) => sp[3] === nth);
    if (!spec || tables[spec[0]]) continue;
    const [key, , , , cols] = spec;
    tables[key] = {};
    for (const mk of Object.keys(rows).sort()) {
      if (mk < months[0]) continue;
      const o = { _prelim: rows[mk].prelim };
      cols.forEach((c, i) => (o[c] = rows[mk].vals[i] ?? null));
      tables[key][mk] = o;
    }
  }
  let industry = {};
  for (const t of pages) {
    const h = squash(t.slice(0, 600));
    if (h.includes("업종별생산·출하·재고") || h.includes("광공업업종별생산")) {
      industry = industryTable(t);
      if (Object.keys(industry).length) break;
    }
  }
  const bodyLines = [];
  for (const t of pages) if (t.includes("구성지표")) bodyLines.push(...t.split("\n"));
  const missing = SPECS.map((s) => s[0]).filter((k) => !tables[k]);
  return {
    source: "국가데이터처 산업활동동향", year, month, months, tables, industry,
    semi_inventory: semiInventorySeries(pages, months),
    cli_components: components(bodyLines, months),
    details: industryDetails(pages.slice(0, 12)),
    missing_tables: missing,
    warnings: missing.length ? [`산업활동 통계표 일부를 찾지 못했습니다: ${missing.join(", ")}`] : [],
  };
}
