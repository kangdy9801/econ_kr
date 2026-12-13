// input/ 폴더의 PDF 쌍을 브라우저와 같은 코드로 분석해 site/reports/ 에 공유 결과를 만든다.
// input/ 안에 달마다 PDF 2개(산업활동동향 + 수출입 동향)를 넣어 두면 된다. 여러 달을 함께 넣어도 된다.
// 사용: node tools/build-reports.mjs
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { pdfToPages } from "../site/js/pdflines.js";
import { detectKind, extractTrade, extractIndustry } from "../site/js/extract.js";
import { analyze, label } from "../site/js/analyze.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const IN = join(ROOT, "input"), OUT = join(ROOT, "site", "reports");
const opts = { cMapUrl: join(ROOT, "node_modules/pdfjs-dist/cmaps/") + "/", standardFontDataUrl: join(ROOT, "node_modules/pdfjs-dist/standard_fonts/") + "/" };
mkdirSync(OUT, { recursive: true });

const holidays = JSON.parse(readFileSync(join(ROOT, "site/data/holidays_kr.json"))).days;
const holidayExtra = JSON.parse(readFileSync(join(ROOT, "site/data/holidays_extra.json")));
const extraAll = existsSync(join(IN, "extra.json")) ? JSON.parse(readFileSync(join(IN, "extra.json"))) : {};

const trades = {}, inds = {};
for (const f of readdirSync(IN).filter((f) => /\.pdf$/i.test(f)).sort()) {
  const pages = await pdfToPages(pdfjsLib, new Uint8Array(readFileSync(join(IN, f))), opts);
  const kind = detectKind(pages);
  if (kind === "trade") { const t = extractTrade(pages); trades[t.year * 12 + t.month] = t; console.log(`${f} -> 수출입 ${t.year}.${t.month}`); }
  else if (kind === "industry") { const i = extractIndustry(pages); inds[i.year * 12 + i.month] = i; console.log(`${f} -> 산업활동 ${i.year}.${i.month}`); }
  else console.log(`${f} -> 알 수 없는 문서(건너뜀)`);
}

const index = existsSync(join(OUT, "index.json")) ? JSON.parse(readFileSync(join(OUT, "index.json"))) : { reports: [] };
const keep = Object.fromEntries(index.reports.map((r) => [r.id, r]));
let made = 0;
for (const [k, T] of Object.entries(trades)) {
  const I = inds[+k - 1];  // 수출입 N월과 산업활동 N-1월을 짝지음
  if (!I) { console.log(`수출입 ${T.year}.${T.month}월과 짝인 산업활동 ${T.month === 1 ? 12 : T.month - 1}월 PDF가 없어 건너뜀`); continue; }
  const id = `${T.year}-${String(T.month).padStart(2, "0")}`;
  const rep = analyze(T, I, holidays, holidayExtra, extraAll[id] || {});
  writeFileSync(join(OUT, `${id}.json`), JSON.stringify(rep));
  keep[id] = { id, file: `${id}.json`, title: rep.title, industry_month: rep.industry_month };
  for (const w of rep.warnings) console.log(`  확인 필요(${id}): ${w}`);
  console.log(`완료: ${label(id)} 수출입 · ${label(rep.industry_month)} 산업활동 -> site/reports/${id}.json`);
  made++;
}
writeFileSync(join(OUT, "index.json"), JSON.stringify({ reports: Object.values(keep).sort((a, b) => a.id.localeCompare(b.id)) }, null, 1));
console.log(`공유 결과 ${made}개 만듦, 전체 ${Object.keys(keep).length}개`);
