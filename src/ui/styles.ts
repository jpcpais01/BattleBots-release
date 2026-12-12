/**
 * BATTLEBOTS design system.
 *
 * Grid: everything is a multiple of `--u` (4 px on an 844 x 390 phone, scales with the viewport, capped at 6 px): 12u = the 48 px touch target.
 * Palette: graphite surfaces + ONE strong accent (`--brand`, signal amber). Maker / cup colours (`--ac`) are small identity marks only.
 * Type: Barlow Condensed italic (display), Barlow (UI text), Oxanium (tabular numerals).
 * Motion: transform + opacity only; no backdrop-filter, no large blurred shadows (phones).
 */
export const BASE_CSS = /* css */ `
:root{
  --u:clamp(3.6px,min(1.03vh,.474vw),6px);
  --bg:#07090e; --s0:#0b0e15; --s1:#10141d; --s2:#171c27; --s3:#202735; --s4:#2b3445;
  --line:rgba(255,255,255,.08); --line2:rgba(255,255,255,.15);
  --tx:#f5f7fb; --tx2:#b4bdce; --tx3:#7f8b9f;
  --brand:#ffb020; --brand2:#ff7b1c; --ink:#1b1204;
  --good:#3de68f; --bad:#ff5262; --info:#3bd6ff; --warn:#ffc23a;
  --ac:var(--brand);
  --r1:calc(var(--u)*2); --r2:calc(var(--u)*3); --r3:calc(var(--u)*4);
  --tap:max(48px,calc(var(--u)*12));
  --ease:cubic-bezier(.2,.8,.2,1); --spring:cubic-bezier(.34,1.5,.64,1);
  --f-disp:'Barlow Condensed','Barlow',system-ui,sans-serif; --f-ui:'Barlow',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif; --f-num:'Oxanium','Barlow Condensed',system-ui,sans-serif;
  --t-xs:max(11px,calc(var(--u)*2.9)); --t-s:max(12px,calc(var(--u)*3.3)); --t-m:max(14px,calc(var(--u)*3.7)); --t-l:max(16px,calc(var(--u)*4.4));
  --t-xl:max(20px,calc(var(--u)*5.8)); --t-2xl:max(28px,calc(var(--u)*8)); --t-hero:max(44px,calc(var(--u)*15));
  --safe-t:env(safe-area-inset-top,0px); --safe-b:env(safe-area-inset-bottom,0px); --safe-l:env(safe-area-inset-left,0px); --safe-r:env(safe-area-inset-right,0px);
  --pad-x:max(16px,calc(var(--u)*6)); --pad-y:max(12px,calc(var(--u)*3.5)); --gap:calc(var(--u)*3);
}
#ui{position:fixed;inset:0;pointer-events:none;font-family:var(--f-ui);font-weight:500;font-size:var(--t-m);line-height:1.25;color:var(--tx);overflow:hidden;z-index:20;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;touch-action:none;-webkit-font-smoothing:antialiased}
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
.kicker{font:600 var(--t-s)/1.1 var(--f-ui);letter-spacing:.14em;text-transform:uppercase;color:var(--tx3)}
.kicker.b{color:var(--brand)}
.disp{font-family:var(--f-disp);font-style:italic;font-weight:800;text-transform:uppercase;letter-spacing:.02em;line-height:.95}
.ellip{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}

/* ---------- entrances (stagger) ---------- */
.st{opacity:0}
.scr.in .st{animation:stIn .55s var(--ease) both;animation-delay:calc(var(--i,0)*50ms + 60ms)}
.scr.in .st.l{animation-name:stInL}.scr.in .st.r{animation-name:stInR}.scr.in .st.d{animation-name:stInD}.scr.in .st.z{animation-name:stInZ}.scr.in .st.f{animation-name:stInF}
.scr.out .st{animation:stOut .18s ease-in both;animation-delay:0s}
@keyframes stIn{from{opacity:0;transform:translateY(calc(var(--u)*4))}to{opacity:1;transform:none}}
@keyframes stInL{from{opacity:0;transform:translateX(calc(var(--u)*-8))}to{opacity:1;transform:none}}
@keyframes stInR{from{opacity:0;transform:translateX(calc(var(--u)*8))}to{opacity:1;transform:none}}
@keyframes stInD{from{opacity:0;transform:translateY(calc(var(--u)*-5))}to{opacity:1;transform:none}}
@keyframes stInZ{from{opacity:0;transform:scale(.86)}to{opacity:1;transform:none}}
@keyframes stInF{from{opacity:0}to{opacity:1}}
@keyframes stOut{to{opacity:0;transform:translateY(calc(var(--u)*-1.5))}}

/* ---------- surfaces ---------- */
.panel{position:relative;background:linear-gradient(180deg,rgba(27,33,45,.94),rgba(14,18,26,.95));border-radius:var(--r2);padding:calc(var(--u)*3.5);box-shadow:inset 0 0 0 1px var(--line),inset 0 1px 0 rgba(255,255,255,.07)}
.panel.solid{background:var(--s1)}
.panel.flat{background:rgba(255,255,255,.04);box-shadow:inset 0 0 0 1px var(--line)}
html.fx .panel.glass{background:linear-gradient(180deg,rgba(27,33,45,.8),rgba(14,18,26,.84))}
.sec-h{display:flex;align-items:center;gap:calc(var(--u)*2);font:700 var(--t-s)/1 var(--f-ui);letter-spacing:.14em;text-transform:uppercase;color:var(--tx3);margin:0 0 calc(var(--u)*2.5)}
.sec-h b{color:var(--tx);font-weight:700}
.sec-h::before{content:"";width:calc(var(--u)*1.2);height:1em;background:var(--ac);transform:skewX(-18deg);border-radius:1px}
.sec-h .sp{flex:1}
.divider{height:1px;background:var(--line);flex:0 0 auto}

/* ---------- buttons ---------- */
.btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:calc(var(--u)*2);min-height:var(--tap);min-width:var(--tap);padding:0 calc(var(--u)*6);
  font:800 var(--t-l)/1 var(--f-disp);font-style:italic;letter-spacing:.06em;text-transform:uppercase;color:var(--tx);white-space:nowrap;
  background:linear-gradient(180deg,rgba(255,255,255,.12),rgba(255,255,255,.05));border:0;border-radius:var(--r2);box-shadow:inset 0 0 0 1px var(--line2),inset 0 1px 0 rgba(255,255,255,.12);
  cursor:pointer;transition:transform .12s var(--ease),filter .12s,background .18s,box-shadow .18s;-webkit-appearance:none;appearance:none;outline:none;overflow:hidden}
.btn .ic{font-size:1.15em}
.btn .lbl{display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*.8);line-height:1}
.btn .sub{font:600 var(--t-s)/1 var(--f-ui);font-style:normal;letter-spacing:.06em;opacity:.7;text-transform:none}
.btn:hover{background:linear-gradient(180deg,rgba(255,255,255,.17),rgba(255,255,255,.07))}
.btn.pressed,.btn:active{transform:translateY(1px) scale(.97);filter:brightness(1.18)}
.btn:focus-visible{box-shadow:0 0 0 2px var(--brand),inset 0 0 0 1px var(--line2)}
.btn.primary{color:var(--ink);background:linear-gradient(180deg,#ffc43c 0%,#ffa11d 55%,#f58a14 100%);box-shadow:inset 0 1px 0 rgba(255,255,255,.65),inset 0 -3px 0 rgba(150,70,0,.35),0 2px 0 rgba(90,40,0,.55)}
.btn.primary:hover{filter:brightness(1.06)}
.btn.primary.pressed,.btn.primary:active{box-shadow:inset 0 1px 0 rgba(255,255,255,.5),inset 0 -2px 0 rgba(150,70,0,.35),0 0 0 rgba(0,0,0,0)}
.btn.primary::after{content:"";position:absolute;top:0;bottom:0;left:0;width:34%;transform:translateX(-160%) skewX(-22deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);animation:sheen 4.8s ease-in-out infinite;pointer-events:none}
@keyframes sheen{0%,62%{transform:translateX(-160%) skewX(-22deg)}100%{transform:translateX(420%) skewX(-22deg)}}
.btn.lg{min-height:max(56px,calc(var(--u)*15));font-size:var(--t-xl);padding:0 calc(var(--u)*9);border-radius:calc(var(--u)*3.5)}
.btn.ghost{background:transparent;box-shadow:none;color:var(--tx2)}
.btn.ghost:hover{background:rgba(255,255,255,.06)}
.btn.icon{padding:0;width:var(--tap);font-size:calc(var(--u)*6)}
.btn.warn{color:#fff;background:linear-gradient(180deg,#ff6a77,#e03748);box-shadow:inset 0 1px 0 rgba(255,255,255,.35),inset 0 -3px 0 rgba(90,0,10,.35)}
.btn.good{color:#06180d;background:linear-gradient(180deg,#5cf0a6,#28c473);box-shadow:inset 0 1px 0 rgba(255,255,255,.5),inset 0 -3px 0 rgba(0,70,30,.3)}
.btn[disabled],.btn.disabled{opacity:.5;pointer-events:none;filter:saturate(.25)}
.btn.wide{width:100%}
.btn.cant{background:linear-gradient(180deg,rgba(255,255,255,.1),rgba(255,255,255,.04));color:var(--tx2);box-shadow:inset 0 0 0 1px rgba(255,82,98,.5)}
.btn.cant .price{color:var(--bad)}
.pulse{animation:pulse 1.8s ease-in-out infinite}
@keyframes pulse{50%{transform:scale(1.025)}}
.price{display:inline-flex;align-items:center;gap:.4em;font-family:var(--f-num);font-weight:700;font-style:normal;letter-spacing:.01em;font-variant-numeric:tabular-nums}
.price .ic{font-size:1.05em}

/* ---------- header ---------- */
.top{display:flex;align-items:center;gap:calc(var(--u)*3);flex:0 0 auto;min-height:var(--tap)}
.top h1{margin:0;font:800 var(--t-2xl)/.92 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.02em;white-space:nowrap}
.top .ttl{display:flex;flex-direction:column;gap:calc(var(--u)*1);min-width:0}
.top .kicker{color:var(--brand)}
.back{width:var(--tap);height:var(--tap);min-height:0;padding:0;border-radius:calc(var(--u)*3);font-size:calc(var(--u)*6.4)}
.chip{display:inline-flex;align-items:center;gap:calc(var(--u)*2);height:max(40px,calc(var(--u)*10));padding:0 calc(var(--u)*4);font:700 var(--t-m)/1 var(--f-ui);white-space:nowrap;background:rgba(10,13,19,.78);border-radius:999px;box-shadow:inset 0 0 0 1px var(--line2)}
.chip .num{font-size:var(--t-l);color:var(--tx)}
.chip .ic.coin{font-size:var(--t-xl)}
.chip .lbl{color:var(--tx3);font-size:var(--t-s);letter-spacing:.1em;text-transform:uppercase;font-weight:700}
.chip.bump{animation:bump .5s var(--ease)}
.chip.up .num{color:var(--good)}.chip.dn .num{color:var(--bad)}
@keyframes bump{30%{transform:scale(1.14)}}
.iconbtn{width:var(--tap);height:var(--tap);display:inline-flex;align-items:center;justify-content:center;border:0;border-radius:50%;background:rgba(10,13,19,.78);box-shadow:inset 0 0 0 1px var(--line2);font-size:calc(var(--u)*5.6);color:var(--tx);cursor:pointer;padding:0;transition:transform .12s var(--ease),background .18s}
.iconbtn.pressed{transform:scale(.92);background:rgba(255,255,255,.14)}

/* ---------- tags, stars, pips ---------- */
.tag{display:inline-flex;align-items:center;gap:.4em;height:calc(var(--u)*5.6);padding:0 calc(var(--u)*2.2);font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.1em;text-transform:uppercase;border-radius:calc(var(--u)*1.2);background:rgba(255,255,255,.09);color:var(--tx2);white-space:nowrap}
.tag.ac{background:var(--ac);color:#12100a}
.tag.brand{background:var(--brand);color:var(--ink)}
.tag.good{background:rgba(61,230,143,.16);color:var(--good)}
.tag.bad{background:rgba(255,82,98,.16);color:var(--bad)}
.tag.warn{background:rgba(255,194,58,.16);color:var(--warn)}
.tag .ic{font-size:1.2em}
.stars{display:inline-flex;gap:calc(var(--u)*.6);color:var(--brand);font-size:var(--t-m)}
.stars .ic{opacity:.2}.stars .ic.on{opacity:1}
.pips{display:inline-flex;gap:calc(var(--u)*.8)}
.pips i{width:calc(var(--u)*2.2);height:calc(var(--u)*2.6);background:rgba(255,255,255,.14);transform:skewX(-18deg);border-radius:1px}
.pips i.on{background:var(--brand)}
.pips i.on.hot{background:var(--bad)}

/* ---------- bars ---------- */
.bar{position:relative;height:calc(var(--u)*1.8);background:rgba(255,255,255,.09);border-radius:99px;overflow:hidden}
.bar>i{position:absolute;inset:0;border-radius:inherit;transform-origin:left;background:linear-gradient(90deg,var(--ac),color-mix(in srgb,var(--ac) 60%,#fff));transition:transform .6s var(--ease)}
.bar>i.gain{background:var(--good);z-index:1}
.bar>i.loss{background:var(--bad);z-index:2}
.sbar{display:grid;grid-template-columns:calc(var(--u)*17) 1fr calc(var(--u)*13);align-items:center;gap:calc(var(--u)*2);font:600 var(--t-s)/1 var(--f-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--tx2)}
.sbar .v{text-align:right;color:var(--tx);font-size:var(--t-m)}
.sbar .d{font-size:var(--t-xs);margin-left:.3em}
.sbar .d.up{color:var(--good)}.sbar .d.dn{color:var(--bad)}

/* ---------- inputs ---------- */
.seg{display:flex;gap:calc(var(--u)*.8);padding:calc(var(--u)*.8);background:rgba(0,0,0,.4);border-radius:var(--r2);box-shadow:inset 0 0 0 1px var(--line)}
.seg button{flex:1;min-width:48px;min-height:max(48px,calc(var(--u)*11.5));padding:0 calc(var(--u)*1.5);border:0;border-radius:calc(var(--u)*2.2);background:transparent;color:var(--tx2);font:700 var(--t-m)/1 var(--f-ui);letter-spacing:.04em;cursor:pointer;transition:background .15s,color .15s,transform .1s}
.seg button.on{background:linear-gradient(180deg,#ffc43c,#ff9a1a);color:var(--ink)}
.seg button.pressed{transform:scale(.96)}
.slider{position:relative;height:var(--tap);display:flex;align-items:center;touch-action:none;cursor:pointer;min-width:calc(var(--u)*30)}
.slider .rail{position:relative;width:100%;height:calc(var(--u)*1.8);background:rgba(255,255,255,.12);border-radius:99px}
.slider .rail i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,var(--brand2),var(--brand));border-radius:99px}
.slider .knob{position:absolute;top:50%;width:calc(var(--u)*5.6);height:calc(var(--u)*5.6);min-width:22px;min-height:22px;background:#fff;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 1px 3px rgba(0,0,0,.6);transition:transform .12s}
.slider:active .knob{transform:translate(-50%,-50%) scale(1.15)}
.toggle{--tw:max(58px,calc(var(--u)*16));--kw:max(26px,calc(var(--u)*6.4));position:relative;width:var(--tw);height:var(--tap);border:0;background:none;cursor:pointer;padding:0}
.toggle::before{content:"";position:absolute;left:0;right:0;top:50%;height:calc(var(--u)*8.4);min-height:32px;transform:translateY(-50%);background:rgba(255,255,255,.14);border-radius:99px;transition:background .2s}
.toggle i{position:absolute;top:50%;left:var(--u);width:var(--kw);height:var(--kw);transform:translateY(-50%);background:#fff;border-radius:50%;box-shadow:0 1px 3px rgba(0,0,0,.5);transition:transform .25s var(--ease)}
.toggle.on::before{background:var(--brand)}
.toggle.on i{transform:translate(calc(var(--tw) - var(--kw) - var(--u)*2),-50%)}

/* ---------- toast / modal ---------- */
.toasts{position:absolute;left:0;right:0;top:calc(var(--safe-t) + var(--pad-y) + var(--tap) + var(--u)*2);display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;z-index:70}
.toast{display:flex;align-items:center;gap:calc(var(--u)*2.5);padding:calc(var(--u)*2.5) calc(var(--u)*5);font:700 var(--t-m)/1.1 var(--f-ui);background:rgba(16,20,29,.97);border-radius:99px;box-shadow:inset 0 0 0 1px var(--line2),0 4px 14px rgba(0,0,0,.45);animation:toast 2.6s var(--ease) both}
.toast .ic{font-size:1.4em;color:var(--good)}
.toast.bad .ic{color:var(--bad)}
@keyframes toast{0%{opacity:0;transform:translateY(-12px) scale(.94)}9%{opacity:1;transform:none}86%{opacity:1}100%{opacity:0;transform:translateY(-8px)}}
.modal{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(3,5,9,.7);pointer-events:auto;z-index:60;animation:fadeIn .2s ease both}
.modal .panel{width:min(86vw,calc(var(--u)*118));padding:calc(var(--u)*6);animation:pop .35s var(--ease) both}
.modal h2{margin:0 0 calc(var(--u)*2);font:800 var(--t-2xl)/1 var(--f-disp);font-style:italic;text-transform:uppercase}
.modal p{margin:0 0 calc(var(--u)*5);color:var(--tx2);font-size:var(--t-m);line-height:1.4}
.modal .acts{display:flex;gap:calc(var(--u)*3);justify-content:flex-end}
@keyframes fadeIn{from{opacity:0}}
@keyframes pop{from{opacity:0;transform:scale(.9) translateY(10px)}}

/* ---------- transition wipe (two slanted slabs) ---------- */
.wipe{position:absolute;inset:0;pointer-events:none;z-index:100;overflow:hidden;visibility:hidden}
.wipe.on{visibility:visible;pointer-events:auto}
.wipe i{position:absolute;top:-10%;bottom:-10%;left:-30%;width:160%;transform:translateX(-130%) skewX(-20deg);will-change:transform}
.wipe .a{background:var(--wc,#ffb020)}
.wipe .b{background:#07090e}
.wipe .m{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;opacity:0}
.wipe .m svg{width:calc(var(--u)*20);height:calc(var(--u)*20);animation:wipePulse 1.2s ease-in-out infinite}
@keyframes wipePulse{50%{transform:scale(1.06)}}
.fps{position:absolute;right:calc(var(--safe-r) + 6px);bottom:calc(var(--safe-b) + 4px);font:600 11px var(--f-num);color:#9fffc7;background:rgba(0,0,0,.55);padding:2px 6px;pointer-events:none;z-index:90}
`;
