// Match only the legacy article root, never /admin/exams/new or /newsletter.
export function articleRedirect(url) {
  return /^\/new(?=\/|\?|#|$)/i.test(url) ? url.replace(/^\/new/i, '/bai-viet') : null;
}

export function redirectArticleRequest(req, res, next) {
  const target = articleRedirect(req.url);
  if (!target || !['GET', 'HEAD'].includes(req.method)) return next();
  res.writeHead(301, { Location: target });
  res.end();
}
