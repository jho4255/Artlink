# measure-fonts.mjs 가 잰 값 → lib/portfolioMetrics.ts 의 TABLES
import json, os
d=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'out/metrics.json')))
faces=['pretendard','myeongjo','notoSerif','gowun','plex','nanumGothic']
ext='“”‘’·…—–×「」『』《》〈〉【】（）、。，：；！？～№℃°±→←↑↓★☆●○■□◆◇▲△▼▽※©®™'
def arr(v): return ','.join(('%.3f'%x).rstrip('0').rstrip('.').replace('0.','.',1) if x<1 else ('%.3f'%x).rstrip('0').rstrip('.') for x in v)
out=[]
for f in faces:
    a=d[f+'-400']; b=d[f+'-700']
    hg=a['hangul']['mean'] if f=='gowun' else a['hangul']['max']
    # 고운바탕은 글자마다 폭이 다르다(.85~.96) — 평균보다 조금 넉넉히
    if f=='gowun': hg=0.915
    same = a['ascii']==b['ascii']
    out.append(f"  {f}: {{")
    out.append(f"    hangul: {hg},")
    out.append(f"    ascii: [{arr(a['ascii'])}],")
    if same: out.append("    bold: null,")
    else: out.append(f"    bold: [{arr(b['ascii'])}],")
    ex={c:max(a['extra'][c],b['extra'][c]) for c in ext if c in a['extra']}
    # 묶어서: 폭 → 글자들
    by={}
    for c,w in ex.items(): by.setdefault(round(w,2),[]).append(c)
    s=', '.join("[%s, '%s']"%(w,''.join(cs).replace("'","\\'")) for w,cs in sorted(by.items()))
    out.append(f"    extra: [{s}],")
    out.append("  },")
print('\n'.join(out))
