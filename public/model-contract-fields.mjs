// Editable request options and server-frozen execution identity are different
// contracts. Share the lists so import consent cannot drop transport identity.
export const MODEL_CONFIG_FIELDS=Object.freeze(['baseUrl','model','authMode','timeoutMs','reasoningEffort','maxTokens','deploymentRevision','reasoningConfigVersion']);
export const MODEL_SNAPSHOT_FIELDS=Object.freeze([...MODEL_CONFIG_FIELDS,'executionTransport']);
export const modelConsentSnapshot=config=>Object.fromEntries(MODEL_SNAPSHOT_FIELDS.filter(key=>config?.[key]!==undefined).map(key=>[key,structuredClone(config[key])]));
