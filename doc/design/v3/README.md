# InPlay 前端设计稿 v3

规范正文在 `doc/InPlay_界面设计.md`（第 4 节视觉语言、第 5 节首页、第 6–7 节地图和游玩、第 8 节数据看板）。这里是对应的设计稿，按 1440 宽设计，数字是示例数据。

## 怎么看
- 双击 `index.html`，从总览页进入各页面；或直接打开某一页，例如 `Main.html`。
- 如果图片没显示（个别浏览器限制本地文件），在本目录运行：
  ```bash
  python -m http.server 8765
  ```
  然后打开 http://127.0.0.1:8765/ 。
- 字体从 Google Fonts 加载，离线时会退回系统字体，样子会差一些。

## 文件
| 文件 | 内容 |
|---|---|
| `Main.html` / `MainLight.html` | 首页：品牌首屏 → 本周精选 → 创作台 → 社区故事（深色 / 浅色） |
| `Board.html` / `BoardLight.html` | 数据看板 · 单个作品 |
| `Works.html` / `WorksLight.html` | 数据看板 · 全部作品（片单） |
| `Map.html` / `MapLight.html` | 故事工坊 · 故事地图（含按幕分栏、选项浮层、悬停预览、工具条） |
| `Ending.html` | 游玩 · 结局画面（游玩画面始终深色） |
| `img/` | 页面用到的剧照和头像（来自示范故事《慕尼黑没有童话》《茶铺寻踪》） |
| `screens/` | 每页的整页截图（1440 宽 JPG，项目 README 里用的就是这些）；`hero-dark.jpg` / `hero-light.jpg` 是首页首屏裁图 |
| `source/` | 设计画布的源文件（`.dc.html` 和 `canvas.json`），只能在设计画布里打开；重新导入画布时图片地址要换回画布上传后的地址 |

## 和线上画布的关系
- 线上画布：https://claude.ai/artifact/SQcKNMXWG88L1ibEEwwNJs （私有，需要分享才能给组员看）。
- 本目录是 2026-10-30 的导出快照。以后改了画布，要重新导出一次；以本目录和 `InPlay_界面设计.md` 为准。
