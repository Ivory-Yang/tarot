# 星图牌桌 · 3D 抽牌

## 播放和编辑

- **看效果**　打开[演示视频](../assets/preview.mp4)，或打开[牌桌](../index.html)并点「观看 3D 演示」。约 15.6 秒，24 帧每秒，全程无声。片中固定展示星星、月亮、太阳。
- **编辑模型**　用 Blender 打开 [Celestial.blend](../blender/Celestial.blend)，将鼠标放在三维视图上按空格播放。按数字小键盘 0 可切换相机视角。默认使用带贴图的实体视图，按 F12 渲染当前帧可看材质、灯光和阴影。
- **使用独立牌组**　[Deck.glb](../blender/Deck.glb) 只含 78 张牌和一段同步动作。相机、烛台、桌布等保留在完整 Blender 场景里。导入时保持根节点的缩放。
- **自己选牌**　在首页输入一个问题，点「选择牌阵」，检查牌位后点「开始洗牌」。拖动滑块选择切口，切牌后，78 张牌同时铺开。直接点选，或用方向键选牌，按回车抽取。逐张或一次翻开，点「查看解读」。

## 回放自己选的牌

在本机完成一次抽牌后，点解读结尾的「导出牌序」。在 Mac 访达里双击 [回放抽牌.command](../blender/回放抽牌.command)，选择刚下载的 JSON。脚本打开独立的 Blender 进程，在项目的 blender/replays 下创建带时间戳的新场景。打开后按空格播放。

首页构建时由 [bake_rig.py](../tools/bake_rig.py) 读取 Deck.glb 的画面轮廓、牌厚、朝向和全部 78 张牌在第 1–76 帧的位置。[ritual.js](../tools/ritual.js) 在浏览器里插值并用 Canvas 绘制投影，按滑块实时改变切口。抽牌和翻牌在网页上交互完成。模型里的演示牌面不参与随机抽牌。Blender 用关键帧重新演绎同一场抽牌，选牌按顺序播放，用户停顿时间不计入。二者共用 [79 张图](../assets/deck/)。星图版采用原创人物徽记、星月和四花色构图。知识库中有关韦特图像的解释对应 RWS 参考图版，两套图像的细节会有差异。

导出的 JSON 记录洗后切前从牌顶开始的 78 张牌、方向、切口、选中下标和牌位标签。问题与解读内容留在网页中。完整牌序可以揭示所有未抽出的牌，请按需保管。回放目录和下载的牌序默认不加入 Git。

### 演示时间轴

| 帧 | 动作 |
| --- | --- |
| 1–76 | 原始牌叠，分成两叠各 39 张，按高度错开，从底层逐步交织 |
| 77–126 | 在第 32 张后切开，下叠越过上叠后落下 |
| 127–168 | 铺成扇形，牌沿长边微倾，使邻牌上下搭接 |
| 169–261 | 按顺序从左边、中间、右边抽出三张，先沿长边滑出，再提起、移动、落位 |
| 262–285 | 整理扇面和选中的牌，镜头靠近 |
| 286–332 | 围绕长轴依次翻开，保留既定正逆位 |
| 333–375 | 展示三张牌 |

单张尺寸为 70 × 120 × 0.45 毫米。模型共用圆角、倒边的纸牌网格，每张牌有独立的物体、正面材质和关键帧。正面位于局部负 Z，背面位于正 Z。需要单独改某张网格时，先在 Blender 中把它的数据设为单用户。每张牌的自定义属性包含牌号、朝向、洗后和切后位置。场景的文本编辑器内可查看 Draw.json。

### 开发复现

下列命令从仓库根目录执行。在本机 Blender 5.2.2 上验证。打开已打包的场景无需安装 Python 依赖。自行重新绘制牌图才需要 Pillow 和 macOS 字体。用新文件名保存，以免覆盖手工修改。

~~~sh
BLENDER="/Applications/Blender.app/Contents/MacOS/Blender"
"$BLENDER" --background --factory-startup --python-exit-code 1 --python blender/build_scene.py -- --save blender/replays/demo.blend
"$BLENDER" --background --factory-startup --python-exit-code 1 --python blender/build_scene.py -- --draw "$HOME/Downloads/tarot-draw.json" --save blender/replays/my-draw.blend
"$BLENDER" --background --factory-startup --python-exit-code 1 --python blender/export_deck.py -- --scene blender/replays/my-draw.blend --out blender/replays/my-draw.glb
~~~

默认使用 CPU 渲染。下方首条命令启用 Mac 的 Metal GPU 渲染示范，其他设备可去掉 --gpu。每次用空的帧目录，渲染会跳过已有帧。视频编码需要 FFmpeg 或 Python 的 imageio-ffmpeg。

~~~sh
"$BLENDER" --background --factory-startup --python-exit-code 1 --python blender/build_scene.py -- --render blender/renders/demo --gpu --width 1024 --frames all --samples 6
python3 -B blender/encode_preview.py blender/renders/demo blender/renders/demo.mp4
~~~

### 校验

- 运行 python3 -B blender/test_motion.py 需要 NumPy。覆盖 7 组不同切口、顺序、单张和相邻五张的抽取，按四分之一帧采样，校验桌面间隙、牌间分离、切牌顺序和正逆位。检查范围包括烘焙关键帧之间的线性插值。
- 运行 node tools/test_flow.cjs 和 node tools/test_table.cjs 需要 Playwright 和本机 Chrome。覆盖手机与桌面、动态与减弱动态、多题拦截、切牌、翻牌、导出、解读和重置，在临时目录保存测试结果。
- 牌序格式版本为 1。deck 为洗后切前的顺序。切后索引 i 对应 deck[(cut+i)%78]。picks 采用切后从左到右的零基下标，被取走的牌不会让别的下标变化。浏览器和 Blender 都按同一个公式查牌，1–5 个牌位从左至右排开。
