# 优秀回复库 / Excellent reply library

在导出页打开“优秀回复库”，填写上传人并上传 UTF-8 CSV 或 JSON。上传到当前电脑的工作区，不调用 AI 或外部服务。这里的“优秀”由上传人员指定；程序只做文件和字段校验，不替代业务审核。

CSV 使用页面下载的空白模板，表头为 `title,category,comment,reply,language`。JSON 使用对象数组，每个对象也只包含这五个字段。标题、类别、用户评价、优秀回复和语种均必填；`language` 为 `zh` 或 `en`，英文案例的四个文本字段使用英文。CSV 中含逗号、引号或换行的字段须按标准 CSV 规则加引号。模板没有预置业务案例。

每次上传最多 1 MB、500 条；全库最多 5000 条，存储文档最多 24 MB。上传只追加，同一文件内容不会重复保存。每条案例保留上传人、上传时间、原文件名、原文件 SHA-256、上传批次和案例序号；原上传内容与案例目录一起原子保存。

每个新电商报告创建时，为中文和英文分别随机选取最多三条不重复案例，冻结到报告快照。Top3 的第 1、2、3 项依次引用，少于三条时可循环复用，报告明确提示。筛选只依据语种，不把随机案例表述为针对该问题的自动推荐。同语种无案例时显示上传提示，不编造示例，也不自动翻译。新品咨询报告不使用该库，上传案例不改变其生成去重和快照。

同一来源和参数、同一案例库版本的报告继续复用已有任务；上传新增内容后可以生成新报告使用新库版本。暂停、恢复、失败重试、报告语种切换和重新导出不会重新选例，也不改写已有报告快照。旧报告不补入新案例。

存储位置是当前工作区数据目录下的 `excellent-case-library/library.json`。工作区 `.sqwb` 备份包含案例库及原文审计；恢复旧备份时，案例库也恢复到那个时间点。工作原件不会被移动。

Open **Excellent reply library** on the delivery page. Upload a UTF-8 CSV or JSON with the required fields `title`, `category`, `comment`, `reply`, and `language` (`zh` or `en`), plus an uploader name entered in the UI. English cases must use English text. All storage and validation are local; there is no model call. Staff determine which replies are excellent.

New ecommerce reports freeze up to three randomly selected cases per language. Directions may reuse a case when fewer than three are available. Missing cases are explicitly marked; no example is invented or translated. Existing reports retain their original references. Consultation reports do not use this library; uploads do not affect their snapshots or deduplication. Workspace backup and restore includes the library, original upload content and uploader/source audit.
