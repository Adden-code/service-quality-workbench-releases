import {checkNativeProse} from './native-language-validation.mjs';

const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/** A display hint only: scripts and conservative English evidence never verify
 * an AI result, change its saved assurance, or authorize a translation. */
export function originalReasonLabel(value,locale='zh'){
 const text=String(value??''),en=locale==='en',languages=[];
 const latin=text.replace(/[^\p{Script=Latin}\p{N}\p{P}\p{Z}]/gu,' ');
 if(checkNativeProse(latin,'en').status==='verified')languages.push(en?'English':'英语');
 else if(/\p{Script=Latin}/u.test(text))languages.push(en?'Language unverified':'语种待核实');
 const japanese=/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text);
 for(const [pattern,english,chinese] of [
  [/\p{Script=Han}/u,japanese?'Japanese':'Chinese',japanese?'日语':'中文'],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u,'Japanese','日语'],
  [/\p{Script=Thai}/u,'Thai','泰语'],[/\p{Script=Hangul}/u,'Korean','韩语'],
  [/\p{Script=Arabic}/u,'Arabic script','阿拉伯文字'],[/\p{Script=Cyrillic}/u,'Cyrillic script','西里尔文字'],
  [/\p{Script=Devanagari}/u,'Devanagari script','天城文字'],
 ])if(pattern.test(text)&&!languages.includes(en?english:chinese))languages.push(en?english:chinese);
 const language=languages.join('/')||(en?'Language unverified':'语种待核实');
 return en?`Original reason (${language})`:`原始理由（${language}）`;
}
export function originalReasonText(value,locale){return `${originalReasonLabel(value,locale)}: ${String(value??'')}`;}
export function originalReasonContent(value,locale){return `<span class="ai-reason-original-label">${escape(originalReasonLabel(value,locale))}</span>: <span data-business-original dir="auto" style="white-space:pre-wrap;overflow-wrap:anywhere">${escape(value)}</span>`;}
