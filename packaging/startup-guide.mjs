import {productVersion} from './version.mjs';
export function startupRecoveryGuide(language='zh'){
 return language==='en'?`Installation and startup recovery (${productVersion})

Upgrade by running the new full installer directly over the existing installation. Do not uninstall first or delete the data folder. Setup stops the owned application, saves a verified offline data snapshot, replaces program files, then verifies the complete payload. If interrupted, run the same installer again; the data folder is not replaced.

The default connection engine is now native Node. Normal startup does not launch Java. Node uses the Windows system certificate store; enterprise certificate, proxy and timeout failures have separate diagnostic messages. If your network requires the previous engine, select Spring AI in Model settings or Diagnostics, restart the workbench, then run the connection test. The bundled Java runtime remains available for this explicit fallback. The workbench does not silently switch engines or disable certificate verification; an automatic proxy configuration (PAC) script is not itself an explicit proxy address.

For a custom data location used by an older version without persistent location registration: keep that workbench open when starting the upgrade so setup can locate its data before stopping it, or launch setup with the same DEMO_DATA_DIR setting. The default data location requires no extra step. Setup does not guess unregistered data locations by scanning your disk.

Safety snapshots are under %LOCALAPPDATA%\\MSSQualityWorkbench\\installation-snapshots, grouped by data-folder identity. The most recent two complete snapshots are retained only after a successful installation; failed installs do not prune them. Snapshots preserve records, sources, frozen materials and protected local settings. Browser caches, existing backup copies and temporary writes are excluded. A manifest lists every saved file and its SHA-256. The installation-audit.jsonl file records creation and retention. These offline recovery copies stay local and may contain business data.

The current and previous verified installers are cached in %LOCALAPPDATA%\\MSSQualityWorkbench\\installers when available. Keep the previous download if it has already moved; previous public releases also remain available on GitHub. To roll back incompatible data, close the workbench, preserve the current data folder separately, restore the snapshot's data subfolder to the source path in manifest.json, then install the matching previous version. Never merge old and new record shards.

An existing legacy workspace stays legacy during upgrade. For a separate native English workspace, first export a full backup and keep the original data directory; ask the maintainer to create a separate empty workspace and select English there. Routine upgrades never require deleting data.

Setup verifies every installed program file against the package SHA-256 list before offering to open the workbench. A failed check shows Installation incomplete and lists the affected files; silent setup returns exit code 12. Details are saved as installation-verification.txt in the installation folder.

If the desktop reports missing files, select Repair installation. It reuses the original installer after verifying its SHA-256, or asks you to locate that same installer if it has moved. You can always run the downloaded full installer again. Business data is stored separately and is not deleted by repair.

If Java still exits immediately after repair, use View logs and send portable-startup.log to support. Startup errors now include the Java exit code, signal, and bounded startup output with credentials removed. These logs do not prove a security block. Ask IT to check application-control or antivirus events if the failure persists; do not disable protection.

---

`:`安装与启动自愈（${productVersion}）

升级请直接运行新版完整安装包覆盖安装，不要先卸载，不要删除数据目录。安装器先停止本安装的工作台、核验升级前数据快照，再覆盖程序并逐文件校验。安装中断后重跑同一安装包即可修复，业务数据目录不被覆盖。

默认连接引擎现为 Node 直连，正常启动不再拉起 Java。Node 使用 Windows 系统证书库，并分别提示企业证书、代理与超时问题。若所在网络需要旧引擎，可在模型设置或诊断页明确切回 Spring AI，重启工作台后重新测试连接；安装包继续保留 Java 运行时。系统不会静默切换引擎或关闭证书验证；自动代理配置（PAC）脚本不等于显式代理地址。

若旧版使用自定义数据目录、尚无持久目录登记：开始覆盖安装时保持旧工作台打开，让安装器先识别数据位置再停机；或以原 DEMO_DATA_DIR 设置启动安装器。默认数据目录无需此步骤。安装器不会扫描磁盘猜测未登记的数据位置。

安全快照位于 %LOCALAPPDATA%\\MSSQualityWorkbench\\installation-snapshots，按数据目录身份分组；安装成功后仅保留最近2份完整快照，安装失败不清理。快照保留记录、源文件、冻结材料及本机加密设置，不重复携带浏览器缓存、已有备份和临时写入文件；manifest.json列出逐文件SHA-256，installation-audit.jsonl记录创建与保留动作。快照含业务数据，仅留本机。

当前与上一版可取得的安装包经校验后缓存于 %LOCALAPPDATA%\\MSSQualityWorkbench\\installers；若上一包已移动，请保留原下载，GitHub历史公开版本也继续保留。需要回退不兼容的数据时：关闭工作台，将当前数据目录另行保留，将快照的data子目录完整恢复到manifest.json记录的原路径，再安装对应旧版。不要混合两版分片。

升级不改变现有legacy工作区。若需另建英文原生工作区，请先导出完整备份、保留原数据目录，再由维护人建立独立空工作区并选择English；普通升级无需清数据。

安装完成前按包内清单逐文件核验SHA-256；校验不通过会明确显示“安装不完整”与问题文件，不会提供启动勾选。静默安装校验失败返回12。安装目录中的 installation-verification.txt 留存校验结果。

桌面提示缺件时可点击“修复安装”：先核对原安装包SHA-256，再覆盖安装；若原包已移动，会请你选择同一个安装包。也可直接重新运行下载的完整安装包。修复只更新程序文件，不删除独立存放的业务数据。

重装后Java仍立即退出时，点击“查看日志”，将 portable-startup.log 交给支持人员。日志包含退出码、信号及限长去密钥的启动输出，不包含模型请求或会话内容。仅凭秒退不能认定是安全软件拦截；持续失败请IT核查应用控制或安全软件事件，不要关闭安全防护。

---

`;
}
