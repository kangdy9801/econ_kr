// pdf.js 로 PDF 각 쪽을 'pdftotext -layout' 비슷한 줄 텍스트로 바꾼다.
// 글자 조각을 y 좌표로 줄에 모으고, x 좌표로 열 위치를 맞춰 공백을 채운다.

export async function pdfToPages(pdfjsLib, data, opts = {}) {
  const doc = await pdfjsLib.getDocument({
    data,
    cMapUrl: opts.cMapUrl,
    cMapPacked: true,
    standardFontDataUrl: opts.standardFontDataUrl,
    useSystemFonts: false,
    isEvalSupported: false,
  }).promise;
  const pages = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    pages.push(layout(tc.items));
    page.cleanup();
    if (opts.onProgress) opts.onProgress(p, doc.numPages);
  }
  await doc.destroy();
  return pages;
}

function layout(items) {
  const parts = [];
  const widths = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const [a, b, c, d, x, y] = it.transform;
    const size = Math.hypot(c, d) || Math.hypot(a, b) || it.height || 10;
    const n = [...it.str].length;
    if (it.width > 0 && n > 0) widths.push(it.width / n);
    parts.push({ s: it.str, x, y, w: it.width, size });
  }
  if (!parts.length) return "";
  widths.sort((p, q) => p - q);
  // 한 칸 너비: 글자 폭 중앙값의 절반 정도(한글은 전각이라 영숫자 기준으로)
  const med = widths[Math.floor(widths.length / 2)] || 5;
  const cw = Math.max(2, med * 0.62);

  parts.sort((p, q) => q.y - p.y || p.x - q.x);
  const lines = [];
  for (const it of parts) {
    const last = lines[lines.length - 1];
    if (last && Math.abs(last.y - it.y) <= Math.max(2, Math.min(last.size, it.size) * 0.45)) {
      last.items.push(it);
      last.size = Math.max(last.size, it.size);
    } else {
      lines.push({ y: it.y, size: it.size, items: [it] });
    }
  }
  // 작은 글씨로 위에 붙은 라벨(위첨자)은 바로 아래 줄에 합친다(pdftotext 동작과 같게)
  for (let i = lines.length - 2; i >= 0; i--) {
    const a = lines[i], b = lines[i + 1];
    if (a.size < b.size * 0.8 && a.y - b.y > 0 && a.y - b.y < b.size * 0.75) {
      b.items.push(...a.items);
      lines.splice(i, 1);
    }
  }
  const minX = Math.min(...parts.map((p) => p.x));
  const out = [];
  let prevY = null;
  for (const ln of lines) {
    ln.items.sort((p, q) => p.x - q.x);
    let s = "";
    let end = null;
    for (const it of ln.items) {
      const col = Math.round((it.x - minX) / cw);
      if (end !== null) {
        const gap = it.x - end;
        const numJoin = gap > -ln.size * 0.05 && /[\d)%]$/.test(s) && /^[\d(△▽+-]/.test(it.s);
        if (gap > ln.size * 0.18 || numJoin) {
          const need = Math.max(1, col - [...s].length);
          s += " ".repeat(need);
        }
      } else {
        s += " ".repeat(Math.max(0, col));
      }
      s += it.s;
      end = it.x + it.w;
    }
    // 줄 간격이 크면 빈 줄 하나(문단 구분)
    if (prevY !== null && prevY - ln.y > ln.size * 2.2) out.push("");
    out.push(s.replace(/\s+$/, ""));
    prevY = ln.y;
  }
  return out.join("\n");
}
