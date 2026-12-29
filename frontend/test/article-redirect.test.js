import test from 'node:test';
import assert from 'node:assert/strict';
import { articleRedirect, redirectArticleRequest } from '../src/utils/articleRedirect.js';

test('legacy article links retain slugs, edit paths, query and fragments', () => {
  for (const suffix of ['', '/', '/write', '/toan-9', '/toan-9/edit', '?manage=true', '?q=hoc&page=2#abc']) {
    assert.equal(articleRedirect('/new'+suffix), '/bai-viet'+suffix);
  }
  for (const path of ['/newsletter','/admin/exams/new','/admin/lessons/new','/api/articles/dot','/bai-viet']) {
    assert.equal(articleRedirect(path), null);
  }
});

test('legacy page redirects at HTTP level when using Vite', () => {
  let sent;
  const res = { writeHead(status, headers) { sent = {status, headers}; }, end() {} };
  redirectArticleRequest({method:'GET', url:'/new/hoc-toan?page=2'}, res, assert.fail);
  assert.deepEqual(sent, {status:301, headers:{Location:'/bai-viet/hoc-toan?page=2'}});
});
