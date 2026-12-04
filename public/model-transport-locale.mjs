export const TRANSPORT_ERRORS=Object.freeze({
 MODEL_TRANSPORT_CHANGED:['连接方式已变化，请恢复原连接方式并测试连接，或重新生成交付任务；已有结果保留。','The connection method has changed. Restore and test the original method, or generate a new delivery. Saved results are retained.'],
 DELIVERY_CONNECTION_REQUIRED:['请先在模型设置中成功测试当前连接，再继续此操作。','Test the current connection successfully in Model settings before continuing.'],
 TLS_UNTRUSTED:['模型证书链不受信任。请联系管理员将公司根证书安装到 Windows 受信任证书库，或配置 NODE_EXTRA_CA_CERTS 后重启工作台；不要关闭证书校验。','The model certificate chain is not trusted. Ask your administrator to install the corporate root CA in the Windows trust store, or configure NODE_EXTRA_CA_CERTS and restart. Do not disable certificate verification.'],
 TLS_EXPIRED:['模型证书已过期或尚未生效。请检查电脑时间，并联系管理员更新网关证书。','The model certificate has expired or is not yet valid. Check your computer clock and ask the administrator to renew the gateway certificate.'],
 TLS_HOSTNAME:['模型证书与接口地址不匹配。请核对模型地址的主机名，并联系管理员修正证书。','The model certificate does not match the endpoint hostname. Check the model URL and ask the administrator to correct the certificate.'],
 PROXY_AUTHENTICATION:['代理服务器要求认证。请联系管理员检查代理凭据；这不是模型 API Key 错误。','The proxy requires authentication. Ask your administrator to check proxy credentials; this is not a model API key error.'],
 PROXY_CONNECTION:['无法连接代理服务器。请检查代理地址与端口，或在模型设置中显式切回 Java 连接并重启。','The proxy could not be reached. Check its address and port, or explicitly select the Java connection in Model settings and restart.'],
 CONNECT_TIMEOUT:['连接模型服务超时。请检查内网、VPN、防火墙及代理设置；增加模型生成超时不能解决连接超时。','The connection to the model service timed out. Check the intranet, VPN, firewall and proxy settings. Increasing the generation timeout does not fix a connection timeout.'],
 RESPONSE_TIMEOUT:['模型服务已连接，但等待响应超时。请稍后重试，或在模型设置中调整单次超时。','The model service was reached but its response timed out. Retry later or adjust the request timeout in Model settings.'],
 DNS_LOOKUP:['无法解析模型或代理主机名。请检查接口地址、公司网络或 VPN 的 DNS 设置。','The model or proxy hostname could not be resolved. Check the endpoint URL and the corporate network or VPN DNS settings.'],
 CONNECTION_REFUSED:['模型或代理端口拒绝连接。请检查地址、端口及服务是否运行。','The model or proxy port refused the connection. Check its address and port and whether the service is running.'],
 INVALID_ENGINE:['连接方式无效，请选择 Node 直连或 Java 兼容连接。','Select either the direct Node connection or the Java compatibility connection.'],
 TRANSPORT_STORAGE:['连接方式未能读取或保存，请检查数据目录中 .secrets/execution-engine.json 的权限与内容。','The connection preference could not be read or saved. Check .secrets/execution-engine.json in the data directory.'],
 TRANSPORT_OVERRIDE:['启动环境已指定连接方式。请先移除 QA_AI_ENGINE 环境设置，再修改本机选择。','The launch environment overrides the connection mode. Remove QA_AI_ENGINE before changing the saved preference.'],
});
export const TRANSPORT_EN=Object.freeze(Object.fromEntries(Object.values(TRANSPORT_ERRORS).map(([zh,en])=>[zh,en])));
