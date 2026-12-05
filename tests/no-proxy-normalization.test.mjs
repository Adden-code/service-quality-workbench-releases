import test from 'node:test';
import assert from 'node:assert/strict';
import * as launcher from '../packaging/portable-launch.mjs';
test('Node launch proxy exclusions are normalized and idempotent',()=>{
 assert.equal(typeof launcher.normalizeNoProxy,'function');
 for(const [value,expected] of [['','localhost,127.0.0.1,::1'],[' , , ','localhost,127.0.0.1,::1'],[' .corp.test, LOCALHOST, localhost,127.0.0.1, .corp.test,,','.corp.test,LOCALHOST,127.0.0.1,::1']]){
  assert.equal(launcher.normalizeNoProxy(value),expected);assert.equal(launcher.normalizeNoProxy(expected),expected);
 }
});
