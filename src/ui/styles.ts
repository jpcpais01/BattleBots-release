/**
 * BATTLEBOTS design system.
 *
 * Grid: everything is a multiple of `--u` (4 px on an 844 x 390 phone, scales with the viewport, capped at 6 px): 12u = the 48 px touch target.
 * Palette: graphite surfaces + ONE strong accent (`--brand`, signal amber). Maker / cup colours (`--ac`) are small identity marks only.
 * Shape language (sports broadcast): chamfered panels (--clip-cut), slanted buttons / chips / bars (--clip-slant), a short accent tab on every
 * panel's top edge, faint diagonal hatching on surfaces, one slow sheen on the primary call to action. clip-path is static: no filters, no blur.
 * Type: Barlow Condensed 800 italic only for display (.disp, sizes >= --t-xl; upright below that), Barlow (UI text), Oxanium (tabular numerals).
 * Motion: transform + opacity only; no backdrop-filter, no large blurred shadows (phones).
 */
export const BASE_CSS = /* css */ `
:root{
  --u:clamp(2.7px,min(.8vh,.37vw),5px);
  --bg:#07090e; --s0:#0b0e15; --s1:#10141d; --s2:#171c27; --s3:#202735; --s4:#2b3445;
  --line:rgba(255,255,255,.08); --line2:rgba(255,255,255,.15);
  --tx:#f5f7fb; --tx2:#b4bdce; --tx3:#7f8b9f;
  --brand:#ffb020; --brand2:#ff7b1c; --ink:#1b1204; --brand-hi:#ffd36a;
  --good:#3de68f; --bad:#ff5262; --info:#3bd6ff; --warn:#ffc23a;
  --ac:var(--brand);
  --r1:calc(var(--u)*1); --r2:calc(var(--u)*1.4); --r3:calc(var(--u)*1.8);
  --k:calc(var(--u)*2.6); --cut:calc(var(--u)*3);
  --clip-cut:polygon(var(--cut) 0,100% 0,100% calc(100% - var(--cut)),calc(100% - var(--cut)) 100%,0 100%,0 var(--cut));
  --clip-cut-s:polygon(calc(var(--cut)*.6) 0,100% 0,100% calc(100% - var(--cut)*.6),calc(100% - var(--cut)*.6) 100%,0 100%,0 calc(var(--cut)*.6));
  --clip-slant:polygon(var(--k) 0,100% 0,calc(100% - var(--k)) 100%,0 100%);
  --clip-slant-r:polygon(0 0,100% 0,calc(100% - var(--k)) 100%,0 100%);
  --hatch:repeating-linear-gradient(118deg,rgba(255,255,255,.028) 0 1px,transparent 1px calc(var(--u)*2.2));
  --glass:linear-gradient(165deg,rgba(30,38,54,.9),rgba(12,15,23,.93) 55%,rgba(9,11,17,.95));
  --tap:max(44px,calc(var(--u)*12));
  --ease:cubic-bezier(.2,.8,.2,1); --spring:cubic-bezier(.34,1.5,.64,1);
  --f-disp:'Barlow Condensed','Barlow',system-ui,sans-serif; --f-ui:'Barlow',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif; --f-num:'Oxanium','Barlow Condensed',system-ui,sans-serif;
  --t-xs:max(9.5px,calc(var(--u)*3)); --t-s:max(10.5px,calc(var(--u)*3.4)); --t-m:max(12px,calc(var(--u)*3.9)); --t-l:max(14px,calc(var(--u)*4.6));
  --t-xl:max(17px,calc(var(--u)*5.6)); --t-2xl:max(21px,calc(var(--u)*7)); --t-hero:max(36px,calc(var(--u)*12));
  --safe-t:env(safe-area-inset-top,0px); --safe-b:env(safe-area-inset-bottom,0px); --safe-l:env(safe-area-inset-left,0px); --safe-r:env(safe-area-inset-right,0px);
  --pad-x:max(16px,calc(var(--u)*5.5)); --pad-y:max(10px,calc(var(--u)*3)); --gap:calc(var(--u)*3.5);
}
#ui{position:fixed;inset:0;pointer-events:none;font-family:var(--f-ui);font-weight:500;font-size:var(--t-m);line-height:1.3;color:var(--tx);overflow:hidden;z-index:20;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;touch-action:none;-webkit-font-smoothing:antialiased}
#ui *{box-sizing:border-box}
#ui button{font-family:inherit;color:inherit}
.scr{position:absolute;inset:0;pointer-events:none;padding:calc(var(--safe-t) + var(--pad-y)) calc(var(--safe-r) + var(--pad-x)) calc(var(--safe-b) + var(--pad-y)) calc(var(--safe-l) + var(--pad-x));display:flex;flex-direction:column;gap:var(--gap)}
.scr>*{pointer-events:auto}
.scr .pass{pointer-events:none}
.scr .pass>*{pointer-events:auto}
.hidden{display:none!important}
.fill{flex:1 1 0;min-height:0;min-width:0}
.row{display:flex;align-items:center;gap:calc(var(--u)*2)}
.col{display:flex;flex-direction:column;gap:calc(var(--u)*1.5)}
.sp{flex:1 1 0;min-width:0}
.tx2{color:var(--tx2)}.tx3{color:var(--tx3)}
.num{font-family:var(--f-num);font-variant-numeric:tabular-nums;font-weight:700;letter-spacing:.01em}
.ic{width:1em;height:1em;flex:0 0 auto;display:block}
.ic.coin{width:1.1em;height:1.1em}
.kicker{font:600 var(--t-xs)/1.1 var(--f-ui);letter-spacing:.12em;text-transform:uppercase;color:var(--tx3)}
.kicker.b{color:var(--brand)}
.disp{font-family:var(--f-disp);font-style:italic;font-weight:800;text-transform:uppercase;letter-spacing:.02em;line-height:.95}
.ellip{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}

/* ---------- entrances (stagger) ---------- */
.st{opacity:0}
.scr.in .st{animation:stIn .4s var(--ease) both;animation-delay:calc(var(--i,0)*32ms + 40ms)}
.scr.in .st.l{animation-name:stInL}.scr.in .st.r{animation-name:stInR}.scr.in .st.d{animation-name:stInD}.scr.in .st.z{animation-name:stInZ}.scr.in .st.f{animation-name:stInF}
.scr.out .st{animation:stOut .16s ease-in both;animation-delay:0s}
@keyframes stIn{from{opacity:0;transform:translateY(calc(var(--u)*2))}to{opacity:1;transform:none}}
@keyframes stInL{from{opacity:0;transform:translateX(calc(var(--u)*-4))}to{opacity:1;transform:none}}
@keyframes stInR{from{opacity:0;transform:translateX(calc(var(--u)*4))}to{opacity:1;transform:none}}
@keyframes stInD{from{opacity:0;transform:translateY(calc(var(--u)*-2))}to{opacity:1;transform:none}}
@keyframes stInZ{from{opacity:0;transform:scale(.96)}to{opacity:1;transform:none}}
@keyframes stInF{from{opacity:0}to{opacity:1}}
@keyframes stOut{to{opacity:0;transform:translateY(calc(var(--u)*-1.5))}}

/* ---------- surfaces ---------- */
.panel{position:relative;isolation:isolate;background:var(--hatch),var(--glass);clip-path:var(--clip-cut);border-radius:0;padding:calc(var(--u)*3);box-shadow:inset 0 0 0 1px var(--line),inset 0 1px 0 rgba(255,255,255,.1)}
.panel::before{content:"";position:absolute;left:var(--cut);top:0;width:calc(var(--u)*16);height:calc(var(--u)*.7);min-height:2px;background:linear-gradient(90deg,var(--ac),transparent);pointer-events:none;z-index:1}
.panel::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:1;
  background:linear-gradient(to bottom right,transparent calc(50% + .5px),rgba(255,255,255,.3) calc(50% + .5px),rgba(255,255,255,.3) calc(50% + 1.6px),transparent calc(50% + 1.6px)) top left/var(--cut) var(--cut) no-repeat,
    linear-gradient(to bottom right,transparent calc(50% - 1.6px),rgba(255,255,255,.22) calc(50% - 1.6px),rgba(255,255,255,.22) calc(50% - .5px),transparent calc(50% - .5px)) bottom right/var(--cut) var(--cut) no-repeat}
.panel.solid{background:var(--hatch),var(--s1)}
.panel.flat{background:var(--hatch),linear-gradient(165deg,rgba(255,255,255,.06),rgba(255,255,255,.025));box-shadow:inset 0 0 0 1px var(--line)}
.panel.flat::before{background:linear-gradient(90deg,rgba(255,255,255,.4),transparent)}
html.fx .panel.glass{background:var(--hatch),linear-gradient(165deg,rgba(30,38,54,.78),rgba(12,15,23,.8))}
.sec-h{display:flex;align-items:center;gap:calc(var(--u)*2);font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.12em;text-transform:uppercase;color:var(--tx3);margin:0 0 calc(var(--u)*2.2)}
.sec-h::before{content:"";width:calc(var(--u)*1.1);height:1.05em;background:var(--ac);transform:skewX(-18deg);flex:0 0 auto}
.sec-h b{color:var(--tx);font-weight:700}
.sec-h .sp{flex:1}
.divider{height:1px;background:var(--line);flex:0 0 auto}

/* ---------- buttons: slanted ends, bevelled fill, one sheen on the primary ---------- */
.btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:calc(var(--u)*2);min-height:var(--tap);min-width:var(--tap);padding:0 calc(var(--u)*6);
  font:700 var(--t-l)/1 var(--f-disp);letter-spacing:.06em;text-transform:uppercase;color:var(--tx);white-space:nowrap;
  background:linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,.05) 55%,rgba(255,255,255,.08));border:0;border-radius:0;clip-path:var(--clip-slant);box-shadow:inset 0 1px 0 rgba(255,255,255,.2),inset 0 -2px 0 rgba(0,0,0,.25);
  cursor:pointer;transition:transform .12s var(--ease),filter .12s,background .18s;-webkit-appearance:none;appearance:none;outline:none;overflow:hidden}
.btn .ic{font-size:1.1em}
.btn .lbl{display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*.8);line-height:1}
.btn .sub{font:600 var(--t-s)/1 var(--f-ui);font-style:normal;letter-spacing:.06em;opacity:.7;text-transform:none}
.btn:hover{filter:brightness(1.12)}
.btn.pressed,.btn:active{transform:translateY(1px) scale(.97);filter:brightness(1.18)}
.btn:focus-visible{box-shadow:inset 0 0 0 2px var(--brand)}
.btn.primary{color:var(--ink);background:linear-gradient(180deg,#ffd46a 0,#ffb82a 48%,#f59a14 52%,#ff8f10 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.65),inset 0 -2px 0 rgba(120,50,0,.35)}
.btn.primary::after{content:"";position:absolute;top:0;bottom:0;left:0;width:34%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);transform:translateX(-140%) skewX(-20deg);animation:sheen 4.2s ease-in-out 1.2s infinite;pointer-events:none}
@keyframes sheen{0%,62%{transform:translateX(-140%) skewX(-20deg)}100%{transform:translateX(420%) skewX(-20deg)}}
.btn.lg{font-weight:800;font-style:italic;min-height:max(48px,calc(var(--u)*13));font-size:var(--t-xl);padding:0 calc(var(--u)*8);--k:calc(var(--u)*3.4)}
.btn.quiet{background:linear-gradient(180deg,rgba(255,176,32,.2),rgba(255,176,32,.08));box-shadow:inset 0 1px 0 rgba(255,211,106,.5),inset 0 0 0 1px rgba(255,176,32,.35);color:var(--brand-hi)}
.btn.quiet:hover{filter:brightness(1.15)}
.btn.ghost{background:linear-gradient(180deg,rgba(255,255,255,.1),rgba(255,255,255,.03));box-shadow:inset 0 1px 0 rgba(255,255,255,.18),inset 0 0 0 1px rgba(255,255,255,.2);color:var(--tx)}
.btn.ghost:hover{background:rgba(255,255,255,.06)}
.btn.icon{padding:0;width:var(--tap);font-size:calc(var(--u)*5.6)}
.btn.warn{color:#fff;background:linear-gradient(180deg,#ff7d89,#e03748 55%,#c92638);box-shadow:inset 0 1px 0 rgba(255,255,255,.4)}
.btn.good{color:#06180d;background:linear-gradient(180deg,#7bf5b8,#28c473 55%,#1fae62);box-shadow:inset 0 1px 0 rgba(255,255,255,.5)}
.btn[disabled],.btn.disabled{opacity:.5;pointer-events:none;filter:saturate(.25)}
.btn.wide{width:100%}
.btn.cant{background:rgba(255,255,255,.06);color:var(--tx2);box-shadow:inset 0 0 0 1px rgba(255,82,98,.5)}
.btn.cant .price{color:var(--bad)}
.pulse{animation:none}
.price{display:inline-flex;align-items:center;gap:.4em;font-family:var(--f-num);font-weight:700;font-style:normal;letter-spacing:.01em;font-variant-numeric:tabular-nums}
.price .ic{font-size:1.05em}

/* ---------- header ---------- */
.top{position:relative;display:flex;align-items:center;gap:calc(var(--u)*3);flex:0 0 auto;min-height:var(--tap)}
.top::after{content:"";position:absolute;left:0;right:0;bottom:calc(var(--u)*-1.1);height:1px;pointer-events:none;background:linear-gradient(90deg,var(--ac) 0,var(--ac) 7%,rgba(255,255,255,.16) 7%,rgba(255,255,255,.04) 70%,transparent)}
.top h1{display:flex;align-items:center;gap:calc(var(--u)*2);margin:0;font:800 var(--t-xl)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;text-shadow:0 2px 0 rgba(0,0,0,.4)}
.top h1::before{content:"";width:calc(var(--u)*1.6);height:.9em;background:linear-gradient(180deg,var(--brand-hi),var(--brand2));transform:skewX(-18deg);flex:0 0 auto}
.top .ttl{display:flex;flex-direction:column;gap:calc(var(--u)*1);min-width:0}
.top .kicker{color:var(--brand)}
.back{width:var(--tap);height:var(--tap);min-height:0;padding:0;font-size:calc(var(--u)*5.6);--k:calc(var(--u)*2);background:linear-gradient(180deg,rgba(40,48,66,.85),rgba(14,17,26,.9))}
.chip{display:inline-flex;align-items:center;gap:calc(var(--u)*1.8);height:max(32px,calc(var(--u)*9));padding:0 calc(var(--u)*5);--k:calc(var(--u)*2);font:700 var(--t-m)/1 var(--f-ui);white-space:nowrap;background:linear-gradient(180deg,rgba(40,48,66,.8),rgba(10,13,19,.82));clip-path:var(--clip-slant);box-shadow:inset 0 1px 0 rgba(255,255,255,.14)}
.chip .num{font-size:var(--t-m);color:var(--tx)}
.chip .ic.coin{font-size:var(--t-l)}
.chip .lbl{color:var(--tx3);font-size:var(--t-s);letter-spacing:.1em;text-transform:uppercase;font-weight:700}
.chip.bump{animation:bump .5s var(--ease)}
.chip.up .num{color:var(--good)}.chip.dn .num{color:var(--bad)}
@keyframes bump{30%{transform:scale(1.14)}}
.iconbtn{width:var(--tap);height:var(--tap);display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:0;clip-path:var(--clip-cut-s);background:linear-gradient(180deg,rgba(40,48,66,.85),rgba(14,17,26,.9));box-shadow:inset 0 1px 0 rgba(255,255,255,.14),inset 0 0 0 1px var(--line);font-size:calc(var(--u)*5);color:var(--tx);cursor:pointer;padding:0;transition:transform .12s var(--ease),background .18s}
.iconbtn.pressed{transform:scale(.92);background:rgba(255,255,255,.14)}

/* ---------- tags, stars, pips ---------- */
.tag{display:inline-flex;align-items:center;gap:.4em;height:calc(var(--u)*5);padding:0 calc(var(--u)*2.8);--k:calc(var(--u)*1.2);clip-path:var(--clip-slant);font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.08em;text-transform:uppercase;background:rgba(255,255,255,.1);color:var(--tx2);white-space:nowrap}
.tag.ac{background:var(--ac);color:#12100a}
.tag.brand{background:var(--brand);color:var(--ink)}
.tag.good{background:rgba(61,230,143,.16);color:var(--good)}
.tag.bad{background:rgba(255,82,98,.16);color:var(--bad)}
.tag.warn{background:rgba(255,194,58,.16);color:var(--warn)}
.tag .ic{font-size:1.2em}
.stars{display:inline-flex;gap:calc(var(--u)*.6);color:var(--brand);font-size:var(--t-s)}
.stars .ic{opacity:.2}.stars .ic.on{opacity:1}
.pips{display:inline-flex;gap:calc(var(--u)*.8)}
.pips i{width:calc(var(--u)*2.4);height:calc(var(--u)*1.6);background:rgba(255,255,255,.16);transform:skewX(-20deg)}
.pips i.on{background:var(--brand)}
.pips i.on.hot{background:var(--bad)}

/* ---------- bars ---------- */
.bar{position:relative;height:calc(var(--u)*1.3);background:rgba(255,255,255,.09);border-radius:1px;overflow:hidden;box-shadow:inset 0 1px 0 rgba(0,0,0,.35)}
.bar>i{position:absolute;inset:0;border-radius:inherit;transform-origin:left;background:linear-gradient(90deg,var(--ac),color-mix(in srgb,var(--ac) 60%,#fff));transition:transform .6s var(--ease)}
.bar>i.gain{background:var(--good);z-index:1}
.bar>i.loss{background:var(--bad);z-index:2}
.sbar{display:grid;grid-template-columns:calc(var(--u)*16) 1fr calc(var(--u)*12);align-items:center;gap:calc(var(--u)*2);font:600 var(--t-xs)/1 var(--f-ui);letter-spacing:.08em;text-transform:uppercase;color:var(--tx2)}
.sbar .v{text-align:right;color:var(--tx);font-size:var(--t-s)}
.sbar .d{font-size:var(--t-xs);margin-left:.3em}
.sbar .d.up{color:var(--good)}.sbar .d.dn{color:var(--bad)}

/* ---------- inputs ---------- */
.seg{display:flex;gap:calc(var(--u)*.8);padding:calc(var(--u)*.8);background:rgba(0,0,0,.45);clip-path:var(--clip-cut-s);box-shadow:inset 0 0 0 1px var(--line),inset 0 2px 4px rgba(0,0,0,.4)}
.seg button{flex:1;min-width:44px;min-height:44px;padding:0 calc(var(--u)*1.5);--k:calc(var(--u)*1.4);clip-path:var(--clip-slant);border:0;border-radius:0;background:transparent;color:var(--tx2);font:700 var(--t-s)/1 var(--f-ui);letter-spacing:.04em;cursor:pointer;transition:background .15s,color .15s,transform .1s}
.seg button.on{background:linear-gradient(180deg,#ffd46a,#ffa71e);color:var(--ink);box-shadow:inset 0 1px 0 rgba(255,255,255,.55)}
.seg button.pressed{transform:scale(.96)}
.slider{position:relative;height:var(--tap);display:flex;align-items:center;touch-action:none;cursor:pointer;min-width:calc(var(--u)*30)}
.slider .rail{position:relative;width:100%;height:calc(var(--u)*1.4);background:rgba(255,255,255,.12);border-radius:1px;box-shadow:inset 0 1px 0 rgba(0,0,0,.4)}
.slider .rail i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,var(--brand2),var(--brand-hi));border-radius:1px}
.slider .knob{position:absolute;top:50%;width:calc(var(--u)*3.6);height:calc(var(--u)*5.4);min-width:14px;min-height:20px;background:linear-gradient(180deg,#fff,#c8d0de);border-radius:1.5px;transform:translate(-50%,-50%) skewX(-14deg);box-shadow:0 1px 3px rgba(0,0,0,.6);transition:transform .12s}
.slider:active .knob{transform:translate(-50%,-50%) skewX(-14deg) scale(1.15)}
.toggle{--tw:max(44px,calc(var(--u)*13));--kw:max(20px,calc(var(--u)*5.2));position:relative;width:var(--tw);height:var(--tap);border:0;background:none;cursor:pointer;padding:0}
.toggle::before{content:"";position:absolute;left:0;right:0;top:50%;height:calc(var(--u)*7);min-height:26px;transform:translateY(-50%);background:rgba(255,255,255,.14);border-radius:0;clip-path:polygon(var(--k) 0,100% 0,calc(100% - var(--k)) 100%,0 100%);--k:calc(var(--u)*2);box-shadow:inset 0 1px 3px rgba(0,0,0,.45);transition:background .2s}
.toggle i{position:absolute;top:50%;left:var(--u);width:var(--kw);height:var(--kw);transform:translateY(-50%);background:linear-gradient(180deg,#fff,#cfd6e3);border-radius:1.5px;box-shadow:0 1px 3px rgba(0,0,0,.5);transition:transform .25s var(--ease)}
.toggle.on::before{background:linear-gradient(180deg,#ffd46a,#ffa71e)}
.toggle.on i{transform:translate(calc(var(--tw) - var(--kw) - var(--u)*2),-50%)}

/* ---------- toast / modal ---------- */
.toasts{position:absolute;left:0;right:0;top:calc(var(--safe-t) + var(--pad-y) + var(--tap) + var(--u)*2);display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;z-index:70}
.toast{display:flex;align-items:center;gap:calc(var(--u)*2);padding:calc(var(--u)*2) calc(var(--u)*4);font:700 var(--t-s)/1.1 var(--f-ui);background:linear-gradient(180deg,rgba(34,42,58,.97),rgba(14,18,27,.97));--k:calc(var(--u)*2.4);clip-path:var(--clip-slant);box-shadow:inset 0 1px 0 rgba(255,255,255,.16);animation:toast 2.6s var(--ease) both}
.toast .ic{font-size:1.3em;color:var(--good)}
.toast.bad .ic{color:var(--bad)}
@keyframes toast{0%{opacity:0;transform:translateY(-12px) scale(.94)}9%{opacity:1;transform:none}86%{opacity:1}100%{opacity:0;transform:translateY(-8px)}}
.modal{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(3,5,9,.62);pointer-events:auto;z-index:60;animation:fadeIn .2s ease both}
.modal .panel{--ac:var(--brand);width:min(80vw,calc(var(--u)*104));padding:calc(var(--u)*5);animation:pop .35s var(--ease) both}
.modal h2{margin:0 0 calc(var(--u)*1.5);font:800 var(--t-xl)/1 var(--f-disp);font-style:italic;text-transform:uppercase}
.modal p{margin:0 0 calc(var(--u)*4);color:var(--tx2);font-size:var(--t-m);line-height:1.4}
.modal .acts{display:flex;gap:calc(var(--u)*3);justify-content:flex-end}
@keyframes fadeIn{from{opacity:0}}
@keyframes pop{from{opacity:0;transform:scale(.97) translateY(4px)}}

/* ---------- screen transition: a short, soft dark fade (no bars, no flash) ---------- */
.wipe{position:absolute;inset:0;pointer-events:none;z-index:100;visibility:hidden;overflow:hidden}
.wipe.on{visibility:visible;pointer-events:auto}
.wipe .wp{position:absolute;top:-2%;bottom:-2%;left:-14%;width:128%;transform:translateX(-112%) skewX(-12deg);background:var(--hatch),linear-gradient(90deg,#05070b,#0b0f17 70%,#121826)}
.wipe .wp::before{content:"";position:absolute;right:0;top:0;bottom:0;width:3.4%;background:linear-gradient(180deg,#ffd46a,#ff8f10)}
.wipe .wp::after{content:"";position:absolute;right:4.6%;top:0;bottom:0;width:.9%;background:rgba(255,255,255,.55)}
.fps{position:absolute;right:calc(var(--safe-r) + 6px);bottom:calc(var(--safe-b) + 4px);font:600 11px var(--f-num);color:#9fffc7;background:rgba(0,0,0,.55);padding:2px 6px;pointer-events:none;z-index:90}
`;
