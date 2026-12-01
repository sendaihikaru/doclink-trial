(function () {
  'use strict';
  var view = new URL('doclink/view.html', location.href).href.split('#')[0].split('?')[0];
  [2000, 5000, 8000, 10000, 15000, 20000].forEach(function (n) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = n.toLocaleString() + ' 字';
    b.onclick = function () {
      var url = view + '#' + PmLink.assembleTest(n - view.length - 1);
      var msg = '【長さの試し】' + url.length + '字\n' + url;
      var box = document.createElement('div'); box.className = 'res';
      box.appendChild(document.createTextNode('長さの試し ' + url.length.toLocaleString() + ' 字'));
      var acts = document.createElement('div'); acts.className = 'acts';
      var a = document.createElement('a'); a.className = 'line'; a.textContent = 'LINEで送る'; a.href = 'https://line.me/R/share?text=' + encodeURIComponent(msg); a.rel = 'noopener noreferrer';
      var o = document.createElement('a'); o.textContent = '開いてみる'; o.href = url; o.target = '_blank'; o.rel = 'noopener noreferrer';
      var c = document.createElement('button'); c.type = 'button'; c.textContent = 'コピー';
      c.onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(msg) : Promise.reject()).then(function () { c.textContent = 'コピーしました'; }, function () { c.textContent = 'コピーできません'; }); };
      acts.appendChild(a); acts.appendChild(o); acts.appendChild(c); box.appendChild(acts);
      document.getElementById('tr').prepend(box);
    };
    document.getElementById('tb').appendChild(b);
  });
})();
