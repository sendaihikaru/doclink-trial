/* 書類リンク（パスポートメーカーの書類用）：書類の写しの木を、リンクの「#」より後ろに入れる
 * # より後ろはブラウザがサーバーへ送らない決まりなので、中身は当社のサーバーに届かない。
 * 形：[1:版=2][1:種類 'P'][4:本文の長さ][本文＝JSON を縮めたもの][1:画像の数][画像ごとに 1:形式 4:長さ 中身][4:CRC32]
 * 本文の中の画像は "#i0" のような印にして、画像そのものは後ろにそのまま入れる（二重に文字にしないため）。
 */
(function (g) {
  'use strict';
  var VERSION = 2, KIND_P = 80, KIND_T = 84;
  var MIME = { 1: 'image/jpeg', 2: 'image/webp', 3: 'image/png' };
  var CODE = { 'image/jpeg': 1, 'image/webp': 2, 'image/png': 3 };

  var T = (function () { var t = new Uint32Array(256); for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xffffffff; for (var i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  async function pipe(bytes, s) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(s)).arrayBuffer()); }
  function b64url(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64url(str) { var s = str.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var bin = atob(s); var o = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; }
  function u32(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }
  function r32(b, i) { return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0; }
  function dataUrlBytes(u) { var m = /^data:(image\/[a-z]+);base64,(.*)$/.exec(u); if (!m) return null; var bin = atob(m[2]); var o = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return { type: m[1], bytes: o }; }

  // 本文（画像を印にしたもの）を縮める。画像は別に返す
  async function prepare(obj) {
    var imgs = [];
    var json = JSON.stringify(obj, function (k, v) {
      if (k === 'src' && typeof v === 'string' && v.indexOf('data:image/') === 0) { var d = dataUrlBytes(v); if (d) { imgs.push(d); return '#i' + (imgs.length - 1); } }
      return v;
    });
    var z = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
    return { z: z, imgs: imgs };
  }
  // 画像を差し替えてから組み立てる（写真の画質を変えながら長さを測るため）
  function assemble(z, imgs) {
    var len = 2 + 4 + z.length + 1 + 4;
    imgs.forEach(function (im) { len += 5 + im.bytes.length; });
    var out = new Uint8Array(len), p = 0;
    out[p++] = VERSION; out[p++] = KIND_P; out.set(u32(z.length), p); p += 4; out.set(z, p); p += z.length;
    out[p++] = imgs.length;
    imgs.forEach(function (im) { out[p++] = CODE[im.type] || 1; out.set(u32(im.bytes.length), p); p += 4; out.set(im.bytes, p); p += im.bytes.length; });
    out.set(u32(crc32(out.subarray(0, p))), p);
    return b64url(out);
  }
  function lengthOf(z, imgs) { var n = 2 + 4 + z.length + 1 + 4; imgs.forEach(function (im) { n += 5 + im.bytes.length; }); return Math.ceil(n * 4 / 3); }

  async function unpack(str) {
    var all; try { all = unb64url(str); } catch (e) { return { ok: false }; }
    if (all.length < 12) return { ok: false };
    var body = all.subarray(0, all.length - 4);
    if (crc32(body) !== r32(all, all.length - 4)) return { ok: false };
    if (body[0] === VERSION && body[1] === KIND_T) return { ok: true, kind: 'T' };
    if (body[0] !== VERSION || body[1] !== KIND_P) return { ok: false };
    var zl = r32(body, 2), p = 6;
    var json = new TextDecoder().decode(await pipe(body.slice(p, p + zl), new DecompressionStream('deflate-raw'))); p += zl;
    var n = body[p++], urls = [];
    for (var i = 0; i < n; i++) {
      var t = body[p++], l = r32(body, p); p += 4;
      var bytes = body.subarray(p, p + l); p += l;
      var s = ''; for (var j = 0; j < bytes.length; j += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(j, j + 0x8000));
      urls.push('data:' + (MIME[t] || 'image/jpeg') + ';base64,' + btoa(s));
    }
    var data = JSON.parse(json, function (k, v) { if (k === 'src' && typeof v === 'string') { var m = /^#i(\d+)$/.exec(v); if (m) return urls[+m[1]] || ''; } return v; });
    return { ok: true, data: data };
  }

  // 長さの試し：決まった長さになるよう、でたらめな中身を入れる（LINE で途中で切れないかを確かめる用）
  function assembleTest(chars) {
    var n = Math.max(16, Math.floor(chars * 3 / 4) - 4), out = new Uint8Array(n + 4);
    out[0] = VERSION; out[1] = KIND_T;
    var rnd = out.subarray(2, n); for (var i = 0; i < rnd.length; i += 65536) crypto.getRandomValues(rnd.subarray(i, Math.min(i + 65536, rnd.length)));
    out.set(u32(crc32(out.subarray(0, n))), n);
    return b64url(out);
  }
  g.PmLink = { prepare: prepare, assemble: assemble, lengthOf: lengthOf, unpack: unpack, dataUrlBytes: dataUrlBytes, assembleTest: assembleTest };
})(window);
