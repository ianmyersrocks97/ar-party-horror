# Writes the phone's lookup: item id -> model, belief -> clothes, profession -> accessory, plus where heads, collars and gear sit.
import json,collections,sys
R="C:/haunt-work/items/"; ro=json.load(open("C:/AR-Party-Horror/gameplay-dev/minotaur-scene/sandbox/content/full-roster.json",encoding="utf8"))
M=json.load(open(R+"metrics.json"))
ids={}; wear={}; heads=[]
for f in("table.txt","heads.txt"):
    for l in open(R+f):
        if l[0] in "#\n": continue
        k,i,s,g,p=l.strip().split(";")
        if k=="item": ids.update({x:g for x in i.split() if x!="-"})
        elif k=="wear": wear[i]=g
        else: heads.append(g)
# The satire (S), pantheon (E) and common entries that are the same object as a sculpt Ian already has.
for a in """D54 birth-chart|D207 notebook|D210 whistle|D230 basket|D262 mjolnir|D289 mjolnir|E44 mjolnir|COM-24 mjolnir|D264 bagua-mirror|D270 herbal-bundle|D273 herbal-bundle|D281 gurdwara-bell|D282 mars-sword|D236 -
S01 treasure-chest|S03 black-book|S04 letter|S05 fu-talisman|S07 ledger|S13 coin-pouch|S14 compass|S16 langar-bowl|S17 seva-apron|S19 turban|S20 kara|S21 fog-machine|S23 microphone|S24 lanyard|S25 offering-envelope|S26 temple-card
S27 name-tag|S29 birth-chart|S30 handcart-wheel|S31 dreidel|S32 challah|S33 shabbat-candles|S34 kippah|S35 hamsa|S36 cushion|S38 prayer-flags|S39 incense-stick|S40 buddha|S42 alchemy-pill|S43 iching-coins|S44 peach|S45 taiji|S46 gris-gris
S47 bone-dice|S48 candle|S49 healing-drum|S52 ice-wall|S53 dome-sky|S54 horizon-ruler|S55 truth-notebook|S56 baphomet|S57 chalice|S58 creed-card|S59 black-book|S60 serpent|S61 mercury-charm|S62 birth-chart|S63 zodiac-wheel|S65 crystal-ball
S68 lab-coat|S71 e-meter|S72 bridge-chart|S73 sea-org-uniform|S74 sauna|S76 tinfoil-hat|S77 red-string-board|S78 black-helicopter|S79 bunker-key|S80 chemtrail-jar|S81 golden-calf|S82 earnings-report|S84 ledger|S85 mammon-coin
S86 red-cap|S87 brick|S88 fake-news-stamp|S89 swamp-bucket|S90 tax-document|S91 water-bottle|S92 basket|S93 safe-space-sign|S94 letter|S95 drag-crown|S96 scoop|S97 mirror-selfie|S98 meal-prep-box|S99 pr-plate|S100 lifting-belt
S101 notebook|S107 pill-bottle|S110 letter|S123 notebook|S125 cathedral-bell|S129 ledger|COM-14 photo-camera|COM-36 wrench|COM-53 scissors|COM-72 spray-bottle|E31 eagle-feather|E32 bagua-mirror|E43 bagua-mirror|E47 profit-scale|E52 -|E53 eagle-feather
E54 patriot-eagle|E55 -|E59 mars-sword|E60 healing-drum|E64 athena-owl""".replace("\n","|").split("|"):
    i,g=a.split(); 
    if g!="-": ids.setdefault(i,g)
gear={}
for l in open(R+"gear.txt"): n,s,g,sl,p=l.strip().split(";"); gear["profession-"+n]=(g,sl)
r=lambda v:[round(x,4) for x in v] if isinstance(v,list) else round(v,4) if isinstance(v,float) else v
bel=[dict(id=b["id"],name=b["name"],slug=wear[b["id"]]) for b in ro["beliefs"]]
def BEL(i):
    b=((i.get("rules") or {}).get("belief") or "").lower()[:4]; b={"baal":"corp","sata":"sata"}.get(b,b)
    return next((x["id"] for x in ro["beliefs"] if b and x["name"].lower().startswith(b)),"")
items=[dict(id=i["id"],name=i["name"],belief=BEL(i),slug=ids[i["id"]]) for i in ro["items"] if i["id"] in ids]
out=dict(items=items,beliefs=bel,professions=[dict(id=p["id"],name=p["name"],slug=gear[p["id"]][0],slot=gear[p["id"]][1]) for p in ro["professions"]],heads=heads,
  fit=[dict(slug=g,**{k:r(v) for k,v in m.items() if k not in("kind","slot","chin")}) for g,m in M.items()])
import os
miss=[x for x in {i['slug'] for i in items}|{b['slug'] for b in bel} if not os.path.exists(R+'fbx/'+x+'.fbx')]; assert not miss,miss
print(len(items),"items with models; without:",[ (i["id"],i["name"]) for i in ro["items"] if i["id"] not in ids][:400])
print(collections.Counter(i["belief"] for i in items)); print([b["name"] for b in bel])
print({p["name"]:gear[p["id"]] for p in ro["professions"]})
if len(sys.argv)>1: json.dump(out,open(sys.argv[1],"w"),separators=(",",":"))
