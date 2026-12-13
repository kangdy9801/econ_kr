// 새 달 PDF로 추출이 제대로 되는지 빠르게 확인: node tools/check.mjs 파일1.pdf 파일2.pdf
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { readFileSync } from "fs";
import { pdfToPages } from "../site/js/pdflines.js";
import { detectKind, extractTrade, extractIndustry } from "../site/js/extract.js";
const opts = { cMapUrl: new URL("../node_modules/pdfjs-dist/cmaps/", import.meta.url).pathname };
for (const f of process.argv.slice(2)) {
  const pages = await pdfToPages(pdfjsLib, new Uint8Array(readFileSync(f)), opts);
  const kind = detectKind(pages);
  if (kind === "trade") {
    const t = extractTrade(pages);
    console.log(`${f}: 수출입 ${t.year}.${t.month} / 총수출 ${t.export.amount?.at(-1)} / 품목 ${t.items.length}개 / 지역 ${t.regions.length}개 / 설명 ${Object.keys(t.notes).length}개`);
    console.log("  반도체 가격", t.semi.ddr5, t.semi.nand, "자동차", Object.keys(t.auto).join(","));
    t.warnings.forEach((w) => console.log("  경고:", w));
  } else if (kind === "industry") {
    const i = extractIndustry(pages);
    console.log(`${f}: 산업활동 ${i.year}.${i.month} / 통계표 ${Object.keys(i.tables).length}개 / 업종 ${Object.keys(i.industry).length}개 / 구성지표 ${i.cli_components.length}개 / 반도체재고 ${i.semi_inventory ? "있음" : "없음"}`);
    i.warnings.forEach((w) => console.log("  경고:", w));
  } else console.log(`${f}: 알 수 없는 문서`);
}
