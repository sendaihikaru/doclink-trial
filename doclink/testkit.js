/* 試作の確認用：パスポートメーカーの書類の見本（mihon_data.js の架空の人）に、作りものの証明写真を付ける */
(function (g) {
  'use strict';
  function mkPhoto() {
    var c = document.createElement('canvas'); c.width = 600; c.height = 800; var x = c.getContext('2d');
    var bg = x.createLinearGradient(0, 0, 0, 800); bg.addColorStop(0, '#b9cfe0'); bg.addColorStop(1, '#8eaac3'); x.fillStyle = bg; x.fillRect(0, 0, 600, 800);
    x.fillStyle = '#2b3442'; x.beginPath(); x.moveTo(40, 800); x.quadraticCurveTo(70, 560, 300, 540); x.quadraticCurveTo(530, 560, 560, 800); x.fill();
    x.fillStyle = '#f4f4f4'; x.beginPath(); x.moveTo(250, 560); x.lineTo(300, 680); x.lineTo(350, 560); x.fill();
    x.fillStyle = '#e8c2a0'; x.fillRect(255, 430, 90, 140);
    var f = x.createRadialGradient(285, 330, 30, 300, 350, 170); f.addColorStop(0, '#f3d3b5'); f.addColorStop(1, '#d9a983'); x.fillStyle = f; x.beginPath(); x.ellipse(300, 340, 120, 155, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#1d1a18'; x.beginPath(); x.ellipse(300, 250, 140, 95, 0, Math.PI, Math.PI * 2); x.fill();
    x.beginPath(); x.ellipse(195, 300, 28, 75, 0, 0, Math.PI * 2); x.ellipse(405, 300, 28, 75, 0, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#2a2220'; x.beginPath(); x.ellipse(255, 335, 14, 8, 0, 0, Math.PI * 2); x.ellipse(345, 335, 14, 8, 0, 0, Math.PI * 2); x.fill();
    x.fillRect(232, 305, 46, 6); x.fillRect(322, 305, 46, 6);
    x.strokeStyle = '#a5614f'; x.lineWidth = 5; x.beginPath(); x.moveTo(272, 425); x.quadraticCurveTo(300, 438, 328, 425); x.stroke();
    var im = x.getImageData(0, 0, 600, 800), p = im.data, s = 12345; var r = function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
    for (var i = 0; i < p.length; i += 4) { var n = (r() + r() + r() - 1.5) * 22; p[i] += n; p[i + 1] += n; p[i + 2] += n; }
    x.putImageData(im, 0, 0);
    var o = document.createElement('canvas'); o.width = 300; o.height = 400; o.getContext('2d').drawImage(c, 0, 0, 300, 400);
    return o.toDataURL('image/jpeg', 0.82);
  }
  function samplePerson(id) { var P = mhPerson(id || 'aoi'); P.cv.photo = mkPhoto(); return P; }
  function save(name, text) { return fetch('http://127.0.0.1:8942/' + name, { method: 'POST', body: text }).then(function (r) { return r.text(); }); }
  g.PmTest = { mkPhoto: mkPhoto, samplePerson: samplePerson, save: save };
})(window);
