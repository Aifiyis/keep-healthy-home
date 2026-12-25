# MuscleWiki 动作数据（原始快照）

本目录是导入动作库的原始数据源，共 17 个按器械类目拆分的 JSON 文件、
1,576 个动作。家庭内部使用。

## 来源

- 来源仓库：[StewardRighteous/musclewikicrawler](https://github.com/StewardRighteous/musclewikicrawler)
  的 `workout/` 目录（对 MuscleWiki 动作页的抓取结果）。
- 抓取 / 复制日期：2026-12-26。
- 文件原样复制，未做任何改写；动作名与说明文字为英文原文。
- 动作内容与视频版权归 MuscleWiki 所有，本仓库仅作家庭内部使用，
  不对外分发这批数据。

## 视频

- 每个动作带 0–2 个视频直链，指向 `media.musclewiki.com` 的 mp4
  （正面 `-front` / 侧面 `-side`，男模特版本）。视频**热链播放，
  不下载、不自存**到本仓库或服务器。
- female 变体推导规律：把 URL 中的 `/male-` 换成 `/female-`
  （例：`.../branded/male-Band-band-row-front.mp4` →
  `.../branded/female-Band-band-row-front.mp4`）。
  2026-12-26 抽查约 85% 的动作存在 female 版本；不存在时播放器
  应在 `onerror` 时回退到 male 原链。推导函数见
  `src/lib/imported-exercises.ts` 的 `femaleVideoUrl`。

## 重新生成索引

前端不直接读本目录。运行：

```sh
node scripts/build-exercise-index.mjs
```

会从本目录生成：

- `public/exercise-index/<category-slug>.json`：17 个类目分片
  （精简字段，肌群 id 已映射到本应用的肌群体系）；
- `public/exercise-index/manifest.json`：类目、数量与分片文件名；
- `src/lib/core-videos.generated.ts`：核心动作库 54 个动作中
  能与本数据名称 + 设备一致对应的视频映射（人工维护的映射表在
  脚本内，脚本会校验映射目标存在）。

更新数据时：替换本目录的 JSON 后重跑脚本即可；若上游类目或动作名
变化导致核心映射失效，脚本会报错并列出失效项，按提示修正脚本内的
映射表。
