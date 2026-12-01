import test from 'node:test';
import assert from 'node:assert/strict';
import {ERROR_AUX01131_EN} from '../public/error-aux01131-en.mjs';

test('01131 auxiliary error dictionary preserves every placeholder and provides 208 English messages',()=>{
 assert.equal(Object.keys(ERROR_AUX01131_EN).length,208);assert.equal(Object.isFrozen(ERROR_AUX01131_EN),true);
 for(const [source,target]of Object.entries(ERROR_AUX01131_EN)){
  assert.ok(target.trim(),source);assert.doesNotMatch(target,/\p{Script=Han}/u,source);
  assert.deepEqual(target.match(/\{\d+\}/g)||[],source.match(/\{\d+\}/g)||[],source);
 }
});
