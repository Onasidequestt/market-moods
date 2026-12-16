import json,re,sys
meta=[m for m in json.load(open('meta.json')) if m['id']!='M20251012']
txt={m['id']:open(f"corpus/{m['id']}.txt").read() for m in meta}
N=int(sys.argv[2]) if len(sys.argv)>2 else 2
for line in open(sys.argv[1]):
    p=line.strip()
    if not p: continue
    rx=re.compile(p,re.I); out=[]; cnt=0
    for m in meta:
        t=txt[m['id']]
        for mm in rx.finditer(t):
            cnt+=1
            a=max(t.rfind('. ',0,mm.start()),t.rfind('? ',0,mm.start()),t.rfind(': ',0,mm.start()-1) if False else -1)+2
            b=min([x for x in (t.find('. ',mm.end()),t.find('? ',mm.end()),t.find('! ',mm.end())) if x>0] or [len(t)])+1
            s=t[a:b]
            if 25<len(s)<300 and len(out)<N and not any(o[1]==s for o in out): out.append((m['id'],s))
    print(f"## {p}  [{cnt}]")
    for i,s in out: print(f"  {i}| {s}")
