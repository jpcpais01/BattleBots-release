/** Design system (DESIGN 8.6): graphite panels, clipped corners, thin accent lines, condensed display type. */
export const BASE_CSS = /* css */ `
:root{
  --u:min(1vw,1.9vh,11px);
  --ease:cubic-bezier(.2,.8,.2,1);
  --bg:#07080c; --tx:#e9eef7; --dim:#97a4ba; --faint:#5f6b80; --line:rgba(255,255,255,.09);
  --ac:#ffb21a; --ac2:#ff6a1a; --good:#3df58a; --bad:#ff4a5a; --cyan:#2ee8ff; --warn:#ffb21a;
  --cut:calc(var(--u)*1.3);
  --fs-xs:max(10px,calc(var(--u)*1.4)); --fs-s:max(12px,calc(var(--u)*1.75)); --fs-m:max(14px,calc(var(--u)*2.1));
  --fs-l:max(18px,calc(var(--u)*3)); --fs-xl:max(26px,calc(var(--u)*4.8)); --fs-xxl:max(40px,calc(var(--u)*9));
  --pad-x:max(14px,calc(var(--u)*3)); --pad-y:max(10px,calc(var(--u)*2.2));
  --safe-t:env(safe-area-inset-top,0px); --safe-b:env(safe-area-inset-bottom,0px); --safe-l:env(safe-area-inset-left,0px); --safe-r:env(safe-area-inset-right,0px);
  --font:'Oxanium','Chakra Petch',system-ui,sans-serif; --mono:'Chakra Petch','Oxanium',ui-monospace,monospace;
}
#ui{position:fixed;inset:0;pointer-events:none;font-family:var(--font);color:var(--tx);overflow:hidden;z-index:20;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;touch-action:none}
#ui *{box-sizing:border-box}
#ui button{font-family:inherit}
.scr{position:absolute;inset:0;pointer-events:none;padding:calc(var(--safe-t) + var(--pad-y)) calc(var(--safe-r) + var(--pad-x)) calc(var(--safe-b) + var(--pad-y)) calc(var(--safe-l) + var(--pad-x));display:flex;flex-direction:column;gap:var(--pad-y)}
.scr>*{pointer-events:auto}
.scr .pass{pointer-events:none}
.scr .pass>*{pointer-events:auto}
.hidden{display:none!important}
.fill{flex:1 1 0;min-height:0;min-width:0}
.row{display:flex;align-items:center;gap:calc(var(--u)*1.2)}
.col{display:flex;flex-direction:column;gap:calc(var(--u)*1)}
.sp{flex:1 1 0}
.dim{color:var(--dim)}
.mono{font-family:var(--mono);font-variant-numeric:tabular-nums}
.lbl{font-size:var(--fs-xs);letter-spacing:.2em;text-transform:uppercase;color:var(--dim);font-weight:600}
.num{font-variant-numeric:tabular-nums;font-feature-settings:'tnum'}

/* ---------- stagger entrances ---------- */
.st{opacity:0}
.scr.in .st{animation:stIn .6s var(--ease) both;animation-delay:calc(var(--i,0)*55ms + 90ms)}
.scr.in .st.l{animation-name:stInL}.scr.in .st.r{animation-name:stInR}.scr.in .st.d{animation-name:stInD}.scr.in .st.z{animation-name:stInZ}
.scr.out .st{animation:stOut .2s ease-in both;animation-delay:0s}
@keyframes stIn{from{opacity:0;transform:translateY(calc(var(--u)*2.4))}to{opacity:1;transform:none}}
@keyframes stInL{from{opacity:0;transform:translateX(calc(var(--u)*-5))}to{opacity:1;transform:none}}
@keyframes stInR{from{opacity:0;transform:translateX(calc(var(--u)*5))}to{opacity:1;transform:none}}
@keyframes stInD{from{opacity:0;transform:translateY(calc(var(--u)*-3))}to{opacity:1;transform:none}}
@keyframes stInZ{from{opacity:0;transform:scale(.82)}to{opacity:1;transform:none}}
@keyframes stOut{to{opacity:0;transform:translateY(calc(var(--u)*-1))}}

/* ---------- panels ---------- */
.panel{position:relative;background:linear-gradient(165deg,rgba(26,33,46,.94),rgba(10,13,20,.94));
  clip-path:polygon(var(--cut) 0,100% 0,100% calc(100% - var(--cut)),calc(100% - var(--cut)) 100%,0 100%,0 var(--cut));padding:calc(var(--u)*1.6) calc(var(--u)*2)}
.panel::before{content:"";position:absolute;left:0;top:var(--cut);bottom:0;width:2px;background:linear-gradient(180deg,var(--ac),transparent 85%)}
.panel::after{content:"";position:absolute;left:0;right:var(--cut);top:0;height:1px;background:linear-gradient(90deg,var(--ac),rgba(255,255,255,.12) 40%,transparent)}
.panel.flat::before,.panel.flat::after{display:none}
html.fx .panel.glass{background:linear-gradient(165deg,rgba(26,33,46,.72),rgba(10,13,20,.78));backdrop-filter:blur(10px) saturate(1.2)}
.panel-h{display:flex;align-items:center;gap:.8em;margin:0 0 calc(var(--u)*1.1);font-size:var(--fs-xs);letter-spacing:.24em;font-weight:700;color:var(--dim);text-transform:uppercase}
.panel-h::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,var(--line),transparent)}
.panel-h b{color:var(--ac)}

/* ---------- buttons ---------- */
.btn{position:relative;display:inline-flex;align-items:center;justify-content:center;gap:.6em;min-height:max(44px,calc(var(--u)*6));min-width:max(44px,calc(var(--u)*6));padding:0 calc(var(--u)*2.4);
  font:800 var(--fs-m)/1 var(--font);letter-spacing:.14em;text-transform:uppercase;color:var(--tx);white-space:nowrap;
  background:linear-gradient(180deg,rgba(255,255,255,.12),rgba(255,255,255,.04));border:0;border-bottom:max(2px,calc(var(--u)*.45)) solid rgba(0,0,0,.45);
  clip-path:polygon(var(--cut) 0,100% 0,100% calc(100% - var(--cut)),calc(100% - var(--cut)) 100%,0 100%,0 var(--cut));cursor:pointer;
  transition:transform .14s var(--ease),filter .14s,background .2s,border-bottom-width .14s;-webkit-appearance:none;appearance:none;outline:none;overflow:hidden}
.btn::before{content:"";position:absolute;left:0;top:var(--cut);bottom:0;width:3px;background:var(--ac);transition:width .15s}
.btn:hover{background:linear-gradient(180deg,rgba(255,255,255,.18),rgba(255,255,255,.07))}
.btn:hover::before{width:5px}
.btn.pressed,.btn:active{transform:translateY(max(1.5px,calc(var(--u)*.3))) scale(.972);border-bottom-width:1px;filter:brightness(1.25)}
.btn:focus-visible{box-shadow:0 0 0 2px var(--ac);filter:brightness(1.2)}
.btn.primary{color:#15100a;background:linear-gradient(180deg,var(--ac),var(--ac2));text-shadow:0 1px 0 rgba(255,255,255,.25)}
.btn.primary::before{background:#fff;opacity:.7}
.btn.primary::after{content:"";position:absolute;top:0;bottom:0;left:-40%;width:30%;transform:skewX(-20deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent);animation:sheen 4.2s ease-in-out infinite}
.btn.primary:hover{background:linear-gradient(180deg,var(--ac),var(--ac2));filter:brightness(1.1)}
.btn.big{min-height:max(54px,calc(var(--u)*8.4));font-size:var(--fs-l);padding:0 calc(var(--u)*3.4)}
.btn.sm{min-height:44px;font-size:var(--fs-s);padding:0 calc(var(--u)*1.6);letter-spacing:.1em}
.btn.ghost{background:transparent;border-bottom-color:transparent}
.btn.ghost::before{display:none}
.btn.icon{padding:0;width:max(44px,calc(var(--u)*6));font-size:var(--fs-l)}
.btn[disabled],.btn.disabled{opacity:.42;filter:saturate(.3);pointer-events:none}
.btn.warn{--ac:var(--bad);--ac2:#c42a3a}
.btn .sub{font-size:.62em;letter-spacing:.2em;opacity:.7;font-weight:600}
.btn.stack{flex-direction:column;gap:.3em;align-items:flex-start;justify-content:center;text-align:left;padding-left:calc(var(--u)*2.6)}
@keyframes sheen{0%,60%{left:-40%}100%{left:130%}}
.pulse{animation:pulse 1.6s ease-in-out infinite}
@keyframes pulse{50%{filter:brightness(1.35) drop-shadow(0 0 calc(var(--u)*1.4) var(--ac))}}

/* ---------- top bar / chips ---------- */
.topbar{display:flex;align-items:center;gap:calc(var(--u)*1.6);flex:0 0 auto;min-height:max(44px,calc(var(--u)*6))}
.topbar h1{margin:0;font-size:var(--fs-l);font-weight:800;letter-spacing:.16em;text-transform:uppercase;line-height:1;white-space:nowrap}
.topbar h1 small{display:block;font-size:var(--fs-xs);letter-spacing:.3em;color:var(--ac);font-weight:700;margin-bottom:.35em}
.chip{display:inline-flex;align-items:center;gap:.6em;height:max(36px,calc(var(--u)*4.6));padding:0 calc(var(--u)*1.6);font-weight:700;font-size:var(--fs-m);letter-spacing:.06em;white-space:nowrap;
  background:linear-gradient(180deg,rgba(255,255,255,.08),rgba(255,255,255,.03));clip-path:polygon(var(--cut) 0,100% 0,100% calc(100% - var(--cut)),calc(100% - var(--cut)) 100%,0 100%,0 var(--cut));border-bottom:2px solid var(--ac)}
.chip .coin{width:1.15em;height:1.15em;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff3b0,#ffb21a 55%,#b86a00);box-shadow:0 0 .8em rgba(255,178,26,.6);display:inline-block;position:relative}
.chip .coin::after{content:"";position:absolute;inset:26%;border-radius:50%;border:2px solid rgba(120,60,0,.55)}
.chip.bump{animation:bump .5s var(--ease)}
@keyframes bump{30%{transform:scale(1.18);filter:brightness(1.5)}}
.tag{display:inline-block;padding:.28em .7em;font-size:var(--fs-xs);font-weight:700;letter-spacing:.16em;text-transform:uppercase;background:rgba(255,255,255,.08);color:var(--dim);clip-path:polygon(5px 0,100% 0,calc(100% - 5px) 100%,0 100%)}
.tag.ac{background:var(--ac);color:#15100a}
.tag.good{background:rgba(61,245,138,.18);color:var(--good)}
.tag.bad{background:rgba(255,74,90,.18);color:var(--bad)}
.tag.warn{background:rgba(255,178,26,.18);color:var(--warn)}
.stars{display:inline-flex;gap:2px;color:var(--ac);font-size:var(--fs-s);letter-spacing:0}
.stars i{font-style:normal;opacity:.22}.stars i.on{opacity:1;text-shadow:0 0 8px var(--ac)}

/* ---------- stats ---------- */
.sbar{display:grid;grid-template-columns:5.6em 1fr 3.4em;align-items:center;gap:.7em;font-size:var(--fs-xs);letter-spacing:.14em;font-weight:700;text-transform:uppercase;color:var(--dim)}
.sbar .track{position:relative;height:calc(var(--u)*.9);min-height:6px;background:rgba(255,255,255,.08);transform:skewX(-20deg);overflow:hidden}
.sbar .fill{position:absolute;inset:0;transform-origin:left;background:linear-gradient(90deg,var(--ac),#fff);transition:transform .7s var(--ease);width:100%}
.sbar .fill.ghost{background:rgba(255,255,255,.35)}
.sbar .v{text-align:right;color:var(--tx);font-family:var(--mono)}
.delta{font-family:var(--mono);font-size:var(--fs-xs);font-weight:700;letter-spacing:.04em}
.delta.up{color:var(--good)}.delta.dn{color:var(--bad)}.delta.eq{color:var(--faint)}

/* ---------- sliders / toggles / segmented ---------- */
.seg{display:flex;gap:2px;padding:2px;background:rgba(0,0,0,.35)}
.seg button{flex:1;min-width:0;min-height:44px;padding:0 calc(var(--u)*.6);border:0;background:rgba(255,255,255,.06);color:var(--dim);font-weight:800;font-size:var(--fs-s);letter-spacing:.08em;text-transform:uppercase;cursor:pointer;transition:background .15s,color .15s,transform .1s}
.seg button.on{background:linear-gradient(180deg,var(--ac),var(--ac2));color:#15100a}
.seg button:active{transform:scale(.96)}
.slider{position:relative;height:44px;display:flex;align-items:center;touch-action:none;cursor:pointer;min-width:calc(var(--u)*18)}
.slider .rail{position:relative;width:100%;height:calc(var(--u)*.9);min-height:6px;background:rgba(255,255,255,.1);transform:skewX(-20deg)}
.slider .rail i{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,var(--ac2),var(--ac))}
.slider .knob{position:absolute;top:50%;width:calc(var(--u)*1.6);min-width:14px;height:calc(var(--u)*3.2);min-height:26px;background:#fff;transform:translate(-50%,-50%) skewX(-20deg);box-shadow:0 0 12px var(--ac);transition:transform .1s}
.slider:active .knob{transform:translate(-50%,-50%) skewX(-20deg) scale(1.2)}
.toggle{position:relative;width:calc(var(--u)*7.2);min-width:56px;height:44px;border:0;background:none;cursor:pointer;padding:0}
.toggle::before{content:"";position:absolute;left:0;right:0;top:50%;height:calc(var(--u)*3.2);min-height:24px;transform:translateY(-50%) skewX(-12deg);background:rgba(255,255,255,.1);transition:background .2s}
.toggle i{position:absolute;top:50%;left:6px;width:calc(var(--u)*3);min-width:20px;height:calc(var(--u)*2.2);min-height:16px;transform:translateY(-50%) skewX(-12deg);background:#fff;transition:left .25s var(--ease),background .2s}
.toggle.on::before{background:var(--ac)}
.toggle.on i{left:calc(100% - max(20px,calc(var(--u)*3)) - 6px);background:#15100a}

/* ---------- toast / modal ---------- */
.toasts{position:absolute;left:0;right:0;top:calc(var(--safe-t) + var(--pad-y) + max(44px,calc(var(--u)*6)));display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;z-index:70}
.toast{padding:.7em 1.4em;font-weight:700;font-size:var(--fs-s);letter-spacing:.12em;text-transform:uppercase;background:rgba(14,18,26,.95);border-bottom:2px solid var(--ac);clip-path:polygon(var(--cut) 0,100% 0,100% calc(100% - var(--cut)),calc(100% - var(--cut)) 100%,0 100%,0 var(--cut));animation:toast 2.6s var(--ease) both}
.toast.bad{border-bottom-color:var(--bad)}
@keyframes toast{0%{opacity:0;transform:translateY(-14px) scale(.9)}10%{opacity:1;transform:none}85%{opacity:1}100%{opacity:0;transform:translateY(-8px)}}
.modal{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(3,4,8,.62);pointer-events:auto;z-index:60;animation:fadeIn .2s ease both}
.modal .panel{min-width:min(86vw,calc(var(--u)*50));animation:pop .35s var(--ease) both}
.modal h2{margin:0 0 .5em;font-size:var(--fs-l);letter-spacing:.14em;text-transform:uppercase}
.modal p{margin:0 0 1.2em;color:var(--dim);font-size:var(--fs-s);line-height:1.45}
.modal .acts{display:flex;gap:calc(var(--u)*1.2);justify-content:flex-end}
@keyframes fadeIn{from{opacity:0}}
@keyframes pop{from{opacity:0;transform:scale(.88) translateY(10px)}}

/* ---------- transition wipe ---------- */
.wipe{position:absolute;inset:0;pointer-events:none;z-index:100;overflow:hidden;visibility:hidden}
.wipe.on{visibility:visible;pointer-events:auto}
.wipe i{position:absolute;top:-10%;bottom:-10%;left:-30%;width:160%;transform:translateX(-130%) skewX(-20deg);will-change:transform}
.wipe .a{background:linear-gradient(90deg,var(--wc,#ffb21a),var(--wc2,#ff6a1a))}
.wipe .b{background:#090b11;box-shadow:0 0 0 2px rgba(255,255,255,.05)}

/* ---------- fps ---------- */
.fps{position:absolute;right:calc(var(--safe-r) + 6px);bottom:calc(var(--safe-b) + 4px);font:600 11px var(--mono);color:#9fffc7;background:rgba(0,0,0,.55);padding:2px 6px;pointer-events:none;z-index:90}
`;
