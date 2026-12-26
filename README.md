# 词叶 Wordleaf 2.0

词叶是一款本地优先的英语背词应用。在手机或电脑上打开即可学习，无需注册或搭建服务器。七本离线词书共含 32,067 条词目，同一单词在不同词书中分别计数。

## 下载与升级

从 [GitHub Releases](https://github.com/hecongnan/wordleaf/releases/latest) 下载最新版。

- **Android** 适用于 Android 8.0 及以上，请保持 Android System WebView 为最新可用版本。已安装旧版时，先在「数据与设置 → 学习记录备份」导出备份，再用同包名、同签名 APK 覆盖安装。请勿先卸载。2.0 启动时可以提醒新版本，只有确认下载后才获取安装包，安装由系统确认。
- **桌面版** 下载 `Wordleaf-Desktop.html`，使用现代浏览器直接打开。页面、字体和七本词书都包含在文件内。请只打开可信来源的文件，放在独立目录中。更换浏览器、配置文件或文件路径前先导出学习记录。

## 从一组单词开始

首次选择词书后直接进入学习。每天点「开始学习」从下一个未学单词开始，按每日目标安排新词。当天再点「继续学习」会回到上次的词，保留已揭晓的释义。调整目标会保留已学数量，按新目标更新剩余任务。

每日计划、限时学习、到期复习、模糊词专项复习和达标加练分别保留未完成的小组。首页和结算页优先接续当天剩余的新词。复习可从「待复习」进入，复习和回看不会增加新词数。每天按设备本地时间在零点重置各组进度和计时，保留词书位置、历史统计、模糊词和复习计划。跨天时仍停在背词页，应用会返回首页。

长按首页主按钮或选择「限时学习」，可按近期学习速度安排 2、5 或 10 分钟的小组。限时学过的新词计入当天目标。离开词卡或切到后台时暂停计时，从「限时学习 → 继续限时学习」可接着计时。

| 操作         | 触摸与鼠标                                 | 键盘            |
| ------------ | ------------------------------------------ | --------------- |
| 揭晓与切词   | 点词卡，或点底部按钮                       | 空格、回车、→   |
| 回看         | 右滑、上一词按钮，或点顶部进度             | ←               |
| 标记模糊词   | 点击书签，可在背词设置中开启双击标记       | M               |
| 朗读         | 长按单词或例句，或点扬声器                 | S 或 V 朗读单词 |
| 精确模式评分 | 揭晓后选「忘记了」「困难」「记得」「简单」 | 1 至 4          |
| 查词         | 首页放大镜                                 | Ctrl / ⌘ + K    |
| 返回         | 退出按钮或系统返回                         | Esc             |

- **翻卡手势** 新用户默认单击立即翻卡，升级保留已有的双击设置。开启「双击加入模糊单词」后，单击会稍等以识别双击，底部按钮仍能立即翻卡。
- **轻松模式** 按学习记录安排复习，普通翻页不会生成记忆评分。新标记的模糊词在完成当前词后安排一次短间隔复习。
- **精确模式** 使用 [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) 的 FSRS-6 模型，根据自评调整间隔。词条中可查看预计回忆率。回看不重复记录学习次数。
- **模糊单词** 支持专项复习、按词书筛选、左滑移出、批量管理和撤销。专项复习使用单击和书签。是否移出由用户决定。
- **搜索单词** 支持英语词形和中文释义匹配。不同词书的解释可在词条中切换。词性和释义分行，词组与衍生词单独显示。

## 数据与隐私

Web 和桌面版使用当前浏览器的 IndexedDB，Android 使用应用私有 SQLite 数据库。另保留可用的 `wordleaf1` 本地副本。应用首次读到 1.x 进度时尝试保留迁移快照，读取词书位置、每日学习量、复习计划、模糊词和历史收藏。历史收藏可以在设置中迁入模糊单词。Android 系统云备份和设备间传输已关闭。

不同设备之间不会自动同步。通过「数据与设置 → 学习记录备份」导出 JSON，在目标设备先预览再确认。支持读取 v1、v2 和 v3 备份，文件上限 32 MiB。恢复会替换当前记录，24 小时内可撤销最近一次导入。若无法创建撤销记录，导入会终止。备份包含学习记录，请保存在可信位置。

本地背词、查词和查看统计可离线使用。朗读依赖系统安装的离线英文语音。点击「在线查词」会向 [Free Dictionary API](https://dictionaryapi.dev/) 发送单词，向 [MyMemory](https://mymemory.translated.net/) 发送英文释义获取机译。最近 300 个在线词条可在本机缓存。翻译失败时可查看英文原义并重试。Android 可在设置中关闭向 GitHub 查询版本更新的选项。

## 开发与验证

需要 Node.js 24、npm 和 Python 3.10 以上版本。

```sh
npm ci --ignore-scripts
npm run dev
```

`web/src/data` 定义词书、词条与备份格式，`learning` 管理会话及调度，`platform` 封装存储、发音和在线查询。Preact 页面、共享组件与样式分列在 `pages`、`ui` 和 `styles`。导航与学习状态由 `store.ts` 协调。Android 使用原生 Java WebView 容器。

```sh
npm run check
npm test
python3 scripts/normalize-definitions.py --check
npm run build
python3 scripts/build-desktop.py
npx playwright install chromium
npm run e2e
```

静态站点生成到 `build/web`，桌面单文件位于 `build/Wordleaf-Desktop.html`。已有 Chrome 时可以跳过安装浏览器，设置环境变量 `WORDLEAF_CHROME` 为其可执行文件路径。端到端测试同时依赖静态站点和桌面文件。

Android 构建还需要 Linux、JDK 17 或 21、Android SDK Platform 35 和 Build Tools 35.0.0。设置 `ANDROID_HOME` 后运行 `bash scripts/build-apk.sh`，使用自己的密钥通过 `apksigner` 签署 `build/wordleaf-unsigned.apk`。自行签署的应用无法覆盖使用其他证书签署的版本。

CI 在一次性 Android 模拟器上对 v1.1.0、v1.3.2 和 v1.3.5 运行覆盖安装测试。旧版与候选版使用相同的临时签名，在旧版学习后检查新版的 SQLite 记录、回看、复习和学习进度。正式签名不进入 CI。

## 词表与许可

- 通用考试词库及 2026 考研红宝书来自 [Qwerty Learner](https://github.com/RealKai42/qwerty-learner/tree/master/public/dicts)。
- 双语例句来自 [English Vocabulary](https://github.com/KyleBing/english-vocabulary)，详见[例句许可](web/examples-LICENSE.txt)。
- [新东方六级乱序版项目词表](web/XDF_CET6_Luan.json)。
- 在线英文词条来自 [Wiktionary](https://en.wiktionary.org/)，采用 [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)。
- 随包代码和字体许可见构建后的 `licenses.txt`，桌面单文件已内嵌许可。
