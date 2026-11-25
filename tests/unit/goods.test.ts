import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseGoodsCsv,goodsCsvCell,csvPrice} from '../../packages/contracts/src/goods';
test('goods CSV handles quoting, BOM and CRLF and protects exported spreadsheet text',()=>{
 assert.deepEqual(parseGoodsCsv('\uFEFFa,b\r\n"one,two","quote""here"\r\n'),[['a','b'],['one,two','quote"here']]);assert.deepEqual(parseGoodsCsv('a,b\n"line\nbreak",value'),[['a','b'],['line\nbreak','value']]);assert.throws(()=>parseGoodsCsv('a,b\n"unclosed'));assert.throws(()=>parseGoodsCsv('a,b\n"closed"junk,x'));assert.equal(goodsCsvCell('=SUM(1,2)'), '"\'=SUM(1,2)"');assert.equal(csvPrice('0.29'),29);assert.throws(()=>csvPrice('1.001'));
});
