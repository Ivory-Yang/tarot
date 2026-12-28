# tarot

# 星图牌桌与 RWS 塔罗知识库 · 0.4

[在网页里抽牌](index.html)　·　[观看 3D 演示](assets/preview.mp4)　·　[打开 Blender 场景](blender/Celestial.blend)　·　[使用 GLB 牌组](blender/Deck.glb)

在「试读牌阵」中确认问题，洗牌后选择切口，再从扇面中抽取牌阵需要的张数。最后可逐张翻开，查看解读并导出牌序。Mac 上双击 blender 文件夹里的「回放抽牌.command」即可选择牌序，在 Blender 中重现本次抽牌。[编辑、回放与构建说明](docs/blender.md)

请保留 index.html 与 assets、blender 文件夹的相对位置。牌桌使用原创插画，知识库的画面观察按 RWS 参考图版描述。

打开 [离线图鉴](index.html) 按牌名、编号或主题检索。选择正位或逆位，可分开查看图像观察、两种有来源的读法、编辑问题和推断边界。正文内置，核查外部原文时需要联网。

- [七本书的研究记录](docs/research.md)说明核读范围和分歧。已覆盖全套牌，七本原著尚未全部通读。
- [情境示例与验收规则](docs/examples.md)使用相同的牌回答不同问题，演示什么时候该停止推断。
- [应用数据](data/tarot.json)包含 22 张大牌、56 张小牌、156 种正逆位状态、每种状态两条来源记录、共 347 个可选释义分支、156 个反思问题、78 条反例及 45 组编辑辨析。分支是供筛选的简明主题，不代表书中所有解释或跨作者共识。

## 试读牌阵

打开图鉴顶部的 **试读牌阵**。写下一个问题，页面会说明推荐理由和每张牌的职责。可手动换阵，再点「检查问题」和「确认抽牌」。试读在本机运行。

在 **载入固定示例** 中选择「读研方向」或「关系变化」，可对照[两组完整解读](docs/cases.md)。示例保留原来的过去、现在、未来，不会重新发牌。另两个例子用同三张牌回答不同问题。

- [牌阵、单题规则和组合说明](docs/reading.md)收录处理顺序、边界及依据。
- [100 道单题和 32 道多题实测](docs/test-report.md)记录实际解读和抽牌前提示。
- [图像及作者对照表](data/studies.psv)将每张牌的两处画面细节分别连接到编辑象征解释，并比较正位和逆位读法。
- [组合说明](data/links.psv)有 55 条指定方向的牌对，独立于原有的 45 组主题辨析。九种牌阵的位置和连接见 [spreads.json](data/spreads.json)。

- [逐牌焦点和节奏](data/nuances.psv)覆盖全部 156 个方向分支。[场景表](data/contexts.psv)为 20 个主题分别提供学业、关系和工作例子。这些是编辑解读。

离线引擎采用中文规则，按题型和主题选用表达，不接入自由生成模型。复杂长句、隐含的多题、引语、反问和跨语言输入有误判风险。正位按邦宁，逆位按迪恩。来源对照用于查阅，不能把不同作者的分支拼成预测。

## 先识别信息的类型

| JSON 路径 | 用途 |
| --- | --- |
| cards.C06.scene | 依据指定图版写的可见细节。逆位不添加新的事物。页码为 PDF 阅读器页序 |
| cards.C06.upright.readings | 正位取韦特与邦宁线上课程。每项有独立 ref，alternatives 为择一使用的候选 |
| cards.C06.reversed.readings | 逆位取韦特与迪恩的公开速查册。未将“反义”作为默认规则 |
| reflection | 编辑拟写的反思问题，basis 指向启发该问题的材料。须结合用户背景决定是否提问 |
| review_only | 仅用于审核的反例。禁止把整段 JSON 直接送进解牌提示词 |
| contrasts | 常见正位主题的编辑辨析，不能当作固定组合预测或逆位解释 |
| sources | 资料、访问范围与使用限制。只登记已核到的层级 |

M00–M21 为大牌，力量 VIII、正义 XI。W、C、S、P 依次为权杖、圣杯、宝剑和星币，01 是王牌，11–14 分别为侍从、骑士、王后和国王。来源代码与牌号分字段存放。

## 复现整套检查

修改任一数据表、页面模板或 tools 下的牌桌样式和脚本后运行。需要 Python 3.9+ 和 Node 18+，不需要额外软件包。

```sh
python3 -B tools/build.py
python3 -B tools/test_kb.py
node tools/test_reader.js
```

测试会重新生成 docs/test-report.md 和 docs/cases.md。单题使用 data/questions.psv 中预先写好的牌序和预期意图，多题使用 data/multi.txt。选阵可先调用 recommend(question)。试读调用 tools/reader.js 中的 read(question, spread, randomDeal)，spread 可传 auto 或指定的牌阵编号，检查通过后才执行抽牌回调。示例和测试用固定牌序代替随机回调。

## 底层证据查询接口

Python 3.9 以上，无第三方运行依赖。在项目根目录执行以下命令。

```sh
python3 tools/build.py
python3 -B tools/test_kb.py
python3 -B tools/evidence.py
```

编辑 [单牌表](data/entries.psv)、[辨析表](data/contrasts.psv)、[来源表](data/sources.json) 后重新构建。单牌表用竖线分列，韦特栏的斜线表示备选分支。index.html 与 data/tarot.json 由构建工具生成。

```python
from tools.evidence import evidence, render

draw = [{"card":"C06", "side":"upright", "position":"theme"}]
choices = [{"card":"C06", "source":"W", "branch":0}]
print(render(draw, choices, intent="mind"))
trace = evidence(draw, choices, intent="mind")
```

抽牌记录由可信的抽牌模块提供，和释义选择分开。分支从 0 开始。牌位可用 theme、context、challenge、reflection、option。问题类型由调用方提供，themes 只查主题，mind、fact、outcome、diagnosis、decision 加入相应的限制说明。没有适用分支时传空列表即可。

受限接口仅返回所选条目和出处，拒绝额外文本、未抽到的牌、重复选义、方向不匹配的来源与无效分支。它不会理解自然语言、自动选择合适的分支或鉴定用户陈述的真伪。自由生成的内容仍须独立审核。测试覆盖结构、分支隔离和拒绝行为，不能代替原书复核或专业编辑审读。

## 复核记录

实际核对两份 PDF 的牌名和页序，迪恩第 5 页的命运之轮标题简写为 The Wheel，已看图复核。邦宁的 78 条链接按课程目录逐一比对。图鉴已在 1220 和 390 像素宽度测试查找、方向切换、辨析跳转、空结果恢复、分类和研究范围弹窗。未打包原书或牌图。
