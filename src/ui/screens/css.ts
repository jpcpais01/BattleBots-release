export const SCREEN_CSS = /* css */ `
.wide{width:100%}
i.coin{display:inline-block;width:1em;height:1em;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff3b0,#ffb21a 55%,#b86a00);box-shadow:0 0 .6em rgba(255,178,26,.5);position:relative;flex:0 0 auto;font-style:normal}
i.coin::after{content:"";position:absolute;inset:26%;border-radius:50%;border:2px solid rgba(120,60,0,.55)}
.price{display:inline-flex;align-items:center;gap:.45em;font-weight:800;font-family:var(--mono);letter-spacing:.03em}
.pips{display:inline-flex;gap:3px}
.pips i{width:calc(var(--u)*.9);min-width:6px;height:calc(var(--u)*1.5);min-height:10px;background:rgba(255,255,255,.14);transform:skewX(-18deg)}
.pips i.on{background:var(--ac)}
.pips i.on:nth-child(n+4){background:var(--bad)}
.badge-mono,.bm{display:flex;align-items:center;justify-content:center;width:calc(var(--u)*4.6);min-width:34px;height:calc(var(--u)*4.6);min-height:34px;font-weight:800;font-size:var(--fs-m);letter-spacing:.04em;color:#10131a;background:linear-gradient(160deg,var(--ac),color-mix(in srgb,var(--ac) 50%,#000));clip-path:polygon(25% 0,100% 0,75% 100%,0 100%);flex:0 0 auto}

/* ---------- title ---------- */
.title{align-items:center;justify-content:flex-start;padding-top:calc(var(--safe-t) + 3vh);gap:calc(var(--u)*.8)}
.scr.title{pointer-events:auto}
.title>*{pointer-events:none}
.logo{display:flex;gap:.22em;font-weight:800;font-size:max(46px,calc(var(--u)*9.2));line-height:.95;letter-spacing:.06em;font-style:italic;transform:skewX(-6deg);filter:drop-shadow(0 6px 0 rgba(0,0,0,.55)) drop-shadow(0 0 24px rgba(255,170,30,.28))}
.logo-a{background:linear-gradient(180deg,#fff,#aeb9cc);-webkit-background-clip:text;background-clip:text;color:transparent}
.logo-b{background:linear-gradient(180deg,#ffd34a,#ff6a1a);-webkit-background-clip:text;background-clip:text;color:transparent}
.tag-line{font-size:var(--fs-s);letter-spacing:.7em;text-indent:.7em;font-weight:700;color:var(--dim)}
.tap{align-self:center;font-weight:800;font-size:var(--fs-l);letter-spacing:.36em;text-indent:.36em;padding:calc(var(--u)*1.2) calc(var(--u)*4);background:rgba(8,10,16,.55);border-top:1px solid rgba(255,255,255,.2);border-bottom:2px solid var(--ac);clip-path:polygon(var(--cut) 0,100% 0,calc(100% - var(--cut)) 100%,0 100%)}
.tap span{animation:tapblink 1.5s ease-in-out infinite}
@keyframes tapblink{50%{opacity:.35}}
.ver{position:absolute;right:calc(var(--safe-r) + var(--pad-x));bottom:calc(var(--safe-b) + var(--pad-y));font-size:var(--fs-xs);letter-spacing:.2em;color:var(--faint);font-weight:600}

/* ---------- home ---------- */
.home-body{display:flex;align-items:stretch;min-height:0}
.home-menu{display:flex;flex-direction:column;gap:calc(var(--u)*1.1);width:max(250px,calc(var(--u)*40));justify-content:flex-start}
.mbtn{position:relative;display:flex;align-items:center;gap:calc(var(--u)*1.5);width:100%;min-height:max(56px,calc(var(--u)*7.6));padding:0 calc(var(--u)*2.2);border:0;border-bottom:2px solid rgba(0,0,0,.4);color:var(--tx);text-align:left;cursor:pointer;overflow:hidden;
  background:linear-gradient(165deg,rgba(30,38,52,.92),rgba(12,15,22,.92));clip-path:polygon(var(--cut) 0,100% 0,100% calc(100% - var(--cut)),calc(100% - var(--cut)) 100%,0 100%,0 var(--cut));transition:transform .14s var(--ease),filter .14s}
.mbtn::before{content:"";position:absolute;left:0;top:var(--cut);bottom:0;width:3px;background:var(--ac)}
.mbtn .ic{font-size:var(--fs-l);display:flex;color:var(--ac)}
.mbtn .tx{display:flex;flex-direction:column;gap:3px;flex:1;min-width:0}
.mbtn b{font-size:var(--fs-l);letter-spacing:.16em;font-weight:800;line-height:1}
.mbtn small{font-size:var(--fs-xs);letter-spacing:.18em;opacity:.65;font-weight:600;white-space:nowrap}
.mbtn .ar{opacity:.4;font-size:var(--fs-s);transition:transform .2s var(--ease),opacity .2s}
.mbtn:hover .ar{transform:translateX(4px);opacity:1}
.mbtn.primary{min-height:max(68px,calc(var(--u)*10.4));background:linear-gradient(100deg,var(--ac),var(--ac2));color:#15100a}
.mbtn.primary .ic{color:#15100a;font-size:calc(var(--u)*4.2)}.mbtn.primary b{font-size:calc(var(--u)*3.8)}.mbtn.primary small{opacity:.8}
.mbtn.primary::before{background:#fff;opacity:.6}
.mbtn.primary::after{content:"";position:absolute;top:0;bottom:0;left:-40%;width:28%;transform:skewX(-20deg);background:linear-gradient(90deg,transparent,rgba(255,255,255,.5),transparent);animation:sheen 4s ease-in-out infinite}
.mbtn.sm{min-height:44px}.mbtn.sm b{font-size:var(--fs-m)}
.mbtn.pressed{transform:translateY(2px) scale(.975);filter:brightness(1.25)}
.mbtn .badge{position:absolute;right:calc(var(--u)*5);top:50%;transform:translateY(-50%);padding:.25em .7em;font-size:var(--fs-xs);font-weight:800;letter-spacing:.14em;background:var(--good);color:#06180d;clip-path:polygon(5px 0,100% 0,calc(100% - 5px) 100%,0 100%)}
.next-card{width:max(220px,calc(var(--u)*30));align-self:flex-end;display:flex;flex-direction:column;gap:calc(var(--u)*1)}
.nc-row{display:flex;align-items:center;gap:calc(var(--u)*1.2)}
.nc-name{font-weight:800;font-size:var(--fs-m);letter-spacing:.06em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nc-sub{font-size:var(--fs-xs);letter-spacing:.14em;white-space:nowrap}

/* ---------- garage / shop ---------- */
.g-main{display:flex;gap:calc(var(--u)*1.4);min-height:0;align-items:stretch}
.g-rail{display:flex;flex-direction:column;gap:calc(var(--u)*.55);width:max(92px,calc(var(--u)*12));flex:0 0 auto}
.tab{position:relative;display:flex;align-items:center;gap:.7em;min-height:max(44px,calc(var(--u)*5.9));padding:0 calc(var(--u)*1.2);border:0;border-left:3px solid var(--ac);color:var(--dim);font-weight:800;font-size:var(--fs-s);letter-spacing:.12em;cursor:pointer;text-align:left;
  background:linear-gradient(90deg,rgba(255,255,255,.07),rgba(255,255,255,.02));clip-path:polygon(0 0,calc(100% - 9px) 0,100% 9px,100% 100%,0 100%);transition:background .2s,color .2s,transform .12s,padding .2s var(--ease)}
.tab .ic{display:flex;color:var(--ac);font-size:var(--fs-m)}
.tab.on{color:#fff;background:linear-gradient(90deg,var(--ac),rgba(255,255,255,.02) 150%);padding-left:calc(var(--u)*1.8)}
.tab.on .ic{color:#fff}
.tab .dot{position:absolute;right:8px;top:8px;width:8px;height:8px;border-radius:50%;background:var(--good);box-shadow:0 0 8px var(--good)}
.tab.pressed{transform:translateX(3px) scale(.98)}
.tab .mk{width:10px;height:10px;transform:rotate(45deg);flex:0 0 auto}
.tab .tl{flex:1;line-height:1.05}
.tab .cnt{display:block;font-family:var(--mono);font-size:max(10px,calc(var(--u)*1.25));opacity:.7;letter-spacing:.06em;font-weight:600;margin-top:2px}
.tab .tw{display:flex;flex-direction:column;flex:1;min-width:0}
.g-center{flex:1 1 0;min-width:0;display:flex;align-items:flex-end}
.g-stat{width:max(196px,calc(var(--u)*26));max-width:100%;padding-top:calc(var(--u)*1);padding-bottom:calc(var(--u)*1);padding-left:calc(var(--u)*1.6);padding-right:calc(var(--u)*1.4)}
.g-stat .panel-h{margin-bottom:calc(var(--u)*.5)}
.g-statrow{display:flex;flex-direction:column;gap:calc(var(--u)*.6);align-items:stretch}
.g-statrow svg{width:82%;margin:0 auto;height:auto;overflow:visible;display:block}
.g-info{display:grid;grid-template-columns:1fr 1fr;gap:calc(var(--u)*.5) calc(var(--u)*1.2);min-width:0}
.ir{display:flex;flex-direction:column;align-items:flex-start;gap:1px;font-size:var(--fs-s)}
.ir b{font-weight:800;letter-spacing:.04em;white-space:nowrap}
.ir .lbl{font-size:max(10px,calc(var(--u)*1.2));letter-spacing:.16em}
.g-warn{display:flex;flex-direction:column;gap:4px;margin-top:calc(var(--u)*.7)}
/* wide-and-short screens (phone landscape): the build panel goes horizontal (bigger radar, lower profile) so it stops covering the bot */
@media (max-height:460px) and (min-aspect-ratio:2/1){
  .g-stat{width:max(264px,calc(var(--u)*34));padding:calc(var(--u)*.7) calc(var(--u)*1.2);cursor:pointer}
  .g-stat .panel-h{margin-bottom:calc(var(--u)*.2)}
  .g-stat .panel-h::after{content:'RADAR ▴';flex:none;height:auto;background:none;color:var(--ac);letter-spacing:.14em}
  .g-stat.open .panel-h::after{content:'RADAR ▾'}
  .g-statrow{flex-direction:row;align-items:center;gap:calc(var(--u)*.4)}
  .g-statrow svg{width:64%;margin:0 0 0 -4%;flex:0 0 auto}
  .g-info{grid-template-columns:1fr;gap:calc(var(--u)*.3);align-content:center}
  .g-warn{margin-top:calc(var(--u)*.4)}
  .g-warn .setchip.off{display:none}
  /* collapsed (default): just the four numbers, so the bot's legs stay visible; tap the panel for the radar */
  .g-stat:not(.open){width:max(176px,calc(var(--u)*23))}
  .g-stat:not(.open) .g-statrow svg,.g-stat:not(.open) .g-warn{display:none}
  .g-stat:not(.open) .g-info{grid-template-columns:1fr 1fr;gap:calc(var(--u)*.4) calc(var(--u)*1)}
}
.warnchip,.setchip{font-size:max(10px,calc(var(--u)*1.3));letter-spacing:.08em;line-height:1.3;padding:.35em .8em;font-weight:600;text-transform:uppercase}
.warnchip{background:rgba(255,178,26,.14);border-left:3px solid var(--warn);color:#ffd9a0}
.warnchip b{color:var(--warn)}
.setchip{background:rgba(255,255,255,.06);border-left:3px solid var(--ac);color:var(--dim)}
.setchip b{color:var(--ac)}
.setchip.off{opacity:.6;border-left-color:var(--faint)}
.g-listpanel{width:max(268px,calc(var(--u)*42));flex:0 0 auto;display:flex;flex-direction:column;min-height:0;padding:calc(var(--u)*1.2) calc(var(--u)*1.2) calc(var(--u)*1.2) calc(var(--u)*1.6)}
.g-list{flex:1 1 0;min-height:0;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;gap:calc(var(--u)*.7);touch-action:pan-y;padding-right:6px;scrollbar-width:thin;scrollbar-color:var(--ac) transparent;overscroll-behavior:contain}
.g-listpanel{position:relative}
.g-listpanel.more .g-list{-webkit-mask-image:linear-gradient(180deg,#000 calc(100% - 38px),transparent);mask-image:linear-gradient(180deg,#000 calc(100% - 38px),transparent)}
.g-more{position:absolute;left:50%;bottom:calc(var(--u)*.5);transform:translateX(-50%);display:none;align-items:center;gap:.5em;padding:.25em 1em;font-size:max(10px,calc(var(--u)*1.25));font-weight:800;letter-spacing:.2em;color:#fff;background:rgba(10,14,20,.82);border-bottom:2px solid var(--ac);pointer-events:none;animation:gmore 1.2s ease-in-out infinite alternate}
.g-listpanel.more .g-more{display:flex}
@keyframes gmore{from{transform:translate(-50%,0)}to{transform:translate(-50%,3px)}}
.g-list::-webkit-scrollbar{width:4px}.g-list::-webkit-scrollbar-thumb{background:var(--ac)}
.pcard{position:relative;display:flex;flex-direction:column;gap:calc(var(--u)*.55);padding:calc(var(--u)*1) calc(var(--u)*1.4) calc(var(--u)*1) calc(var(--u)*1.9);background:rgba(255,255,255,.05);flex:0 0 auto;cursor:pointer;
  clip-path:polygon(9px 0,100% 0,100% calc(100% - 9px),calc(100% - 9px) 100%,0 100%,0 9px);transition:background .2s,transform .12s}
.pcard::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--ac)}
.pcard::after{content:"";position:absolute;inset:0;background:var(--ac);opacity:0;pointer-events:none;transition:opacity .25s}
.pcard.sel::after{opacity:.17}
.pcard.sel{background:rgba(255,255,255,.09)}
.pcard.unowned .pc-name{opacity:.92}
.pcard.pressed{transform:scale(.985)}
.pc-top{display:flex;justify-content:space-between;align-items:center;gap:8px}
.pc-name{font-weight:800;font-size:var(--fs-s);letter-spacing:.06em;text-transform:uppercase;line-height:1.15}
.pc-mid{display:flex;align-items:center;gap:calc(var(--u)*1);flex-wrap:wrap}
.pc-deltas{display:flex;gap:calc(var(--u)*1.2);flex-wrap:wrap}
.pc-detail{display:flex;flex-direction:column;gap:calc(var(--u)*.8);margin-top:calc(var(--u)*.4);animation:stIn .4s var(--ease) both;position:relative;z-index:1}
.pc-blurb{font-size:var(--fs-s);color:var(--dim);line-height:1.35}
.pc-special{font-size:var(--fs-xs);letter-spacing:.12em;color:var(--ac);font-weight:700}
.cant{filter:saturate(.5)}
.shop-tabs .tab .tl{font-size:var(--fs-s);letter-spacing:.06em;white-space:nowrap}
.shopcard{flex-direction:row;align-items:center;gap:calc(var(--u)*1.2);cursor:default}
.sc-ic{display:flex;color:var(--ac);flex:0 0 auto}
.sc-mid{flex:1;min-width:0;gap:calc(var(--u)*.4)}
.shopcard .pc-blurb{display:none}
.shop-tabs{width:max(112px,calc(var(--u)*14.8))}
.shopcard .pc-name{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.shopcard .btn{padding:0 calc(var(--u)*1.1)}
.shop-set{padding-top:calc(var(--u)*.9)}
.setb{align-items:center!important;padding:0 calc(var(--u)*2)!important;text-align:center}
.shop-blurb{width:max(190px,calc(var(--u)*26));padding-top:calc(var(--u)*1.1);padding-bottom:calc(var(--u)*1.1)}
.sb-tag{font-size:var(--fs-s);font-weight:600;font-style:italic;margin-bottom:calc(var(--u)*.8);color:var(--tx);line-height:1.3}
.sb-focus{display:flex;flex-direction:column;gap:1px;font-size:var(--fs-xs);letter-spacing:.1em;font-weight:700;line-height:1.35;margin-top:calc(var(--u)*.5)}
.sb-focus .lbl{font-size:max(9px,calc(var(--u)*1.15))}

/* ---------- world map ---------- */
.pins{position:absolute;inset:0;pointer-events:none!important}
.pin{position:absolute;left:0;top:0;width:44px;height:44px;display:flex;align-items:center;justify-content:center;padding:0;border:0;background:none;color:var(--tx);cursor:pointer;pointer-events:auto;will-change:transform;transition:opacity .25s}
.pin .pn{display:flex;align-items:center;justify-content:center;width:calc(var(--u)*3.4);min-width:26px;height:calc(var(--u)*3.4);min-height:26px;font-weight:800;font-size:var(--fs-s);background:rgba(6,9,14,.82);border:2px solid var(--ac);color:var(--ac);transform:rotate(45deg) scale(.82);transition:transform .25s var(--ease),background .2s,color .2s;box-shadow:0 0 14px color-mix(in srgb,var(--ac) 55%,transparent)}
.pin.done .pn{border-color:var(--good);color:var(--good)}
.pin.locked .pn{border-color:#5a667a;color:#7a869a;box-shadow:none}
.pin .pl{position:absolute;top:calc(100% - 4px);left:50%;transform:translateX(-50%);font-weight:800;font-size:max(9px,calc(var(--u)*1.25));letter-spacing:.16em;white-space:nowrap;text-shadow:0 1px 4px #000,0 0 8px #000;color:#cfe0ff;opacity:.85;pointer-events:none}
.pin.rt .pl{top:50%;left:calc(100% - 6px);transform:translateY(-50%)}
.pin.lf .pl{top:50%;left:auto;right:calc(100% - 6px);transform:translateY(-50%)}
.pin.sel .pn{transform:rotate(45deg) scale(1.12);background:var(--ac);color:#10131a}
.pin.sel .pl{color:#fff;opacity:1}
.pin.locked:not(.sel) .pl{opacity:0}
.pin.pressed .pn{transform:rotate(45deg) scale(.95)}
.pin .pn>span{display:block;transform:rotate(-45deg);line-height:1}
.map-body{display:flex;min-height:0;align-items:flex-end}
.map-detail{width:max(268px,calc(var(--u)*40));display:flex;flex-direction:column;gap:calc(var(--u)*.9);padding-top:calc(var(--u)*1.3);padding-bottom:calc(var(--u)*1.3);max-height:100%}
.md-kick{font-size:var(--fs-xs);letter-spacing:.24em;font-weight:700;color:var(--ac)}
.md-name{font-size:var(--fs-l);font-weight:800;letter-spacing:.06em;line-height:1.05;text-transform:uppercase}
.md-blurb{font-size:var(--fs-s);color:var(--dim);line-height:1.35;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.md-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:calc(var(--u)*1);padding:calc(var(--u)*.7) 0;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.md-stats>div{display:flex;flex-direction:column;gap:4px;align-items:flex-start}
.md-stats b{font-size:var(--fs-m);font-weight:800}
.md-stats .lbl{font-size:max(9px,calc(var(--u)*1.2))}
.md-prize{display:flex;align-items:center;gap:calc(var(--u)*1);flex-wrap:wrap;font-size:var(--fs-s)}
.md-prize b{letter-spacing:.06em}
.map-hint{position:absolute;left:50%;bottom:calc(var(--safe-b) + var(--pad-y));transform:translateX(-50%);font-size:var(--fs-xs);letter-spacing:.3em;color:var(--faint);font-weight:700;pointer-events:none}

/* ---------- cup bracket ---------- */
.cup-body{display:flex;min-height:0;gap:calc(var(--u)*2)}
.cup-left{width:max(292px,calc(var(--u)*44));flex:0 0 auto;min-height:0;gap:calc(var(--u)*.7)}
.cup-lead{font-size:var(--fs-s);letter-spacing:.14em;font-weight:700}
.cup-lead b{color:var(--ac);font-size:var(--fs-m)}
.bracket{display:flex;flex-direction:column;overflow-y:auto;min-height:0;touch-action:pan-y}
.brow{position:relative;display:flex;align-items:center;gap:calc(var(--u)*1.2);min-height:max(46px,calc(var(--u)*6.3));padding:0 calc(var(--u)*1.4);border:0;border-left:3px solid var(--ac);color:var(--tx);text-align:left;cursor:pointer;flex:0 0 auto;
  background:linear-gradient(90deg,rgba(255,255,255,.07),rgba(255,255,255,.025));clip-path:polygon(0 0,calc(100% - 10px) 0,100% 10px,100% 100%,0 100%);transition:background .2s,transform .12s}
.brow.sel{background:linear-gradient(90deg,color-mix(in srgb,var(--ac) 38%,transparent),rgba(255,255,255,.04))}
.brow.locked{opacity:.62}
.brow .bn{font-family:var(--mono);font-weight:700;font-size:var(--fs-xs);color:var(--dim);width:1.8em}
.brow .bname{font-size:var(--fs-s);font-weight:800;letter-spacing:.06em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.brow small{font-size:max(9px,calc(var(--u)*1.2));letter-spacing:.14em;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}
.bp{display:block;position:relative;width:calc(var(--u)*5.6);min-width:40px;height:calc(var(--u)*5.6);min-height:40px;flex:0 0 auto;overflow:hidden;background:#0b0f18;border-bottom:2px solid var(--ac);clip-path:polygon(18% 0,100% 0,82% 100%,0 100%)}
.bp img{display:block;width:100%;height:100%;object-fit:cover;pointer-events:none}
.bp.lg{width:calc(var(--u)*7);min-width:52px;height:calc(var(--u)*7);min-height:52px}
.brow .bm{width:calc(var(--u)*4);min-width:30px;height:calc(var(--u)*4);min-height:30px;font-size:var(--fs-s)}
.brow.next{animation:nextpulse 1.8s ease-in-out infinite}
@keyframes nextpulse{50%{filter:brightness(1.3)}}
.brow.pressed{transform:translateX(3px)}
.blink{display:block;width:2px;height:calc(var(--u)*.9);min-height:6px;margin-left:calc(var(--u)*2.2);background:rgba(255,255,255,.18);flex:0 0 auto}
.blink.done{background:var(--good)}
.cup-detail{width:max(256px,calc(var(--u)*36));display:flex;flex-direction:column;gap:calc(var(--u)*.9);align-self:flex-end}
.cd-top{display:flex;justify-content:space-between;align-items:center;gap:8px}
.cd-name{font-size:var(--fs-l);font-weight:800;letter-spacing:.06em;text-transform:uppercase;line-height:1}
.cd-title{font-size:var(--fs-xs);letter-spacing:.24em;color:var(--ac);font-weight:700}
.cd-quirk{font-size:var(--fs-s);color:var(--dim);line-height:1.35;font-style:italic}
.cd-chips{gap:5px}
.pchip{display:inline-flex;align-items:center;justify-content:center;color:var(--ac);width:calc(var(--u)*3.4);min-width:26px;height:calc(var(--u)*3.4);min-height:26px;background:rgba(255,255,255,.06);border-bottom:2px solid var(--ac)}
.cd-foot{align-items:flex-end}
.cd-rew{display:flex;align-items:center;gap:.4em;font-size:var(--fs-l);font-weight:800;color:#ffd36a}

/* ---------- versus ---------- */
.vs{justify-content:space-between}
.vs-top{display:flex;justify-content:space-between;align-items:flex-start;gap:calc(var(--u)*1.5);flex:0 0 auto}
.vs-plate{width:max(224px,calc(var(--u)*35));padding-top:calc(var(--u)*1);padding-bottom:calc(var(--u)*1);display:flex;flex-direction:column;gap:calc(var(--u)*.55)}
.vs-plate.r{text-align:right;clip-path:polygon(0 0,calc(100% - var(--cut)) 0,100% var(--cut),100% 100%,var(--cut) 100%,0 calc(100% - var(--cut)))}
.vs-plate.r::before{left:auto;right:0}
.vs-plate.r::after{left:var(--cut);right:0;background:linear-gradient(270deg,var(--ac),rgba(255,255,255,.12) 40%,transparent)}
.vp-top{display:flex;align-items:center;gap:calc(var(--u)*1);justify-content:space-between}
.vs-plate.r .vp-top{flex-direction:row-reverse}
.vp-sub{font-size:var(--fs-xs);letter-spacing:.2em;font-weight:700;display:flex;align-items:center}
.vp-name{font-size:var(--fs-l);font-weight:800;letter-spacing:.05em;text-transform:uppercase;line-height:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vp-tag{padding-right:.4em;font-size:max(10px,calc(var(--u)*1.35));color:var(--dim);line-height:1.3;font-style:italic;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.vs-cup{text-align:center;padding-top:calc(var(--u)*.3);flex:1;min-width:0}
.vs-cup small{display:block;font-size:var(--fs-xs);letter-spacing:.3em;color:var(--ac);font-weight:700}
.vs-cup b{display:block;font-size:var(--fs-m);letter-spacing:.14em;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.vs-mid{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none!important}
.vs-big{font-size:calc(var(--u)*11);font-weight:800;font-style:italic;color:#ffd23a;letter-spacing:.04em;text-shadow:0 0 30px rgba(255,190,40,.7),0 6px 0 rgba(0,0,0,.7);-webkit-text-stroke:2px rgba(0,0,0,.4);transform:skewX(-8deg)}
.scr.in .vs-big.st{animation:vsSlam .75s cubic-bezier(.2,1.5,.4,1) both;animation-delay:.55s}
@keyframes vsSlam{0%{opacity:0;transform:skewX(-8deg) scale(4)}60%{opacity:1;transform:skewX(-8deg) scale(.9)}100%{opacity:1;transform:skewX(-8deg) scale(1)}}
.vs-bot{display:flex;justify-content:space-between;align-items:flex-end;gap:calc(var(--u)*1.5);flex:0 0 auto}
.vs-stats{width:max(190px,calc(var(--u)*28));display:flex;flex-direction:column;gap:calc(var(--u)*.55);padding-top:calc(var(--u)*1);padding-bottom:calc(var(--u)*1)}
.vsr{display:grid;grid-template-columns:3.9em 1fr 3.2em;align-items:center;gap:.6em;font-size:var(--fs-xs)}
.vsr .lbl{font-size:max(9px,calc(var(--u)*1.2));letter-spacing:.12em}
.vsr .track{height:calc(var(--u)*.8);min-height:5px;background:rgba(255,255,255,.08);transform:skewX(-20deg);overflow:hidden}
.vsr .track i{display:block;height:100%;background:rgba(255,255,255,.4);transform-origin:left;transition:transform .8s var(--ease)}
.vsr.win .track i{background:linear-gradient(90deg,var(--ac),#fff)}
.vsr b{text-align:right;font-family:var(--mono);font-size:var(--fs-xs);color:var(--dim)}
.vsr.win b{color:var(--tx)}
.vs-stats.r .track{transform:skewX(20deg)}
.vs-actions{display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*.6);flex:0 0 auto}
.vs-actions .big{min-width:calc(var(--u)*22)}
.vs-style{display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*.35);width:min(100%,calc(var(--u)*46));box-sizing:border-box;background:rgba(8,12,20,.66);padding:calc(var(--u)*.55) calc(var(--u)*.7) calc(var(--u)*.45);clip-path:polygon(0 6px,6px 0,100% 0,100% calc(100% - 6px),calc(100% - 6px) 100%,0 100%)}
.vs-style small{font-size:var(--fs-xs);letter-spacing:.34em;color:var(--dim);font-weight:700}
.vs-chips{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:calc(var(--u)*.4);width:100%}
.vs-chip{appearance:none;border:0;cursor:pointer;color:var(--tx);font:700 var(--fs-xs)/1 var(--ui,inherit);letter-spacing:.06em;white-space:nowrap;padding:calc(var(--u)*.7) calc(var(--u)*.2);background:rgba(16,22,34,.78);
  clip-path:polygon(6px 0,100% 0,calc(100% - 6px) 100%,0 100%);border-bottom:2px solid rgba(180,210,255,.28);white-space:nowrap;transition:background .12s,border-color .12s}
.vs-chip.on{background:linear-gradient(180deg,rgba(255,210,60,.28),rgba(255,210,60,.12));border-bottom-color:#ffd23a;color:#fff6c2}
.vs-blurb{font-size:var(--fs-xs);color:var(--dim);text-align:center;line-height:1.25;min-height:2.5em;max-width:calc(var(--u)*40)}
.vs-blurb em{font-style:normal;color:var(--ac)}

/* ---------- results ---------- */
.rs-body{display:flex;min-height:0}
.rs-right{width:max(430px,min(58vw,calc(var(--u)*76)));display:flex;flex-direction:column;gap:calc(var(--u)*1.1);justify-content:center;min-height:0}
.rs-title b{display:block;font-size:max(34px,calc(var(--u)*6.2));font-weight:800;font-style:italic;letter-spacing:.06em;line-height:.95;color:var(--ac);text-shadow:0 4px 0 rgba(0,0,0,.55),0 0 40px color-mix(in srgb,var(--ac) 60%,transparent)}
.rs-title span{display:block;font-size:var(--fs-xs);letter-spacing:.3em;font-weight:700;color:var(--dim);margin-top:.5em}
.rs-mid{display:flex;gap:calc(var(--u)*1.2);align-items:stretch;min-height:0}
.rw-panel{flex:1.25 1 0;min-width:0;display:flex;flex-direction:column;gap:calc(var(--u)*.6)}
.rw-lines{display:flex;flex-direction:column;gap:calc(var(--u)*.15);flex:0 0 auto}
.rw-panel{padding-top:calc(var(--u)*1.2);padding-bottom:calc(var(--u)*1.1)}
.rw-line{display:flex;justify-content:space-between;font-size:var(--fs-xs);letter-spacing:.12em;font-weight:700;padding:calc(var(--u)*.2) 0;border-bottom:1px solid var(--line);color:var(--dim);transition:opacity .25s,transform .3s var(--ease)}
.rw-line b{color:#ffd36a;font-family:var(--mono);font-size:var(--fs-s)}
.rw-line.pending{opacity:0;transform:translateX(-14px)}
.rw-line.show{color:var(--tx)}
.rw-total{display:flex;justify-content:space-between;align-items:center;padding-top:calc(var(--u)*.4)}
.rw-total-v{font-size:var(--fs-l);color:#ffd36a;line-height:1}
.rw-total .coin{font-size:var(--fs-m)}
.rw-total.done .rw-total-v{animation:totalSlam .7s cubic-bezier(.2,1.5,.4,1)}
@keyframes totalSlam{0%{transform:scale(1)}30%{transform:scale(1.55);color:#fff;text-shadow:0 0 22px #ffd36a}100%{transform:scale(1)}}
i.coin.fly{position:fixed;left:0;top:0;width:calc(var(--u)*2.2);height:calc(var(--u)*2.2);min-width:14px;min-height:14px;margin:calc(var(--u)*-1.1) 0 0 calc(var(--u)*-1.1);pointer-events:none;z-index:90;opacity:0}
.won-part.hold{visibility:hidden}
.won-part.drop{visibility:visible;animation:partDrop .75s cubic-bezier(.2,1.4,.4,1) both}
@keyframes partDrop{0%{opacity:0;transform:translateY(calc(var(--u)*-4)) scale(.6) rotate(-4deg);filter:brightness(3.2)}50%{opacity:1;transform:scale(1.07);filter:brightness(1.7)}100%{opacity:1;transform:none;filter:none}}
.rw-line.fly b{animation:bump .4s var(--ease)}
.rw-side{flex:1 1 0;min-width:0;gap:calc(var(--u)*1)}
.won-part{display:flex;flex-direction:column;gap:calc(var(--u)*.7);padding-top:calc(var(--u)*1);padding-bottom:calc(var(--u)*1);box-shadow:inset 0 0 40px color-mix(in srgb,var(--ac) 14%,transparent)}
.won-part.empty{gap:4px}
.wp-top{display:flex;justify-content:space-between;gap:6px}
.wp-name{font-size:var(--fs-s);letter-spacing:.06em;font-weight:800;text-transform:uppercase;line-height:1.1}
.wp-ic{color:var(--ac);display:flex}
.cup-prog{display:flex;flex-direction:column;gap:calc(var(--u)*.8);padding-top:calc(var(--u)*1);padding-bottom:calc(var(--u)*1)}
.cp-segs{display:flex;gap:4px}
.cp-segs i{flex:1;height:calc(var(--u)*.9);min-height:6px;background:rgba(255,255,255,.12);transform:skewX(-20deg)}
.cp-segs i.on{background:linear-gradient(90deg,var(--ac),#fff)}
.cp-segs i.bad{background:var(--bad)}
.unlock{font-size:var(--fs-xs);letter-spacing:.12em;color:var(--good);font-weight:700}
.rw-acts{gap:calc(var(--u)*1.2);flex-wrap:wrap}
.rw-acts .big{flex:1 1 auto;min-width:calc(var(--u)*24)}

/* ---------- settings / pause ---------- */
.set-body{display:flex;gap:calc(var(--u)*1.6);min-height:0;align-items:flex-start}
.set-col{flex:0 1 calc(var(--u)*34);min-width:236px;display:flex;flex-direction:column;gap:calc(var(--u)*.6);align-self:stretch;max-height:100%}
.setrow{display:flex;justify-content:space-between;align-items:center;gap:calc(var(--u)*1.4);min-height:44px}
.setrow>:last-child{flex:0 0 52%}
.setrow.stack{flex-direction:column;align-items:stretch;gap:calc(var(--u)*.5);padding-bottom:calc(var(--u)*.5)}
.setrow.stack>:last-child{flex:0 0 auto}
.setrow.stack .seg{width:100%}
.setrow .sl{font-weight:800;font-size:var(--fs-s);letter-spacing:.14em}
.setrow small{font-size:max(9px,calc(var(--u)*1.2));letter-spacing:.1em}
.pause{z-index:40;display:flex}
.pause-box{display:flex;align-items:center;justify-content:center;width:100%;height:100%}
.pause-panel{width:min(88vw,calc(var(--u)*44));display:flex;flex-direction:column;gap:calc(var(--u)*1.1)}
.pause-title small{display:block;font-size:var(--fs-xs);letter-spacing:.4em;color:var(--ac);font-weight:700}
.pause-title b{font-size:var(--fs-xl);letter-spacing:.14em;font-weight:800}
`;
