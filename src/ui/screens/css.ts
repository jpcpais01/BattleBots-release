/** Per-screen layout and component styles (design tokens and base components live in ../styles.ts). All sizes are multiples of --u. */
export const SCREEN_CSS = /* css */ `
.scr{isolation:isolate}
.scr::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;
  background:radial-gradient(ellipse 80% 75% at 50% 52%,transparent 45%,rgba(3,5,9,.55) 100%),linear-gradient(180deg,rgba(3,5,9,.6) 0,transparent 26%),linear-gradient(0deg,rgba(3,5,9,.55) 0,transparent 24%)}
.scr.title::before{background:linear-gradient(180deg,rgba(3,5,9,.7) 0,transparent 42%),linear-gradient(0deg,rgba(3,5,9,.85) 0,transparent 36%),radial-gradient(ellipse 70% 70% at 50% 55%,transparent 40%,rgba(3,5,9,.6) 100%)}
.scr.pause::before,.scr.results::before{display:none}
.scr.results::before{display:block}
.wide{width:100%}
i.coin,.ic.coin.fly{flex:0 0 auto}
.ic.coin.fly{position:fixed;left:0;top:0;width:calc(var(--u)*5.5);height:calc(var(--u)*5.5);min-width:18px;min-height:18px;margin:calc(var(--u)*-2.75) 0 0 calc(var(--u)*-2.75);pointer-events:none;z-index:90;opacity:0}
.name-input{width:100%;font:800 var(--t-2xl)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.04em;text-align:center;padding:calc(var(--u)*3);border-radius:var(--r2);border:2px solid var(--brand);background:#0a0d14;color:#fff;outline:none}

/* ---------- portraits ---------- */
.bp{display:block;position:relative;width:calc(var(--u)*11);height:calc(var(--u)*11);flex:0 0 auto;overflow:hidden;background:#0a0d14;border-radius:calc(var(--u)*2.5);box-shadow:inset 0 0 0 1px var(--line2)}
.bp::after{content:"";position:absolute;left:0;right:0;bottom:0;height:calc(var(--u)*.9);background:var(--ac)}
.bp img{display:block;width:100%;height:100%;object-fit:cover;pointer-events:none}
.bp.lg{width:calc(var(--u)*19);height:calc(var(--u)*19);border-radius:calc(var(--u)*3)}
.badge-mono,.bm{display:flex;align-items:center;justify-content:center;width:calc(var(--u)*11);height:calc(var(--u)*11);font:800 var(--t-l)/1 var(--f-disp);font-style:italic;color:#10131a;background:linear-gradient(160deg,var(--ac),color-mix(in srgb,var(--ac) 50%,#000));border-radius:calc(var(--u)*2.5);flex:0 0 auto}
.badge-mono{width:calc(var(--u)*19);height:calc(var(--u)*19);font-size:var(--t-2xl)}

/* ---------- title ---------- */
.title{align-items:center;justify-content:flex-start;padding-top:calc(var(--safe-t) + max(14px,3.2vh))}
.scr.title{pointer-events:auto}
.title>*{pointer-events:none}
.lbx{position:absolute;left:0;right:0;height:0;pointer-events:none}
.lockup{display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*2.2)}
.lk-row{display:flex;align-items:center;gap:calc(var(--u)*4)}
.logo-mark{width:calc(var(--u)*19);height:calc(var(--u)*19);flex:0 0 auto;filter:drop-shadow(0 3px 0 rgba(0,0,0,.45))}
.wm{display:flex;gap:.16em;font:900 italic calc(var(--u)*19)/.82 var(--f-disp);text-transform:uppercase;letter-spacing:.015em;filter:drop-shadow(0 4px 0 rgba(0,0,0,.5))}
.wm span{padding-right:.06em}
.w1{background:linear-gradient(180deg,#ffffff 0,#cfd8e6 55%,#8d9ab0 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.w2{background:linear-gradient(180deg,#ffd45e 0,#ffa622 55%,#ff7418 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.tagline{display:flex;align-items:center;gap:calc(var(--u)*3);font:700 var(--t-s)/1 var(--f-ui);letter-spacing:.5em;text-indent:.5em;color:var(--tx2);text-transform:uppercase}
.tagline i{display:block;width:calc(var(--u)*12);height:1px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.5))}
.tagline i:last-child{background:linear-gradient(270deg,transparent,rgba(255,255,255,.5))}
.tap{display:flex;align-items:center;gap:calc(var(--u)*3);padding:calc(var(--u)*3) calc(var(--u)*9);font:800 italic var(--t-xl)/1 var(--f-disp);letter-spacing:.26em;text-indent:.26em;color:#fff;text-transform:uppercase;background:rgba(6,8,13,.55);border-radius:99px;box-shadow:inset 0 0 0 1px var(--line2)}
.tap span{animation:tapblink 1.6s ease-in-out infinite}
.tap .ic{color:var(--brand);font-size:1.1em}
.tap .ic:first-child{animation:nudgeL 1.6s ease-in-out infinite;transform:scaleX(-1)}.tap .ic:last-child{animation:nudgeR 1.6s ease-in-out infinite}
@keyframes tapblink{50%{opacity:.45}}
@keyframes nudgeR{50%{transform:translateX(4px)}}
@keyframes nudgeL{50%{transform:scaleX(-1) translateX(4px)}}
.ver{position:absolute;right:calc(var(--safe-r) + var(--pad-x));bottom:calc(var(--safe-b) + var(--pad-y));display:flex;gap:calc(var(--u)*2);font:600 var(--t-xs)/1 var(--f-ui);letter-spacing:.2em;color:var(--tx3);text-transform:uppercase}
.ver b{color:var(--tx2)}

/* ---------- home ---------- */
.pilot{display:flex;align-items:center;gap:calc(var(--u)*2.5);min-height:var(--tap);padding:calc(var(--u)*1) calc(var(--u)*5) calc(var(--u)*1) calc(var(--u)*1.2);border:0;border-radius:99px;background:rgba(10,13,19,.78);box-shadow:inset 0 0 0 1px var(--line2);cursor:pointer;text-align:left;transition:transform .12s var(--ease)}
.pilot.pressed{transform:scale(.97)}
.pilot .av{width:calc(var(--u)*10);height:calc(var(--u)*10);border-radius:50%;display:flex;align-items:center;justify-content:center;background:linear-gradient(180deg,#ffc43c,#ff8a1a);color:var(--ink);font:900 italic var(--t-xl)/1 var(--f-disp)}
.pilot .pn{font-size:var(--t-xl);line-height:.95}
.pilot .ps{font-size:var(--t-s);color:var(--tx3);letter-spacing:.06em;text-transform:uppercase}
.pilot .ps b{color:var(--tx);font-size:var(--t-m)}
.hm-body{display:flex;align-items:flex-end;min-height:0}
.hm-left{width:calc(var(--u)*68);display:flex;flex-direction:column;gap:calc(var(--u)*2);justify-content:flex-end}
.career{padding:calc(var(--u)*3) calc(var(--u)*3.5)}
.career .big{display:flex;align-items:baseline;gap:2px;line-height:.8}
.career .big b{font:800 var(--t-2xl)/.8 var(--f-num);color:var(--tx)}
.career .big small{font:700 var(--t-l)/1 var(--f-num);color:var(--tx3)}
.career .cl{font-size:var(--t-s);color:var(--tx2);letter-spacing:.04em;text-transform:uppercase;font-weight:600}
.segs{display:grid;grid-template-columns:repeat(7,1fr);gap:calc(var(--u)*1.2);margin-top:calc(var(--u)*3)}
.segs i{height:calc(var(--u)*1.8);border-radius:99px;background:rgba(255,255,255,.12)}
.segs i.on{background:var(--brand)}
.segs i.cur{background:linear-gradient(90deg,var(--brand) 38%,rgba(255,255,255,.12) 38%)}
.navbtn{display:flex;align-items:center;gap:calc(var(--u)*3);width:100%;min-height:max(52px,calc(var(--u)*13));padding:0 calc(var(--u)*3) 0 calc(var(--u)*2);border:0;border-radius:var(--r2);cursor:pointer;text-align:left;background:linear-gradient(180deg,rgba(27,33,45,.94),rgba(14,18,26,.95));box-shadow:inset 0 0 0 1px var(--line),inset 0 1px 0 rgba(255,255,255,.07);transition:transform .12s var(--ease),background .18s;flex:0 0 auto}
.navbtn.pressed{transform:scale(.975);background:linear-gradient(180deg,rgba(40,48,64,.96),rgba(22,27,38,.96))}
.navbtn .ni{width:calc(var(--u)*9.5);height:calc(var(--u)*9.5);border-radius:calc(var(--u)*2.4);background:rgba(255,176,32,.14);color:var(--brand);font-size:calc(var(--u)*5.6);display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.navbtn .nt{display:flex;flex-direction:column;gap:calc(var(--u)*.8);flex:1;min-width:0}
.navbtn .nt b{font:800 var(--t-l)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.04em}
.navbtn .nt small{font-size:var(--t-s);color:var(--tx3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.navbtn .ar{color:var(--tx3);font-size:calc(var(--u)*4.4)}
.nf{width:calc(var(--u)*70);display:flex;flex-direction:column;gap:calc(var(--u)*2.5);padding:calc(var(--u)*3.5)}
.nf .sec-h{margin:0}
.nf-opp{gap:calc(var(--u)*3.5);align-items:center}
.nf-opp .nm{font-size:var(--t-xl)}
.nf-opp .ti{font-size:var(--t-s);color:var(--tx2);font-style:italic}
.cuprow{display:flex;align-items:center;justify-content:space-between;gap:calc(var(--u)*2);width:100%;min-height:max(44px,calc(var(--u)*10));padding:0 calc(var(--u)*3);border:0;border-radius:var(--r1);background:rgba(255,255,255,.05);color:var(--tx2);font:600 var(--t-s)/1 var(--f-ui);letter-spacing:.08em;text-transform:uppercase;cursor:pointer;text-align:left;transition:background .18s,transform .12s}
.cuprow.pressed{background:rgba(255,255,255,.12);transform:scale(.98)}
.cuprow .ic{color:var(--tx3);font-size:1.3em}

/* ---------- garage / shop ---------- */
.g-body{display:flex;gap:var(--gap);min-height:0;align-items:stretch}
.g-left{width:calc(var(--u)*52);flex:0 0 auto;display:flex;flex-direction:column;gap:calc(var(--u)*2);min-height:0}
.g-slots{display:grid;grid-template-columns:1fr 1fr;gap:calc(var(--u)*1.5);flex:0 0 auto}
.stile{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u)*1);height:max(48px,calc(var(--u)*13));padding:0;border:0;border-radius:var(--r2);overflow:hidden;cursor:pointer;color:var(--tx2);
  background:rgba(10,13,19,.8);box-shadow:inset 0 0 0 1px var(--line);transition:transform .12s var(--ease),background .18s,color .18s}
.stile .ic{font-size:calc(var(--u)*5.6)}
.stile .sl{font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.1em;text-transform:uppercase}
.stile .mk{position:absolute;left:25%;right:25%;bottom:0;height:calc(var(--u)*.8);background:var(--ac);border-radius:2px 2px 0 0;opacity:.9}
.stile.on{color:#fff;background:linear-gradient(180deg,rgba(255,176,32,.28),rgba(255,176,32,.1));box-shadow:inset 0 0 0 2px var(--brand)}
.stile.on .ic{color:var(--brand)}
.stile.pressed{transform:scale(.95)}
.stile .dot{position:absolute;right:calc(var(--u)*2);top:calc(var(--u)*2);width:calc(var(--u)*2);height:calc(var(--u)*2);border-radius:50%;background:var(--good);box-shadow:0 0 0 2px rgba(10,13,19,.9)}
.stile.flash{animation:tileFlash .7s var(--ease)}
@keyframes tileFlash{0%{transform:scale(1)}25%{transform:scale(1.1)}100%{transform:scale(1)}}
.stile.mk{gap:calc(var(--u)*.8)}
.stile.mk .mono{display:none}
.stile.mk .sl{font:800 var(--t-m)/1 var(--f-disp);font-style:italic;letter-spacing:.04em;color:var(--tx)}
.stile.mk .cn{font-size:var(--t-s);color:var(--tx3);font-weight:600}
.stile.mk.on .cn{color:var(--tx2)}
.g-stats{flex:1 1 0;min-height:0;display:flex;flex-direction:column;padding:calc(var(--u)*3);overflow:hidden}
.g-stats .sec-h{margin-bottom:calc(var(--u)*2.2)}
.g-stats .sec-h .num{text-transform:none;letter-spacing:.02em;font-weight:600;white-space:nowrap}
.g-bars{display:flex;flex-direction:column;gap:calc(var(--u)*1.8);justify-content:space-between;flex:1;min-height:0}
.g-stats .sbar{grid-template-columns:calc(var(--u)*12.5) 1fr calc(var(--u)*10.5);font-size:var(--t-xs);gap:calc(var(--u)*1.5);letter-spacing:.04em}
.g-stats .sbar .v{font-size:var(--t-s)}
.g-stats .sbar .d{display:none}
.g-center{flex:1 1 0;min-width:0;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:calc(var(--u)*1.5)}
.g-chips,.g-center>.gchip{display:flex;flex-direction:column;gap:calc(var(--u)*1.5);align-items:center;max-width:100%}
.gchip{display:flex;align-items:center;gap:calc(var(--u)*2);padding:calc(var(--u)*2) calc(var(--u)*3.5);border-radius:calc(var(--u)*3.5);background:rgba(10,13,19,.86);box-shadow:inset 0 0 0 1px var(--line2);font-size:var(--t-s);line-height:1.25;color:var(--tx2);max-width:100%}
.gchip b{color:var(--ac);font-weight:700}
.gchip .ic{font-size:1.5em;color:var(--ac)}
.gchip.warn{color:#ffe0a0;box-shadow:inset 0 0 0 1px rgba(255,194,58,.4)}
.gchip.warn .ic,.gchip.warn b{color:var(--warn)}
.g-right{width:calc(var(--u)*86);flex:0 0 auto;display:flex;flex-direction:column;min-height:0;padding:calc(var(--u)*3);gap:calc(var(--u)*2.5)}
.g-head{display:flex;align-items:center;gap:calc(var(--u)*2.5);flex:0 0 auto;font-size:var(--t-s);padding:0 calc(var(--u)*.5)}
.g-head .ic{font-size:calc(var(--u)*5.6);color:var(--brand)}
.g-head b{font-size:var(--t-xl);line-height:1}
.g-head .mono{display:flex;align-items:center;justify-content:center;width:calc(var(--u)*7);height:calc(var(--u)*7);border-radius:calc(var(--u)*1.8);background:var(--ac);color:#12100a;font:900 italic var(--t-m)/1 var(--f-disp)}
.g-list{flex:1 1 0;min-height:0;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:calc(var(--u)*1.8);touch-action:pan-y;scrollbar-width:none;overscroll-behavior:contain;margin:0 calc(var(--u)*-1);padding:calc(var(--u)*1)}
.g-list::-webkit-scrollbar{display:none}
.g-right.more .g-list{-webkit-mask-image:linear-gradient(180deg,#000 calc(100% - var(--u)*9),transparent);mask-image:linear-gradient(180deg,#000 calc(100% - var(--u)*9),transparent)}
.g-foot{flex:0 0 auto}
.pcard{position:relative;display:flex;flex-direction:column;gap:calc(var(--u)*2.2);padding:calc(var(--u)*2) calc(var(--u)*2.5);background:rgba(255,255,255,.05);border-radius:var(--r2);box-shadow:inset 0 0 0 1px var(--line);flex:0 0 auto;cursor:pointer;transition:background .2s,transform .12s var(--ease),box-shadow .2s}
.pcard.pressed{transform:scale(.985)}
.pcard.sel{background:linear-gradient(180deg,rgba(255,176,32,.16),rgba(255,176,32,.05));box-shadow:inset 0 0 0 2px var(--brand)}
.pc-row{display:flex;align-items:center;gap:calc(var(--u)*2.5);min-height:calc(var(--u)*11)}
.pc-ic{width:calc(var(--u)*10.5);height:calc(var(--u)*10.5);border-radius:calc(var(--u)*2.4);background:color-mix(in srgb,var(--ac) 24%,#0a0d14);color:var(--ac);font-size:calc(var(--u)*5.8);display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.pc-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:calc(var(--u)*1.3)}
.pc-name{font:700 var(--t-m)/1.1 var(--f-ui);letter-spacing:.01em}
.pc-sub{display:flex;align-items:center;gap:calc(var(--u)*2);min-width:0}
.pc-sub .stars{font-size:var(--t-s)}
.mkn{font:700 var(--t-s)/1 var(--f-disp);letter-spacing:.08em;text-transform:uppercase;color:var(--ac)}
.pc-end{display:flex;flex-direction:column;align-items:flex-end;gap:calc(var(--u)*1.2);flex:0 0 auto;font-size:var(--t-m)}
.pc-end .price{font-size:var(--t-l)}
.pc-end .tag.popin,.tag.popin{animation:tagPop .5s var(--spring)}
@keyframes tagPop{0%{transform:scale(.5);opacity:0}100%{transform:scale(1);opacity:1}}
.pcard.unowned .pc-name{opacity:.95}
.pc-more{display:flex;flex-direction:column;gap:calc(var(--u)*1.8);padding-top:calc(var(--u)*2.2);border-top:1px solid var(--line);animation:stIn .35s var(--ease) both}
.pc-blurb{font-size:var(--t-s);color:var(--tx2);line-height:1.3;font-style:italic}
.pc-spec{font:600 var(--t-s)/1.25 var(--f-ui);color:var(--tx3);letter-spacing:.02em}
.pc-blurb{display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.pc-deltas{display:flex;gap:calc(var(--u)*3);flex-wrap:wrap}
.delta{font:700 var(--t-s)/1 var(--f-num);letter-spacing:0;white-space:nowrap}
.delta.up{color:var(--good)}.delta.dn{color:var(--bad)}
.eqd{background:rgba(61,230,143,.12)!important;color:var(--good)!important;box-shadow:inset 0 0 0 1px rgba(61,230,143,.4)!important;pointer-events:none}
.shopcard .btn.buy{min-height:var(--tap);padding:0 calc(var(--u)*3);font-size:var(--t-m)}
.shopcard .pc-row{min-height:var(--tap)}
.shop-info .si-tag{font-size:var(--t-s);font-style:italic;color:var(--tx);line-height:1.3;margin-bottom:calc(var(--u)*2)}
.shop-info .si-row{display:flex;flex-direction:column;gap:calc(var(--u)*.6);margin-top:calc(var(--u)*1.5);font-size:var(--t-s);line-height:1.25;color:var(--tx2)}
.shop-info .si-set{color:var(--tx)}
.shop .g-foot .gchip{justify-content:center;width:100%}

/* ---------- world map ---------- */
.pins{position:absolute;inset:0;pointer-events:none!important}
.pin{position:absolute;left:0;top:0;width:max(48px,calc(var(--u)*12));height:max(48px,calc(var(--u)*12));display:flex;align-items:center;justify-content:center;padding:0;border:0;background:none;color:var(--tx);cursor:pointer;pointer-events:auto;will-change:transform;transition:opacity .25s}
.pin .pn{display:flex;align-items:center;justify-content:center;width:calc(var(--u)*7.4);height:calc(var(--u)*7.4);min-width:26px;min-height:26px;border-radius:50%;font-size:var(--t-s);background:#0a0d14;border:2px solid var(--ac);color:var(--ac);box-shadow:0 0 0 3px rgba(3,5,9,.45);transition:transform .25s var(--spring),background .2s,color .2s}
.pin .pn .ic{font-size:1.2em}
.pin.done .pn{border-color:var(--good);color:var(--good)}
.pin.locked .pn{border-color:#566176;color:#8794a8}
.pin .pl{position:absolute;top:calc(100% - 6px);left:50%;transform:translateX(-50%);padding:calc(var(--u)*1.2) calc(var(--u)*2.4);border-radius:99px;background:rgba(10,13,19,.92);box-shadow:inset 0 0 0 1px var(--line2);font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.12em;white-space:nowrap;color:#fff;opacity:0;pointer-events:none;transition:opacity .2s}
.pin.sel .pn{transform:scale(1.28);background:var(--ac);color:#12100a;border-color:#fff}
.pin.sel .pn::after{content:"";position:absolute;inset:-5px;border-radius:50%;border:2px solid var(--ac);animation:pinring 1.7s ease-out infinite}
@keyframes pinring{0%{transform:scale(.8);opacity:.9}100%{transform:scale(1.9);opacity:0}}
.pin.sel .pl{opacity:1}
.pin.pressed .pn{transform:scale(.9)}
.map-body{display:flex;min-height:0;gap:var(--gap);align-items:stretch}
.cup-list{width:calc(var(--u)*58);flex:0 0 auto;display:flex;flex-direction:column;gap:calc(var(--u)*1.6);overflow-y:auto;min-height:0;touch-action:pan-y;scrollbar-width:none;overscroll-behavior:contain}
.cup-list::-webkit-scrollbar{display:none}
.cupcard{display:flex;align-items:center;gap:calc(var(--u)*2.5);min-height:max(52px,calc(var(--u)*13));padding:0 calc(var(--u)*3) 0 calc(var(--u)*2);border:0;border-radius:var(--r2);cursor:pointer;text-align:left;background:rgba(10,13,19,.82);box-shadow:inset 0 0 0 1px var(--line);flex:0 0 auto;transition:background .2s,transform .12s var(--ease)}
.cupcard .cn{width:calc(var(--u)*8.4);height:calc(var(--u)*8.4);border-radius:calc(var(--u)*2.2);background:color-mix(in srgb,var(--ac) 24%,#0a0d14);color:var(--ac);font-size:var(--t-m);display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.cupcard .cn .ic{font-size:1.2em}
.cupcard.done .cn{color:var(--good);background:rgba(61,230,143,.14)}
.cupcard .ct{display:flex;flex-direction:column;gap:calc(var(--u)*.6);flex:1;min-width:0}
.cupcard .ct b{font:800 var(--t-l)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.03em}
.cupcard .ct small{font-size:var(--t-s);color:var(--tx3)}
.cupcard .stars{font-size:var(--t-s)}
.cupcard.sel{background:linear-gradient(180deg,rgba(255,176,32,.2),rgba(255,176,32,.07));box-shadow:inset 0 0 0 2px var(--brand)}
.cupcard.locked{opacity:.62}
.cupcard.pressed{transform:scale(.97)}
.map-detail{width:calc(var(--u)*70);display:flex;flex-direction:column;gap:calc(var(--u)*2.4);padding:calc(var(--u)*3.2) calc(var(--u)*3.5)}
.md-name{font-size:var(--t-2xl)}
.md-blurb{font-size:var(--t-m);color:var(--tx2);line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;flex:0 0 auto}
.md-stats{display:grid;grid-template-columns:repeat(4,auto);justify-content:space-between;gap:calc(var(--u)*2);padding:calc(var(--u)*2.5) 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.md-stats>div{display:flex;flex-direction:column;gap:calc(var(--u)*1.6);align-items:flex-start}
.md-stats b{font-size:var(--t-l);line-height:1}
.md-stats .kicker{font-size:var(--t-xs);letter-spacing:.1em}
.md-prize{display:grid;grid-template-columns:1fr auto;align-items:center;column-gap:calc(var(--u)*2);row-gap:calc(var(--u)*1);font-size:var(--t-s);margin-top:auto;min-width:0}
.md-prize .kicker{grid-column:1/-1}
.md-prize b{font:700 var(--t-m)/1.1 var(--f-ui);min-width:0}
.map-hint{position:absolute;left:50%;bottom:calc(var(--safe-b) + var(--pad-y));transform:translateX(-50%);font:600 var(--t-s)/1 var(--f-ui);letter-spacing:.14em;text-transform:uppercase;color:var(--tx3);pointer-events:none;animation:hintOut .5s 7s forwards}
@keyframes hintOut{to{opacity:0}}

/* ---------- cup bracket ---------- */
.cup-body{display:flex;min-height:0;gap:var(--gap)}
.cup-left{width:calc(var(--u)*76);flex:0 0 auto;min-height:0;gap:calc(var(--u)*2)}
.cup-lead{display:flex;align-items:baseline;gap:calc(var(--u)*2);font:600 var(--t-m)/1 var(--f-ui);color:var(--tx2);text-transform:uppercase;letter-spacing:.06em}
.cup-lead b{font-size:var(--t-xl);color:var(--brand);line-height:1}
.bracket{display:flex;flex-direction:column;gap:calc(var(--u)*1.6);overflow-y:auto;min-height:0;touch-action:pan-y;scrollbar-width:none}
.bracket::-webkit-scrollbar{display:none}
.brow{position:relative;display:flex;align-items:center;gap:calc(var(--u)*2.5);min-height:max(52px,calc(var(--u)*13.5));padding:0 calc(var(--u)*3) 0 calc(var(--u)*2.5);border:0;border-radius:var(--r2);cursor:pointer;text-align:left;flex:0 0 auto;background:rgba(10,13,19,.82);box-shadow:inset 0 0 0 1px var(--line);transition:background .2s,transform .12s var(--ease)}
.brow .bn{width:calc(var(--u)*3.5);font-size:var(--t-m);color:var(--tx3);text-align:center}
.brow .bp{width:calc(var(--u)*10);height:calc(var(--u)*10)}
.brow .bm{width:calc(var(--u)*10);height:calc(var(--u)*10);font-size:var(--t-m)}
.brow .bname{font:800 var(--t-l)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.03em}
.brow small{font-size:var(--t-s);color:var(--tx3);font-weight:500}
.brow.sel{background:linear-gradient(180deg,rgba(255,176,32,.2),rgba(255,176,32,.07));box-shadow:inset 0 0 0 2px var(--brand)}
.brow.locked{opacity:.62}
.brow.pressed{transform:scale(.98)}
.brow .tag{height:calc(var(--u)*5)}
.cup-detail{width:calc(var(--u)*72);display:flex;flex-direction:column;gap:calc(var(--u)*2.2);padding:calc(var(--u)*3.5);align-self:flex-end}
.cd-top{display:flex;justify-content:space-between;align-items:center;gap:calc(var(--u)*2)}
.cd-name{font-size:var(--t-2xl)}
.cd-quirk{font-size:var(--t-s);color:var(--tx2);line-height:1.3;font-style:italic;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.cd-chips{gap:calc(var(--u)*1.5)}
.pchip{display:inline-flex;align-items:center;justify-content:center;color:var(--ac);width:calc(var(--u)*8.4);height:calc(var(--u)*8.4);font-size:calc(var(--u)*4.6);border-radius:calc(var(--u)*2);background:rgba(255,255,255,.08);background:color-mix(in srgb,var(--ac) 18%,#0a0d14)}
.cd-foot{align-items:flex-end}
.cd-rew{display:flex;align-items:center;gap:.3em;font-size:var(--t-xl);font-weight:800;color:#ffd36a}
.cd-rew .price{font-size:var(--t-xl);color:#ffd36a}

/* ---------- versus ---------- */
.vs{justify-content:space-between}
.vs-top{display:flex;align-items:flex-start;gap:calc(var(--u)*3);flex:0 0 auto}
.vs-plate{display:flex;align-items:center;gap:calc(var(--u)*3);width:calc(var(--u)*66);padding:calc(var(--u)*2.5) calc(var(--u)*3)}
.vs-plate.r{flex-direction:row-reverse;text-align:right;margin-left:auto}
.vs-plate .bp{width:calc(var(--u)*17);height:calc(var(--u)*17)}
.vp-main{min-width:0;display:flex;flex-direction:column;gap:calc(var(--u)*1.5);flex:1}
.vp-top{display:flex;align-items:center;gap:calc(var(--u)*2);justify-content:space-between}
.vs-plate.r .vp-top{flex-direction:row-reverse}
.vp-name{font-size:var(--t-xl)}
.vp-tag{font-size:var(--t-s);color:var(--tx3);line-height:1.25;font-style:italic;display:-webkit-box;-webkit-line-clamp:2;line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.vp-you{font:700 var(--t-s)/1 var(--f-ui);letter-spacing:.14em;text-transform:uppercase}
.vs-cup{text-align:center;flex:1;min-width:0;padding-top:calc(var(--u)*1)}
.vs-cup small{display:block;font:700 var(--t-s)/1 var(--f-ui);letter-spacing:.2em;text-transform:uppercase;color:var(--brand)}
.vs-cup b{display:block;margin-top:calc(var(--u)*1.2);font:800 var(--t-l)/1 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vs-cup .fn{display:block;margin-top:calc(var(--u)*1.2);font-size:var(--t-s);color:var(--tx3);letter-spacing:.06em}
.vs-mid{position:absolute;inset:0;display:flex;align-items:flex-start;justify-content:center;pointer-events:none!important;padding-top:calc(var(--u)*19)}
.vs-big{font:900 italic calc(var(--u)*21)/.8 var(--f-disp);color:var(--brand);letter-spacing:.02em;text-shadow:0 calc(var(--u)*1.2) 0 rgba(0,0,0,.55),0 0 calc(var(--u)*10) rgba(255,160,30,.45);padding-right:.08em}
.scr.in .vs-big.st{animation:vsSlam .7s cubic-bezier(.2,1.5,.4,1) both;animation-delay:.5s}
@keyframes vsSlam{0%{opacity:0;transform:scale(3.4)}60%{opacity:1;transform:scale(.92)}100%{opacity:1;transform:scale(1)}}
.vs-bot{display:flex;justify-content:space-between;align-items:flex-end;gap:calc(var(--u)*3);flex:0 0 auto}
.vs-stats{width:calc(var(--u)*42);flex:0 0 auto;display:flex;flex-direction:column;gap:calc(var(--u)*2.2);padding:calc(var(--u)*3);background:rgba(10,13,19,.8)}
.vsr{display:grid;grid-template-columns:1fr auto;align-items:baseline;gap:calc(var(--u)*1) calc(var(--u)*2)}
.vsr .bar{grid-column:1/-1}
.vsr .kicker{font-size:var(--t-xs);letter-spacing:.08em}
.vsr .bar{height:calc(var(--u)*1.6);background:rgba(255,255,255,.14)}
.vsr .bar>i{background:rgba(255,255,255,.4)}
.vsr.win .bar>i{background:linear-gradient(90deg,var(--brand2),var(--brand))}
.vsr b{text-align:right;font-size:var(--t-m);color:var(--tx2)}
.vsr.win b{color:var(--tx)}
.vs-ctl{position:relative;flex:1;min-width:0;max-width:calc(var(--u)*112);display:flex;flex-direction:column;gap:calc(var(--u)*2.5);align-items:stretch}
.vs-ctl::before{content:"";position:absolute;left:calc(var(--u)*-6);right:calc(var(--u)*-6);top:calc(var(--u)*-8);bottom:calc(var(--u)*-3);z-index:-1;background:radial-gradient(120% 100% at 50% 100%,rgba(3,5,9,.9),rgba(3,5,9,.72) 55%,transparent 82%);pointer-events:none}
.vs-style{display:flex;flex-direction:column;gap:calc(var(--u)*2);align-items:center;text-align:center}
.schips{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:calc(var(--u)*1.2);width:100%}
.schip{height:max(48px,calc(var(--u)*12.5));display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u)*1);padding:0;border:0;border-radius:calc(var(--u)*2.5);cursor:pointer;background:rgba(10,13,19,.86);box-shadow:inset 0 0 0 1px var(--line2);color:var(--tx2);font:700 var(--t-xs)/1 var(--f-disp);letter-spacing:.01em;text-transform:uppercase;white-space:nowrap;transition:background .15s,color .15s,transform .12s var(--ease)}
.schip .ic{font-size:calc(var(--u)*5.2)}
.schip.on{background:linear-gradient(180deg,#ffc43c,#ff9a1a);color:var(--ink);box-shadow:inset 0 1px 0 rgba(255,255,255,.55)}
.schip.pressed{transform:scale(.94)}
.vs-blurb{font-size:var(--t-s);color:var(--tx2);line-height:1.25;min-height:2.5em;text-shadow:0 1px 3px rgba(0,0,0,.9)}
.vs-blurb b{color:var(--brand);margin-right:.4em;letter-spacing:.08em}
.vs-opp{display:block;color:var(--tx3);margin-top:2px}
.vs .back{position:static}

/* ---------- results ---------- */
.results{padding-top:calc(var(--safe-t) + var(--pad-y))}
.results::before{background:linear-gradient(90deg,transparent 28%,rgba(3,5,9,.78) 62%),linear-gradient(0deg,rgba(3,5,9,.5) 0,transparent 24%)!important}
.results>.top{position:absolute;right:calc(var(--safe-r) + var(--pad-x));top:calc(var(--safe-t) + var(--pad-y));z-index:3}
.rs-body{display:flex;min-height:0}
.rs-right{width:calc(var(--u)*124);display:flex;flex-direction:column;gap:calc(var(--u)*3);justify-content:center;min-height:0}
.rs-title b{display:block;font:900 italic calc(var(--u)*14)/.85 var(--f-disp);text-transform:uppercase;letter-spacing:.02em;color:var(--ac);text-shadow:0 calc(var(--u)*1) 0 rgba(0,0,0,.5),0 0 calc(var(--u)*9) color-mix(in srgb,var(--ac) 55%,transparent)}
.rs-title span{display:block;font:600 var(--t-s)/1 var(--f-ui);letter-spacing:.12em;text-transform:uppercase;color:var(--tx2);margin-top:calc(var(--u)*2)}
.rs-mid{display:flex;gap:calc(var(--u)*3);align-items:stretch;min-height:0}
.rw-panel{flex:1.15 1 0;min-width:0;display:flex;flex-direction:column;padding:calc(var(--u)*3) calc(var(--u)*3.5)}
.rw-panel .sec-h{margin-bottom:calc(var(--u)*.5)}
.rw-lines{display:flex;flex-direction:column;flex:0 0 auto}
.rw-line{display:flex;justify-content:space-between;align-items:center;gap:calc(var(--u)*2);font:600 var(--t-s)/1 var(--f-ui);letter-spacing:.06em;text-transform:uppercase;padding:calc(var(--u)*1.7) 0;border-bottom:1px solid var(--line);color:var(--tx2);transition:opacity .25s,transform .3s var(--ease)}
.rw-amt{display:flex;align-items:baseline;gap:1px;color:#ffd36a;font-size:var(--t-m)}
.rw-amt em{font-style:normal;opacity:.6;font-family:var(--f-num)}
.rw-line.pending{opacity:0;transform:translateX(-14px)}
.rw-line.show{color:var(--tx)}
.rw-line.fly .rw-amt{animation:bump .4s var(--ease)}
.rw-total{display:flex;justify-content:space-between;align-items:center;padding-top:calc(var(--u)*2)}
.rw-total-v{font:700 var(--t-2xl)/1 var(--f-num);color:#ffd36a}
.rw-total .ic.coin{font-size:var(--t-2xl)}
.rw-total.done .rw-total-v{animation:totalSlam .7s cubic-bezier(.2,1.5,.4,1)}
@keyframes totalSlam{0%{transform:scale(1)}30%{transform:scale(1.45)}100%{transform:scale(1)}}
.rw-side{flex:1 1 0;min-width:0;gap:calc(var(--u)*2.5)}
.won-part.hold{visibility:hidden}
.won-part.drop{visibility:visible;animation:partDrop .7s cubic-bezier(.2,1.4,.4,1) both}
@keyframes partDrop{0%{opacity:0;transform:translateY(calc(var(--u)*-6)) scale(.6) rotate(-4deg)}55%{opacity:1;transform:scale(1.08)}100%{opacity:1;transform:none}}
.won-part{display:flex;flex-direction:column;gap:calc(var(--u)*2.2);padding:calc(var(--u)*3);overflow:hidden;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ac) 60%,transparent),inset 0 0 calc(var(--u)*8) color-mix(in srgb,var(--ac) 22%,transparent)}
.won-part .shine{position:absolute;top:0;bottom:0;left:0;width:45%;transform:translateX(-160%) skewX(-20deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.3),transparent);pointer-events:none}
.won-part.drop .shine{animation:shineSweep 1.1s .45s ease-out both}
@keyframes shineSweep{to{transform:translateX(420%) skewX(-20deg)}}
.won-part.empty{gap:4px;box-shadow:inset 0 0 0 1px var(--line)}
.wp-top{display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap}
.wp-name{font:800 var(--t-l)/1.05 var(--f-disp);font-style:italic;text-transform:uppercase;letter-spacing:.02em}
.wp-ic{width:calc(var(--u)*11);height:calc(var(--u)*11);border-radius:calc(var(--u)*2.6);background:color-mix(in srgb,var(--ac) 25%,#0a0d14);color:var(--ac);font-size:calc(var(--u)*6.4);display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.cup-prog{display:flex;flex-direction:column;gap:calc(var(--u)*2.2);padding:calc(var(--u)*3)}
.cp-segs{display:flex;gap:calc(var(--u)*1.5)}
.cp-segs i{flex:1;height:calc(var(--u)*1.8);border-radius:99px;background:rgba(255,255,255,.12)}
.cp-segs i.on{background:var(--brand)}
.cp-segs i.bad{background:var(--bad)}
.unlock{display:flex;align-items:center;gap:calc(var(--u)*2);font-size:var(--t-s);color:var(--good)}
.unlock b{font-weight:700}
.rw-acts{display:flex;gap:calc(var(--u)*3);align-items:center}
.rw-acts .lg{flex:1 1 auto}

/* ---------- settings / pause ---------- */
.set-body{display:flex;gap:var(--gap);min-height:0;align-items:flex-start}
.set-col{flex:0 0 auto;min-width:0;display:flex;flex-direction:column;gap:calc(var(--u)*1.5);max-height:100%;overflow-y:auto;touch-action:pan-y;scrollbar-width:none;padding:calc(var(--u)*3.5)}
.set-col:first-of-type{width:calc(var(--u)*88)}
.set-col:last-of-type{width:calc(var(--u)*62)}
.setrow.stack .seg button{font-size:var(--t-s);padding:0 calc(var(--u)*1.5);flex:1 1 auto}
.setrow{display:flex;justify-content:space-between;align-items:center;gap:calc(var(--u)*3);min-height:var(--tap)}
.setrow>:last-child{flex:0 0 46%}
.setrow>.toggle:last-child{flex:0 0 var(--tw)}
.setrow.stack{flex-direction:column;align-items:stretch;gap:calc(var(--u)*1.8);padding-bottom:calc(var(--u)*1)}
.setrow.stack>:last-child{flex:0 0 auto}
.sl-wrap{display:flex;align-items:center;gap:calc(var(--u)*2.5);min-width:0}
.sl-wrap>.ic{font-size:calc(var(--u)*5.4);color:var(--brand)}
.setrow .sl{font:700 var(--t-m)/1 var(--f-ui)}
.setrow small{font-size:var(--t-s);color:var(--tx3);line-height:1.2}
.btn.resetbtn{color:var(--bad)}
.pause{z-index:40;display:flex;background:rgba(3,5,9,.74)}
.pause-box{display:flex;align-items:center;justify-content:center;width:100%;height:100%}
.pause-panel{width:min(92vw,calc(var(--u)*140));display:flex;flex-direction:column;gap:calc(var(--u)*3.5);padding:calc(var(--u)*5) calc(var(--u)*6)}
.pause-head{display:flex;align-items:flex-end;justify-content:space-between;gap:calc(var(--u)*4)}
.pause-title{display:flex;flex-direction:column;gap:calc(var(--u)*1.5)}
.pause-title b{font-size:calc(var(--u)*13);line-height:.85}
.pause-body{display:flex;gap:calc(var(--u)*6);align-items:center}
.pause-body>.btn{flex:1 1 0}
.pause-vols{display:flex;flex-direction:column;flex:1 1 0}
.pause .setrow>:last-child{flex:0 0 50%}
.pause .slider{min-width:0}
.btn.leave{color:var(--bad)}

/* short phones (780 x 360 and below): trim secondary text */
@media (max-height:380px){
  .setrow small{display:none}
  .map-detail{gap:calc(var(--u)*1.8);padding:calc(var(--u)*2.6) calc(var(--u)*3.2)}
  .md-name{font-size:calc(var(--u)*6.6)}
  .md-stats{padding:calc(var(--u)*1.8) 0}
  .md-stats>div{gap:calc(var(--u)*1)}
  .map-detail .btn.lg{min-height:52px}
}
@media (max-height:430px){
  .cup-detail{gap:calc(var(--u)*1.6);padding:calc(var(--u)*2.8) calc(var(--u)*3.2)}
  .cd-name{font-size:calc(var(--u)*7)}
  .pchip{width:calc(var(--u)*7.4);height:calc(var(--u)*7.4)}
  .cup-detail .btn.lg{min-height:52px}
}
`;
