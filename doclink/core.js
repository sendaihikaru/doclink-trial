/* パスポートメーカーの docshare/core.js の写し（build.mjs）。手で直さない */
/* =====================================================================
   支援者に見てもらう — 本人の画面と、見せ用ページ（/v/）の両方で使う部品（2026-10-13）
   ・書類の写しは「決まった形の木」（[タグ, {印}, 子…]）で持つ。HTML の文字列は送らない・受け取らない
     見せ用ページは、この木を createElement と文字の節（createTextNode）だけで組み立てる（中身を HTML として読まない）
   ・使ってよいタグ・印・書き方（style）は、ここで決めた一覧だけ。見せ用ページでも、もう一度この一覧で落とす
     （本人が画面を通さずに写しを入れても、ほかのページの部品をかぶせたり、外の住所を読ませたりできないように）
   ・URL は押せる形にしない（a タグは使わない。文字のまま）
   ===================================================================== */
var DSH_DOCS=[["rireki","履歴書"],["keireki","職務経歴書"],["pass","就労パスポート"],["care","私の障害について"]];
var DSH_TAGS={div:1,span:1,b:1,strong:1,i:1,em:1,small:1,br:1,p:1,ul:1,ol:1,li:1,table:1,thead:1,tbody:1,tr:1,td:1,th:1,colgroup:1,col:1,h1:1,h2:1,h3:1,h4:1,img:1,sup:1,sub:1,u:1};
var DSH_CSS_OK=/^(color|background|background-color|font|font-size|font-weight|font-family|font-style|line-height|letter-spacing|text-align|text-decoration|text-indent|white-space|word-break|overflow-wrap|vertical-align|border|border-(top|right|bottom|left)(-(width|style|color))?|border-(width|style|color)|border-collapse|border-spacing|border-radius|padding|padding-(top|right|bottom|left)|margin|margin-(top|right|bottom|left)|width|min-width|max-width|height|min-height|max-height|display|flex|flex-(direction|wrap|grow|shrink|basis)|gap|row-gap|column-gap|align-items|align-self|justify-content|box-sizing|object-fit|overflow|overflow-x|overflow-y|list-style|opacity|grid-template-columns|grid-column|table-layout)$/;
function dshDocName(k){ for(var i=0;i<DSH_DOCS.length;i++) if(DSH_DOCS[i][0]===k) return DSH_DOCS[i][1]; return "書類"; }
/* 書き方（style）を一覧の項目だけにする。url( や式は入れない */
function dshStyle(s){ s=String(s||""); if(!s) return ""; var out=[];
  s.split(";").forEach(function(d){ var i=d.indexOf(":"); if(i<1) return; var p=d.slice(0,i).trim().toLowerCase(), v=d.slice(i+1).trim();
    if(!DSH_CSS_OK.test(p)||!v||v.length>200) return; if(/url\s*\(|expression|javascript:|@import|\\|<|>|attr\s*\(/i.test(v)) return; out.push(p+":"+v); });
  return out.join(";"); }
/* 印（class）：英数字と - _ だけ。見せ用ページの部品の名前（dv-）と、こちらの印（ds-）は使わせない */
function dshClass(c){ return String(c||"").split(/\s+/).filter(function(x){ return /^[A-Za-z][\w-]{0,40}$/.test(x)&&!/^(dv-|ds-)/.test(x); }).join(" "); }
var DSH_IMG_RE=/^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+\/=]+$/;
/* 木から DOM を組み立てる（見せ用ページ）。on(el,a) は印 f（欄）を持つ要素ごとに呼ぶ */
function dshBuild(node,doc,on,depth){ depth=depth||0; if(depth>60) return null;
  if(typeof node==="string") return doc.createTextNode(node.slice(0,20000));
  if(!Array.isArray(node)||typeof node[0]!=="string") return null;
  var tag=node[0].toLowerCase(); if(!DSH_TAGS[tag]) return null;
  var a=(node[1]&&typeof node[1]==="object"&&!Array.isArray(node[1]))?node[1]:{};
  var el=doc.createElement(tag);
  var c=dshClass(a.c); if(c) el.setAttribute("class",c);
  var st=dshStyle(a.s); if(st) el.setAttribute("style",st);
  if((tag==="td"||tag==="th")&&/^\d{1,2}$/.test(String(a.cs||""))) el.setAttribute("colspan",String(a.cs));
  if((tag==="td"||tag==="th")&&/^\d{1,2}$/.test(String(a.rs||""))) el.setAttribute("rowspan",String(a.rs));
  if(tag==="col"&&/^\d{1,2}$/.test(String(a.cs||""))) el.setAttribute("span",String(a.cs));
  if(a.fit&&/^[\w-]{1,20}$/.test(String(a.fit))) el.setAttribute("data-fit",String(a.fit));
  if(tag==="img"){ if(!DSH_IMG_RE.test(String(a.src||""))) return null; el.setAttribute("src",a.src); el.setAttribute("alt",""); }
  if(a.f&&/^[a-z0-9_:-]{1,40}$/.test(String(a.f))){ el.setAttribute("data-sf",String(a.f)); if(on) on(el,a); }
  for(var i=2;i<node.length;i++){ var ch=dshBuild(node[i],doc,on,depth+1); if(ch) el.appendChild(ch); }
  return el; }
/* 日付：10月20日（火） */
function dshMd(s){ var d=new Date(s); if(isNaN(d)) return ""; return (d.getMonth()+1)+"月"+d.getDate()+"日（"+"日月火水木金土".charAt(d.getDay())+"）"; }
function dshMdShort(s){ var d=new Date(s); if(isNaN(d)) return ""; return (d.getMonth()+1)+"月"+d.getDate()+"日"; }
function dshHm(s){ var d=new Date(s); if(isNaN(d)) return ""; return (d.getMonth()+1)+"月"+d.getDate()+"日 "+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0"); }
if(typeof module!=="undefined"&&module.exports) module.exports={DSH_DOCS:DSH_DOCS,dshStyle:dshStyle,dshClass:dshClass,dshBuild:dshBuild,dshMd:dshMd,DSH_IMG_RE:DSH_IMG_RE};
