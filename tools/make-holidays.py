"""공휴일 표(site/data/holidays_kr.json)를 다시 만든다. 2035년 이후가 필요할 때만 쓰면 된다.
사용: pip install holidays && python tools/make-holidays.py 2018 2040
"""
import json
import sys

import holidays

a, b = (int(x) for x in sys.argv[1:3]) if len(sys.argv) >= 3 else (2018, 2035)
h = holidays.KR(years=range(a, b + 1), language="ko")
out = {"_설명": "한국 공휴일(holidays 패키지로 생성). 임시공휴일은 holidays_extra.json 에 추가하세요.",
       "days": {d.isoformat(): n for d, n in sorted(h.items())}}
with open("site/data/holidays_kr.json", "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False)
print(len(out["days"]), "days")
