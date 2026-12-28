"""Build the offline reference and application data from editorial tables. Python 3.9+."""
import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
SUITS = dict(M='大阿尔卡那', W='权杖', C='圣杯', S='宝剑', P='星币')
MAJOR = ('The Fool|The Magician|The High Priestess|The Empress|The Emperor|The Hierophant|'
         'The Lovers|The Chariot|Strength|The Hermit|Wheel of Fortune|Justice|The Hanged Man|'
         'Death|Temperance|The Devil|The Tower|The Star|The Moon|The Sun|Judgement|The World').split('|')
RANKS = 'Ace Two Three Four Five Six Seven Eight Nine Ten Page Knight Queen King'.split()
EN = dict(W='Wands', C='Cups', S='Swords', P='Pentacles')
ALIASES = {'M02':['女教皇'], 'M03':['女皇'], 'M05':['教宗'], 'M06':['恋人们'],
           'M12':['吊人','悬吊者'], 'M17':['星辰'], 'M20':['Judgment'],'M13':['死亡']}


def rows(name):
    with (DATA / (name+'.psv')).open(encoding='utf-8', newline='') as f:
        for row in csv.DictReader(f, delimiter='|'):
            if None in row or not all(row.values()):
                raise ValueError(row)
            yield row


def metadata(cid):
    s, n = cid[0], int(cid[1:])
    # Page numbers refer to the linked PDFs, including their front matter.
    if s == 'M':
        plate = 47 if not n else 48 if n == 21 else 26+n
        return (MAJOR[n], plate, 110 if 1 <= n <= 14 else 111,
                3+n//4, 'maj'+cid[1:])
    plate = {'W':68,'C':82,'S':96,'P':110}[s]-n
    guide = {'W':9,'P':11,'S':13,'C':15}[s]+int(n>7)-int(s=='W' and n<=2)
    bslug = s.lower()+{1:'a',11:'pg',12:'kn',13:'qn',14:'kg'}.get(n,str(n))
    return (RANKS[n-1]+' of '+EN[s], plate, plate, guide, bslug)


def compile_data():
    sources = json.loads((DATA/'sources.json').read_text('utf8'))
    studies = {r['id']:r for r in rows('studies')}
    nuances = {r['id']:r for r in rows('nuances')}
    contexts = {r['axis']:r for r in rows('contexts')}
    spreads = json.loads((DATA/'spreads.json').read_text('utf8'))
    result = dict(version='0.5.0', contexts=contexts, spreads=spreads, deck='Rider–Waite–Smith', sources=sources,
                  cards={}, links=list(rows('links')), contrasts=list(rows('contrasts')))
    def pdf(src, page):
        return dict(source=src, page=page, url=sources[src]['url']+'#page='+str(page))

    for row in rows('entries'):
        cid = row['id']
        if cid in result['cards']:
            raise ValueError('Duplicate '+cid)
        en, plate, waite, guide, slug = metadata(cid)
        st=studies.pop(cid)
        nuance=nuances.pop(cid)
        symbols=[dict(detail=st['detail'+i], interpretation=st['symbol'+i]) for i in '12']
        card = dict(id=cid, symbols=symbols, name=row['name'], en=en, group=SUITS[cid[0]], aliases=ALIASES.get(cid,[]),
                    scene=dict(text=row['scene'], ref=pdf('W',plate)),
                    review_only={'unsupported_example':row['unsupported']})
        if cid[0]=='P':
            card['aliases'].append(row['name'].replace('星币','钱币'))
        if cid.endswith('01') and cid[0]!='M':
            card['aliases'].extend([card['group']+'一',card['group']+'首牌'])
        for direction, tail, other in [('upright','up','B'),('reversed','rev','D')]:
            waite_ref=pdf('W',113 if cid=='C02' and tail=='rev' else waite)
            alt_ref=(dict(source='B',url='https://www.learntarot.com/'+slug+'.htm')
                     if other=='B' else pdf('D',guide))
            card[direction]=dict(
                comparison=st['compare_'+tail],
                application=dict(axis=st['axis_'+tail],step=st['step_'+tail],basis=other,
                                 focus=nuance['focus_'+tail],pace=nuance['pace_'+tail]),
                readings=[dict(ref=waite_ref, alternatives=row['waite_'+tail].split('/')),
                          dict(ref=alt_ref, alternatives=[row['bunning' if other=='B' else 'dean_rev']])],
                reflection=dict(text=row['ask_'+tail], basis=other, kind='editorial_question'))
        result['cards'][cid]=card
    if len(result['cards'])!=78:
        raise ValueError('Missing cards')
    if studies or nuances:
        raise ValueError('Unknown card in studies or nuances')
    for card in result['cards'].values():
        for side in ('upright','reversed'):
            if card[side]['application']['axis'] not in contexts:
                raise ValueError('Unmapped topic in '+card['id'])
    return result


def page(output, source, inserts, data, rig=None):
    template = (ROOT/'tools'/source).read_text('utf8')
    inserts.update({'__FAN_CSS__':'fan.css','__FAN_JS__':'fan.js'})
    for tag, file in inserts.items():
        template = template.replace(tag, (ROOT/'tools'/file).read_text('utf8'))
    if rig is not None:
        template = template.replace('__RIG__', json.dumps(rig, separators=(',', ':')))
    (ROOT/output).write_text(template.replace('__DATA__', data.replace('<', r'\u003c')), encoding='utf8')


if __name__=='__main__':
    from bake_rig import bake_rig
    data=compile_data()
    raw=json.dumps(data, ensure_ascii=False, indent=2)+'\n'
    for card in ['back', *data['cards']]:
        if not (ROOT/'assets'/'deck'/(card+'.png')).is_file():
            raise FileNotFoundError('Missing deck texture: '+card)
    rig = bake_rig()
    (DATA/'tarot.json').write_text(raw, encoding='utf8')
    page('index.html', 'flow.html', {'__ENGINE__':'reader.js', '__RITUAL__':'ritual.js',
         '__FLOW_JS__':'flow.js', '__FLOW_CSS__':'flow.css'}, raw, rig)
    page('library.html', 'reference.html', {'__ENGINE__':'reader.js',
         '__TABLE_JS__':'table.js', '__TABLE_CSS__':'table.css'}, raw)
    print(len(data['cards']), 'cards /', len(data['contrasts']), 'contrasts')
