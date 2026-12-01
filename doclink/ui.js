/* 試作の画面：「持っている PDF を取り込む」と「書類リンクで送る」
 * パスポートメーカーの画面に後から足す（URL に ?doclink=1 があるときだけボタンが出る）。
 * PDF も書類も、この端末の外には送らない。リンクの中身は # の後ろだけ。
 */
(function (g) {
  'use strict';
  var CSS = [
    '.dl-fab{position:fixed;right:16px;bottom:88px;z-index:9998;display:flex;flex-direction:column;gap:8px}',
    '.dl-fab button{font:inherit;font-weight:700;font-size:14px;border:0;border-radius:999px;padding:12px 16px;color:#fff;background:#2f7d4f;box-shadow:0 3px 0 #1f5a37,0 6px 16px rgba(0,0,0,.18);cursor:pointer}',
    '.dl-fab button.sub{background:#fff;color:#2f7d4f;border:2px solid #2f7d4f;box-shadow:0 3px 0 #cfe3d6}',
    '.dl-mask{position:fixed;inset:0;z-index:9999;background:rgba(20,28,24,.45);display:flex;align-items:flex-end;justify-content:center}',
    '@media(min-width:720px){.dl-mask{align-items:center}}',
    '.dl-sheet{background:#fff;width:min(680px,100%);max-height:92vh;overflow:auto;border-radius:16px 16px 0 0;padding:18px 16px 22px;font-size:15px;line-height:1.7;color:#1f2328}',
    '@media(min-width:720px){.dl-sheet{border-radius:16px}}',
    '.dl-h{font-size:18px;font-weight:700;margin:0 0 4px}.dl-h::before{content:"♢ ";color:#2f7d4f}',
    '.dl-lead{font-size:13px;color:#5b6470;margin:0 0 12px}',
    '.dl-trial{font-size:11px;font-weight:700;color:#fff;background:#c0582b;border-radius:4px;padding:1px 6px;margin-left:6px;vertical-align:2px}',
    '.dl-btn{display:block;width:100%;font:inherit;font-weight:700;font-size:16px;color:#fff;background:#2f7d4f;border:0;border-radius:10px;padding:13px;margin-top:10px;cursor:pointer;box-shadow:0 3px 0 #1f5a37}',
    '.dl-btn.line{background:#06c755;box-shadow:0 3px 0 #04913e}',
    '.dl-btn.ghost{background:#fff;color:#2f7d4f;border:2px solid #2f7d4f;box-shadow:none}',
    '.dl-btn:disabled{opacity:.55}',
    '.dl-file{display:block;border:2px dashed #9cc3aa;border-radius:12px;padding:18px;text-align:center;color:#2f7d4f;font-weight:700;cursor:pointer;background:#f4faf6}',
    '.dl-row{border:1px solid #dde3da;border-radius:10px;padding:8px 10px;margin:8px 0}',
    '.dl-row .k{display:flex;justify-content:space-between;align-items:center;font-size:13px;font-weight:700;margin-bottom:4px}',
    '.dl-ok{color:#2f7d4f;font-size:12px}.dl-ng{color:#b3261e;font-size:12px}',
    '.dl-row input,.dl-row textarea{width:100%;box-sizing:border-box;font:inherit;font-size:15px;border:1px solid #c9d1c6;border-radius:8px;padding:6px 8px}',
    '.dl-row.miss{border-color:#efb7b2;background:#fff7f6}',
    '.dl-photo{display:flex;gap:12px;align-items:center}.dl-photo img{width:72px;height:96px;object-fit:cover;border:1px solid #ccc}',
    '.dl-msg{background:#fff7f6;border:1px solid #efb7b2;border-radius:10px;padding:12px;margin:10px 0;font-size:14px}',
    '.dl-chk{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0}',
    '.dl-chk label{border:2px solid #c9d1c6;border-radius:999px;padding:6px 12px;font-size:14px;cursor:pointer}',
    '.dl-chk input{margin-right:4px}',
    '.dl-res{border:1px solid #dde3da;border-radius:10px;padding:10px;margin-top:10px}',
    '.dl-res b{font-size:14px}.dl-res small{display:block;color:#5b6470;font-size:12px}',
    '.dl-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.dl-acts a,.dl-acts button{flex:1;text-align:center;text-decoration:none;font:inherit;font-weight:700;font-size:14px;padding:9px;border-radius:8px;border:2px solid #2f7d4f;color:#2f7d4f;background:#fff;cursor:pointer}',
    '.dl-acts a.line{background:#06c755;border-color:#06c755;color:#fff}',
    '.dl-x{float:right;font:inherit;font-size:22px;border:0;background:none;cursor:pointer;color:#5b6470;line-height:1}'
  ].join('\n');

  var ORDER_R = ['name', 'kana', 'birth', 'sex', 'zip', 'pref', 'addr', 'kanaAddr', 'tel', 'mail', 'edu', 'work', 'lic', 'motive', 'pr', 'hope'];
  var ORDER_K = ['summary', 'detail', 'skill', 'pr'];
  var MULTI = { motive: 1, pr: 1, hope: 1, summary: 1, detail: 1, skill: 1 };
  var HIST = { edu: 1, work: 1, lic: 1 };

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function person() {
    var p = (typeof selfP === 'function' && selfP()) || g.__DL_PERSON || null;
    // まだ自分の記録がないとき（初めて開いた人）は、パスポートメーカーと同じやり方で作る
    if (!p && typeof addPerson === 'function') { try { addPerson(''); p = selfP(); } catch (e) {} }
    return p;
  }
  function close() { var m = document.getElementById('dl-mask'); if (m) m.remove(); document.body.style.overflow = ''; }
  function open(build) {
    close();
    var mask = el('div', 'dl-mask'); mask.id = 'dl-mask';
    var sh = el('div', 'dl-sheet'); sh.setAttribute('role', 'dialog'); sh.setAttribute('aria-modal', 'true');
    var x = el('button', 'dl-x', '×'); x.type = 'button'; x.setAttribute('aria-label', '閉じる'); x.onclick = close;
    sh.appendChild(x); build(sh); mask.appendChild(sh);
    mask.addEventListener('click', function (e) { if (e.target === mask) close(); });
    document.body.appendChild(mask); document.body.style.overflow = 'hidden';
  }
  function histText(rows) { return (rows || []).map(function (r) { return (r.y ? r.y + '-' + r.m + ' ' : '') + r.t; }).join('\n'); }
  function histParse(t) { return String(t || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean).map(function (s) { var m = /^(\d{4})-(\d{1,2})\s+(.*)$/.exec(s); return m ? { y: m[1], m: String(+m[2]), t: m[3] } : { y: '', m: '', t: s }; }); }

  // ---------- 取り込む ----------
  function openImport() {
    open(function (sh) {
      sh.appendChild(el('p', 'dl-h', '持っている履歴書・職務経歴書を取り込む'));
      sh.lastChild.appendChild(el('span', 'dl-trial', '試作'));
      sh.appendChild(el('p', 'dl-lead', 'PDF を選ぶと、この端末の中だけで文字を読み取って、パスポートメーカーの欄に入れます。PDF はどこにも送りません。読み取れた内容は、入れる前に確かめて直せます。'));
      var lab = el('label', 'dl-file', 'PDF を選ぶ');
      var inp = el('input'); inp.type = 'file'; inp.accept = 'application/pdf,.pdf'; inp.hidden = true; lab.appendChild(inp);
      sh.appendChild(lab);
      var box = el('div'); sh.appendChild(box);
      inp.addEventListener('change', async function () {
        var f = inp.files && inp.files[0]; if (!f) return;
        box.textContent = ''; box.appendChild(el('p', 'dl-lead', '読み取っています…'));
        try { var r = await PmImport.importPdf(await f.arrayBuffer()); showResult(box, r); }
        catch (e) { box.textContent = ''; var m = el('div', 'dl-msg', 'この PDF は読み取れませんでした。パスワードのかかった PDF や、壊れた PDF のことがあります。'); box.appendChild(m); }
      });
    });
  }
  g.__dlShowResult = function (r) { openImport(); var sh = document.querySelector('#dl-mask .dl-sheet'); showResult(sh.lastChild, r); };

  function showResult(box, r) {
    box.textContent = '';
    if (!r.ok) {
      box.appendChild(el('div', 'dl-msg', r.reason === 'notext'
        ? 'この PDF には文字の情報が入っていないため、読み取れませんでした。紙をスキャンした PDF や、写真から作った PDF のときに起こります。お手数ですが、パスポートメーカーで入力してください。'
        : 'この PDF は読み取れませんでした。'));
      return;
    }
    var cv = r.cv, L = PmImport.LABELS, keys = r.kind === 'keireki' ? ORDER_K : ORDER_R;
    box.appendChild(el('p', 'dl-lead', (r.kind === 'keireki' ? '職務経歴書' : '履歴書') + 'として読み取りました。赤い欄は読み取れなかった欄です。中身を確かめて、違うところは直してください。'));
    var inputs = {};
    if (r.kind === 'rireki') {
      var pr = el('div', 'dl-row' + (cv.photo ? '' : ' miss'));
      var k = el('div', 'k'); k.appendChild(el('span', null, '証明写真')); k.appendChild(el('span', cv.photo ? 'dl-ok' : 'dl-ng', cv.photo ? '読めた' : '見つからない'));
      pr.appendChild(k);
      if (cv.photo) { var ph = el('div', 'dl-photo'); var im = el('img'); im.src = cv.photo; im.alt = '取り込んだ写真'; ph.appendChild(im); ph.appendChild(el('span', 'dl-lead', 'PDF の中の写真を切り出しました。')); pr.appendChild(ph); }
      box.appendChild(pr);
    }
    keys.forEach(function (key) {
      var v = cv[key]; var has = Array.isArray(v) ? v.length : !!v;
      if (!has && (key === 'pr' && r.kind === 'rireki')) return; // 履歴書の自己PRは、志望動機の欄にまとまっていることが多い
      var row = el('div', 'dl-row' + (has ? '' : ' miss'));
      var k2 = el('div', 'k'); k2.appendChild(el('span', null, L[key] || key)); k2.appendChild(el('span', has ? 'dl-ok' : 'dl-ng', has ? '読めた' : '読み取れなかった'));
      row.appendChild(k2);
      var f;
      if (HIST[key]) { f = el('textarea'); f.rows = Math.max(3, (v || []).length + 1); f.value = histText(v); f.placeholder = '1行に1つ。「2015-3 〇〇高等学校 卒業」の形'; }
      else if (MULTI[key]) { f = el('textarea'); f.rows = 4; f.value = v || ''; }
      else { f = el('input'); f.value = v || ''; if (key === 'birth') f.placeholder = '例：1999-08-21'; }
      inputs[key] = f; row.appendChild(f); box.appendChild(row);
    });
    var go = el('button', 'dl-btn', 'この内容でパスポートメーカーに入れる'); go.type = 'button';
    go.onclick = function () {
      var out = {};
      Object.keys(inputs).forEach(function (key) { var v = inputs[key].value; out[key] = HIST[key] ? histParse(v) : v.trim(); });
      if (cv.photo) out.photo = cv.photo;
      var p = person(); if (!p) { alert('入れる先の人が見つかりません'); return; }
      PmImport.apply(p, out);
      try { if (typeof pjTouch === 'function') pjTouch(); if (typeof render === 'function') render(); } catch (e) {}
      box.textContent = '';
      box.appendChild(el('div', 'dl-row', '入れました。パスポートメーカーの書類の画面で、見た目を確かめられます。'));
      var nx = el('button', 'dl-btn line', 'このまま書類リンクで送る'); nx.type = 'button'; nx.onclick = openSend; box.appendChild(nx);
    };
    box.appendChild(go);
  }

  // ---------- 書類リンクで送る ----------
  function openSend() {
    open(function (sh) {
      sh.appendChild(el('p', 'dl-h', '書類リンクで送る')); sh.lastChild.appendChild(el('span', 'dl-trial', '試作'));
      sh.appendChild(el('p', 'dl-lead', '書類をリンクにして、会社の LINE に送ります。書類の中身はリンクの中だけに入り、シゴピタのサーバーには送られません。'));
      var me = person(), meCv = me ? ((typeof cvOf2 === 'function') ? cvOf2(me) : (me.cv || {})) : {};
      if (!meCv.name && typeof mhPerson === 'function' && g.PmTest) {
        sh.appendChild(el('p', 'dl-lead', 'まだ書類の中身が入っていません。パスポートメーカーで入力するか、下のボタンで見本の人（架空）の中身を入れて試せます。'));
        var smp = el('button', 'dl-btn ghost', '見本の人（架空）の中身を入れて試す'); smp.type = 'button';
        smp.onclick = function () { var s0 = PmTest.samplePerson('aoi'); me.cv = JSON.parse(JSON.stringify(s0.cv)); ['pass', 'free', 'nb', 'navdoc', 'asmt'].forEach(function (k) { if (s0[k]) me[k] = JSON.parse(JSON.stringify(s0[k])); }); try { if (typeof pjTouch === 'function') pjTouch(); } catch (e) {} openSend(); };
        sh.appendChild(smp);
      }
      var noRow = el('div', 'dl-row'); noRow.appendChild(el('div', 'k', '受付番号（試作では手で入れます）'));
      var no = el('input'); no.value = 'SP-4F7K'; noRow.appendChild(no); sh.appendChild(noRow);
      var chk = el('div', 'dl-chk'); var boxes = {};
      PmSend.DOCS.forEach(function (d, i) { var l = el('label'); var c = el('input'); c.type = 'checkbox'; c.checked = i < 2; boxes[d[0]] = c; l.appendChild(c); l.appendChild(document.createTextNode(d[1])); chk.appendChild(l); });
      sh.appendChild(chk);
      var mk = el('button', 'dl-btn', 'リンクを作る'); mk.type = 'button'; sh.appendChild(mk);
      var res = el('div'); sh.appendChild(res);
      mk.onclick = async function () {
        var keys = Object.keys(boxes).filter(function (k) { return boxes[k].checked; });
        if (!keys.length) return;
        mk.disabled = true; mk.textContent = '作っています…'; res.textContent = '';
        try {
          var links = await PmSend.make(person(), keys, { no: no.value.trim() });
          links.forEach(function (L) {
            var msg = PmSend.message(no.value.trim(), L.docs, L.url);
            var b = el('div', 'dl-res');
            b.appendChild(el('b', null, L.docs.map(function (k) { return dshDocName(k); }).join('・')));
            b.appendChild(el('small', null, 'リンクの長さ ' + L.len.toLocaleString() + ' 字' + (L.note ? '／' + L.note : '') + (L.warn ? '（長すぎます）' : '')));
            var acts = el('div', 'dl-acts');
            var a1 = el('a', 'line', 'LINEで送る'); a1.href = 'https://line.me/R/share?text=' + encodeURIComponent(msg); a1.rel = 'noopener noreferrer';
            var a2 = el('a', null, '開いてみる'); a2.href = L.url; a2.target = '_blank'; a2.rel = 'noopener noreferrer';
            var a3 = el('button', null, 'コピー'); a3.type = 'button';
            a3.onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(msg) : Promise.reject()).then(function () { a3.textContent = 'コピーしました'; }, function () { a3.textContent = 'コピーできません'; }); };
            acts.appendChild(a1); acts.appendChild(a2); acts.appendChild(a3);
            if (navigator.share) { var a4 = el('button', null, 'ほかのアプリ'); a4.type = 'button'; a4.onclick = function () { navigator.share({ text: msg }).catch(function () {}); }; acts.appendChild(a4); }
            b.appendChild(acts); res.appendChild(b);
          });
        } catch (e) { res.appendChild(el('div', 'dl-msg', 'リンクを作れませんでした：' + e.message)); }
        mk.disabled = false; mk.textContent = 'リンクを作る';
      };
    });
  }

  function mount() {
    if (document.getElementById('dl-fab')) return;
    var st = el('style'); st.textContent = CSS; document.head.appendChild(st);
    var fab = el('div', 'dl-fab'); fab.id = 'dl-fab';
    var b1 = el('button', 'sub', 'PDFを取り込む'); b1.type = 'button'; b1.onclick = openImport;
    var b2 = el('button', null, '書類リンクで送る'); b2.type = 'button'; b2.onclick = openSend;
    fab.appendChild(b1); fab.appendChild(b2); document.body.appendChild(fab);
  }
  g.DocLinkUI = { mount: mount, openImport: openImport, openSend: openSend };
  if (g.DOCLINK_FORCE || /[?&]doclink=1/.test(location.search)) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount(); }
})(window);
