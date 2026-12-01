// Helper calls use Stage 2 model execution as well. Keep Stage 1 builds gated;
// delivery remains a Stage 3 feature, independently of workspace readiness.
const helpers=new Set(['/api/scene-config/prepare','/api/rules/prepare','/api/imports/prepare-mapping','/api/conversations/clean']);
export function nativeRouteStage(pathname,stage){
 if(helpers.has(pathname)||/^\/api\/(?:ai|tasks\/[^/]+\/ai)(?:\/|$)/.test(pathname))return stage;
 if(/^\/api\/(?:report-jobs|translation-jobs)(?:\/|$)/.test(pathname))return stage>=3?stage:1;
 return 1;
}
