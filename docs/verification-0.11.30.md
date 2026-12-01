# 0.11.30交付验证

综合回归原为220通过、1条件跳过。跳过项实际是完整材料包门禁测试（未设置NATIVE_PILOT_BUNDLE/NATIVE_PILOT_SEEDS），不是旧版验证器；此前发布说明中的“旧版验证器”表述更正。

已显式提供实际随包52项材料与种子重跑该文件，2/2通过，含逐条源文本一致、单语篡改拒绝、自动试用授权门禁。累计221个综合测试用例均已通过，不再有该跳过。测试期望随最新授权从显式激活改为project-authorized-automatic-pilot，仅测试与文档更正，不改变已交付EXE、程序代码或任何业务判据。

公开6附件已匿名完整下载并核SHA；双版本实际安装、8条安装后合成全流程均通过。真实内网网关DNS不可达，Qwen实测仍待内网执行。

公开安装包：[QualityWorkbench-0.11.30-Public-Setup-Windows-x64.exe](https://github.com/Adden-code/service-quality-workbench-releases/releases/download/v0.11.30-frontline-onboarding/QualityWorkbench-0.11.30-Public-Setup-Windows-x64.exe)。

公开buildId `0.11.30-c1085365bd0f85d2`；公开SHA256 `dfc8431242bc0820f553fddefadaa7273c089b01cecbeea4592b9c0188d2af3f`。安装包源码冻结在 `23fb1a78d295eb7721c5899cc0deb0d11cd7d28f`；随后仅补测试及验收记录。
