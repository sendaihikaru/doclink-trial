/* 書類リンクで送る（試作）：パスポートメーカーの画面に後から足して使う
 * ・書類の写しは、パスポートメーカーの「支援者に見てもらう」と同じ組み方（rirekiHTML など → 決まった形の木）で作る
 * ・写しはサーバーに送らず、リンクの # より後ろに入れる（pmlink.js）
 * ・写真は、リンクが上限に収まる範囲で、いちばんきれいな画質に自動で縮め直す
 * 本番のパスポートメーカーには入れていない。試作の確認用。
 */
(function (g) {
  'use strict';
  var DOCS = [['rireki', '履歴書'], ['keireki', '職務経歴書'], ['pass', '就労パスポート'], ['care', '私の障害について']];
  var CFG = { viewer: (g.PMLINK_VIEWER || new URL('doclink/view.html', location.href).href.split('#')[0].split('?')[0]), budget: 9500 };

  function docHTML(p, k) {
    var run = function () { return k === 'rireki' ? rirekiHTML(p) : k === 'keireki' ? keirekiHTML(p) : k === 'pass' ? passHTML(p) : navBookHTML(p); };
    return (k === 'rireki' && typeof pmtWith === 'function') ? pmtWith(run) : run();
  }
  // 画面と同じ幅で見えない所に組み、枠に収めてから木にする（docshare.js の dshDocSnap と同じ手順）
  function snap(p, k) {
    var W = k === 'pass' ? (typeof DOC_W_WIDE !== 'undefined' ? DOC_W_WIDE : 744) : (typeof DOC_W !== 'undefined' ? DOC_W : 640);
    var host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-30000px;top:0;width:' + W + 'px;visibility:hidden;pointer-events:none';
    host.innerHTML = '<div class="doc-out" style="width:' + W + 'px;background:#fff">' + docHTML(p, k) + '</div>';
    document.body.appendChild(host);
    try {
      try { if (typeof docFit === 'function') docFit(host); } catch (e) {}
      var root = host.firstElementChild.firstElementChild || host.firstElementChild;
      return { t: dshDocName(k), w: W, form: dshTree(root) };
    } finally { host.remove(); }
  }

  // ---- 写真を縮め直す ----
  var webpOk = (function () { try { var c = document.createElement('canvas'); c.width = c.height = 2; return c.toDataURL('image/webp').indexOf('data:image/webp') === 0; } catch (e) { return false; } })();
  function loadImg(url) { return new Promise(function (ok, ng) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = ng; im.src = url; }); }
  // toBlob は画面が隠れていると止まることがあるので、toDataURL（その場で返る）を使う
  function enc(im, w, h, type, q) {
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h);
    return PmLink.dataUrlBytes(c.toDataURL(type, q));
  }
  async function fitPhoto(prep, budget) {
    if (!prep.imgs.length) return { imgs: [], note: '' };
    var src = prep.imgs[0];
    var url = 'data:' + src.type + ';base64,' + btoa(Array.prototype.map.call(src.bytes, function (b) { return String.fromCharCode(b); }).join(''));
    var im = await loadImg(url);
    var dims = [[300, 400], [270, 360], [240, 320], [210, 280], [180, 240], [150, 200], [120, 160]];
    var types = webpOk ? ['image/webp', 'image/jpeg'] : ['image/jpeg'];
    var passes = [[0.85, 0.75, 0.65], [0.55, 0.5], [0.4, 0.3]]; // 画質を先に守り、足りなければ大きさを下げる
    for (var pi = 0; pi < passes.length; pi++) for (var di = 0; di < dims.length; di++) for (var qi = 0; qi < passes[pi].length; qi++) {
      var best = null;
      for (var ti = 0; ti < types.length; ti++) { var r = enc(im, dims[di][0], dims[di][1], types[ti], passes[pi][qi]); if (!best || r.bytes.length < best.bytes.length) best = r; }
      var imgs = [best].concat(prep.imgs.slice(1));
      if (PmLink.lengthOf(prep.z, imgs) <= budget) return { imgs: imgs, note: '写真 ' + dims[di][0] + '×' + dims[di][1] + '・' + (best.type === 'image/webp' ? 'WebP' : 'JPEG') + '・画質' + Math.round(passes[pi][qi] * 100) + '（' + (best.bytes.length / 1024).toFixed(1) + 'KB）' };
    }
    return { imgs: [], note: '上限が小さすぎて、写真が入りませんでした', warn: true };
  }

  // ---- リンクを作る：まとめて1本に入れば1本、入らなければ書類ごと ----
  async function make(p, keys, opt) {
    opt = opt || {};
    var budget = (opt.budget || CFG.budget);
    var base = (opt.viewer || CFG.viewer) + '#';
    var cv = (typeof cvOf2 === 'function') ? cvOf2(p) : (p.cv || {});
    var head = { v: 1, no: opt.no || '', name: String(cv.name || p.name || '').replace(/\s+/g, ' ').trim().slice(0, 40), at: new Date().toISOString() };
    var snaps = {}; keys.forEach(function (k) { snaps[k] = snap(p, k); });
    async function build(ks) {
      var obj = Object.assign({}, head, { docs: {} }); ks.forEach(function (k) { obj.docs[k] = snaps[k]; });
      var prep = await PmLink.prepare(obj);
      var room = budget - base.length;
      var ph = prep.imgs.length ? await fitPhoto(prep, room) : { imgs: [], note: '' };
      var url = base + PmLink.assemble(prep.z, ph.imgs);
      return { docs: ks, url: url, len: url.length, note: ph.note, warn: !!ph.warn || url.length > budget };
    }
    var all = await build(keys);
    if (!all.warn || keys.length === 1) return [all];
    var res = []; for (var i = 0; i < keys.length; i++) res.push(await build([keys[i]]));
    return res;
  }

  function message(no, docs, url) {
    var names = docs.map(function (k) { return dshDocName(k); }).join('・');
    return '【応募書類】' + (no ? no + ' ' : '') + names + '\n' + url + '\n※リンクを開くと書類が表示されます（中身はシゴピタのサーバーには保存されていません）';
  }

  g.PmSend = { DOCS: DOCS, CFG: CFG, snap: snap, make: make, message: message };
})(window);
