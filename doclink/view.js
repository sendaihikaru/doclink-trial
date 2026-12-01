(function () {
  'use strict';
  var out = document.getElementById('pv-out');
  var btn = document.getElementById('pv-print');
  var ORDER = ['rireki', 'keireki', 'pass', 'care'];
  var PRINT_W = 718; // A4 の左右 10mm を除いた幅（px）

  function msg(title, lines) {
    out.textContent = '';
    var box = document.createElement('div'); box.className = 'pv-msg';
    var h = document.createElement('h2'); h.textContent = title; box.appendChild(h);
    lines.forEach(function (t) { var p = document.createElement('p'); p.textContent = t; box.appendChild(p); });
    out.appendChild(box);
  }

  function fit() {
    out.querySelectorAll('.pv-doc').forEach(function (d) {
      d.style.zoom = '1';
      var z = Math.min(1, (out.clientWidth - 8) / d.offsetWidth);
      d.style.zoom = String(z);
      var w = Number(d.dataset.w) || 640;
      d.style.setProperty('--pz', String(PRINT_W / w));
    });
  }

  async function main() {
    var hash = location.hash.replace(/^#/, '');
    if (!hash) { msg('書類が入っていません', ['送られてきたリンクを、最後まで全部コピーして開いてください。']); return; }
    var r; try { r = await PmLink.unpack(hash); } catch (e) { r = { ok: false }; }
    if (!r.ok) { msg('リンクが途中で切れているようです', ['届いたリンクの長さ：' + hash.length.toLocaleString() + ' 字', '送るときに、リンクの後ろの部分が切れた可能性があります。応募した人に、もう一度送ってもらってください。']); return; }
    if (r.kind === 'T') { msg('長さの試し：正しく届きました', [hash.length.toLocaleString() + ' 字のリンクが、途中で切れずに届いています。']); out.querySelector('h2').style.color = '#2f7d4f'; return; }
    var d = r.data || {}, docs = d.docs || {};
    out.textContent = '';
    var names = [];
    ORDER.forEach(function (k) {
      var s = docs[k]; if (!s || !s.form) return;
      var w = Math.max(320, Math.min(1000, Number(s.w) || 640));
      var wrap = document.createElement('section'); wrap.className = 'pv-doc'; wrap.dataset.w = String(w); wrap.style.width = w + 'px';
      var inner = document.createElement('div'); inner.className = 'doc-out'; inner.style.width = w + 'px';
      // 書類の木は、決まったタグ・印・書き方だけで組み立てる（中身を HTML として読まない：docshare/core.js）
      var el = dshBuild(s.form, document, null);
      if (el) inner.appendChild(el);
      wrap.appendChild(inner); out.appendChild(wrap);
      names.push(dshDocName(k));
    });
    if (!names.length) { msg('書類が入っていません', []); return; }
    var nm = String(d.name || '').replace(/\s+/g, '');
    document.title = [d.no, names.join('・'), nm].filter(Boolean).join('_');
    btn.hidden = false;
    fit();
  }
  btn.addEventListener('click', function () { window.print(); });
  window.addEventListener('resize', fit);
  window.addEventListener('beforeprint', function () { out.querySelectorAll('.pv-doc').forEach(function (d) { d.style.zoom = ''; }); });
  window.addEventListener('afterprint', fit);
  window.addEventListener('hashchange', function () { location.reload(); });
  main();
})();
