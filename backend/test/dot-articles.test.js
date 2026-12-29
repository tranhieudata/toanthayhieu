const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const mongoose = require('mongoose');
const express = require('express');
const jwt = require('jsonwebtoken');
const { prepareArticle } = require('../src/utils/dotArticle');
const ArticleKey = require('../src/models/ArticleKey');
const Article = require('../src/models/Article');
const User = require('../src/models/User');

const input = {
  title: 'Đường trung bình của tam giác',
  content: '## Định nghĩa\nNối hai trung điểm.\n### Ví dụ\n- **Áp dụng** $x^2$\n- [Đọc thêm](/new/toan-8)',
};

test('Dot renders only supported markup, validates fields and fills metadata', () => {
  const article = prepareArticle(input);
  assert.match(article.content, /<h2>Định nghĩa<\/h2>/);
  assert.match(article.content, /<strong>Áp dụng<\/strong>/);
  assert.ok(article.content.includes('<a href="/new/toan-8">Đọc thêm</a>'));
  assert.ok(article.content.includes('$x^2$'));
  assert.ok(article.seoDescription.startsWith('Nối hai trung điểm.'));
  assert.equal(article.seoTitle, input.title);
  assert.ok(prepareArticle({ content: 'từ '.repeat(100) }).seoDescription.length <= 160);
  assert.ok(!prepareArticle({ content: '<div>HTML</div>' }).content.includes('<div>'));
  for (const fields of [{content:''}, {content:'## Chỉ có tiêu đề'}, {author:'other'}, {category:'bad'}, {title:42}]) {
    assert.throws(() => prepareArticle({ ...input, ...fields }));
  }
});

test('Dot keeps image positions and captions out of SEO excerpts', () => {
  const article = prepareArticle({ ...input, content: [
    '![Hình "ABC"](https://example.org/a.png?a=1&b=2 "Minh họa <ABC>")',
    'Lời giải',
    '![Đồ thị](/uploads/math.jpg)',
  ].join('\n') });
  assert.equal(article.excerpt, 'Lời giải');
  assert.equal(article.seoDescription, 'Lời giải');
  assert.equal(article.content, '<p><img src="https://example.org/a.png?a=1&amp;b=2" alt="Hình &quot;ABC&quot;"></p><p><em>Minh họa &lt;ABC&gt;</em></p>\n<p>Lời giải</p>\n<p><img src="/uploads/math.jpg" alt="Đồ thị"></p>');
  for (const value of ['javascript:bad', '/uploads/../other', 'data:text/plain,text', 'http://example.org/a.png', 'https://example.org/"bad']) {
    assert.throws(() => prepareArticle({ ...input, content:'Ví dụ\n![ảnh](' + value + ')' }));
  }
});

test('Dot article API grants only the selected permissions', { timeout: 30000 }, async () => {
  process.env.JWT_SECRET = 'dot-test-only';
  const database = 'dot_articles_test_' + Date.now() + '_' + process.pid;
  let server;
  try {
    await mongoose.connect('mongodb://127.0.0.1:27017/' + database, { serverSelectionTimeoutMS: 4000 });
    await Promise.all([User.init(), ArticleKey.init(), Article.init()]);
    const admin = await User.create({name:'Admin', email:'admin@example.invalid', role:'admin'});
    const student = await User.create({name:'Student', email:'student@example.invalid'});
    const adminJwt = jwt.sign({id:admin._id}, process.env.JWT_SECRET);
    const app = express();
    app.use(express.json());
    app.use('/api/articles', require('../src/routes/articles'));
    server = await new Promise(resolve => { const s = app.listen(0,'127.0.0.1',() => resolve(s)); });
    const base = 'http://127.0.0.1:' + server.address().port + '/api/articles';
    async function call(path, token, body, expected, method = 'POST') {
      const res = await fetch(base + path, {
        method, headers:{'Content-Type':'application/json', ...(token && {Authorization:'Bearer ' + token})},
        body: body && JSON.stringify(body),
      });
      const result = res.status === 204 ? null : await res.json();
      assert.equal(res.status, expected, path + ': ' + result?.message);
      return result;
    }
    const keyPath = '/dot/key';
    await call(keyPath, jwt.sign({id:student._id},process.env.JWT_SECRET), {canPublish:true},403);
    await call('/dot',null,input,401);
    await call('/dot',adminJwt,input,401);
    const first = await call(keyPath,adminJwt,{canPublish:false},201);
    const info = await call(keyPath,adminJwt,null,200,'GET');
    assert.ok(info.active && !info.canPublish && !info.token && !info.digest);
    assert.notEqual((await ArticleKey.findById(admin._id).select('+digest')).digest,first.token);
    await call('/dot/verify',first.token,{},200);
    const upload = async (token, bytes, expected) => {
      const body = new FormData();
      body.append('file', new Blob([bytes], {type:'image/png'}), 'example.png');
      const result = await fetch(base + '/dot/images', { method:'POST', headers:{Authorization:'Bearer ' + token}, body });
      assert.equal(result.status, expected);
      return result.json();
    };
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
    await upload('bad-key', png, 401);
    await upload(first.token, Buffer.from('not a png image'), 415);
    await upload(first.token, Buffer.alloc(5*1024*1024+1), 413);
    const { url } = await upload(first.token, png, 201);
    assert.match(url, /^\/uploads\/article-[a-f0-9]{40}\.png$/);
    const file = path.join(__dirname, '..', url);
    try {
      assert.deepEqual(await fs.readFile(file), png);
      const withImage = { ...input, slug:'test-image', content:input.content + '\n![Hình vẽ](' + url + ' "Ví dụ")' };
      const rendered = await call('/dot/preview', first.token, withImage, 200);
      assert.ok(rendered.content.includes('<img src="' + url + '" alt="Hình vẽ">'));
      const created = await call('/dot', first.token, withImage, 201);
      assert.equal(created.content, rendered.content);
      await call('/'+created._id, adminJwt, null, 200, 'DELETE');
    } finally { await fs.unlink(file); }
    const preview = await call('/dot/preview',first.token,input,200);
    assert.equal(preview.slug,'duong-trung-binh-cua-tam-giac');
    assert.equal(await Article.countDocuments(),0);
    await call('/dot',first.token,{...input,status:'published'},403);
    await call('/dot',first.token,{...input,author:student._id},400);
    const draft = await call('/dot',first.token,input,201);
    assert.equal(draft.status,'draft');
    assert.equal(draft.author,String(admin._id));
    await call('/'+draft.slug,null,null,404,'GET');
    await call('/dot',first.token,input,409);
    await call('/dot/preview',first.token,input,409);
    const second = await call(keyPath,adminJwt,{canPublish:true},201);
    await call('/dot',first.token,input,401);
    await call('/'+draft._id,second.token,input,401,'PUT');
    await call('/'+draft._id,second.token,null,401,'DELETE');
    const published = await call('/dot',second.token,{...input,status:'published',slug:'toan-8',seoDescription:'Mô tả riêng'},201);
    assert.ok(published.publishedAt);
    const publicArticle = await call('/toan-8',null,null,200,'GET');
    assert.equal(publicArticle.seoDescription,'Mô tả riêng');
    assert.equal(publicArticle.content,preview.content);
    await User.updateOne({_id:admin._id}, {$set:{isActive:false}});
    await call('/dot/verify',second.token,{},401);
    await User.updateOne({_id:admin._id}, {$set:{isActive:true}});
    await call(keyPath,adminJwt,null,204,'DELETE');
    await call('/dot/verify',second.token,{},401);
    const third = await call(keyPath,adminJwt,{canPublish:false},201);
    await ArticleKey.updateOne({_id:admin._id}, {$set:{expiresAt:new Date(0)}});
    await call('/dot/verify',third.token,{},401);
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    if (mongoose.connection.db?.databaseName === database && /^dot_articles_test_\d+_\d+$/.test(database)) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
});
