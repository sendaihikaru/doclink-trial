/* 持っている履歴書・職務経歴書の PDF を、パスポートメーカーの入力に取り込む（試作）
 * ・PDF はこの端末の中だけで読む（pdf.js。パスポートメーカーが JEED のシートを読むのと同じ部品）。どこにも送らない
 * ・文字の層がない PDF（紙をスキャンしたもの・写真）は読めない → そう伝える
 * ・読めた欄と読めなかった欄を返し、本人に確かめてもらってから入れる
 */
(function (g) {
  'use strict';

  // ---------- 文字をそろえる ----------
  // NFKC：全角の数字・英字を半角に、Word などの PDF に混じる「康熙部首」（⽉ ⽇ ⽣ など）を普通の漢字に
  // NFKC でも直らない「部首補助」の字（⻄ ⻘ ⻑ など。PDF の文字の層に混じる）
  var RAD = { '⺟': '母', '⺠': '民', '⻄': '西', '⻘': '青', '⻑': '長', '⻝': '食', '⻤': '鬼', '⻨': '麦', '⻩': '黄', '⻭': '歯', '⻲': '亀', '⻆': '角', '⻑': '長', '⻖': '阝', '⻣': '骨', '⻯': '竜', '⻫': '斉', '⻁': '虎', '⺅': '亻', '⻌': '辶', '⺾': '艹', '⺍': '⺍' };
  function nz(s) { return String(s || '').replace(/[⺀-⻿]/g, function (c) { return RAD[c] || c; }).normalize('NFKC').replace(/[‐－―ー−–—](?=\d)/g, '-').replace(/(\d)[‐－―ー−–—]/g, '$1-'); }
  function squash(s) { return nz(s).replace(/[\s　]+/g, ''); }
  var ERA = { '明治': 1867, '大正': 1911, '昭和': 1925, '平成': 1988, '令和': 2018, 'M': 1867, 'T': 1911, 'S': 1925, 'H': 1988, 'R': 2018 };
  function toYear(s) {
    s = nz(s).replace(/\s/g, '');
    var m = /^(明治|大正|昭和|平成|令和|[MTSHR])(\d{1,2}|元)年?$/.exec(s);
    if (m) return String(ERA[m[1]] + (m[2] === '元' ? 1 : +m[2]));
    m = /^((?:19|20)\d{2})年?$/.exec(s); if (m) return m[1];
    return '';
  }

  // ---------- PDF から、行ごとの文字と、写真を取り出す ----------
  async function readPdf(buf) {
    var lib = await loadPdfJs();
    var doc = await lib.getDocument({ data: buf, disableFontFace: true }).promise;
    var pages = [];
    for (var i = 1; i <= doc.numPages; i++) {
      var pg = await doc.getPage(i);
      var vp = pg.getViewport({ scale: 1 });
      var tc = await pg.getTextContent();
      var items = tc.items.filter(function (t) { return t.str && t.str.trim(); }).map(function (t) {
        var m = t.transform; return { s: nz(t.str), x: m[4], y: vp.height - m[5], w: t.width, h: Math.abs(m[3]) || t.height || 8 };
      });
      pages.push({ pg: pg, vp: vp, items: items });
    }
    return { doc: doc, pages: pages, lib: lib };
  }
  // 同じ高さの文字を1行に。横長（見開き）のページは左右に分けてから
  function rowsOf(page) {
    var W = page.vp.width, H = page.vp.height;
    var groups = W > H * 1.2 ? [page.items.filter(function (t) { return t.x < W / 2; }), page.items.filter(function (t) { return t.x >= W / 2; })] : [page.items];
    var out = [];
    groups.forEach(function (items) {
      var rows = [];
      // 文字の大きさが違うと下の線（ベースライン）がずれるので、文字のまん中の高さでそろえる
      // （Excel の表は、年・月の数字と本文の大きさが違い、上下まん中に置かれる）
      var cy = function (t) { return t.y - t.h * 0.35; };
      items.slice().sort(function (a, b) { return cy(a) - cy(b) || a.x - b.x; }).forEach(function (t) {
        var r = rows.find(function (r) { return Math.abs(r.y - cy(t)) <= Math.max(3.5, Math.min(r.h, t.h) * 0.45); });
        if (r) r.items.push(t); else rows.push({ y: cy(t), h: t.h, items: [t] });
      });
      rows.forEach(function (r) {
        r.items.sort(function (a, b) { return a.x - b.x; });
        // 近い文字はつなげ、離れた文字（表の別のマス）は区切る
        var cells = [], cur = null;
        r.items.forEach(function (t) {
          if (cur && t.x - (cur.x + cur.w) < Math.max(3, Math.min(cur.h, t.h) * 0.6)) { cur.s += t.s; cur.w = t.x + t.w - cur.x; }
          else { cur = { s: t.s, x: t.x, w: t.w, h: t.h }; cells.push(cur); }
        });
        r.cells = cells.map(function (c) { return { s: c.s.trim(), x: c.x, h: c.h }; }).filter(function (c) { return c.s; });
        r.text = r.cells.map(function (c) { return c.s; }).join(' ');
      });
      out = out.concat(rows.filter(function (r) { return r.cells.length; }));
    });
    return out;
  }
  // 写真：ページの描画の手順をたどり、縦長の画像が置かれた場所を探して、その部分を切り出す
  async function findPhoto(R) {
    var lib = R.lib, OPS = lib.OPS;
    for (var pi = 0; pi < Math.min(2, R.pages.length); pi++) {
      var P = R.pages[pi];
      var ol = await P.pg.getOperatorList();
      var ctm = [1, 0, 0, 1, 0, 0], stack = [], found = [];
      var mul = function (a, b) { return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]; };
      for (var i = 0; i < ol.fnArray.length; i++) {
        var fn = ol.fnArray[i], args = ol.argsArray[i];
        if (fn === OPS.save) stack.push(ctm.slice());
        else if (fn === OPS.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
        else if (fn === OPS.transform) ctm = mul(ctm, args);
        else if (fn === OPS.paintImageXObject || fn === OPS.paintJpegXObject || fn === OPS.paintInlineImageXObject) {
          var xs = [ctm[4], ctm[4] + ctm[0], ctm[4] + ctm[2], ctm[4] + ctm[0] + ctm[2]];
          var ys = [ctm[5], ctm[5] + ctm[1], ctm[5] + ctm[3], ctm[5] + ctm[1] + ctm[3]];
          var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
          var w = x1 - x0, h = y1 - y0;
          // 証明写真らしいもの：縦長（横:縦がおよそ 3:4）で、ページの幅の 1/12〜1/3
          if (w > P.vp.width / 12 && w < P.vp.width / 3 && h / w > 1.1 && h / w < 1.6) found.push({ x: x0, y: P.vp.height - y1, w: w, h: h });
        }
      }
      if (found.length) {
        var f = found.sort(function (a, b) { return b.w * b.h - a.w * a.h; })[0];
        var sc = 4, vp = P.pg.getViewport({ scale: sc });
        var c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
        await P.pg.render({ canvasContext: c.getContext('2d'), viewport: vp, intent: 'print' }).promise;
        // 3:4 に切りそろえて 600×800 に
        var cw = f.w * sc, ch = f.h * sc, cx = f.x * sc, cy = f.y * sc;
        if (cw / ch > 0.75) { var nw = ch * 0.75; cx += (cw - nw) / 2; cw = nw; } else { var nh = cw / 0.75; cy += (ch - nh) / 2; ch = nh; }
        var o = document.createElement('canvas'); o.width = 600; o.height = 800;
        o.getContext('2d').drawImage(c, cx, cy, cw, ch, 0, 0, 600, 800);
        return o.toDataURL('image/jpeg', 0.85);
      }
    }
    return '';
  }

  // ---------- 行から欄を読み取る ----------
  var HEAD = {
    edu: /^(学歴)$/, work: /^(職歴)$/, eduwork: /学歴.?職歴/, lic: /^(免許|資格|免許.?資格)/,
    motive: /^(志望(の)?動機|志望の動機)/, pr: /^(自己PR|自己ピーアール|アピールポイント|自己紹介)/, hope: /^本人希望/,
    summary: /^■?職務要約/, detail: /^■?(職務経歴|職務内容|職務の詳細)$/, skill: /^■?(活かせる|生かせる|スキル)/
  };
  function headOf(text) {
    var t = squash(text).replace(/^[■◆●□・【\[]+|[】\]]+$/g, '').replace(/[（(].*$/, '');
    for (var k in HEAD) if (HEAD[k].test(t)) return k;
    if (/^志望の動機.*(特技|アピール)/.test(squash(text))) return 'motive';
    return '';
  }
  // 年月で始まる行：「平成25 3 〇〇」「2012年3月 〇〇」「R5.4 〇〇」「2019/4 〇〇」
  function ymRow(r) {
    var c = r.cells;
    if (c.length >= 2) {
      var y = toYear(c[0].s), m = /^(\d{1,2})月?$/.exec(nz(c[1].s).replace(/\s/g, ''));
      if (y && m && +m[1] >= 1 && +m[1] <= 12) return { y: y, m: String(+m[1]), t: c.slice(2).map(function (x) { return x.s; }).join('　').trim() };
      // 月と本文がくっついて読めたとき（「3テスト中学校」）
      var m2 = /^(\d{1,2})月?\s*([^\d].*)$/.exec(nz(c[1].s));
      if (y && m2 && +m2[1] >= 1 && +m2[1] <= 12) return { y: y, m: String(+m2[1]), t: [m2[2]].concat(c.slice(2).map(function (x) { return x.s; })).join('　').trim() };
    }
    var t = nz(r.text).replace(/^\s+/, '');
    var mm = /^((?:19|20)\d{2}|(?:明治|大正|昭和|平成|令和|[MTSHR])\s?(?:\d{1,2}|元))\s*[年./]\s*(\d{1,2})\s*月?\s*(.*)$/.exec(t);
    if (mm) { var yy = toYear(mm[1].replace(/\s/g, '')); if (yy && +mm[2] >= 1 && +mm[2] <= 12) return { y: yy, m: String(+mm[2]), t: mm[3].trim() }; }
    return null;
  }
  // 見出し語（字の間にすきまが入っていてもよい）より後ろの文字
  function spaced(w) { return w.split('').join('\\s*'); }
  function after(text, label) { var re = new RegExp('^.*?(?:' + label.split('|').map(spaced).join('|') + ')\\s*[:：]?\\s*'); return nz(text).replace(re, '').trim(); }
  var ADDR_LBL = /^\s*(現\s*住\s*所|住\s*所)\s*[:：]?\s*/;

  function parse(R) {
    // 様式に印刷されている案内（写真の貼り方・性別の注記など）は読まない
    var GUIDE = /写真を(はる|貼る)|ある場合$|^ある場合|本人単身|裏面のりづけ|^\d\.\s*(縦|横)|^(縦|横)(\s|$)|^\d{2}\s*~\s*\d{2}\s*mm|^※「?性別」?欄/;
    var rows = []; R.pages.forEach(function (p, i) { rowsOf(p).forEach(function (r) {
      r.cells = r.cells.filter(function (c) { return !GUIDE.test(c.s); });
      if (!r.cells.length) return;
      r.text = r.cells.map(function (c) { return c.s; }).join(' ');
      r.page = i; rows.push(r); }); });
    var all = rows.map(function (r) { return r.text; }).join('\n');
    var isKeireki = /職務経歴書/.test(squash(all.slice(0, 200)));
    var cv = {}, found = {}, mode = '', blocks = {}, hist = { edu: [], work: [], lic: [] };
    var labelRe = /^(ふりがな|フリガナ|氏名|名前|生年月日|性別|現住所|住所|電話|電話番号|携帯|E-?mail|メール|連絡先)/i;

    rows.forEach(function (r, idx) {
      var sq = squash(r.text);
      // 表の見出し「年 月 学歴・職歴」
      if (/^年月学歴.?職歴/.test(sq)) { mode = 'edu'; return; }
      if (/^年月免許.?資格/.test(sq)) { mode = 'lic'; return; }
      var h = headOf(r.cells.length === 1 ? r.text : (r.cells.length <= 2 && !ymRow(r) ? r.cells[0].s : ''));
      if (h) {
        if (h === 'eduwork') mode = 'edu';
        else mode = h;
        // 見出しと同じ行に中身が続く形（「志望動機：〇〇」）
        var rest = r.cells.length > 1 ? r.cells.slice(1).map(function (c) { return c.s; }).join(' ') : nz(r.text).replace(/^[^:：]*[:：]\s*/, '');
        if (/^(motive|pr|hope|summary|detail|skill)$/.test(h) && rest && rest !== r.text && !/^[（(]/.test(rest)) (blocks[h] = blocks[h] || []).push(rest);
        return;
      }
      if (mode === 'edu' || mode === 'work' || mode === 'lic') {
        if (sq === '学歴') { mode = 'edu'; return; }
        if (sq === '職歴') { mode = 'work'; return; }
        if (sq === '以上') { if (mode !== 'lic') mode = ''; return; }
        var ym = ymRow(r);
        if (ym) { hist[mode].push(ym); return; }
        if (/^(現在に至る|現在に至る。|在職中)$/.test(sq)) { hist[mode].push({ y: '', m: '', t: '現在に至る' }); return; }
        if (/^(特になし|なし)$/.test(sq) || /^※/.test(sq)) return;
        // 年月のない続きの行
        if (hist[mode].length && r.cells.length <= 2 && sq.length < 60 && !labelRe.test(sq)) { hist[mode].push({ y: '', m: '', t: r.text.trim() }); return; }
        return;
      }
      if (/^(motive|pr|hope|summary|detail|skill)$/.test(mode)) {
        if (/^以上$/.test(sq)) { mode = ''; return; }
        if (/^\d+\/\d+$/.test(sq)) return; // ページ番号
        (blocks[mode] = blocks[mode] || []).push(r.text.trim());
        return;
      }
      // ---- 上の欄（氏名など）----
      var t = nz(r.text);
      // 見出しだけの行のあとに中身が来る形（Excel の様式）
      if (found.want === 'name' && !labelRe.test(sq) && !/\d/.test(sq) && sq.length >= 2 && sq.length <= 16) { cv.name = r.text.trim(); found.want = ''; return; }
      if (found.want === 'addr' && !/^\d{3}-\d{4}/.test(sq) && !labelRe.test(sq)) { setAddr(cv, t); found.want = ''; return; }
      if (/^(男|女)$/.test(sq) && !cv.sex) { cv.sex = sq; return; }
      if (/^(ふりがな|フリガナ)/.test(sq)) {
        var v = after(t, 'ふりがな|フリガナ').replace(/\s*(電話|E-?mail|メール|性別).*$/i, '');
        if (!cv.kana && !found.kanaDone) { cv.kana = v; found.kanaDone = true; } else if (!cv.kanaAddr) cv.kanaAddr = v;
        return;
      }
      if (/^(氏名|名前)/.test(sq)) { var n = after(t, '氏名|名前'); if (n) cv.name = n; else found.want = 'name'; return; }
      var b = /(明治|大正|昭和|平成|令和|(?:19|20)\d{2})\s*(\d{1,2}|元)?\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*生?/.exec(t);
      if (b && !cv.birth && /(生|満|生年月日)/.test(t)) {
        var yv = /^\d{4}$/.test(b[1]) ? b[1] : toYear(b[1] + (b[2] || ''));
        if (yv) cv.birth = yv + '-' + ('0' + b[3]).slice(-2) + '-' + ('0' + b[4]).slice(-2);
        var sx = /(男|女)\s*$/.exec(t.replace(/[（(]満.*?[）)]/, '')) || /性別\s*[:：]?\s*(男|女)/.exec(t); if (sx) cv.sex = sx[1];
        return;
      }
      if (/^※?性別/.test(sq)) { var sx2 = /(男|女)/.exec(t); if (sx2) cv.sex = sx2[1]; return; }
      var z = /〒?\s*(\d{3})-(\d{4})/.exec(t);
      if (z && !cv.zip) {
        cv.zip = z[1] + '-' + z[2];
        var ad = t.slice(z.index + z[0].length).replace(ADDR_LBL, '').replace(/^〒\s*/, '').trim();
        // 〒の行に住所がないときは、次の行（「現住所」の見出しだけの行はとばす）
        for (var k2 = idx + 1; !ad && k2 < Math.min(rows.length, idx + 3); k2++) ad = nz(rows[k2].text).replace(ADDR_LBL, '').replace(/^〒\s*/, '').trim();
        if (ad) setAddr(cv, ad);
        return;
      }
      if (/^(現住所|住所)/.test(sq) && !cv.addr) { var a = after(t, '現住所|住所').replace(/^〒\s*/, ''); if (a) setAddr(cv, a); else found.want = 'addr'; return; }
      var tel = /(0\d{1,4}-\d{1,4}-\d{3,4})/.exec(t); if (tel && !cv.tel) cv.tel = tel[1];
      var mail = /([\w.+-]+@[\w-]+(\.[\w-]+)+)/.exec(t); if (mail && !cv.mail) cv.mail = mail[1];
    });
    // 「志望の動機、特技、アピールポイントなど」の欄は、パスポートメーカーでは志望動機へ
    function join(k) { return (blocks[k] || []).join('\n').replace(/\n(?=[^・\n])/g, function (m, off, s) { return /[。！？」）)]$/.test(s.slice(0, off)) ? '\n' : ''; }).trim(); }
    if (isKeireki) {
      ['summary', 'detail', 'skill', 'pr'].forEach(function (k) { var v = join(k); if (v) cv[k] = v; });
      if (!cv.detail) { var w = join('work'); if (w) cv.detail = w; }
    } else {
      ['motive', 'pr', 'hope'].forEach(function (k) { var v = join(k); if (v) cv[k] = v; });
      if (hist.edu.length) cv.edu = hist.edu;
      if (hist.work.length) cv.work = hist.work;
      if (hist.lic.length) cv.lic = hist.lic;
    }
    // NFKC で半角になったかっこ・コロンを、日本語の文の中では全角に戻す
    var jp = function (v) { return typeof v === 'string' ? v.replace(/\(/g, '（').replace(/\)/g, '）') : v; };
    Object.keys(cv).forEach(function (k) { if (k === 'mail' || k === 'tel' || k === 'zip' || k === 'birth') return; var v = cv[k]; cv[k] = Array.isArray(v) ? v.map(function (x) { return { y: x.y, m: x.m, t: jp(x.t) }; }) : jp(v); });
    return { cv: cv, kind: isKeireki ? 'keireki' : 'rireki', rows: rows.length, chars: all.length };
  }
  function setAddr(cv, ad) {
    ad = ad.replace(ADDR_LBL, '').trim();
    var m = /^(東京都|北海道|(?:京都|大阪)府|[^\s　]{2,3}県)\s*(.*)$/.exec(ad);
    if (m) { cv.pref = m[1]; cv.addr = m[2].trim(); } else cv.addr = ad;
  }

  var LABELS = { name: '氏名', kana: 'ふりがな', birth: '生年月日', sex: '性別', zip: '郵便番号', pref: '都道府県', addr: '住所', kanaAddr: '住所のふりがな', tel: '電話', mail: 'メール',
    edu: '学歴', work: '職歴', lic: '免許・資格', motive: '志望動機', pr: '自己PR', hope: '本人希望', photo: '証明写真', summary: '職務要約', detail: '職務経歴', skill: '活かせる経験' };
  var WANT = { rireki: ['name', 'kana', 'birth', 'sex', 'zip', 'pref', 'addr', 'tel', 'mail', 'photo', 'edu', 'work', 'lic', 'motive', 'hope'], keireki: ['summary', 'detail', 'skill', 'pr'] };

  async function importPdf(buf) {
    var R = await readPdf(buf);
    var textChars = R.pages.reduce(function (n, p) { return n + p.items.reduce(function (m, t) { return m + t.s.length; }, 0); }, 0);
    if (textChars < 30) return { ok: false, reason: 'notext', pages: R.pages.length };
    var res = parse(R);
    if (res.kind === 'rireki') { try { var ph = await findPhoto(R); if (ph) res.cv.photo = ph; } catch (e) {} }
    var want = WANT[res.kind];
    res.got = want.filter(function (k) { var v = res.cv[k]; return Array.isArray(v) ? v.length : !!v; });
    res.miss = want.filter(function (k) { return res.got.indexOf(k) < 0; });
    res.ok = true;
    return res;
  }
  // 取り込んだ欄を、その人の入力に入れる（読めた欄だけ。履歴の表は、取り込んだ行で置きかえる）
  function apply(p, cvIn) {
    var c = (typeof cvOf2 === 'function') ? cvOf2(p) : (p.cv = p.cv || {});
    Object.keys(cvIn).forEach(function (k) {
      var v = cvIn[k]; if (Array.isArray(v) ? !v.length : !v) return;
      c[k] = v;
      if (k === 'edu') c.edu2 = []; if (k === 'work') c.work2 = []; if (k === 'lic') c.lic2 = [];
    });
    p.cv = c; return c;
  }

  g.PmImport = { importPdf: importPdf, apply: apply, LABELS: LABELS, _nz: nz, _toYear: toYear, _read: readPdf, _rowsOf: rowsOf, _ymRow: ymRow, _headOf: headOf };
})(window);
