# 词叶 Wordleaf

一款本地优先的英语背词应用，提供四级、六级、考研、专四、专八、新东方六级乱序版和 2026 考研红宝书。点击词卡查看释义，再点进入下一词。背词工具栏可查看进度、退出、朗读或标记模糊词。使用左右方向键回看和前进，按 M 加入或移出模糊词，按 S 或 V 朗读。标为模糊的词短间隔复习一次，此后通过复习会延长间隔。

## 下载与更新

从 [GitHub Releases](https://github.com/hecongnan/wordleaf/releases/latest) 下载。Android 8.0 及以上设备使用 APK，建议使用已更新的 Android System WebView。桌面端下载独立 HTML 文件，使用现代浏览器直接打开。请仅打开从可信来源获取的桌面文件，并将其放在独立目录中。

Android 版可在「数据与设置」查看版本号并手动「检查更新」。确认下载后，按系统提示允许词叶安装新版，系统会执行覆盖安装。使用早于 v1.1.0 的旧版时，先在同一设备、同一用户下覆盖安装一次 v1.1.0，无需卸载。

## 学习数据与联网

词书、页面和图形随应用打包。Web 和桌面端使用当前浏览器的本地存储。Android 版保留 WebView 存储，并在应用私有目录保存一份进度副本，可在启动时从有效副本恢复。系统云备份和设备间数据传输已关闭。更换设备、文件路径或浏览器之前，可通过备份文件转移记录。

本地搜索、背词、展开词条均可离线使用。点击「在线查词」时，英文拼写会发送给 Free Dictionary API（dictionaryapi.dev）。点击「翻译释义」时，所选英文释义会发送给 MyMemory。Android 点击「检查更新」后会访问 GitHub，确认下载时会从 GitHub 获取安装包。点击外链会打开对应网站。「数据与设置」和搜索结果中的「联网说明」均可查看这些触发条件。[Free Dictionary API](https://dictionaryapi.dev/) · [MyMemory](https://mymemory.translated.net/) · [GitHub Releases](https://github.com/hecongnan/wordleaf/releases/latest)

## 备份与迁移

在「数据与设置 → 学习记录备份」中可导出 JSON、预览选中的备份并确认导入。备份上限为 32 MB，实际可写入容量取决于浏览器和设备。导入会替换当前设备的记录。若空间允许，应用会保留导入前的记录供 24 小时内恢复一次。空间不足时，可以确认直接覆盖。请把导出的备份存到应用目录之外。

Web、桌面和 Android 使用同一种备份格式，支持读取 v1 JSON。已有历史收藏的用户可以查看列表，也可以一次性迁入模糊单词。旧进度的词书游标会随合并后的词表调整，复习和模糊词会用词头核对对应的词条。

## 本地构建与验证

- 桌面单文件需要 Python 3。执行 `python3 scripts/build-desktop.py`，打开 `build/Wordleaf-Desktop.html`。开发时可运行 `python3 -m http.server 8000 --directory web`。
- Android 构建需要 Linux、JDK 17 或 21、Python 3、Android SDK Platform 35 和 Build Tools 35.0.0。设置 `ANDROID_HOME` 后运行 `bash scripts/build-apk.sh`。安装前用 Android SDK 的 `apksigner sign` 与自己的密钥签名。更新已安装的版本须使用相同应用 ID 和兼容的签名证书。
- Web 单元测试使用 `node tests/web.test.cjs`，词表规范化检查使用 `python3 scripts/normalize-definitions.py --check`。
- CI 使用 v1.1.0 和 v1.3.2 的发布 APK，以临时密钥签署后在一次性模拟器中验证覆盖安装、进度迁移、备份和 Android 桥接边界。

## 词表来源

- 通用考试词库及 2026 考研红宝书。[Qwerty Learner](https://github.com/RealKai42/qwerty-learner/tree/master/public/dicts)
- 双语例句。[English Vocabulary](https://github.com/KyleBing/english-vocabulary) · [例句许可](web/examples-LICENSE.txt)
- 新东方六级乱序版。[项目收录词表](web/XDF_CET6_Luan.json)
- 在线英文词条来自 Wiktionary。[Wiktionary](https://en.wiktionary.org/) · [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)
