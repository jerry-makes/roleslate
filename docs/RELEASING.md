# 发布维护

## 版本与说明

1. 核对版本号、依赖锁与应用内更新记录。只把实际随本版交付的变化写进更新日志，并按新增、改进、修复分类。
2. 检查待提交的每个文件，排除用户资料、测试环境配置、服务凭据、私有更新地址、签名材料和本地打包产物。
3. 在隔离环境验证启动、旧版升级、数据保留和异常恢复。将版本标签指向核验后的源码提交，用相同版本号建立 Release。保留已发布标签与资产。

## Windows 安装包

发布前独立检查安装程序内部资源和压缩包内每个文件。若二进制含受限渠道的访问凭据，应从相同源码另行构建适合分发的版本并重新验收。修改包内配置会改变摘要，旧包的校验结果不能直接沿用。

随安装程序提供对应的 SHA-256 校验文件，上传后回读比对大小和摘要。GitHub 自带的源码压缩包供开发使用，不含可直接运行的安装程序。

## 访问范围

发布前后核对仓库可见性。1.0.0 的更新器使用 GitHub 最新稳定版的固定入口。访问权限跟随仓库，客户端不携带 GitHub 凭据。旧版客户端继续使用原渠道。

## GitHub 稳定版

在 Windows x64 上使用锁定依赖运行 npm ci 和 npm run desktop:package。只使用已审查的干净目录。打包会将 desktop/github-updates.json 复制为安装目录内的更新配置，其中只含稳定地址、验签公钥与缓存目录。

1. 核对源码版本、应用内更新日志、安装包文件名和标签。使用受保护的本机签名流程调用 scripts/prepare-update-release.mjs，将清单和安装器放入独立暂存目录。1.0.0 首发使用空目录，此后的版本需先放入前一版有效签名清单。
2. 验证 latest.json 中的 Ed25519 签名，将其中的 SHA-256 和大小与完整安装包比较。签名清单已封装签名，无需独立私钥文件或额外签名附件。
3. 创建 v主版本.次版本.修订号 标签，将 latest.json、workbench-版本号-win-x64.exe、源码 ZIP 和 SHA256SUMS.txt 放进同一 Release。核对后选择最新稳定版，勿保留草稿或勾选预发布。
4. 从 GitHub 回读所有附件，核对标签指向、文件名、摘要与签名。工作台从 https://github.com/jerry-makes/job-search-workbench/releases/latest/download/latest.json 检查版本。仓库私有时，匿名访问不可用。仓库公开后仍需验证实际下载、校验及升级。

[GitHub 稳定附件链接规则](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases) · [最新发布定义](https://docs.github.com/en/rest/releases/releases#get-the-latest-release)
