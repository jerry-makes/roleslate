<p align="right">简体中文 · <a href="README.en.md">English</a></p>

![RoleSlate 求职工作台，Windows x64 内测版 1.0.0](assets/readme/hero.svg)

<h1 align="center">RoleSlate 求职工作台</h1>

<p align="center"><strong>从收藏一份岗位到收到面试邀请，把简历、邮件和下一步放在同一个地方。</strong></p>

<p align="center">
  <a href="https://github.com/jerry-makes/job-search-workbench/releases/latest">Windows 安装包</a>
  · <a href="#第一次使用">第一次使用</a>
  · <a href="#源码运行">源码运行</a>
  · <a href="CHANGELOG.md">更新日志</a>
</p>

## 第一次使用

| 找机会 | 备材料 | 跟进 |
| --- | --- | --- |
| 在岗位池里新增或筛选岗位，收藏值得回看的机会。 | 先记录一次项目经历，再为目标岗位挑选材料，预览并导出 PDF。 | 将岗位加入跟进，记录投递、笔试或面试，安排下一步。 |

![岗位池中按城市和类别筛选的五个示例岗位](assets/readme/pool.png)

假设你今天看中了两个岗位。先在「岗位池」点击 **加入跟进**，然后打开「我的岗位」。点开其中一项，就能看到为它准备的简历、投递记录和往来邮件。明天再打开时，从当前阶段继续。

<details>
<summary>查看「我的岗位」中的阶段与下一步</summary>

![我的岗位中的两个跟进记录与阶段详情](assets/readme/progress.png)

</details>

截图取自 Windows 桌面版 1.0.0，仍显示更名前的「求职工作台」。岗位与公司均为虚构。第一次打开时可以跟着新手路线图练习，之后也可以从右上角的问号重新进入。

## 安装与更新

1. 登录有仓库访问权限的 GitHub 账号，打开 [v1.0.0 的发布页](https://github.com/jerry-makes/job-search-workbench/releases/tag/v1.0.0)。
2. 下载 `workbench-1.0.0-win-x64.exe` 和 `SHA256SUMS.txt`，用下方命令核对摘要后再运行安装程序。
3. 从旧内测版迁移时，先保存工作并退出程序，再运行安装包升级。旧版客户端不会自动转到 GitHub。

```powershell
Get-FileHash .\workbench-1.0.0-win-x64.exe -Algorithm SHA256
```

**私有期间需手动下载。** 1.0.0 在「设置 → 关于」匿名访问 GitHub 的最新稳定版。仓库私有或附件不可访问时，工作台会提示稍后重试。更新器校验清单签名、文件大小和 SHA-256，安装前仍需确认。清单签名与 Windows 可执行文件的发布者签名是两种不同的校验。

## 资料与外部服务

- 可以不配置 AI，直接手填岗位、整理经历、制作简历和记录进度。选择外部模型会向所选服务发送任务需要的内容，并可能产生费用。
- 招聘邮箱按账号配置。收到邀请后，请先核对原文的时间和变更，再写入日程。
- 仅搜索来源需要另行配置。启用后，在用户提交关键词时补充外部结果，保存后才进入本地岗位库。发布包不含外部来源目录或账号。

## 源码运行

使用 Windows x64、Node.js 22.13 或更高版本以及 npm。解压源码，在仓库根目录运行以下命令。首次安装需要网络，请使用独立开发档案。

```powershell
npm ci
npm run check:app
npm run check:desktop
npm run dev:desktop
```

| 路径 | 职责 |
| --- | --- |
| [app](app) | Node.js 本地服务、SQLite 存储与求职业务 |
| [app/public](app/public) | 界面、交互与[应用内版本记录](app/public/release-notes.mjs) |
| [desktop](desktop) | Electron 主进程、预加载、系统集成与更新校验 |
| [scripts](scripts) | 开发、检查和 Windows 构建辅助脚本 |

使用 `npm run desktop:package` 在本地生成 x64 安装包。构建命令不会上传文件。签名与分发见[发布维护](docs/RELEASING.md)。

[第三方声明](THIRD_PARTY_NOTICES.md) · [词典许可](app/job-title-readings.LICENSE.txt)
