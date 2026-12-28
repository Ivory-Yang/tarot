import json
import unittest
from build import compile_data, DATA, ROOT
from bake_rig import bake_rig
from evidence import evidence, render

def draw(cid='C06',side='upright'):
    return {'card':cid,'side':side,'position':'theme'}

def pick(cid='C06',source='W',i=0):
    return {'card':cid,'source':source,'branch':i}


class KnowledgeTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data=compile_data()
        cls.cards=cls.data['cards']

    def test_files(self):
        self.assertEqual(self.data,json.loads((DATA/'tarot.json').read_text('utf8')))
        for page in ('index.html', 'library.html'):
            html=(ROOT/page).read_text('utf8')
            self.assertEqual(self.data,json.loads(html.split('id="data">')[1].split('</script>')[0]))
            self.assertIn((ROOT/'tools'/'reader.js').read_text('utf8'), html)
        self.assertEqual(7,len(self.data['sources']))

    def test_interactive_build(self):
        html=(ROOT/'index.html').read_text('utf8')
        for file in ('flow.css', 'flow.js', 'ritual.js', 'fan.css', 'fan.js'):
            self.assertIn((ROOT/'tools'/file).read_text('utf8'), html)
        rig=bake_rig()
        self.assertEqual(rig['count'],78)
        self.assertEqual(len(rig['frames']),76)
        self.assertTrue(all(len(frame)==3*78 for frame in rig['frames']))
        self.assertEqual(json.dumps(rig,separators=(',', ':')),html.split('const rig=',1)[1].split(';',1)[0])

    def test_deck(self):
        ids={f'M{i:02}' for i in range(22)}|{f'{s}{i:02}' for s in 'WCSP' for i in range(1,15)}
        self.assertEqual(ids,set(self.cards))
        for key in ['en','name']:
            self.assertEqual(78,len({c[key] for c in self.cards.values()}))
        self.assertEqual(set(range(27,49))|set(range(54,110)),
                         {c['scene']['ref']['page'] for c in self.cards.values()})
        self.assertEqual('力量',self.cards['M08']['name'])
        self.assertEqual('正义',self.cards['M11']['name'])

    def test_all_paths(self):
        questions=set()
        for cid,c in self.cards.items():
            for side,modern in [('upright','B'),('reversed','D')]:
                s=c[side]
                self.assertEqual([r['ref']['source'] for r in s['readings']],['W',modern])
                self.assertEqual(s['reflection']['basis'],modern)
                self.assertTrue(s['reflection']['text'].endswith('？'))
                questions.add(s['reflection']['text'])
                for r in s['readings']:
                    self.assertTrue(r['ref']['url'].startswith('https://'))
                    for i,text in enumerate(r['alternatives']):
                        self.assertTrue(text.strip())
                        args=([draw(cid,side)],[pick(cid,r['ref']['source'],i)])
                        result=evidence(*args)['themes'][0]
                        self.assertEqual(text,result['theme'])
                        self.assertEqual(r['ref'],result['ref'])
                        self.assertNotIn(c['review_only']['unsupported_example'],render(*args))
                        self.assertNotIn('review_only',str(result))
        self.assertEqual(len(questions),156)

    def test_studies_and_compositions(self):
        details=set()
        for c in self.cards.values():
            self.assertEqual(2,len(c['symbols']))
            for x in c['symbols']:
                self.assertTrue(x['detail'] and x['interpretation'])
                details.add((x['detail'],x['interpretation']))
            for side,author,source in [('upright','邦宁','B'),('reversed','迪恩','D')]:
                self.assertIn(author,c[side]['comparison'])
                self.assertIn('韦特',c[side]['comparison'])
                self.assertEqual(c[side]['application']['basis'],source)
        self.assertEqual(len(details),156)
        known={k+suffix for k in self.cards for suffix in ('','-')}
        links=set()
        for item in self.data['links']:
            pair=frozenset([item['a'],item['b']])
            self.assertTrue(pair<=known)
            self.assertEqual(len(pair),2)
            self.assertNotIn(pair,links)
            links.add(pair)
        for layout in self.data['spreads'].values():
            n=len(layout['positions'])
            used=set()
            for i,j in layout['links']:
                self.assertTrue(0<=i<j<n)
                used.update([i,j])
            if n>1:
                self.assertEqual(used,set(range(n)))

    def test_nuances_and_domains(self):
        applications=[c[s]['application'] for c in self.cards.values()
                      for s in ('upright','reversed')]
        contexts=self.data['contexts']
        self.assertEqual(len(contexts),20)
        self.assertEqual(set(contexts),{a['axis'] for a in applications})
        for field in ('focus','pace'):
            self.assertEqual(156,len({a[field] for a in applications if a[field].strip()}))
        for row in contexts.values():
            self.assertTrue(all(row[d] for d in ('study','work','relation')))
        for layout in self.data['spreads'].values():
            self.assertTrue(layout['purpose'])
            self.assertEqual(len(layout['positions']),len({s for s,_ in layout['positions']}))

    def test_pairs(self):
        pairs=set()
        for p in self.data['contrasts']:
            key=frozenset([p['left'],p['right']])
            self.assertEqual(2,len(key))
            self.assertNotIn(key,pairs)
            pairs.add(key)
        self.assertEqual(set(self.cards),set().union(*pairs))

    def test_exception_and_alternatives(self):
        self.assertEqual(113,evidence([draw('C02','reversed')],[pick('C02')])['themes'][0]['ref']['page'])
        self.assertNotIn('失去',render([draw('M17')],[pick('M17','W',1)]))
        self.assertIn('和谐',render([draw('W04','reversed')],[pick('W04')]))
        self.assertIn('往事',render([draw()],[pick()]))
        self.assertNotIn('往事',render([draw()],[pick(source='B')]))
        self.assertIn('无法',render([draw()],[pick()],intent='mind'))

    def test_closed_selection(self):
        for d,s in [([],[]),([draw(),draw()],[]),([draw('M99')],[]),
                    ([draw(side='unknown')],[]),([dict(draw(),position='他的真实想法')],[]),
                    ([draw()],[pick('C02')]),([draw()],[pick(),pick(i=1)]),
                    ([draw()],[pick(source='D')]),([draw(side='reversed')],[pick(source='B')]),
                    ([draw()],[pick(source='P')]),([draw()],[pick(i=-1)]),([draw()],[pick(i=True)]),
                    ([draw()],[dict(pick(),statement='他也许还爱你')])]:
            with self.assertRaises(ValueError):
                evidence(d,s)
        self.assertIn('暂不',render([draw()],[]))
        for intent in ('mind','fact','outcome','diagnosis','decision'):
            self.assertTrue(evidence([draw()],[],intent=intent)['limit'])

if __name__=='__main__':
    unittest.main()
