import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import { bindPaperFile } from '../src/lib/v2/paper-file.ts';
const anchor = () => ({ getAttribute(k) { return this[k] }, removeAttribute(k) { delete this[k] } });

test('download stores exact local JSON bytes and releases its object URL', async () => {
  const a = anchor();
  const json = JSON.stringify({ amountRaw: '10000000000000000000001', label: '모의' }, null, 2);
  assert.equal(bindPaperFile(null, json), undefined);
  const remove = bindPaperFile(a, json);
  const url = a.href;
  assert.ok(url.startsWith('blob:'));
  const file = resolveObjectURL(url);
  assert.match(file.type, /^application\/json/);
  assert.equal(await file.text(), json);
  remove();
  assert.equal(a.href, undefined);
  assert.equal(resolveObjectURL(url), undefined);
});

test('cleaning up the old outcome cannot invalidate the next outcome', async () => {
  const a = anchor();
  const first = bindPaperFile(a, '"reviewed"');
  const old = a.href;
  const second = bindPaperFile(a, '"follow-up"');
  first();
  assert.equal(resolveObjectURL(old), undefined);
  assert.equal(await resolveObjectURL(a.href).text(), '"follow-up"');
  second();
  assert.equal(a.href, undefined);
});

