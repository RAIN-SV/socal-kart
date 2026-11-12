# 卡丁车竞速素材：说明与授权

共 103 个文件。**全部为 CC0（公共领域），可免费商用，无需署名。**

来源：两个开源卡丁车游戏仓库，它们逐个核对过每个素材原页面的授权：

- github.com/Codeplay77/Codeplay-in-Kart（整个仓库为 CC0，见其 assets/audio/AUDIO_CREDITS.md）
- github.com/MaximeChaillou/fluffy-racers（见其 assets/CREDITS.md，只取了 CC0 部分）

## 各文件夹用法

| 文件夹 | 用法 |
|---|---|
| 01_引擎声/主引擎_四档转速 | 4 段**无缝循环**，按车速在相邻两档之间交叉淡入，并调整音高（pitch）。基频：rpm1 27.9Hz，rpm2 49.3Hz，rpm3 67.0Hz，rpm4 85.0Hz。两档之间的音高比 = 基频之比 |
| 01_引擎声/备选_皮卡三档、备选_二冲程摩托三档 | 同上，换一种引擎音色。摩托的声音更尖，更像卡丁车 |
| 01_引擎声/真实卡丁车_怠速与高转 | 真实卡丁车（go kart）录音，各一段循环 |
| 01_引擎声/卡通引擎循环 | 卡通风格引擎循环（Ziph 3 条、EZduzziteh 嘴配 1 条），适合 Q 版画风 |
| 02_漂移轮胎 | skid_loop 是漂移持续声，skid_screech 是急刹单次声，drift_level 是漂移蓄力升档提示，scrape 是刮墙声，noise_03/rolling 是风噪和路面滚动循环 |
| 03_加速氮气 | boost 是加速单次声，wind_woosh_loop 是高速风声循环 |
| 04_碰撞打滑 | 车辆互撞、撞墙、被道具击中、原地打转 |
| 05_道具 | 拾取道具、道具就绪、发射；另有弹簧、史莱姆、泥巴、水花等，可做香蕉皮、喷墨类道具 |
| 06_倒计时_圈数_终点 | 3-2-1-GO（单个的或完整一段）、过圈、冲线 |
| 07_观众欢呼 | 观众欢呼 |
| 08_菜单界面 | 选择、确认、返回 |
| 09_赛道BGM_MintoDog | 专为赛车游戏写的整套配乐。每条赛道有普通版和 climax 版（BPM 更快，用于**最后一圈**）；另有标题曲、菜单曲、按名次的结算曲（best/good/bad）、开场和最后一圈的短旋律 |
| 10_更多赛车BGM_其他作者 | Zane Little、Joth、Umplix 等人的赛车风格曲目，部分是无缝循环版本 |

## 作者（CC0 不要求署名，列出来便于追溯）

- **音乐：** MintoDog（"For Racing Game" 合集）；Zane Little Music；Tarush Singhal；Joth；congusbongus；Umplix；Fupi；Archonic。均来自 OpenGameArt。
- **引擎：** GiocoSound（BMW 120d）、YannSauvin（Ford Ranger）、Olympia_94（Honda CR85）、Hanbaal（go kart）、Alex_hears_things（ATV）。均来自 Freesound。另有 Ziph、EZduzziteh（OpenGameArt）。
- **音效：** audible-edge、johnnydekk（轮胎）；EcoDTR（加速）；Sadiquecat（倒计时）；FoolBoyMedia（欢呼）；qubodup、Rocha57、AntumDeluge、rubberduck、SketchMan3、bart（OpenGameArt）；Kenney.nl。
- **合成音：** beep、go、pickup、item_ready、drift_level、lap、finish、shoot 由 Codeplay-in-Kart 项目自行合成，也是 CC0。
