/**
 * Per-screen layout and component styles (design tokens and base components live in ../styles.ts).
 * Calm, compact phone UI: --u is ~3 px on an 844 x 390 phone, body text 11-13 px, 44 px tap targets, thin lines, no decoration.
 */
export const SCREEN_CSS = /* css */ `
.scr{isolation:isolate}
.scr::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;
  background:radial-gradient(ellipse 85% 80% at 50% 52%,transparent 55%,rgba(3,5,9,.45) 100%),linear-gradient(180deg,rgba(3,5,9,.5) 0,transparent 20%),linear-gradient(0deg,rgba(3,5,9,.45) 0,transparent 20%)}
.scr::after{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none}
html.fx .scr:not(.vs)::after{background:var(--hatch)}
.results>.top::after{display:none}
.scr.title::before{background:linear-gradient(180deg,rgba(3,5,9,.6) 0,transparent 40%),linear-gradient(0deg,rgba(3,5,9,.78) 0,transparent 34%)}
.scr.pause::before,.scr.pause::after{display:none}
.wide{width:100%}
i.coin,.ic.coin.fly{flex:0 0 auto}
.ic.coin.fly{position:fixed;left:0;top:0;width:calc(var(--u)*5);height:calc(var(--u)*5);min-width:15px;min-height:15px;margin:calc(var(--u)*-2.5) 0 0 calc(var(--u)*-2.5);pointer-events:none;z-index:90;opacity:0}
.name-input{width:100%;font:800 var(--t-2xl)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.04em;text-align:center;padding:calc(var(--u)*2.5);border-radius:0;clip-path:var(--clip-cut-s);border:0;box-shadow:inset 0 0 0 1.5px var(--brand);background:#0a0d14;color:#fff;outline:none}

/* ---------- portraits ---------- */
.bp{display:block;position:relative;width:calc(var(--u)*11);height:calc(var(--u)*11);flex:0 0 auto;overflow:hidden;background:#0a0d14;border-radius:0;clip-path:var(--clip-cut-s);box-shadow:inset 0 0 0 1px var(--line2)}
.bp::after{content:"";position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--ac,#fff) 70%,transparent),inset 0 -14px 14px -10px rgba(0,0,0,.6)}
.bp img{display:block;width:100%;height:100%;object-fit:cover;pointer-events:none}
.bp.lg{width:calc(var(--u)*14);height:calc(var(--u)*14)}
.badge-mono,.bm{display:flex;align-items:center;justify-content:center;width:calc(var(--u)*11);height:calc(var(--u)*11);font:800 var(--t-m)/1 var(--f-disp);font-style:italic;color:#10131a;background:linear-gradient(180deg,color-mix(in srgb,var(--ac) 90%,#fff),color-mix(in srgb,var(--ac) 70%,#000));border-radius:0;clip-path:var(--clip-cut-s);flex:0 0 auto}
.badge-mono{width:calc(var(--u)*14);height:calc(var(--u)*14);font-size:var(--t-xl)}

/* ---------- title ---------- */
.title{align-items:center;justify-content:flex-start;padding-top:calc(var(--safe-t) + max(14px,3.2vh))}
.scr.title{pointer-events:auto}
.title>*{pointer-events:none}
.lbx{display:none}
.lockup{display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*1.8)}
.lk-row{display:flex;align-items:center;gap:calc(var(--u)*3)}
.lockup{position:relative}
.lockup::before{content:"";position:absolute;left:-30%;right:-30%;top:-40%;bottom:-60%;z-index:-1;background:radial-gradient(ellipse 50% 50% at 50% 50%,rgba(255,176,32,.2),transparent 70%);pointer-events:none}
.lk-row{position:relative}
.lk-row::after{content:"";position:absolute;left:4%;right:4%;bottom:calc(var(--u)*-1.8);height:calc(var(--u)*.9);min-height:2px;background:linear-gradient(90deg,transparent,var(--brand) 20%,var(--brand-hi) 50%,var(--brand) 80%,transparent);clip-path:polygon(2% 0,100% 0,98% 100%,0 100%);opacity:.9}
.logo-mark{width:calc(var(--u)*13);height:calc(var(--u)*13);flex:0 0 auto}
.wm{display:flex;gap:.16em;font:900 italic calc(var(--u)*14.5)/.85 var(--f-disp);text-transform:uppercase;letter-spacing:.02em;filter:drop-shadow(0 2px 0 rgba(0,0,0,.55))}
.wm span{padding-right:.06em}
.w1{background:linear-gradient(180deg,#ffffff 0,#cfd8e6 55%,#8d9ab0 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.w2{background:linear-gradient(180deg,#ffd45e 0,#ffa622 55%,#ff7418 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.tagline{display:flex;align-items:center;gap:calc(var(--u)*3);font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.5em;text-indent:.5em;color:var(--tx2);text-transform:uppercase}
.tagline i{display:block;width:calc(var(--u)*12);height:1px;background:linear-gradient(90deg,transparent,rgba(255,176,32,.8))}
.tagline i:last-child{background:linear-gradient(270deg,transparent,rgba(255,176,32,.8))}
/* title: logo plate on the left, hero bot on the right */
.title{align-items:flex-start;justify-content:center;gap:calc(var(--u)*6);padding-left:calc(var(--safe-l) + max(var(--pad-x),4.5vw))}
.title>.sp{display:none}
.title .lockup{align-items:flex-start;gap:calc(var(--u)*2.6);padding:calc(var(--u)*5) calc(var(--u)*13) calc(var(--u)*5) calc(var(--u)*7);
  background:linear-gradient(180deg,var(--brand-hi),var(--brand2)) left/calc(var(--u)*1.1) 100% no-repeat,radial-gradient(ellipse 70% 90% at 20% 40%,rgba(255,176,32,.18),transparent 70%),linear-gradient(90deg,rgba(8,11,18,.78),rgba(8,11,18,.5) 65%,rgba(8,11,18,0));box-shadow:inset 0 1px 0 rgba(255,255,255,.1)}
.title .lockup::before{display:none}
.title .lk-row{gap:calc(var(--u)*4)}
.title .logo-mark{width:calc(var(--u)*19);height:calc(var(--u)*19)}
.title .wm{flex-direction:column;gap:.04em;font-size:calc(var(--u)*15.5)}
.title .lk-row::after{left:0;right:0}
.title .tagline{letter-spacing:.42em;text-indent:0}
.title .tagline i:first-child{display:none}
.title .tap{margin-left:calc(var(--u)*7)}
html.fx .title .lockup::after{content:"";position:absolute;top:0;bottom:0;left:0;width:30%;background:linear-gradient(100deg,transparent,rgba(255,255,255,.14),transparent);transform:translateX(-120%) skewX(-18deg);animation:lkSheen 5.5s ease-in-out 1.2s infinite;pointer-events:none}
@keyframes lkSheen{0%,70%{transform:translateX(-120%) skewX(-18deg)}100%{transform:translateX(520%) skewX(-18deg)}}
.tap{display:flex;align-items:center;gap:calc(var(--u)*3);padding:calc(var(--u)*2.6) calc(var(--u)*8);--k:calc(var(--u)*3);clip-path:var(--clip-slant);font:800 italic var(--t-l)/1 var(--f-disp);letter-spacing:.24em;text-indent:.24em;color:#fff;text-transform:uppercase;background:linear-gradient(180deg,rgba(255,176,32,.22),rgba(255,176,32,.06));box-shadow:inset 0 1px 0 rgba(255,211,106,.55),inset 0 -2px 0 rgba(255,176,32,.5)}
.tap span{animation:tapblink 2.2s ease-in-out infinite}
.tap .ic{color:var(--brand);font-size:1.2em;animation:tapnudge 1.2s ease-in-out infinite}
.tap .ic:first-child{transform:scaleX(-1);animation-name:tapnudgeL}
@keyframes tapnudge{50%{transform:translateX(3px)}}
@keyframes tapnudgeL{0%,100%{transform:scaleX(-1) translateX(0)}50%{transform:scaleX(-1) translateX(3px)}}
@keyframes tapblink{50%{opacity:.5}}
.ver{position:absolute;right:calc(var(--safe-r) + var(--pad-x));bottom:calc(var(--safe-b) + var(--pad-y));display:flex;gap:calc(var(--u)*2);font:600 var(--t-xs)/1 var(--f-ui);letter-spacing:.2em;color:var(--tx3);text-transform:uppercase}
.ver b{color:var(--tx2)}

/* ---------- home ---------- */
.pilot{display:flex;align-items:center;gap:calc(var(--u)*2.4);min-height:var(--tap);padding:0 calc(var(--u)*6) 0 calc(var(--u)*1.2);--k:calc(var(--u)*2.4);border:0;border-radius:0;clip-path:var(--clip-slant-r);background:linear-gradient(90deg,rgba(40,48,66,.85),rgba(10,13,19,.7));box-shadow:inset 0 1px 0 rgba(255,255,255,.14);cursor:pointer;text-align:left;transition:transform .12s var(--ease)}
.pilot.pressed{transform:scale(.97)}
.pilot .av{width:calc(var(--u)*9.5);height:calc(var(--u)*9.5);min-width:30px;min-height:30px;border-radius:0;clip-path:var(--clip-cut-s);display:flex;align-items:center;justify-content:center;background:linear-gradient(180deg,#ffd46a,#ff9a12);color:var(--ink);font:900 italic var(--t-l)/1 var(--f-disp)}
.pilot .pn{font-size:var(--t-l);line-height:1}
.pilot .ps{font-size:var(--t-xs);color:var(--tx3);letter-spacing:.08em;text-transform:uppercase}
.pilot .ps b{color:var(--tx2);font-size:var(--t-s)}
.hm-body{display:flex;align-items:flex-end;min-height:0}
.hm-left{width:calc(var(--u)*52);display:flex;flex-direction:column;gap:calc(var(--u)*1.6);justify-content:flex-end}
.navbtn{position:relative;display:flex;align-items:center;gap:calc(var(--u)*3);width:100%;min-height:var(--tap);padding:0 calc(var(--u)*7) 0 calc(var(--u)*4.4);--k:calc(var(--u)*3);border:0;border-radius:0;clip-path:var(--clip-slant-r);cursor:pointer;text-align:left;
  background:linear-gradient(90deg,var(--brand) 0,var(--brand) calc(var(--u)*1),transparent calc(var(--u)*1)),linear-gradient(90deg,rgba(38,46,64,.92),rgba(10,13,19,.7));box-shadow:inset 0 1px 0 rgba(255,255,255,.12);transition:transform .12s var(--ease),filter .18s;flex:0 0 auto;color:var(--tx)}
.navbtn.pressed{transform:translateX(3px) scale(.985);filter:brightness(1.25)}
.navbtn .ni{color:var(--brand);font-size:calc(var(--u)*6.2);display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.navbtn .nt{display:flex;flex-direction:column;gap:calc(var(--u)*.6);flex:1;min-width:0}
.navbtn .nt b{font:800 var(--t-xl)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.06em}
.navbtn .nt small{display:none}
.navbtn .ar{display:none}
.nf{--cut:calc(var(--u)*3.6);width:calc(var(--u)*72);display:flex;flex-direction:column;gap:calc(var(--u)*2.2);padding:calc(var(--u)*3)}
.nf .sec-h{margin:0}
.nf-ban{display:flex;flex-direction:column;gap:calc(var(--u)*1.4);margin:calc(var(--u)*-3) calc(var(--u)*-3) 0;padding:calc(var(--u)*2.8) calc(var(--u)*3.4) calc(var(--u)*2.4);background:linear-gradient(100deg,color-mix(in srgb,var(--ac) 42%,transparent),color-mix(in srgb,var(--ac) 8%,transparent) 75%,transparent),linear-gradient(180deg,rgba(255,255,255,.06),transparent);box-shadow:inset 0 -1px 0 color-mix(in srgb,var(--ac) 55%,transparent)}
.nf-ban .kick{font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.2em;color:var(--ac);filter:brightness(1.5)}
.nf-ban .bn-top{display:flex;align-items:center;gap:calc(var(--u)*2)}
.nf-ban .cn{font:900 italic var(--t-xl)/1 var(--f-disp);text-transform:uppercase;letter-spacing:.03em;text-shadow:0 2px 0 rgba(0,0,0,.45)}
.nf-ban .cc{font:600 var(--t-xs)/1 var(--f-ui);letter-spacing:.1em;text-transform:uppercase;color:var(--tx2)}
.nf-ban .cf{font-size:var(--t-s);color:var(--tx2)}
.pips{display:flex;gap:calc(var(--u)*1.2)}
.pips i{display:block;width:calc(var(--u)*5);height:calc(var(--u)*1.6);min-height:4px;transform:skewX(-18deg);background:rgba(255,255,255,.16)}
.pips i.on{background:var(--ac);filter:brightness(1.25)}
.pips i.cur{background:var(--ac);opacity:.55}
html.fx .pips i.cur{animation:pipPulse 1.6s ease-in-out infinite}
@keyframes pipPulse{50%{opacity:1}}
.pstrip{display:flex;align-items:center;gap:calc(var(--u)*6);flex:0 0 auto;padding:calc(var(--u)*1.7) calc(var(--u)*5) calc(var(--u)*1.7) calc(var(--u)*3);--k:calc(var(--u)*2.4);clip-path:var(--clip-slant);background:linear-gradient(90deg,rgba(10,13,19,.82),rgba(10,13,19,.55));box-shadow:inset 0 1px 0 rgba(255,255,255,.1)}
.ps-tour{flex:1;display:flex;align-items:center;gap:calc(var(--u)*2.4);min-width:0}
.ps-tour b{font-size:var(--t-s);color:var(--tx2)}
.ps-l,.ps-stat span{font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.16em;color:var(--tx3);white-space:nowrap}
.ps-bar{flex:1;display:flex;gap:calc(var(--u)*.8);min-width:0}
.ps-bar i{position:relative;display:block;flex:1;height:calc(var(--u)*1.5);min-height:4px;overflow:hidden;background:rgba(255,255,255,.12);transform:skewX(-18deg)}
.ps-bar i::after{content:"";position:absolute;inset:0;background:var(--ac);transform:scaleX(var(--f,0));transform-origin:left}
.ps-stat{display:flex;align-items:baseline;gap:calc(var(--u)*1.6)}
.ps-stat b{font-size:var(--t-m);color:var(--tx)}
.nf-opp{gap:calc(var(--u)*3);align-items:center}
.nf-opp .nm{font-size:var(--t-xl)}
.nf-opp .ti{font-size:var(--t-s);color:var(--tx2);font-style:italic}
.nf-btns{display:flex;flex-direction:column;gap:calc(var(--u)*1.8)}

/* ---------- garage / shop ---------- */
.g-body{display:flex;gap:var(--gap);min-height:0;align-items:stretch}
.g-left{width:calc(var(--u)*46);flex:0 0 auto;display:flex;flex-direction:column;gap:calc(var(--u)*1.8);min-height:0;justify-content:space-between}
.g-slots{display:grid;grid-template-columns:1fr 1fr;gap:calc(var(--u)*1.4);flex:0 0 auto}
.stile{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u)*.8);height:var(--tap);padding:0;border:0;border-radius:0;clip-path:var(--clip-cut-s);overflow:hidden;cursor:pointer;color:var(--tx2);
  background:linear-gradient(180deg,rgba(36,44,60,.85),rgba(12,15,22,.8));box-shadow:inset 0 1px 0 rgba(255,255,255,.12),inset 0 0 0 1px var(--line);transition:transform .12s var(--ease),background .18s,color .18s}
.stile .ic{font-size:calc(var(--u)*5)}
.stile .sl{font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.1em;text-transform:uppercase}
.stile .mk{position:absolute;left:30%;right:30%;bottom:0;height:calc(var(--u)*.6);background:var(--ac);border-radius:2px 2px 0 0;opacity:.85}
.stile.on{color:#fff;background:linear-gradient(180deg,rgba(255,176,32,.3),rgba(255,176,32,.08));box-shadow:inset 0 1px 0 rgba(255,211,106,.6),inset 0 0 0 1.5px var(--brand)}
.stile.on .ic{color:var(--brand)}
.stile.pressed{transform:scale(.96)}
.stile .dot{position:absolute;right:calc(var(--u)*1.8);top:calc(var(--u)*1.8);width:calc(var(--u)*1.6);height:calc(var(--u)*1.6);border-radius:50%;background:var(--good)}
.stile.flash{animation:tileFlash .5s var(--ease)}
@keyframes tileFlash{0%{transform:scale(1)}25%{transform:scale(1.05)}100%{transform:scale(1)}}
.stile.mk{gap:calc(var(--u)*.6)}
.stile.mk .mono{display:none}
.stile.mk .sl{font:800 var(--t-m)/1 var(--f-disp);font-style:italic;letter-spacing:.04em;color:var(--tx)}
.stile.mk .cn{font-size:var(--t-xs);color:var(--tx3);font-weight:600}
.stile.mk.on .cn{color:var(--tx2)}
.g-stats{flex:0 0 auto;min-height:0;display:flex;flex-direction:column;padding:calc(var(--u)*2.6);overflow:hidden}
.g-stats .sec-h{margin-bottom:calc(var(--u)*1.8)}
.g-stats .sec-h b{display:none}
.g-stats .sec-h .num{text-transform:none;letter-spacing:.02em;font-weight:600;white-space:nowrap}
.g-bars{display:flex;flex-direction:column;gap:calc(var(--u)*2.8);flex:0 0 auto}
.gs{display:flex;flex-direction:column;gap:calc(var(--u)*1.3)}
.gs-t{display:flex;align-items:baseline;gap:calc(var(--u)*1.2);font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.1em;text-transform:uppercase;color:var(--tx3)}
.gs-t span{flex:1}
.gs-t b{font:700 var(--t-m)/1 var(--f-num);letter-spacing:0;color:var(--tx)}
.gs-t .d{font:700 var(--t-xs)/1 var(--f-num);font-style:normal;letter-spacing:0;min-width:calc(var(--u)*9);text-align:right;animation:stIn .25s var(--ease) both}
.gs-t .d.up{color:var(--good)}.gs-t .d.dn{color:var(--bad)}
.g-stats .bar{height:calc(var(--u)*1.1)}
.g-stats .sbar{grid-template-columns:calc(var(--u)*12.5) 1fr calc(var(--u)*9.5);font-size:var(--t-xs);gap:calc(var(--u)*1.5);letter-spacing:.04em}
.g-stats .sbar .v{font-size:var(--t-s)}
.g-stats .sbar .d{display:none}
.g-center{flex:1 1 0;min-width:0;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:calc(var(--u)*1.5)}
.g-chips,.g-center>.gchip{display:flex;flex-direction:column;gap:calc(var(--u)*1.2);align-items:center;max-width:100%}
.gchip{display:flex;align-items:center;gap:calc(var(--u)*2);padding:calc(var(--u)*1.6) calc(var(--u)*4);--k:calc(var(--u)*2);clip-path:var(--clip-slant);background:linear-gradient(180deg,rgba(30,38,54,.88),rgba(10,13,19,.85));box-shadow:inset 0 1px 0 rgba(255,255,255,.12);font-size:var(--t-xs);line-height:1.25;color:var(--tx2);max-width:100%}
.gchip b{color:var(--ac);font-weight:700}
.gchip .ic{font-size:1.4em;color:var(--ac)}
.gchip.warn{color:#ffe0a0;background:linear-gradient(180deg,rgba(80,58,10,.85),rgba(28,20,6,.85))}
.gchip.warn .ic,.gchip.warn b{color:var(--warn)}
.g-right{width:max(calc(var(--u)*90),284px);flex:0 0 auto;display:flex;flex-direction:column;min-height:0;padding:calc(var(--u)*2.6);gap:calc(var(--u)*2)}
.g-head{display:flex;align-items:center;gap:calc(var(--u)*2);flex:0 0 auto;font-size:var(--t-xs);padding:0 calc(var(--u)*.5)}
.g-head .ic{font-size:calc(var(--u)*4.6);color:var(--brand)}
.g-head b{font-size:var(--t-l);line-height:1}
.g-head .mono .ic{font-size:1.35em}
.g-head .mono{display:flex;align-items:center;justify-content:center;width:calc(var(--u)*5.6);height:calc(var(--u)*5.6);border-radius:calc(var(--u)*1.4);background:var(--ac);color:#12100a;font:900 italic var(--t-s)/1 var(--f-disp)}
.g-list{flex:1 1 0;min-height:0;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:calc(var(--u)*1.4);touch-action:pan-y;scrollbar-width:none;overscroll-behavior:contain;margin:0 calc(var(--u)*-1);padding:calc(var(--u)*.8)}
.g-list::-webkit-scrollbar{display:none}
.g-right.more .g-list{-webkit-mask-image:linear-gradient(180deg,#000 calc(100% - var(--u)*7),transparent);mask-image:linear-gradient(180deg,#000 calc(100% - var(--u)*7),transparent)}
.g-right.moreup .g-list{-webkit-mask-image:linear-gradient(180deg,transparent,#000 calc(var(--u)*5));mask-image:linear-gradient(180deg,transparent,#000 calc(var(--u)*5))}
.g-right.more.moreup .g-list{-webkit-mask-image:linear-gradient(180deg,transparent,#000 calc(var(--u)*5),#000 calc(100% - var(--u)*7),transparent);mask-image:linear-gradient(180deg,transparent,#000 calc(var(--u)*5),#000 calc(100% - var(--u)*7),transparent)}
.pcard{scroll-margin:calc(var(--u)*5) 0}
.pcard.sel .pc-sp{display:none}
.mk-all{flex:0 0 auto}
.g-foot{flex:0 0 auto}
.g-mk{display:flex;flex:0 0 auto;margin:calc(var(--u)*-1) calc(var(--u)*-1) 0;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;touch-action:pan-x;overscroll-behavior:contain;-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - var(--u)*6),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - var(--u)*6),transparent)}
.g-mk::-webkit-scrollbar{display:none}
.mkc{position:relative;flex:0 0 44px;width:44px;height:44px;min-width:44px;padding:0;border:0;background:none;cursor:pointer;display:flex;align-items:center;justify-content:center;color:var(--tx2)}
.mkc .md{display:flex;align-items:center;justify-content:center;width:calc(var(--u)*9);min-width:27px;height:calc(var(--u)*9);min-height:27px;border-radius:0;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);font:900 italic var(--t-m)/1 var(--f-disp);color:var(--ac,var(--tx2));background:color-mix(in srgb,var(--ac,#fff) 14%,#0a0d14);box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--ac,#fff) 45%,transparent);transition:transform .2s var(--spring),background .2s,color .2s,box-shadow .2s}
.mkc .md .ic{font-size:1.5em;color:inherit}
.mkc.on .md{background:var(--ac,var(--brand));color:#12100a;transform:scale(1.12);box-shadow:inset 0 0 0 2px rgba(255,255,255,.55)}
.mkc.on .md .ic{color:#12100a}
.mkc.eq::after{content:'';position:absolute;bottom:calc(var(--u)*.9);left:50%;width:calc(var(--u)*2.4);height:calc(var(--u)*.7);min-width:6px;min-height:2px;margin-left:calc(var(--u)*-1.2);background:var(--brand)}
.mkc.pressed .md{transform:scale(.9)}
.pc-sp{display:flex;align-items:center;gap:calc(var(--u)*1.2);min-width:0;font:600 var(--t-xs)/1.15 var(--f-ui);color:var(--tx3)}
.pc-sp .ic{font-size:1.35em;color:var(--brand);flex:0 0 auto}
.pc-sp b{color:var(--brand);font-weight:700;white-space:nowrap;flex:0 0 auto}
.pc-sp .ellip{flex:1;min-width:0}
.pc-spec{display:flex;align-items:flex-start;gap:calc(var(--u)*2.2);padding:calc(var(--u)*1.8) calc(var(--u)*2.2);clip-path:var(--clip-cut-s);background:linear-gradient(90deg,rgba(255,176,32,.16),rgba(255,176,32,.04));box-shadow:inset 3px 0 0 var(--brand)}
.pc-spec .si{display:flex;align-items:center;justify-content:center;width:calc(var(--u)*8);height:calc(var(--u)*8);clip-path:var(--clip-cut-s);background:rgba(255,176,32,.16);color:var(--brand);font-size:calc(var(--u)*4.8);flex:0 0 auto}
.pc-spec .k{font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.14em;color:var(--tx3);margin-bottom:calc(var(--u)*.8)}
.pc-spec b{font:800 var(--t-m)/1.05 var(--f-disp);font-style:italic;letter-spacing:.03em;text-transform:uppercase;color:var(--brand)}
.pc-spec p{margin:calc(var(--u)*.8) 0 0;font:500 var(--t-xs)/1.3 var(--f-ui);color:var(--tx2)}
.pc-role{font:600 var(--t-xs)/1.25 var(--f-num);color:var(--tx3);letter-spacing:.01em}
.pcard{position:relative;display:flex;flex-direction:column;gap:calc(var(--u)*1.8);padding:calc(var(--u)*1.6) calc(var(--u)*2.2) calc(var(--u)*1.6) calc(var(--u)*3);background:linear-gradient(90deg,rgba(255,255,255,.07),rgba(255,255,255,.03));border-radius:0;clip-path:var(--clip-cut-s);box-shadow:inset 0 1px 0 rgba(255,255,255,.08),inset 0 0 0 1px var(--line);flex:0 0 auto;cursor:pointer;transition:background .2s,transform .12s var(--ease),box-shadow .2s}
.pcard.pressed{transform:scale(.985)}
.pcard::before{content:"";position:absolute;left:0;top:0;bottom:0;width:calc(var(--u)*.9);background:var(--ac,var(--brand));opacity:.55}
.pcard.sel{background:linear-gradient(90deg,rgba(255,176,32,.22),rgba(255,176,32,.06));box-shadow:inset 0 1px 0 rgba(255,211,106,.4),inset 0 0 0 1.5px var(--brand)}
.pcard.sel::before{opacity:1;background:var(--brand)}
.pc-row{display:flex;align-items:center;gap:calc(var(--u)*2.2);min-height:calc(var(--u)*10)}
.pc-ic{width:calc(var(--u)*9);height:calc(var(--u)*9);border-radius:calc(var(--u)*2);background:color-mix(in srgb,var(--ac) 22%,#0a0d14);color:var(--ac);font-size:calc(var(--u)*5);display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.pc-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:calc(var(--u)*1)}
.pc-name{font:700 var(--t-m)/1.1 var(--f-ui);letter-spacing:.01em}
.pc-sub{display:flex;align-items:center;gap:calc(var(--u)*1.8);min-width:0}
.pc-sub .stars{font-size:var(--t-xs)}
.mkn{font:700 var(--t-xs)/1 var(--f-disp);letter-spacing:.08em;text-transform:uppercase;color:var(--ac)}
.pc-end{display:flex;flex-direction:column;align-items:flex-end;gap:calc(var(--u)*1);flex:0 0 auto;font-size:var(--t-s)}
.pc-end .price{font-size:var(--t-m)}
.pc-end .tag.popin,.tag.popin{animation:tagPop .4s var(--spring)}
@keyframes tagPop{0%{transform:scale(.6);opacity:0}100%{transform:scale(1);opacity:1}}
.pc-more{display:flex;flex-direction:column;gap:calc(var(--u)*1.4);padding-top:calc(var(--u)*1.8);border-top:1px solid var(--line);animation:stIn .3s var(--ease) both}
.pc-blurb{font-size:var(--t-xs);color:var(--tx2);line-height:1.3;font-style:italic}
.pc-blurb{display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.pc-deltas{display:flex;gap:calc(var(--u)*2.6);flex-wrap:wrap}
.delta{font:700 var(--t-xs)/1 var(--f-num);letter-spacing:0;white-space:nowrap}
.delta.up{color:var(--good)}.delta.dn{color:var(--bad)}
.eqd{background:rgba(61,230,143,.1)!important;color:var(--good)!important;box-shadow:inset 0 0 0 1px rgba(61,230,143,.35)!important;pointer-events:none}
.shopcard .btn.buy{min-height:var(--tap);padding:0 calc(var(--u)*2.6);font-size:var(--t-s)}
.shopcard .pc-row{min-height:var(--tap)}
.shop-info .si-tag{font-size:var(--t-xs);font-style:italic;color:var(--tx);line-height:1.3;margin-bottom:calc(var(--u)*1.5)}
.shop-info .si-row{display:flex;flex-direction:column;gap:calc(var(--u)*.6);margin-top:calc(var(--u)*1);font-size:var(--t-xs);line-height:1.25;color:var(--tx2)}
.shop-info .si-set{color:var(--tx)}
.shop .g-foot .gchip{justify-content:center;width:100%}

/* ---------- world map ---------- */
.pins{position:absolute;inset:0;pointer-events:none!important}
.pin{position:absolute;left:0;top:0;width:var(--tap);height:var(--tap);display:flex;align-items:center;justify-content:center;padding:0;border:0;background:none;color:var(--tx);cursor:pointer;pointer-events:auto;will-change:transform;transition:opacity .25s}
.pin .pn{display:flex;align-items:center;justify-content:center;width:calc(var(--u)*6.4);height:calc(var(--u)*6.4);min-width:22px;min-height:22px;border-radius:0;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);font-size:var(--t-xs);background:#0a0d14;border:0;color:var(--ac);box-shadow:inset 0 0 0 1.5px var(--ac);transition:transform .25s var(--spring),background .2s,color .2s}
.pin .pn .ic{font-size:1.2em}
.pin.done .pn{box-shadow:inset 0 0 0 1.5px var(--good);color:var(--good)}
.pin.locked .pn{box-shadow:inset 0 0 0 1.5px #566176;color:#8794a8}
.pin .pl{position:absolute;top:calc(100% - 8px);left:50%;transform:translateX(-50%);padding:calc(var(--u)*1) calc(var(--u)*3);--k:calc(var(--u)*1.4);clip-path:var(--clip-slant);background:rgba(10,13,19,.9);font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.1em;white-space:nowrap;color:#fff;opacity:0;pointer-events:none;transition:opacity .2s}
.pin.sel .pn{transform:scale(1.2);background:var(--ac);color:#12100a;box-shadow:inset 0 0 0 1.5px #fff}
.pin.sel::after{content:"";position:absolute;left:50%;top:50%;width:calc(var(--u)*7.5);height:calc(var(--u)*7.5);min-width:26px;min-height:26px;margin:calc(var(--u)*-3.75) 0 0 calc(var(--u)*-3.75);box-sizing:border-box;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);border:1.5px solid var(--ac);animation:pinring 2.2s ease-out infinite}
@keyframes pinring{0%{transform:scale(.8);opacity:.8}100%{transform:scale(1.7);opacity:0}}
.pin.sel .pl{opacity:1}
.pin.pressed .pn{transform:scale(.9)}
.map-body{display:flex;min-height:0;gap:var(--gap);align-items:stretch}
.cup-list{width:calc(var(--u)*56);flex:0 0 auto;display:flex;flex-direction:column;gap:calc(var(--u)*1.2);overflow-y:auto;min-height:0;touch-action:pan-y;scrollbar-width:none;overscroll-behavior:contain}
.cup-list::-webkit-scrollbar{display:none}
.cup-list.more{-webkit-mask-image:linear-gradient(180deg,#000 calc(100% - var(--u)*7),transparent);mask-image:linear-gradient(180deg,#000 calc(100% - var(--u)*7),transparent)}
.scr.map{gap:calc(var(--u)*2)}
.cupcard{position:relative;display:flex;align-items:center;gap:calc(var(--u)*2.4);min-height:var(--tap);padding:0 calc(var(--u)*5) 0 calc(var(--u)*3);--k:calc(var(--u)*2.4);clip-path:var(--clip-slant-r);border:0;border-radius:0;cursor:pointer;text-align:left;background:linear-gradient(90deg,rgba(38,46,64,.9),rgba(10,13,19,.7));box-shadow:inset 0 1px 0 rgba(255,255,255,.1);flex:0 0 auto;transition:background .2s,transform .12s var(--ease)}
.cupcard::before{content:"";position:absolute;left:0;top:0;bottom:0;width:calc(var(--u)*.9);background:var(--ac)}
.cupcard .cn{width:calc(var(--u)*7);height:calc(var(--u)*7);min-width:22px;min-height:22px;clip-path:var(--clip-cut-s);background:color-mix(in srgb,var(--ac) 22%,#0a0d14);color:var(--ac);font-size:var(--t-s);display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.cupcard .cn .ic{font-size:1.2em}
.cupcard.done .cn{color:var(--good);background:rgba(61,230,143,.12)}
.cupcard .ct{display:flex;flex-direction:column;gap:calc(var(--u)*.6);flex:1;min-width:0}
.cupcard .ct b{font:800 var(--t-m)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.03em}
.cupcard .ct small{display:none}
.cupcard .stars{font-size:var(--t-xs)}
.cupcard.sel{background:linear-gradient(90deg,rgba(255,176,32,.3),rgba(255,176,32,.06));box-shadow:inset 0 1px 0 rgba(255,211,106,.5)}
.cupcard.sel::before{background:var(--brand)}
.cupcard.locked{opacity:.6}
.cupcard.pressed{transform:scale(.97)}
.map-detail{width:calc(var(--u)*62);display:flex;flex-direction:column;gap:calc(var(--u)*2);padding:calc(var(--u)*3);align-self:flex-end}
.md-name{font-size:var(--t-xl)}
.md-blurb{font-size:var(--t-s);color:var(--tx2);line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;flex:0 0 auto}
.md-stats{display:flex;align-items:center;gap:calc(var(--u)*3.5);font-size:var(--t-s);color:var(--tx2)}
.md-stats b{font-size:var(--t-m);color:var(--tx)}
.md-prize{display:flex;align-items:center;gap:calc(var(--u)*2);font-size:var(--t-xs);min-width:0;color:var(--tx3)}
.md-prize b{font:700 var(--t-s)/1.1 var(--f-ui);min-width:0;color:var(--tx)}
.map-hint{position:absolute;left:50%;bottom:calc(var(--safe-b) + var(--pad-y));transform:translateX(-50%);font:600 var(--t-xs)/1 var(--f-ui);letter-spacing:.14em;text-transform:uppercase;color:var(--tx3);pointer-events:none;animation:hintOut .5s 6s forwards}
@keyframes hintOut{to{opacity:0}}

/* ---------- cup bracket ---------- */
.cup-body{display:flex;min-height:0;gap:var(--gap)}
.cup-left{width:calc(var(--u)*72);flex:0 0 auto;min-height:0;gap:calc(var(--u)*1.6)}
.cup-lead{display:flex;align-items:baseline;gap:calc(var(--u)*1.6);font:600 var(--t-s)/1 var(--f-ui);color:var(--tx2);text-transform:uppercase;letter-spacing:.06em}
.cup-lead b{font-size:var(--t-l);color:var(--brand);line-height:1}
.bracket{display:flex;flex-direction:column;gap:calc(var(--u)*1.2);overflow-y:auto;min-height:0;touch-action:pan-y;scrollbar-width:none}
.bracket::-webkit-scrollbar{display:none}
.brow{position:relative;display:flex;align-items:center;gap:calc(var(--u)*2.4);min-height:var(--tap);padding:0 calc(var(--u)*5) 0 calc(var(--u)*3.2);--k:calc(var(--u)*2.4);clip-path:var(--clip-slant-r);border:0;border-radius:0;cursor:pointer;text-align:left;flex:0 0 auto;background:linear-gradient(90deg,rgba(38,46,64,.9),rgba(10,13,19,.7));box-shadow:inset 0 1px 0 rgba(255,255,255,.1);transition:background .2s,transform .12s var(--ease)}
.brow .bn{width:calc(var(--u)*2.6);font-size:var(--t-s);color:var(--tx3);text-align:center}
.brow .bp{width:calc(var(--u)*9);height:calc(var(--u)*9);min-width:28px;min-height:28px}
.brow .bm{width:calc(var(--u)*9);height:calc(var(--u)*9);min-width:28px;min-height:28px;font-size:var(--t-s)}
.brow .bname{font:800 var(--t-m)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.03em}
.brow small{display:none}
.brow::before{content:"";position:absolute;left:0;top:0;bottom:0;width:calc(var(--u)*.9);background:rgba(255,255,255,.18)}
.brow.sel{background:linear-gradient(90deg,rgba(255,176,32,.3),rgba(255,176,32,.06));box-shadow:inset 0 1px 0 rgba(255,211,106,.5)}
.brow.sel::before{background:var(--brand)}
.brow.locked{opacity:.6}
.brow.pressed{transform:scale(.98)}
.brow .tag{height:calc(var(--u)*4.6)}
.cup-detail{width:calc(var(--u)*60);display:flex;flex-direction:column;gap:calc(var(--u)*2);padding:calc(var(--u)*3);align-self:flex-end}
.cd-top{display:flex;justify-content:space-between;align-items:center;gap:calc(var(--u)*2)}
.cd-name{font-size:var(--t-xl)}
.cd-quirk{font-size:var(--t-xs);color:var(--tx2);line-height:1.3;font-style:italic;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cd-chips{gap:calc(var(--u)*1.2)}
.pchip{display:inline-flex;align-items:center;justify-content:center;color:var(--ac);width:calc(var(--u)*7);height:calc(var(--u)*7);min-width:22px;min-height:22px;font-size:calc(var(--u)*4);clip-path:var(--clip-cut-s);background:color-mix(in srgb,var(--ac) 16%,#0a0d14)}
.cd-foot{align-items:center}
.cd-rew{display:flex;align-items:center;gap:.3em;font-size:var(--t-l);font-weight:800;color:#ffd36a}
.cd-rew .price{font-size:var(--t-l);color:#ffd36a}

/* ---------- versus: fight-night poster ---------- */
.vs{justify-content:space-between}
.scr.vs::before{background:radial-gradient(ellipse 72% 80% at 50% 50%,transparent 42%,rgba(3,5,9,.55) 100%),linear-gradient(180deg,rgba(3,5,9,.62) 0,transparent 24%),linear-gradient(0deg,rgba(3,5,9,.7) 0,transparent 36%)}
.scr.vs::after{display:none}
/* diagonal split light: the rotated sheet is split down its middle, blue on the player's side, amber-red on the rival's; the seam is the bright line between */
.vs-split{position:absolute;inset:0;z-index:-2;overflow:hidden;pointer-events:none}
.vs-sp{position:absolute;left:-30%;right:-30%;top:-45%;bottom:-45%;transform:rotate(14deg)}
.vs-lt,.vs-rt{position:absolute;top:0;bottom:0;display:block}
.vs-lt{left:0;right:50%;background:linear-gradient(90deg,rgba(40,110,255,.5),rgba(50,140,255,.3) 55%,rgba(70,170,255,.16) 92%,rgba(120,200,255,.3))}
.vs-rt{left:50%;right:0;background:linear-gradient(270deg,rgba(255,90,20,.5),rgba(255,130,30,.3) 55%,rgba(255,170,50,.16) 92%,rgba(255,215,120,.3))}
.vs-seam{position:absolute;left:50%;top:0;bottom:0;width:calc(var(--u)*1.3);margin-left:calc(var(--u)*-.65);display:block;background:linear-gradient(180deg,transparent,#fff 14%,#fff 86%,transparent);box-shadow:0 0 calc(var(--u)*2.4) #fff,0 0 calc(var(--u)*9) rgba(255,255,255,.7),0 0 calc(var(--u)*18) rgba(255,230,190,.35)}
html:not(.fx) .vs-seam{box-shadow:none;width:calc(var(--u)*.5)}
html.fx .vs-seam::before,html.fx .vs-seam::after{content:"";position:absolute;top:0;bottom:0;width:calc(var(--u)*16);display:block}
html.fx .vs-seam::before{right:100%;background:linear-gradient(270deg,rgba(80,160,255,.34),transparent)}
html.fx .vs-seam::after{left:100%;background:linear-gradient(90deg,rgba(255,140,40,.34),transparent)}
.vs-head{flex:0 0 auto}
.vs-back-pad{width:var(--tap);flex:0 0 auto}
.vs-cup{display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*1.4);text-align:center}
.vs-cup b{font:800 var(--t-l)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.07em;white-space:nowrap}
.vs-mid{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none!important;padding-bottom:calc(var(--u)*22)}
.vs-big{display:flex;align-items:center;gap:calc(var(--u)*2)}
.vs-big b{font:900 italic calc(var(--u)*21)/.8 var(--f-disp);color:#fff3cf;letter-spacing:.02em;text-shadow:0 calc(var(--u)*1) 0 #ff9a1c,0 calc(var(--u)*2) 0 rgba(130,50,0,.85),0 0 calc(var(--u)*7) rgba(255,160,40,.7);padding-right:.08em}
.vs-big i{display:block;width:calc(var(--u)*6);height:1px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.5))}
.vs-big i:last-child{background:linear-gradient(270deg,transparent,rgba(255,255,255,.5))}
.vs-body{display:flex;align-items:flex-end;min-height:0}
.vs-go{position:absolute;left:0;right:0;bottom:calc(var(--safe-b) + var(--pad-y));display:flex;justify-content:center;pointer-events:none!important}
.vs-go .btn{min-width:calc(var(--u)*42);pointer-events:auto}
/* tape cards: tighter, one-line stat rows (label, head-to-head bar, value) so both bots can be read across the gap */
.tape{--cut:calc(var(--u)*3.4);width:calc(var(--u)*52);display:flex;flex-direction:column;gap:calc(var(--u)*2);padding:calc(var(--u)*2.6) calc(var(--u)*3)}
.tape::before{width:calc(var(--u)*24)!important;height:calc(var(--u)*1)!important}
.tape.l{border-left:calc(var(--u)*.7) solid rgba(70,150,255,.9)}
.tape.r{border-right:calc(var(--u)*.7) solid rgba(255,120,40,.95)}
.tp-head{display:flex;flex-direction:column;gap:calc(var(--u)*.9);min-width:0}
.tp-tag{color:var(--ac)}
.tp-name{font-size:var(--t-2xl)}
.tp-maker{display:flex;align-items:center;gap:calc(var(--u)*1.6);font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.1em;text-transform:uppercase;color:var(--tx2);white-space:nowrap}
.tp-maker i{width:calc(var(--u)*1.2);height:calc(var(--u)*3.2);background:var(--ac);border-radius:1px;flex:0 0 auto}
.tp-sz,.tp-thr{margin-left:auto;display:flex;align-items:center;gap:calc(var(--u)*1.4);letter-spacing:.02em;text-transform:none;color:var(--tx3);font-weight:600}
.tp-thr{text-transform:uppercase}
.tp-thr em{display:none}
.tape.r .tp-head{align-items:flex-end;text-align:right}
.tape.r .tp-maker{flex-direction:row-reverse;width:100%}
.tape.r .tp-sz,.tape.r .tp-thr{margin-left:0;margin-right:auto;flex-direction:row-reverse}
.tp-rows{display:flex;flex-direction:column;gap:calc(var(--u)*1.7)}
.vsr{display:grid;grid-template-columns:calc(var(--u)*12.5) 1fr calc(var(--u)*11);align-items:center;gap:calc(var(--u)*1.6)}
.vsr .kicker{grid-column:1;grid-row:1;font-size:max(8.5px,calc(var(--u)*2.7));letter-spacing:.1em}
.vsr .bar{grid-column:2;grid-row:1;height:calc(var(--u)*1.9);background:rgba(255,255,255,.1);clip-path:polygon(0 0,100% 0,calc(100% - var(--u)*.7) 100%,0 100%)}
.vsr .bar>i{background:rgba(255,255,255,.34);transform:scaleX(0);transform-origin:left;transition:transform .8s var(--ease)}
.vsr b{grid-column:3;grid-row:1;text-align:right;font-size:var(--t-m);color:var(--tx2);line-height:1;font-variant-numeric:tabular-nums}
.vsr.win .bar>i{background:linear-gradient(90deg,var(--brand2),var(--brand))}
.vsr.win b{color:var(--brand)}
.tape.r .vsr{grid-template-columns:calc(var(--u)*11) 1fr calc(var(--u)*12.5)}
.tape.r .vsr .kicker{grid-column:3;text-align:right}
.tape.r .vsr b{grid-column:1;text-align:left}
.tape.r .vsr .bar{clip-path:polygon(0 0,100% 0,100% 100%,calc(var(--u)*.7) 100%)}
.tape.r .vsr .bar>i{transform-origin:right}
.tp-sp{display:flex;flex-direction:column;gap:calc(var(--u)*1.6);padding-top:calc(var(--u)*2);border-top:1px solid var(--line)}
.spc{display:flex;align-items:center;gap:calc(var(--u)*2);min-width:0}
.tape.r .spc{flex-direction:row-reverse;text-align:right}
.spc-i{width:calc(var(--u)*7.4);height:calc(var(--u)*7.4);clip-path:var(--clip-cut-s);background:color-mix(in srgb,var(--ac) 18%,#0a0d14);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ac) 40%,transparent);color:var(--ac);font-size:calc(var(--u)*4.4);display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.spc-t{display:flex;flex-direction:column;gap:calc(var(--u)*.6);min-width:0}
.spc-k{font:700 max(8.5px,calc(var(--u)*2.6))/1 var(--f-ui);letter-spacing:.14em;text-transform:uppercase;color:var(--tx3)}
.spc-t b{font:800 var(--t-m)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.04em;color:var(--tx)}
.spc-t small{font-size:var(--t-xs);line-height:1.2;color:var(--tx2);display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.vs .back{position:static}
/* entrance (transform + opacity only): light halves sweep in from their corners, the seam flashes on, the cards slide in from their sides, VS slams in and settles */
.scr.in .vs-sp .vs-lt{animation:vsLt .6s var(--ease) both}
.scr.in .vs-sp .vs-rt{animation:vsRt .6s var(--ease) both}
.scr.in .vs-seam{animation:vsSeam .5s var(--ease) both;animation-delay:.12s;transform-origin:50% 50%}
.scr.in .vs-big.st{animation:vsSlam .62s cubic-bezier(.2,.8,.2,1) both;animation-delay:.34s}
.scr.in .tape.st.l{animation:vsTapeL .5s cubic-bezier(.16,.9,.24,1) both;animation-delay:.12s}
.scr.in .tape.st.r{animation:vsTapeR .5s cubic-bezier(.16,.9,.24,1) both;animation-delay:.2s}
@keyframes vsLt{from{opacity:0;transform:translateX(-12%)}to{opacity:1;transform:none}}
@keyframes vsRt{from{opacity:0;transform:translateX(12%)}to{opacity:1;transform:none}}
@keyframes vsSeam{0%{opacity:0;transform:scaleY(.2)}40%{opacity:1;transform:scaleY(1)}100%{opacity:1;transform:scaleY(1)}}
@keyframes vsSlam{0%{opacity:0;transform:scale(2.6)}55%{opacity:1;transform:scale(.9)}78%{transform:scale(1.04)}100%{opacity:1;transform:scale(1)}}
@keyframes vsTapeL{from{opacity:0;transform:translateX(-115%)}to{opacity:1;transform:none}}
@keyframes vsTapeR{from{opacity:0;transform:translateX(115%)}to{opacity:1;transform:none}}
/* low tier (no html.fx): quiet fades, no big travel */
html:not(.fx) .scr.in .tape.st.l,html:not(.fx) .scr.in .tape.st.r,html:not(.fx) .scr.in .vs-big.st,html:not(.fx) .scr.in .vs-sp .vs-lt,html:not(.fx) .scr.in .vs-sp .vs-rt,html:not(.fx) .scr.in .vs-seam{animation:stInF .3s ease-out both;animation-delay:.05s}
@media (prefers-reduced-motion:reduce){.scr.in .tape.st.l,.scr.in .tape.st.r,.scr.in .vs-big.st,.scr.in .vs-sp .vs-lt,.scr.in .vs-sp .vs-rt,.scr.in .vs-seam{animation:stInF .3s ease-out both;animation-delay:.05s}}

/* ---------- results ---------- */
.results{padding-top:calc(var(--safe-t) + var(--pad-y))}
.results::before{background:linear-gradient(90deg,transparent 30%,rgba(3,5,9,.7) 62%),linear-gradient(0deg,rgba(3,5,9,.4) 0,transparent 20%)!important}
.results>.top{position:absolute;right:calc(var(--safe-r) + var(--pad-x));top:calc(var(--safe-t) + var(--pad-y));z-index:3}
.rs-body{display:flex;min-height:0}
.rs-left{flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:flex-end;padding-right:calc(var(--u)*3.4)}
.rs-report{width:calc(var(--u)*64);flex:0 0 auto;display:flex;flex-direction:column;gap:calc(var(--u)*2.4);padding:calc(var(--u)*3)}
.rp-head{display:flex;align-items:center;gap:calc(var(--u)*3);padding-bottom:calc(var(--u)*2.4);border-bottom:1px solid var(--line)}
.rp-grade{position:relative;width:calc(var(--u)*14);height:calc(var(--u)*14);flex:0 0 auto;display:flex;align-items:center;justify-content:center;clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);box-shadow:inset 0 0 0 calc(var(--u)*.7) var(--gc,var(--brand));background:linear-gradient(180deg,color-mix(in srgb,var(--gc,var(--brand)) 30%,#0a0d14),color-mix(in srgb,var(--gc,var(--brand)) 10%,#0a0d14));opacity:.25;transform:scale(.7)}
.rp-grade b{font:900 italic calc(var(--u)*8)/1 var(--f-disp);color:var(--gc,var(--brand));padding-right:.08em;text-shadow:0 2px 0 rgba(0,0,0,.4)}
.rs-report.graded .rp-grade{animation:gradeStamp .55s var(--spring) both}
@keyframes gradeStamp{0%{opacity:0;transform:scale(1.9) rotate(-10deg)}60%{opacity:1;transform:scale(.94) rotate(2deg)}100%{opacity:1;transform:none}}
.g-S{--gc:#ffd36a}.g-A{--gc:var(--brand)}.g-B{--gc:#dfe6f2}.g-C{--gc:#9aa6ba}.g-D{--gc:var(--bad)}
.rp-ht{display:flex;flex-direction:column;gap:calc(var(--u)*1.4);min-width:0}
.rp-ht b{font:800 var(--t-xl)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.03em;color:var(--gc,var(--brand))}
.rp-rows{display:flex;flex-direction:column;gap:calc(var(--u)*2.2)}
.rp-r{display:grid;grid-template-columns:1fr auto;align-items:baseline;gap:calc(var(--u)*.9) calc(var(--u)*2)}
.rp-r .kicker{font-size:var(--t-xs);letter-spacing:.1em;color:var(--tx2)}
.rp-r b{font:700 var(--t-m)/1 var(--f-num);color:var(--tx);text-align:right}
.rp-r b em{font-style:normal}
.rp-r b small{font:600 var(--t-xs)/1 var(--f-num);color:var(--tx3);margin-left:.15em}
.rp-r .bar{grid-column:1/-1;height:calc(var(--u)*1)}
.rp-r .bar>i{transform:scaleX(0);transition:transform .9s var(--ease) .1s}
.rs-report.go .rp-r .bar>i{transform:scaleX(var(--f))}
.rp-dmg{display:flex;flex-direction:column;gap:calc(var(--u)*1.2);padding-top:calc(var(--u)*2.2);border-top:1px solid var(--line)}
.rp-dl{display:flex;align-items:baseline;gap:calc(var(--u)*2)}
.rp-dl .kicker{flex:1;font-size:var(--t-xs);letter-spacing:.1em;color:var(--tx2)}
.rp-dl b{font:700 var(--t-s)/1 var(--f-num)}
.rp-dl .g{color:var(--good)}.rp-dl .r{color:var(--bad)}
.split{display:flex;height:calc(var(--u)*1.1);border-radius:1px;overflow:hidden;background:var(--bad);position:relative}
.split>i{position:absolute;left:0;top:0;bottom:0;width:calc(var(--f)*100%);background:var(--good);transform-origin:left;transform:scaleX(0);transition:transform .9s var(--ease) .1s}
.split>i.b{display:none}
.rs-report.go .split>i{transform:scaleX(1)}
.rs-right{width:calc(var(--u)*104);display:flex;flex-direction:column;gap:calc(var(--u)*2.6);justify-content:center;min-height:0}
.rs-title b{display:block;font:900 italic calc(var(--u)*11)/.9 var(--f-disp);text-transform:uppercase;letter-spacing:.03em;color:var(--ac);text-shadow:0 3px 0 rgba(0,0,0,.5),0 0 calc(var(--u)*5) color-mix(in srgb,var(--ac) 40%,transparent)}
.rs-title span{display:block;font:600 var(--t-xs)/1 var(--f-ui);letter-spacing:.12em;text-transform:uppercase;color:var(--tx2);margin-top:calc(var(--u)*1.6)}
.rs-mid{display:flex;gap:calc(var(--u)*2.4);align-items:stretch;min-height:0}
.rw-panel{flex:1.15 1 0;min-width:0;display:flex;flex-direction:column;padding:calc(var(--u)*2.6) calc(var(--u)*3)}
.rw-panel .sec-h{display:none}
.rw-lines{display:flex;flex-direction:column;flex:0 0 auto}
.rw-line{display:flex;justify-content:space-between;align-items:center;gap:calc(var(--u)*2);font:600 var(--t-xs)/1 var(--f-ui);letter-spacing:.06em;text-transform:uppercase;padding:calc(var(--u)*1.6) 0;border-bottom:1px solid var(--line);color:var(--tx2);transition:opacity .25s,transform .3s var(--ease)}
.rw-amt{display:flex;align-items:baseline;gap:1px;color:#ffd36a;font-size:var(--t-s)}
.rw-amt em{font-style:normal;opacity:.6;font-family:var(--f-num)}
.rw-line.pending{opacity:0;transform:translateX(-8px)}
.rw-line.show{color:var(--tx)}
.rw-line.fly .rw-amt{animation:bump .4s var(--ease)}
.rw-total{display:flex;justify-content:space-between;align-items:center;padding-top:calc(var(--u)*1.8)}
.rw-total-v{font:700 var(--t-xl)/1 var(--f-num);color:#ffd36a}
.rw-total .ic.coin{font-size:var(--t-xl)}
.rw-total.done .rw-total-v{animation:totalSlam .5s var(--ease)}
@keyframes totalSlam{0%{transform:scale(1)}30%{transform:scale(1.18)}100%{transform:scale(1)}}
.rw-side{flex:1 1 0;min-width:0;gap:calc(var(--u)*2)}
.won-part.hold{visibility:hidden}
.won-part.drop{visibility:visible;animation:partDrop .45s var(--ease) both}
@keyframes partDrop{0%{opacity:0;transform:translateY(calc(var(--u)*-3)) scale(.94)}100%{opacity:1;transform:none}}
.won-part{display:flex;flex-direction:column;gap:calc(var(--u)*1.8);padding:calc(var(--u)*2.4);overflow:hidden;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ac) 55%,transparent)}
.won-part .shine{display:none}
.won-part.empty{gap:4px;box-shadow:inset 0 0 0 1px var(--line)}
.wp-top{display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap}
.wp-name{font:800 var(--t-m)/1.05 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.02em}
.wp-ic{width:calc(var(--u)*8.5);height:calc(var(--u)*8.5);clip-path:var(--clip-cut-s);background:color-mix(in srgb,var(--ac) 22%,#0a0d14);color:var(--ac);font-size:calc(var(--u)*5);display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.cup-prog{display:flex;flex-direction:column;gap:calc(var(--u)*1.8);padding:calc(var(--u)*2.4)}
.cup-prog .kicker,.cd-top+.row .kicker{letter-spacing:.05em}
.cp-segs{display:flex;gap:calc(var(--u)*1.2)}
.cp-segs i{flex:1;height:calc(var(--u)*1.4);clip-path:polygon(var(--u) 0,100% 0,calc(100% - var(--u)) 100%,0 100%);background:rgba(255,255,255,.12)}
.cp-segs i.on{background:var(--brand)}
.cp-segs i.bad{background:var(--bad)}
.unlock{display:flex;align-items:center;gap:calc(var(--u)*2);font-size:var(--t-xs);color:var(--good)}
.unlock b{font-weight:700}
.rw-acts{display:flex;gap:calc(var(--u)*2.4);align-items:center}
.rw-acts .lg{flex:0 0 auto}
.rw-acts .btn{padding:0 calc(var(--u)*3.6)}
.rw-acts .btn.lg{padding:0 calc(var(--u)*5)}
.rw-acts .btn.ghost{padding:0 calc(var(--u)*2)}

/* ---------- settings / pause ---------- */
.set-body{display:flex;gap:var(--gap);min-height:0;align-items:flex-start}
.set-cols{display:flex;gap:var(--gap);align-items:stretch;max-height:100%;min-height:0}
.set-col .sec-h{padding-bottom:calc(var(--u)*1.8);margin-bottom:calc(var(--u)*.6);border-bottom:1px solid var(--line)}
.set-col .sec-h .ic{font-size:calc(var(--u)*4.2);color:var(--brand)}
.set-col .setrow+.setrow{border-top:1px solid var(--line)}
.set-col{flex:0 0 auto;min-width:0;display:flex;flex-direction:column;gap:calc(var(--u)*1);max-height:100%;overflow-y:auto;touch-action:pan-y;scrollbar-width:none;padding:calc(var(--u)*3)}
.set-col:first-of-type{width:calc(var(--u)*80)}
.set-col:last-of-type{width:calc(var(--u)*58)}
.setrow.stack .seg button{font-size:var(--t-xs);padding:0 calc(var(--u)*1);flex:1 1 auto}
.setrow{display:flex;justify-content:space-between;align-items:center;gap:calc(var(--u)*3);min-height:var(--tap)}
.setrow>:last-child{flex:0 0 46%}
.setrow>.toggle:last-child{flex:0 0 var(--tw)}
.setrow.stack{flex-direction:column;align-items:stretch;gap:calc(var(--u)*1.4);padding-bottom:calc(var(--u)*1)}
.setrow.stack>:last-child{flex:0 0 auto}
.sl-wrap{display:flex;align-items:center;gap:calc(var(--u)*2.2);min-width:0}
.sl-wrap>.ic{font-size:calc(var(--u)*4.6);color:var(--tx3)}
.setrow .sl{font:700 var(--t-m)/1 var(--f-ui)}
.setrow small{font-size:var(--t-xs);color:var(--tx3);line-height:1.2}
.btn.resetbtn{color:var(--bad)}
.pause{z-index:40;display:flex;background:rgba(3,5,9,.66)}
.pause-box{display:flex;align-items:center;justify-content:center;width:100%;height:100%}
.pause-panel{background:var(--hatch),linear-gradient(165deg,#1f2736,#0b0e15)!important;width:min(92vw,calc(var(--u)*118));display:flex;flex-direction:column;gap:calc(var(--u)*3);padding:calc(var(--u)*4) calc(var(--u)*5)}
.pause-head{display:flex;align-items:center;justify-content:space-between;gap:calc(var(--u)*4)}
.pause-title{display:flex;flex-direction:column;gap:calc(var(--u)*1)}
.pause-title b{font-size:var(--t-2xl);line-height:.9}
.pause-body{display:flex;gap:calc(var(--u)*5);align-items:center}
.pause-body>.btn{flex:1 1 0}
.pause-vols{display:flex;flex-direction:column;flex:1 1 0}
.pause .setrow>:last-child{flex:0 0 50%}
.pause .slider{min-width:0}
.btn.leave{color:var(--bad)}

/* ---------- U4 fixes: list scroll affordance, garage footer, compact world-tour rows ---------- */
.cupcard{min-height:max(38px,calc(var(--u)*11.4))}
.cup-list{gap:calc(var(--u)*.9);padding-bottom:2px}
.cup-list.more{-webkit-mask-image:linear-gradient(180deg,#000 calc(100% - var(--u)*9),transparent);mask-image:linear-gradient(180deg,#000 calc(100% - var(--u)*9),transparent)}
.cup-list.more::after,.bracket.more::after{content:"";position:sticky;bottom:0;flex:0 0 auto;align-self:center;width:calc(var(--u)*3);height:calc(var(--u)*3);min-width:9px;min-height:9px;margin:calc(var(--u)*-2.4) 0 calc(var(--u)*.8);border:solid var(--brand);border-width:0 2.5px 2.5px 0;transform:rotate(45deg);animation:moreNudge 1.3s ease-in-out infinite;filter:drop-shadow(0 1px 2px rgba(0,0,0,.8))}
@keyframes moreNudge{0%,100%{transform:translateY(0) rotate(45deg);opacity:.55}50%{transform:translateY(calc(var(--u)*1)) rotate(45deg);opacity:1}}
.map-hint{bottom:calc(var(--safe-b) + var(--pad-y) - 2px);padding:calc(var(--u)*1) calc(var(--u)*3);background:rgba(8,10,16,.55);clip-path:var(--clip-slant);--k:calc(var(--u)*1.2)}
/* garage: the list ends clear of the action button (fade, breathing room, a divider and a solid footer) */
.g-right{gap:calc(var(--u)*1.2)}
.g-list{padding-bottom:calc(var(--u)*5)}
.g-right.more .g-list{-webkit-mask-image:linear-gradient(180deg,#000 calc(100% - var(--u)*6),transparent);mask-image:linear-gradient(180deg,#000 calc(100% - var(--u)*6),transparent)}
.g-foot{position:relative;padding-top:calc(var(--u)*2.2);border-top:1px solid rgba(255,255,255,.12);z-index:2}
.g-foot::before{content:"";position:absolute;left:0;right:0;top:-1px;height:1px;background:linear-gradient(90deg,var(--brand),transparent 40%);opacity:.7}
.g-more{display:none}
.g-right.more .g-more{display:block;position:absolute;left:50%;bottom:calc(var(--tap) + var(--u)*5.5);width:calc(var(--u)*2.6);height:calc(var(--u)*2.6);min-width:8px;min-height:8px;margin-left:calc(var(--u)*-1.3);border:solid var(--brand);border-width:0 2.5px 2.5px 0;transform:rotate(45deg);z-index:3;pointer-events:none;animation:moreNudge 1.3s ease-in-out infinite}
.rw-acts .btn.ghost{padding:0 calc(var(--u)*3.4)}
.rw-total .ic.coin{flex:0 0 auto}

@media (max-height:380px){
  .setrow small{display:none}
}
`;
