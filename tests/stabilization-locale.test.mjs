import test from 'node:test';
import assert from 'node:assert/strict';
import {setLocale,getLocale,translateError} from '../public/i18n.mjs';
import {errorLocaleCoverage} from '../scripts/error-locale-coverage.mjs';
import {TRANSPORT_ERRORS} from '../public/model-transport-locale.mjs';

test('storage integrity and connection guidance have specific English messages',()=>{
 const before=getLocale();setLocale('en');try{
  const rows=errorLocaleCoverage().rows.filter(row=>row.files.some(file=>/^server\/(workspace-integrity|workspace-mutation-validation|execution-transport|model-network-errors)\.mjs:/.test(file)));
  assert.ok(rows.length>30);assert.deepEqual(rows.filter(row=>!row.covered),[]);
  for(const [original,expected] of Object.values(TRANSPORT_ERRORS))assert.equal(translateError(original),expected);
 }finally{setLocale(before);}
});
