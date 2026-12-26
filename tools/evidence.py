"""Closed-vocabulary lookup. Accept a trusted draw separately from untrusted selections."""
import json
from pathlib import Path

_DATA = json.loads((Path(__file__).resolve().parents[1]/'data'/'tarot.json').read_text('utf8'))
_POSITIONS = {'theme':'主题','context':'背景','challenge':'阻碍','reflection':'反思','option':'可以探索的方向'}
_SIDES = {'upright':'正位','reversed':'逆位'}
_LIMITS = {
    'mind':'无法从牌面得知他人的真实心意。',
    'fact':'牌面不能核实这件事有没有发生。',
    'outcome':'牌面无法确定结果、日期或概率。',
    'diagnosis':'牌面不能确认健康状况。',
    'decision':'牌面不能替你作决定。',
}


def evidence(draw, selections, *, intent='themes'):
    """One approved source and one branch at most per drawn card, no new prose."""
    if intent not in {*_LIMITS, 'themes'}:
        raise ValueError('未知问题类型')
    if not isinstance(draw,list) or not 1<=len(draw)<=78 or not isinstance(selections,list):
        raise ValueError('抽牌或选择格式有误')
    by_id={}
    for item in draw:
        if not isinstance(item,dict) or set(item)!={'card','side','position'}:
            raise ValueError('抽牌字段有误')
        cid=item['card']
        if (cid not in _DATA['cards'] or cid in by_id or
            item['side'] not in _SIDES or item['position'] not in _POSITIONS):
            raise ValueError('请核对卡号、重复牌、方向或牌位')
        by_id[cid]=item
    result={'limit':_LIMITS.get(intent), 'themes':[]}
    selected={}
    for pick in selections:
        if not isinstance(pick,dict) or set(pick)!={'card','source','branch'}:
            raise ValueError('仅接受卡号、来源与分支编号')
        cid=pick['card']
        if cid in selected or cid not in by_id:
            raise ValueError('不能重复选义或补牌')
        selected[cid]=pick
    for cid,drawn in by_id.items():
        if cid not in selected:
            continue
        pick=selected[cid]
        card=_DATA['cards'][cid]
        side=drawn['side']
        reading=next((r for r in card[side]['readings'] if r['ref']['source']==pick['source']),None)
        i=pick['branch']
        if not reading or type(i) is not int or not 0<=i<len(reading['alternatives']):
            raise ValueError('来源不适用于该方向，或没有该分支')
        result['themes'].append({
            'card':cid, 'name':card['name'], 'position':_POSITIONS[drawn['position']],
            'side':_SIDES[side], 'scene':card['scene'], 'theme':reading['alternatives'][i],
            'ref':reading['ref'], 'branch':i
        })
    if not result['themes'] and not result['limit']:
        result['limit']='未选择适用的牌义，暂不作解读。'
    return result


def render(draw, selections, *, intent='themes'):
    """Only display attributed themes and limits. No unchecked user or model text."""
    data=evidence(draw,selections,intent=intent)
    lines=[data['limit']] if data['limit'] else []
    for t in data['themes']:
        ref=t['ref']
        author=_DATA['sources'][ref['source']]['author']
        lines.append(f"【{t['position']} · {t['name']}{t['side']}】{author} 的一个解读角度是「{t['theme']}」。")
    return '\n'.join(lines)


if __name__=='__main__':
    print(render([{'card':'C06','position':'theme','side':'upright'}],
                 [{'card':'C06','source':'W','branch':0}],intent='mind'))
