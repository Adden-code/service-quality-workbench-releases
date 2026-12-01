// Local format validation only; old binary Excel files are never sent for mapping.
export const LEGACY_XLS_GUIDANCE='旧版.xls文件暂不支持。请在Excel或WPS中选择“另存为”，将文件类型设为Excel工作簿（.xlsx），保存后重新上传；仅修改文件后缀无效。';
export const isLegacyXlsFile=name=>typeof name==='string'&&/\.xls$/i.test(name);
export function rejectLegacyXls(name,bytes){
 const oleSignature=[0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1];
 if(isLegacyXlsFile(name)||bytes?.length>=oleSignature.length&&oleSignature.every((value,index)=>bytes[index]===value))throw new Error(LEGACY_XLS_GUIDANCE);
}
