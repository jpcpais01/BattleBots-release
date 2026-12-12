/**
 * Fight HUD + spectator control styles (injected once inside the fight root; removed with it).
 *
 * Quiet TV-sports look: a slim scorebug along the top edge (a thin health bar per fighter, compact name + part-damage
 * silhouette under it, a small round clock in the middle), a one-line commentary strip at the bottom left, small round spectator
 * controls at the bottom right. Nothing sits over the middle of the ring; big moments (VS, callouts, round card, result) are
 * short and modest. Same fluid unit as the menus (--u is about 3 px on an 844x390 phone). Animation is transform / opacity only.
 */
export const HUD_CSS = /* css */ `
.bb-fight{position:absolute;inset:0;pointer-events:none;overflow:hidden;-webkit-user-select:none;user-select:none;touch-action:none;-webkit-font-smoothing:antialiased;
  --u:clamp(2.7px,min(.8vh,.37vw),5px);--ut:clamp(2.7px,min(.8vh,.37vw),3.4px);--pad:max(14px,calc(var(--u)*5));--bt:max(44px,calc(var(--u)*13));--bs:max(34px,calc(var(--u)*10.6));
  --f-disp:'Barlow Condensed','Barlow',system-ui,sans-serif;--f-ui:'Barlow',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--f-num:'Oxanium','Barlow Condensed',system-ui,sans-serif;
  --brand:#ffb020;--brand-hi:#ffd36a;--brand2:#ff7b1c;--ink:#1b1204;--good:#3de68f;--warn:#ffc23a;--bad:#ff5262;--tx:#f2f6fc;--tx2:#b3bccd;--tx3:#7a8599;
  --t-xs:max(9.5px,calc(var(--u)*3));--t-s:max(10.5px,calc(var(--u)*3.4));--t-m:max(12px,calc(var(--u)*3.9));
  --hk:max(7px,calc(var(--u)*2.6));--hc:max(5px,calc(var(--u)*1.8));
  --hs:polygon(0 0,100% 0,calc(100% - var(--hk)) 100%,0 100%);--hsr:polygon(var(--hk) 0,100% 0,100% 100%,0 100%);
  --hbar:polygon(0 0,100% 0,calc(100% - var(--hc)) 100%,0 100%);--hbarr:polygon(var(--hc) 0,100% 0,100% 100%,0 100%);
  --htm:polygon(0 0,100% 0,100% calc(100% - var(--hk)),calc(100% - var(--hk)) 100%,var(--hk) 100%,0 calc(100% - var(--hk)));
  --hcut:polygon(var(--hc) 0,100% 0,100% calc(100% - var(--hc)),calc(100% - var(--hc)) 100%,0 100%,0 var(--hc));
  --sl:env(safe-area-inset-left,0px);--sr:env(safe-area-inset-right,0px);--st:env(safe-area-inset-top,0px);--sb:env(safe-area-inset-bottom,0px);
  font-family:var(--f-ui);font-weight:600;color:var(--tx)}
.bb-fight *{box-sizing:border-box}
.bb-fight .ic{width:1em;height:1em;display:block;flex:0 0 auto}
.bb-fight button{font-family:inherit;color:inherit;-webkit-tap-highlight-color:transparent}

/* ---------- scorebug: two maker-coloured fighter plates (portrait chip at the outer end, slanted inner end) around the round clock ---------- */
.bb-top,.bb-spc,.bb-combo{--u:var(--ut)}
.bb-top{position:absolute;left:calc(var(--sl) + var(--pad) - var(--u)*2);right:calc(var(--sr) + var(--pad) - var(--u)*2);top:calc(var(--st) + var(--u)*1.4);
  display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:start;gap:calc(var(--u)*1.2);transition:opacity .35s,transform .5s cubic-bezier(.2,.8,.2,1)}
.bb-top.hide{opacity:0;transform:translateY(-20px)}
.bb-panel{position:relative;display:flex;align-items:stretch;gap:calc(var(--u)*2.2);min-width:0;padding:calc(var(--u)*1.2) calc(var(--u)*4.2) calc(var(--u)*1.2) calc(var(--u)*1.5)}
.bb-panel.r{flex-direction:row-reverse;padding:calc(var(--u)*1.2) calc(var(--u)*1.5) calc(var(--u)*1.2) calc(var(--u)*4.2)}
.bb-bg{position:absolute;inset:0;z-index:0;clip-path:var(--hs);box-shadow:inset 0 1px 0 rgba(255,255,255,.12);
  background:linear-gradient(90deg,color-mix(in srgb,var(--ac) 46%,#04060a) 0,color-mix(in srgb,var(--ac) 16%,#080b11) 38%,rgba(10,13,20,.78) 72%,rgba(14,18,27,.62))}
.bb-panel.r .bb-bg{clip-path:var(--hsr);background:linear-gradient(270deg,color-mix(in srgb,var(--ac) 46%,#04060a) 0,color-mix(in srgb,var(--ac) 16%,#080b11) 38%,rgba(10,13,20,.78) 72%,rgba(14,18,27,.62))}
.bb-bg::before{content:"";position:absolute;left:0;right:0;top:0;height:max(2px,calc(var(--u)*.7));background:linear-gradient(90deg,var(--ac),color-mix(in srgb,var(--ac) 30%,transparent) 70%,transparent)}
.bb-panel.r .bb-bg::before{background:linear-gradient(270deg,var(--ac),color-mix(in srgb,var(--ac) 30%,transparent) 70%,transparent)}
.bb-bg::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(118deg,rgba(255,255,255,.035) 0 1px,transparent 1px calc(var(--u)*2.2))}
.bb-panel>*:not(.bb-bg){position:relative;z-index:1}
.bb-panel.hitA,.bb-panel.hitB{animation:bb-shkA .22s ease-out}
.bb-panel.hitB{animation-name:bb-shkB}
.bb-chip{flex:0 0 auto;align-self:center;position:relative;width:calc(var(--u)*10.4);height:calc(var(--u)*10.4);min-width:32px;min-height:32px;overflow:hidden;background:color-mix(in srgb,var(--ac) 70%,#000);clip-path:var(--hcut);box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
.bb-chip img{display:block;width:100%;height:100%;object-fit:cover}
.bb-chip::after{content:"";position:absolute;inset:0;box-shadow:inset 0 0 0 max(1.5px,calc(var(--u)*.55)) var(--ac),inset 0 -12px 10px -8px rgba(0,0,0,.6)}
.bb-chip b{display:flex;align-items:center;justify-content:center;width:100%;height:100%;font:900 italic max(14px,calc(var(--u)*5))/1 var(--f-disp);color:#10131a}
.bb-main{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:calc(var(--u)*1.05)}
.bb-who{display:flex;align-items:baseline;justify-content:flex-start;gap:calc(var(--u)*2);white-space:nowrap;min-width:0}
.bb-panel.r .bb-who{flex-direction:row-reverse}
.bb-name{display:block;flex:0 1 auto;white-space:nowrap;font:800 italic max(14px,calc(var(--u)*4.8))/1 var(--f-disp);text-transform:uppercase;letter-spacing:.05em;overflow:hidden;text-overflow:ellipsis;min-width:0;text-shadow:0 1px 2px rgba(0,0,0,.85)}
.bb-mk{flex:0 1 auto;min-width:0;font:700 max(8.5px,calc(var(--u)*2.5))/1 var(--f-ui);font-style:normal;letter-spacing:.16em;text-transform:uppercase;color:color-mix(in srgb,var(--ac) 70%,#fff);overflow:hidden;text-overflow:ellipsis;opacity:.95}
.bb-pct{flex:0 0 auto;margin-left:auto;font:700 var(--t-s)/1 var(--f-num);font-variant-numeric:tabular-nums;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.8)}
.bb-panel.r .bb-pct{margin-left:0;margin-right:auto}
.bb-pct i{font-style:normal;opacity:.6;margin-left:.1em;font-size:.8em}
.bb-bar{--hpc:#22d67c;--hpc2:#5bf0a4;--hpc3:#0e8a4c;position:relative;height:max(10px,calc(var(--u)*3.3));background:#04060a;overflow:hidden;clip-path:var(--hbar);box-shadow:inset 0 0 0 1px rgba(255,255,255,.18)}
.bb-panel.r .bb-bar{clip-path:var(--hbarr)}
.bb-bar::before{content:"";position:absolute;inset:0;background:var(--hpc2);mix-blend-mode:screen;opacity:0;z-index:3;pointer-events:none}
.bb-bar::after{content:"";position:absolute;inset:0;z-index:2;pointer-events:none;
  background:linear-gradient(180deg,rgba(255,255,255,.18),rgba(255,255,255,0) 46%,rgba(0,0,0,.22)),repeating-linear-gradient(90deg,transparent 0 calc(10% - 1px),rgba(0,0,0,.55) calc(10% - 1px) 10%)}
.bb-bar.hitA::before{animation:bb-flashA .24s ease-out}
.bb-bar.hitB::before{animation:bb-flashB .24s ease-out}
.bb-bar.mid{--hpc:#ffb21c;--hpc2:#ffd04a;--hpc3:#a86a00}.bb-bar.low{--hpc:#ff1730;--hpc2:#ff4458;--hpc3:#b3061c;background:#0a0204}
.bb-fill,.bb-trail{position:absolute;inset:0;transform-origin:right center;will-change:transform}
.bb-panel.r .bb-fill,.bb-panel.r .bb-trail{transform-origin:left center}
.bb-fill{background:linear-gradient(180deg,var(--hpc2),var(--hpc) 48%,var(--hpc3));z-index:1}
.bb-bar.low .bb-fill{animation:bb-lowhp .8s ease-in-out infinite}
/* the low bar keeps its saturated red: the hit flash is a faint tint of the fill colour (never a white wash) */
.bb-bar.low::before{opacity:0}
.bb-bar.low.hitA::before,.bb-bar.low.hitB::before{animation-name:bb-flashLow}
/* the damage trail: a dark-red chunk behind the fill (clearly "lost" health, never brighter than the fill) that holds for a beat and drains inside half a second */
.bb-trail{z-index:0;background:linear-gradient(180deg,rgba(132,26,34,.94),rgba(104,18,26,.94) 50%,rgba(74,10,18,.94));opacity:1}
.bb-sub{display:flex;align-items:center;justify-content:flex-start;gap:calc(var(--u)*1.6);height:calc(var(--u)*3.2)}
.bb-panel.r .bb-sub{flex-direction:row-reverse}
.bb-spl{position:relative;z-index:2;flex:0 0 auto;display:flex;align-items:center;gap:calc(var(--u)*.9);font:800 max(8.5px,calc(var(--u)*2.45))/1 var(--f-ui);font-style:normal;letter-spacing:.14em;text-transform:uppercase;color:#7cc8ff;transition:color .2s}
.bb-panel.r .bb-spl{flex-direction:row-reverse}
.bb-spl .ic{font-size:max(11px,calc(var(--u)*3.4));filter:drop-shadow(0 1px 1px rgba(0,0,0,.7))}
.bb-spl i{font-style:normal}
.bb-en{position:relative;flex:1 1 0;min-width:0;height:max(5px,calc(var(--u)*1.5));background:rgba(0,0,0,.62);overflow:hidden;clip-path:polygon(var(--u) 0,100% 0,calc(100% - var(--u)) 100%,0 100%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}
.bb-enf{height:100%;background:linear-gradient(90deg,#2f8fe0,#7cd0ff);transform-origin:left center;will-change:transform}
.bb-panel.r .bb-enf{transform-origin:right center;background:linear-gradient(270deg,#2f8fe0,#7cd0ff)}
.bb-panel.lowen .bb-enf{background:#ff6a5a;animation:bb-blink .6s steps(2) infinite}
/* special ready: the label and bar go gold, the icon pulses, and a flash sweeps along the bar when it becomes ready */
.bb-sub.rdy .bb-spl{color:var(--brand-hi)}
.bb-sub.rdy .bb-spl .ic{filter:drop-shadow(0 0 4px rgba(255,176,32,.85));animation:bb-spk 1.2s ease-in-out infinite}
.bb-sub.rdy .bb-enf{background:linear-gradient(90deg,#ff9c1c,#ffe08a)}
.bb-panel.r .bb-sub.rdy .bb-enf{background:linear-gradient(270deg,#ff9c1c,#ffe08a)}
.bb-sub.rdy .bb-en{box-shadow:inset 0 0 0 1px rgba(255,200,90,.7),0 0 calc(var(--u)*2) rgba(255,176,32,.55)}
.bb-sub.flash::after{content:"";position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none}
.bb-sub.flash .bb-spl{animation:bb-rdy .9s ease-out}
.bb-sub.flash .bb-spl .ic{animation:bb-rdyic .5s ease-out}
.bb-sub.flash .bb-en{animation:bb-rdybar .9s ease-out}
/* part-damage figure: a small line-art doll on a dark backing plate, hung off the outer end of the plate; each part is filled green -> red by damage */
.bb-fig{position:absolute!important;z-index:2;top:calc(100% - var(--u)*3.6);left:calc(var(--u)*1.5);width:calc(var(--u)*8.8);padding:calc(var(--u)*1) calc(var(--u)*1.2) calc(var(--u)*1.3);pointer-events:none;
  background:linear-gradient(180deg,rgba(4,6,10,.88),rgba(4,6,10,.8));clip-path:polygon(0 0,100% 0,100% calc(100% - var(--hc)),calc(100% - var(--hc)) 100%,0 100%);box-shadow:inset 0 -2px 0 var(--ac),inset 0 0 0 1px rgba(255,255,255,.07)}
.bb-panel.r .bb-fig{left:auto;right:calc(var(--u)*1.5);clip-path:polygon(0 0,100% 0,100% 100%,var(--hc) 100%,0 calc(100% - var(--hc)))}
.bb-sil{display:block;width:100%;height:auto;aspect-ratio:44/70}
.bb-sil g[data-k]{fill:#22d67c;fill-opacity:.82;stroke:color-mix(in srgb,var(--pc,#fff) 55%,#fff);stroke-opacity:.8;stroke-width:1px;vector-effect:non-scaling-stroke}
.bb-sil g[data-k] rect{vector-effect:non-scaling-stroke}
.bb-sil g[data-k].flash{animation:bb-blink .5s steps(2) infinite}
.bb-sil g[data-k].gone{fill:rgba(20,24,32,.5)!important;fill-opacity:1;stroke:#ff5262;stroke-opacity:1;stroke-dasharray:2 1.6;animation:none}
.bb-sil .bb-dt{fill:none;stroke:rgba(0,0,0,.5);stroke-width:.9;stroke-linecap:round}
.bb-sil .bb-x{stroke:#ff5262;stroke-width:2.2;stroke-linecap:round;fill:none}
.bb-sil g[data-x]{display:none}
.bb-timer{position:relative;isolation:isolate;min-width:calc(var(--u)*19);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u)*.8);padding:calc(var(--u)*1.8) calc(var(--u)*4.4) calc(var(--u)*2.4);
  background:linear-gradient(180deg,rgba(24,30,43,.94),rgba(6,8,13,.9));clip-path:var(--htm);box-shadow:inset 0 2px 0 var(--brand),inset 0 0 0 1px rgba(255,255,255,.08)}
.bb-timer i.rd{font:700 max(8.5px,calc(var(--u)*2.6))/1 var(--f-ui);font-style:normal;letter-spacing:.22em;text-indent:.22em;color:var(--brand);text-transform:uppercase;white-space:nowrap}
.bb-timer b{display:block;font:700 max(19px,calc(var(--u)*6.6))/1 var(--f-num);font-variant-numeric:tabular-nums;letter-spacing:.01em;text-shadow:0 2px 0 rgba(0,0,0,.5)}
.bb-rp{display:flex;gap:calc(var(--u)*1)}
.bb-rp i{width:calc(var(--u)*3.4);height:calc(var(--u)*.9);min-width:9px;min-height:3px;background:rgba(255,255,255,.18);transform:skewX(-24deg)}
.bb-rp i.done{background:rgba(255,255,255,.6)}
.bb-rp i.cur{background:var(--brand);box-shadow:0 0 5px rgba(255,176,32,.7)}
.bb-timer.low b{color:var(--bad);animation:bb-blink 1s steps(2) infinite}

/* ---------- callouts, damage numbers, combo, countdown ---------- */
.bb-call{position:absolute;left:0;right:0;top:23%;display:flex;justify-content:center;opacity:0;--kc:#fff}
.bb-call span{display:inline-block;padding:calc(var(--u)*1.4) calc(var(--u)*4.2) calc(var(--u)*1.6);font:800 italic calc(var(--u)*6.4)/1 var(--f-disp);text-transform:uppercase;letter-spacing:.06em;color:var(--kc);white-space:nowrap;
  background:linear-gradient(90deg,rgba(8,10,16,.0),rgba(8,10,16,.72) 20%,rgba(8,10,16,.72) 80%,rgba(8,10,16,0));text-shadow:0 1px 0 rgba(0,0,0,.6);position:relative}
.bb-call span::before,.bb-call span::after{content:"";position:absolute;left:6%;right:6%;height:max(2px,calc(var(--u)*.6));background:linear-gradient(90deg,transparent,var(--kc) 22%,var(--kc) 78%,transparent);opacity:.9}
.bb-call span::before{top:0}.bb-call span::after{bottom:0}
.bb-call.ko span::before,.bb-call.ko span::after{display:none}
.bb-call.crit{--kc:#ffd23a;top:21%}
.bb-call.detach{--kc:#ff8a5c;top:21%}
.bb-call.detach span{font-size:calc(var(--u)*7.6)}
.bb-call.warn{--kc:var(--bad);top:26%}
.bb-call.info{--kc:#fff;top:28%}
.bb-call.info span{font-size:calc(var(--u)*4.4);letter-spacing:.16em}
.bb-call.block{--kc:#8fe4ff;top:28%}
.bb-call.block span{font-size:calc(var(--u)*5.4)}
.bb-call.ko{--kc:#fff;top:21%}
.bb-call.ko span{font-size:calc(var(--u)*15);background:none;letter-spacing:.04em;text-shadow:0 2px 0 rgba(0,0,0,.6),0 0 calc(var(--u)*5) rgba(0,0,0,.7);padding:0}
.bb-call.pop{animation:bb-callpop 1.1s cubic-bezier(.2,.9,.2,1) forwards}
.bb-call.warn.pop{animation:bb-callwarn 1.2s ease-out forwards}
.bb-num{position:absolute;opacity:0;font:800 italic calc(var(--u)*3.4)/1 var(--f-disp);color:#fff;letter-spacing:.02em;-webkit-text-stroke:calc(var(--u)*.5) rgba(0,0,0,.75);paint-order:stroke fill;text-shadow:0 2px 0 rgba(0,0,0,.5);transform:translate(-50%,-50%)}
.bb-num.me{color:#ff9a9a}
.bb-num.crit{color:#ffd23a;font-size:calc(var(--u)*4.4)}
.bb-num.pop{animation:bb-num .6s cubic-bezier(.15,.8,.3,1) forwards}
.bb-combo{position:absolute;z-index:3;top:calc(var(--st) + var(--u)*31);opacity:0;display:flex;align-items:baseline;gap:calc(var(--u)*1.6);line-height:1;padding:calc(var(--u)*1.1) calc(var(--u)*4.4) calc(var(--u)*1.3) calc(var(--u)*2.4);
  background:linear-gradient(90deg,rgba(6,8,13,.9),rgba(6,8,13,.78) 70%,rgba(6,8,13,.5));clip-path:var(--hs);box-shadow:inset 3px 0 0 #ffd23a}
.bb-combo.l{left:calc(var(--sl) + var(--pad) - var(--u)*2)}
.bb-combo.r{right:calc(var(--sr) + var(--pad) - var(--u)*2);flex-direction:row-reverse;padding:calc(var(--u)*1.1) calc(var(--u)*2.4) calc(var(--u)*1.3) calc(var(--u)*4.4);clip-path:var(--hsr);box-shadow:inset -3px 0 0 #ffd23a;background:linear-gradient(270deg,rgba(6,8,13,.9),rgba(6,8,13,.78) 70%,rgba(6,8,13,.5))}
.bb-combo b{display:block;font:800 italic calc(var(--u)*8)/.85 var(--f-disp);color:#ffd23a;text-shadow:0 1px 0 rgba(0,0,0,.6);padding-right:.06em;font-variant-numeric:tabular-nums}
.bb-combo span{font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.2em;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.8);white-space:nowrap}
.bb-combo.pop{animation:bb-combo .28s cubic-bezier(.2,1.2,.4,1) forwards}
.bb-count{position:absolute;left:0;right:0;top:26%;text-align:center;font:800 italic calc(var(--u)*18)/.85 var(--f-disp);text-transform:uppercase;opacity:0;color:#fff;letter-spacing:.02em;
  text-shadow:0 1px 0 rgba(0,0,0,.6),0 0 calc(var(--u)*5) rgba(0,0,0,.6)}
.bb-count.go{color:#ffd23a;font-size:calc(var(--u)*20);letter-spacing:.05em}
.bb-count.rnd{font-size:calc(var(--u)*10);letter-spacing:.3em;text-indent:.3em;font-weight:700;top:30%}
.bb-count.pop{animation:bb-count .8s cubic-bezier(.2,1,.3,1) forwards}

/* ---------- special attack banner ---------- */
.bb-spc{position:absolute;z-index:4;top:calc(var(--st) + var(--u)*19.5);display:flex;align-items:center;gap:calc(var(--u)*2.6);opacity:0;padding:calc(var(--u)*1.4) calc(var(--u)*7) calc(var(--u)*1.4) calc(var(--u)*1.4);max-width:36%}
.bb-spc.l{left:calc(var(--sl) + var(--pad) + var(--u)*12);background:linear-gradient(90deg,rgba(8,10,16,.8) 60%,rgba(8,10,16,0));box-shadow:inset 3px 0 0 var(--ac)}
.bb-spc.r{right:calc(var(--sr) + var(--pad) + var(--u)*12);flex-direction:row-reverse;text-align:right;padding:calc(var(--u)*1.4) calc(var(--u)*1.4) calc(var(--u)*1.4) calc(var(--u)*7);background:linear-gradient(270deg,rgba(8,10,16,.8) 60%,rgba(8,10,16,0));box-shadow:inset -3px 0 0 var(--ac)}
.bb-spc .ic-b{flex:0 0 auto;display:flex;align-items:center;justify-content:center;width:calc(var(--u)*10);height:calc(var(--u)*10);min-width:30px;min-height:30px;clip-path:var(--hcut);background:linear-gradient(180deg,color-mix(in srgb,var(--ac) 85%,#fff),var(--ac));color:#10131a;font-size:calc(var(--u)*6)}
.bb-spc .tx{display:flex;flex-direction:column;gap:calc(var(--u)*1.1);min-width:0}
.bb-spc small{font:700 max(8.5px,calc(var(--u)*2.6))/1 var(--f-ui);letter-spacing:.14em;text-transform:uppercase;color:var(--tx2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bb-spc small em{font-style:normal;opacity:.5;margin:0 .3em}
.bb-spc b{font:800 italic calc(var(--u)*6.6)/1 var(--f-disp);text-transform:uppercase;letter-spacing:.05em;white-space:nowrap;color:#fff;text-shadow:0 1px 0 rgba(0,0,0,.6);overflow:hidden;text-overflow:ellipsis;padding-right:.06em}
.bb-spc.pop{animation:bb-spcL 1.9s cubic-bezier(.2,.9,.2,1) forwards}
.bb-spc.r.pop{animation-name:bb-spcR}

/* ---------- VS card (arena intro) ---------- */
.bb-vs{position:absolute;inset:0;display:none;align-items:center;justify-content:center;gap:calc(var(--u)*2.4);padding:0 calc(var(--u)*6);flex-wrap:wrap;align-content:center}
.bb-vs.in{display:flex}
.bb-vs.out{display:flex;animation:bb-fade .4s ease-in forwards}
.bb-vs.gone{display:none!important;animation:none!important}
.bb-vs-lab{flex:0 0 auto;margin:0 auto;padding:calc(var(--u)*1.2) calc(var(--u)*4);clip-path:var(--hs);background:rgba(8,10,16,.72);text-align:center;font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.22em;text-indent:.22em;text-transform:uppercase;color:var(--tx2);animation:bb-rise .4s .1s both}
.bb-vs-row{display:flex;align-items:center;justify-content:center;gap:calc(var(--u)*3);flex:0 0 100%}
.bb-card{position:relative;flex:0 1 calc(var(--u)*72);min-width:0;padding:calc(var(--u)*2.4) calc(var(--u)*4);background:linear-gradient(165deg,color-mix(in srgb,var(--ac) 30%,#0b0e16),rgba(6,8,13,.9) 70%);clip-path:var(--hcut);box-shadow:inset 0 -3px 0 var(--ac),inset 0 1px 0 rgba(255,255,255,.12);animation:bb-cardL .45s cubic-bezier(.2,.9,.2,1) both}
.bb-card.r{text-align:right;animation-name:bb-cardR}
.bb-card b{display:block;font:800 italic calc(var(--u)*8.4)/.95 var(--f-disp);text-transform:uppercase;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-right:.06em}
.bb-card i{display:block;margin-top:calc(var(--u)*1.4);font:700 var(--t-xs)/1 var(--f-ui);font-style:normal;letter-spacing:.09em;text-transform:uppercase;color:var(--tx2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bb-card i em{font-style:normal;margin:0 .45em;opacity:.6}
.bb-card i{color:color-mix(in srgb,var(--ac) 55%,#fff)}
.bb-vstxt{flex:0 0 auto;font:900 italic calc(var(--u)*16)/.8 var(--f-disp);color:var(--brand-hi);padding-right:.08em;text-shadow:0 3px 0 rgba(120,50,0,.7),0 0 calc(var(--u)*5) rgba(255,150,20,.5);animation:bb-vs .5s cubic-bezier(.2,1,.4,1) .25s both}

/* ---------- result banner / caption ---------- */
/* the KO card: a full-width lower-third band (winner's upper body stays clear): [VICTORY|DEFEAT tag over KNOCKOUT] | [winner name, maker chip, how it ended]. Everything else (coach, 1x / skip, count, combo, ticker) hides while it shows. */
.bb-result{--wc:#ffc43c;position:absolute;left:0;right:0;bottom:calc(var(--sb) + var(--u)*2.6);text-align:left;opacity:0;pointer-events:none;color:var(--wc);display:flex;align-items:center;justify-content:center;gap:calc(var(--u)*5);
  padding:calc(var(--u)*2.6) calc(var(--sr) + var(--pad)) calc(var(--u)*2.8) calc(var(--sl) + var(--pad));z-index:8}
.bb-result::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,rgba(5,7,12,0),rgba(5,7,12,.9) 9%,rgba(5,7,12,.92) 91%,rgba(5,7,12,0));border-top:1px solid color-mix(in srgb,var(--wc) 55%,transparent);border-bottom:max(2px,calc(var(--u)*.7)) solid var(--wc);box-shadow:0 0 calc(var(--u)*6) color-mix(in srgb,var(--wc) 34%,transparent)}
.bb-result::after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(100deg,transparent 30%,color-mix(in srgb,var(--wc) 28%,transparent) 50%,transparent 70%);transform:translateX(-100%)}
.bb-result.in::after{animation:bb-sweep 1.1s .35s ease-out both}
.bb-result .rs-l{display:flex;flex-direction:column;align-items:flex-start;gap:calc(var(--u)*1.1);flex:0 0 auto}
.bb-result .rs-tag span{display:block;padding:calc(var(--u)*.9) calc(var(--u)*3.2);clip-path:var(--hs);background:var(--wc);color:#10131a;font:900 italic max(10px,calc(var(--u)*3.2))/1 var(--f-disp);letter-spacing:.24em;text-indent:.24em;text-transform:uppercase}
.bb-result .rs-big{display:block;font:900 italic calc(var(--u)*14)/.88 var(--f-disp);letter-spacing:.05em;text-transform:uppercase;padding-right:.05em;white-space:nowrap;text-shadow:0 calc(var(--u)*.7) 0 rgba(0,0,0,.65),0 0 calc(var(--u)*6) color-mix(in srgb,var(--wc) 55%,transparent)}
.bb-result .rs-big span{display:inline-block;color:color-mix(in srgb,var(--wc) 40%,#fff);-webkit-text-stroke:calc(var(--u)*.4) rgba(0,0,0,.55);paint-order:stroke fill}
.bb-result .rs-sep{flex:0 0 auto;align-self:stretch;width:max(2px,calc(var(--u)*.6));background:linear-gradient(180deg,transparent,var(--wc) 20%,var(--wc) 80%,transparent);opacity:.85;transform:skewX(-14deg)}
.bb-result .rs-r{display:flex;flex-direction:column;align-items:flex-start;gap:calc(var(--u)*1.3);min-width:0;flex:0 1 auto}
.bb-result .rs-win{display:flex;align-items:baseline;gap:calc(var(--u)*2.4);min-width:0;max-width:100%}
.bb-result .rs-nm{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:900 italic calc(var(--u)*8.6)/1 var(--f-disp);letter-spacing:.03em;text-transform:uppercase;color:#fff;padding-right:.06em;text-shadow:0 calc(var(--u)*.5) 0 rgba(0,0,0,.6)}
.bb-result .rs-wins{flex:0 0 auto;font:800 italic calc(var(--u)*4.6)/1 var(--f-disp);letter-spacing:.14em;text-transform:uppercase;color:var(--wc)}
.bb-result .rs-mk{display:inline-flex;align-items:center;gap:calc(var(--u)*1.6);font:800 max(9px,calc(var(--u)*2.8))/1 var(--f-ui);letter-spacing:.2em;text-transform:uppercase;color:color-mix(in srgb,var(--wc) 70%,#fff)}
.bb-result .rs-mk::before{content:"";width:calc(var(--u)*2.4);height:calc(var(--u)*2.4);background:var(--wc);clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%)}
.bb-result .rs-how{font:800 italic calc(var(--u)*4.4)/1 var(--f-disp);letter-spacing:.07em;text-transform:uppercase;color:var(--tx2);white-space:nowrap}
.bb-result.lose .rs-tag span{background:#ff6470}
.bb-result.in{animation:bb-res .6s cubic-bezier(.2,1,.3,1) forwards}
.bb-result.out{animation:bb-fade .45s ease-in forwards}
/* while the card is up the fight chrome stays out of the way */
/* damage numbers are crit / big-hit accents only, and never survive into the victory or stretcher shots */
.bb-fight.nonum .bb-num{opacity:0!important;visibility:hidden!important;animation:none!important}
.bb-fight.resulting :is(.bb-coach,.bb-spec,.bb-ref,.bb-combo,.bb-count,.bb-call,.bb-ticker,.bb-caption,.bb-ff,.bb-num,.bb-spc){opacity:0!important;visibility:hidden!important;pointer-events:none!important;animation:none!important}
.bb-caption{position:absolute;left:50%;bottom:calc(var(--sb) + var(--u)*16);transform:translateX(-50%);padding:calc(var(--u)*1.6) calc(var(--u)*4);font:800 italic calc(var(--u)*4.4)/1 var(--f-disp);letter-spacing:.05em;text-transform:uppercase;white-space:nowrap;opacity:0;
  background:rgba(8,10,16,.72);clip-path:var(--hs);color:var(--tx)}
.bb-caption.in{animation:bb-cap 4.2s ease forwards}

/* ---------- spectator controls: 44 px hit boxes, smaller discs ---------- */
.bb-spec{position:absolute;right:calc(var(--sr) + var(--pad) - (var(--bt) - var(--bs))/2);bottom:calc(var(--sb) + var(--u)*.6);display:flex;gap:calc(var(--u)*.6);pointer-events:none;z-index:6}
.bb-sb{position:relative;pointer-events:auto;touch-action:manipulation;cursor:pointer;display:flex;align-items:center;justify-content:center;width:var(--bt);height:var(--bt);min-width:var(--bt);padding:0;border:0;background:none;color:var(--tx2);
  font:800 max(11px,calc(var(--u)*3.5))/1 var(--f-disp);font-style:italic;letter-spacing:.05em;text-transform:uppercase}
.bb-sb::before{content:"";position:absolute;left:calc((var(--bt) - var(--bs))/2);top:calc((var(--bt) - var(--bs))/2);width:var(--bs);height:var(--bs);clip-path:var(--hcut);background:linear-gradient(180deg,rgba(40,48,66,.82),rgba(8,10,16,.8));box-shadow:inset 0 1px 0 rgba(255,255,255,.2);transition:transform .12s,background-color .15s}
.bb-sb>*{position:relative}
.bb-sb .ic{font-size:max(14px,calc(var(--u)*4.2))}
.bb-sb:active::before{transform:scale(.9);background:rgba(44,53,72,.9)}
.bb-sb:active{color:#fff}
.bb-sb.skip span{display:none}
.bb-sb.speed .sp-t{text-transform:none}
.bb-sb.speed .ic{display:none}
.bb-spec.fast .bb-sb.speed{color:var(--ink)}
.bb-spec.fast .bb-sb.speed::before{background:var(--brand);box-shadow:none}
.bb-sb.pause{padding:0}
.bb-ff{position:absolute;left:0;right:0;bottom:calc(var(--sb) + var(--u)*14);display:flex;justify-content:center;opacity:0;transition:opacity .2s}
.bb-ff span{display:inline-flex;align-items:center;gap:calc(var(--u)*1.8);padding:calc(var(--u)*1.4) calc(var(--u)*4.4);clip-path:var(--hs);background:rgba(8,10,16,.72);font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.2em;text-indent:.2em;text-transform:uppercase;color:var(--brand)}
.bb-ff .ic{font-size:calc(var(--u)*4)}
.bb-fight.skipping .bb-ff{opacity:1;animation:bb-blink 1.2s ease-in-out infinite}
.bb-fight.skipping .bb-coach{display:none}

/* ---------- corner coach ---------- */
.bb-coach{position:absolute;left:calc(var(--sl) + var(--pad) - (var(--bt) - var(--bs))/2);bottom:calc(var(--sb) + var(--u)*.6);pointer-events:none;z-index:7;display:flex;flex-direction:column;align-items:flex-start;gap:calc(var(--u)*1.8);transition:opacity .25s}
.bb-coach.off{display:none}
.bb-fight.replaying .bb-coach{opacity:0;visibility:hidden}
.bb-cp{position:relative;pointer-events:auto;touch-action:manipulation;cursor:pointer;display:flex;align-items:center;gap:calc(var(--u)*1.2);height:var(--bt);padding:0 calc(var(--u)*4.2) 0 0;border:0;background:none;text-align:left}
.bb-cp::before{content:"";position:absolute;left:calc((var(--bt) - var(--bs))/2);right:0;top:calc((var(--bt) - var(--bs))/2);bottom:calc((var(--bt) - var(--bs))/2);clip-path:var(--hsr);background:linear-gradient(90deg,rgba(40,48,66,.82),rgba(8,10,16,.78));box-shadow:inset 0 1px 0 rgba(255,255,255,.2);transition:background-color .2s,box-shadow .2s}
.bb-cp.act::before{background:linear-gradient(90deg,rgba(90,60,8,.85),rgba(30,20,4,.8));box-shadow:inset 0 1px 0 rgba(255,211,106,.7),inset 2px 0 0 var(--brand)}
.bb-cp:active::before{background:rgba(44,53,72,.9)}
.bb-cp>*{position:relative}
.bb-ring{width:var(--bt);height:var(--bt);flex:0 0 auto;display:block}
.bb-ring>svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.bb-ring circle{fill:none;stroke-width:2.4;stroke-linecap:round}
.bb-ring .trk{stroke:rgba(255,255,255,0)}
.bb-ring .arc{stroke:var(--brand);transition:stroke .2s}
.bb-cp.cd .arc{stroke:#8795ab}
.bb-cp.act .trk{stroke:rgba(255,176,32,.18)}
.bb-cic{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:max(16px,calc(var(--u)*5));color:var(--tx)}
.bb-cp.act .bb-cic{color:var(--brand)}
.bb-cv{display:flex;flex-direction:column;gap:calc(var(--u)*.9);min-width:calc(var(--u)*17);padding-left:calc(var(--u)*.4)}
.bb-cv small{font:700 max(8.5px,calc(var(--u)*2.6))/1 var(--f-ui);letter-spacing:.2em;color:var(--tx3);text-transform:uppercase}
.bb-cv b{font:800 italic max(12px,calc(var(--u)*3.9))/1 var(--f-disp);text-transform:uppercase;letter-spacing:.05em;white-space:nowrap;color:var(--tx)}
.bb-cv b em{font-style:normal;text-transform:none;opacity:.85;margin-left:.4em;font-family:var(--f-num);font-weight:700;font-size:.92em;letter-spacing:0}
.bb-cp.act .bb-cv b{color:var(--brand)}
.bb-cp.cd .bb-cv b{color:var(--tx2)}
.bb-cl{display:none;flex-direction:column;gap:calc(var(--u)*1.8);width:calc(var(--bt)*4 + var(--u)*5.6);padding:0 0 0 calc((var(--bt) - var(--bs))/2)}
.bb-coach.open .bb-cl{display:flex}
.bb-cr{display:flex;gap:calc(var(--u)*1.9)}
.bb-cb{position:relative;pointer-events:auto;touch-action:manipulation;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u)*1);width:var(--bt);height:var(--bt);flex:0 0 auto;padding:0;border:0;border-radius:0;clip-path:var(--hcut);color:var(--tx2);
  background:linear-gradient(180deg,rgba(40,48,66,.86),rgba(8,10,16,.82));box-shadow:inset 0 1px 0 rgba(255,255,255,.2);animation:bb-cb .26s cubic-bezier(.34,1.5,.64,1) both;animation-delay:calc(var(--i)*26ms);transition:opacity .2s,background-color .15s,box-shadow .15s}
.bb-cr.r0 .bb-cb{flex:1 1 0;width:auto}
.bb-cb .bb-bi{display:flex;font-size:max(16px,calc(var(--u)*5.2))}
.bb-cb .bb-bl{font:700 max(8.5px,calc(var(--u)*2.7))/1 var(--f-ui);letter-spacing:.1em;text-transform:uppercase}
.bb-cb.atk .bb-bi{color:#ff8a5c}.bb-cb.def .bb-bi{color:#6fc8ff}.bb-cb.spc .bb-bi{color:var(--brand)}.bb-cb.tgt .bb-bi{color:#fff}
.bb-cb:active{transform:scale(.93);background:rgba(44,53,72,.92)}
.bb-cb.cur{color:#fff;background:linear-gradient(180deg,rgba(120,80,10,.9),rgba(40,26,4,.88));box-shadow:inset 0 1px 0 rgba(255,211,106,.8),inset 0 -2px 0 var(--brand)}
.bb-coach.rest .bb-cb{opacity:.42}
.bb-cb.nope{animation:bb-nope .3s}
.bb-say{position:absolute;left:calc((var(--bt) - var(--bs))/2);bottom:calc(var(--bt) + var(--u)*3.4);opacity:0;display:flex;flex-direction:column;gap:calc(var(--u)*.9);padding:calc(var(--u)*2) calc(var(--u)*3.6) calc(var(--u)*2.2);background:#f3f6fb;color:#10131a;border-radius:calc(var(--u)*3.6) calc(var(--u)*3.6) calc(var(--u)*3.6) calc(var(--u)*.8);box-shadow:0 2px 10px rgba(0,0,0,.45);transform-origin:0 100%;white-space:nowrap}
.bb-say::after{content:"";position:absolute;left:calc(var(--u)*2.6);bottom:calc(var(--u)*-1.9);width:calc(var(--u)*3.4);height:calc(var(--u)*2.2);background:#f3f6fb;clip-path:polygon(0 0,100% 0,0 100%)}
.bb-say small{font:800 max(8.5px,calc(var(--u)*2.6))/1 var(--f-ui);letter-spacing:.22em;color:#c26a00}
.bb-say b{font:800 italic max(15px,calc(var(--u)*5))/1 var(--f-disp);text-transform:uppercase;letter-spacing:.04em}
.bb-say.in{animation:bb-say 2.3s cubic-bezier(.2,.9,.2,1) forwards}

/* ---------- referee count, round card ---------- */
/* the count lives in one fixed slot just under the clock: label chip, then a solid outlined numeral, then ten ticks. Never over the bars. */
.bb-ref{position:absolute;left:0;right:0;top:calc(var(--st) + var(--u)*19.5);text-align:center;opacity:0;line-height:.9;display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*.9)}
.bb-ref small{order:0;font:800 max(10px,calc(var(--u)*3.2))/1 var(--f-ui);letter-spacing:.24em;text-indent:.24em;text-transform:uppercase;color:#fff;padding:calc(var(--u)*1) calc(var(--u)*3.4);background:rgba(5,7,12,.86);clip-path:var(--hs);box-shadow:inset 0 -2px 0 var(--bad)}
.bb-ref b{order:1;display:block;font:900 italic calc(var(--u)*15)/.9 var(--f-disp);color:#fff;padding:0 .08em 0 0;-webkit-text-stroke:calc(var(--u)*1.1) #05070b;paint-order:stroke fill;text-shadow:0 calc(var(--u)*.7) 0 rgba(0,0,0,.6)}
.bb-ref .tk{order:2;display:flex;gap:calc(var(--u)*.9)}
.bb-ref .tk i{width:calc(var(--u)*3.2);height:calc(var(--u)*1.3);min-width:6px;border-radius:1px;background:rgba(255,255,255,.28);box-shadow:0 0 0 1px rgba(0,0,0,.45)}
.bb-ref .tk i.on{background:#fff}
.bb-ref.final b{color:#ff4a5c}
.bb-ref.final .tk i.on{background:var(--bad)}
.bb-ref.pop{animation:bb-ref .7s ease-out forwards}
.bb-rc{position:absolute;left:50%;top:51%;width:min(calc(var(--u)*90),88vw);transform:translate(-50%,-50%);padding:calc(var(--u)*3) calc(var(--u)*4.4) calc(var(--u)*2.6);background:linear-gradient(180deg,rgba(26,32,46,.95),rgba(7,9,14,.93));clip-path:polygon(calc(var(--hc)*1.6) 0,100% 0,100% calc(100% - var(--hc)*1.6),calc(100% - var(--hc)*1.6) 100%,0 100%,0 calc(var(--hc)*1.6));box-shadow:inset 0 0 0 1px rgba(255,255,255,.09),inset 0 2px 0 var(--brand);opacity:0;pointer-events:none}
.bb-rc.in{animation:bb-rcin .4s cubic-bezier(.2,.9,.2,1) forwards}
.bb-rc.out{animation:bb-rcout .3s ease-in forwards}
.bb-rc h4{margin:0 0 calc(var(--u)*2.2);display:flex;flex-direction:column;align-items:center;gap:calc(var(--u)*1.2);font:800 italic calc(var(--u)*6.2)/1 var(--f-disp);letter-spacing:.06em;text-transform:uppercase;color:var(--tx)}
.bb-rc h4 small{font:700 max(8.5px,calc(var(--u)*2.7))/1 var(--f-ui);font-style:normal;letter-spacing:.28em;text-indent:.28em;color:var(--brand)}
.bb-rc .row{position:relative;display:grid;grid-template-columns:1fr calc(var(--u)*22) 1fr;gap:calc(var(--u)*2);align-items:center;padding:calc(var(--u)*1.3) 0 calc(var(--u)*2.4);font:700 var(--t-m)/1 var(--f-num);font-variant-numeric:tabular-nums}
.bb-rc .row b{font-weight:700;text-align:right;color:var(--tx2)}
.bb-rc .row b.w{color:#fff}
.bb-rc .row b+span+b{text-align:left}
.bb-rc .row span{font:700 max(8.5px,calc(var(--u)*2.6))/1 var(--f-ui);letter-spacing:.12em;text-align:center;text-transform:uppercase;color:var(--tx3);white-space:nowrap}
.bb-rc .row.head{padding-top:calc(var(--u)*3.4);padding-bottom:calc(var(--u)*1.6);align-items:end}
.bb-rc .row.head b{position:relative;min-width:0;font:800 italic calc(var(--u)*4)/1.05 var(--f-disp);text-transform:uppercase;letter-spacing:.02em;white-space:nowrap;color:var(--a)}
.bb-rc .row.head b .nm{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-right:.08em}
.bb-rc .row.head b+span+b{color:var(--b)}
.bb-rc .row.head em{position:absolute;bottom:calc(100% + var(--u)*.8);right:0;font:800 max(8.5px,calc(var(--u)*2.6))/1 var(--f-ui);font-style:normal;letter-spacing:.14em;padding:calc(var(--u)*.7) calc(var(--u)*1.4);margin:0;border-radius:2px;background:var(--brand);color:var(--ink);white-space:nowrap}
.bb-rc .row.head b+span+b em{right:auto;left:0}
.bb-rc .row .sp{position:absolute;left:0;right:0;bottom:calc(var(--u)*.7);height:calc(var(--u)*.7);display:flex;gap:calc(var(--u)*.6)}
.bb-rc .row .sp i{display:block;height:100%;border-radius:1px;background:var(--a);opacity:.3}
.bb-rc .row .sp i+i{background:var(--b)}
.bb-rc .row .sp i.w{opacity:1}
.bb-rc .row.nil .sp i{background:rgba(255,255,255,.16);opacity:1}

/* ---------- replay bug, letterbox, commentary line ---------- */
.bb-lb{position:absolute;left:0;right:0;height:calc(var(--u)*5);background:#000;transform:scaleY(0);transition:transform .4s cubic-bezier(.2,.8,.2,1);z-index:1}
.bb-lb.t{top:0;transform-origin:top}.bb-lb.b{bottom:0;transform-origin:bottom}
.bb-fight.replaying .bb-lb{transform:scaleY(1)}
.bb-replay{position:absolute;left:calc(var(--sl) + var(--pad));top:calc(var(--st) + var(--u)*8);display:none;align-items:stretch;gap:0;height:calc(var(--u)*9.6);overflow:hidden;color:#fff;z-index:3;clip-path:polygon(0 0,100% 0,calc(100% - var(--u)*2.4) 100%,0 100%);background:linear-gradient(90deg,#e0243a,#ff5262);box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}
.bb-replay.on{display:flex;animation:bb-slidein .35s cubic-bezier(.2,.9,.2,1) both}
.bb-replay .rb-ln{position:absolute;inset:0;overflow:hidden;opacity:.5;pointer-events:none}
.bb-replay .rb-ln i{position:absolute;left:0;height:max(1.5px,calc(var(--u)*.45));width:60%;background:linear-gradient(90deg,transparent,#fff,transparent);animation:bb-slowmo 1.6s linear infinite}
.bb-replay .rb-ln i:nth-child(1){top:22%}.bb-replay .rb-ln i:nth-child(2){top:50%;animation-delay:-.5s;width:45%}.bb-replay .rb-ln i:nth-child(3){top:78%;animation-delay:-1.1s;width:70%}
.bb-replay .rb-ic{position:relative;display:flex;align-items:center;justify-content:center;width:calc(var(--u)*9.6);background:rgba(0,0,0,.28);font-size:calc(var(--u)*4.4);animation:bb-blink 1.2s steps(2) infinite}
.bb-replay .rb-ic svg{width:1em;height:1em;display:block}
.bb-replay .rb-tx{position:relative;display:flex;flex-direction:column;justify-content:center;gap:calc(var(--u)*.8);padding:0 calc(var(--u)*6) 0 calc(var(--u)*2.6)}
.bb-replay b{font:900 italic calc(var(--u)*4.6)/1 var(--f-disp);letter-spacing:.16em;text-transform:uppercase;text-shadow:0 1px 0 rgba(0,0,0,.35)}
.bb-replay small{font:700 max(8.5px,calc(var(--u)*2.5))/1 var(--f-ui);font-style:normal;letter-spacing:.18em;text-transform:uppercase;opacity:.92;white-space:nowrap}
/* replay treatment: cool, drained vignette, a thin frame with corner brackets and a faint film grain; the top plates hide */
.bb-rpl{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .35s}
.bb-fight.replaying .bb-rpl{opacity:1}
.bb-rpl .vg{position:absolute;inset:0;background:radial-gradient(ellipse 80% 78% at 50% 50%,rgba(70,84,110,.1) 38%,rgba(6,9,16,.72) 100%),rgba(96,112,140,.16)}
html.fx .bb-rpl .vg{background:radial-gradient(ellipse 80% 78% at 50% 50%,rgba(0,0,0,0) 38%,rgba(6,9,16,.72) 100%),#8a90a0;mix-blend-mode:saturation;opacity:.8}
.bb-rpl .fr{position:absolute;left:calc(var(--sl) + var(--u)*3);right:calc(var(--sr) + var(--u)*3);top:calc(var(--u)*7);bottom:calc(var(--u)*7);border:1px solid rgba(255,255,255,.26);box-shadow:0 0 0 1px rgba(0,0,0,.35);
  --c:max(14px,calc(var(--u)*5));--t:max(2px,calc(var(--u)*.65));
  background:linear-gradient(#ff7a86,#ff7a86) left top/var(--c) var(--t) no-repeat,linear-gradient(#ff7a86,#ff7a86) left top/var(--t) var(--c) no-repeat,linear-gradient(#ff7a86,#ff7a86) right top/var(--c) var(--t) no-repeat,linear-gradient(#ff7a86,#ff7a86) right top/var(--t) var(--c) no-repeat,
  linear-gradient(#ff7a86,#ff7a86) left bottom/var(--c) var(--t) no-repeat,linear-gradient(#ff7a86,#ff7a86) left bottom/var(--t) var(--c) no-repeat,linear-gradient(#ff7a86,#ff7a86) right bottom/var(--c) var(--t) no-repeat,linear-gradient(#ff7a86,#ff7a86) right bottom/var(--t) var(--c) no-repeat}
.bb-rpl .gr{position:absolute;inset:0;background:repeating-linear-gradient(0deg,rgba(255,255,255,.035) 0 1px,transparent 1px 3px)}
.bb-fight.replaying :is(.bb-top,.bb-spc,.bb-combo,.bb-ref,.bb-call,.bb-num,.bb-ticker,.bb-caption,.bb-ff){opacity:0!important;visibility:hidden;transition:opacity .08s,visibility 0s .08s}
.bb-ticker{position:absolute;left:calc(var(--sl) + var(--pad) + max(116px,calc(var(--u)*37)));right:calc(var(--sr) + var(--pad) + max(140px,calc(var(--u)*45)));bottom:calc(var(--sb) + var(--u)*2.6);display:flex;justify-content:center;opacity:0}
.bb-ticker b{display:none}
.bb-ticker span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;padding:calc(var(--u)*1.5) calc(var(--u)*4.4);background:rgba(8,10,16,.66);clip-path:var(--hs);text-align:center;
  font:600 var(--t-s)/1.25 var(--f-ui);letter-spacing:.01em;color:var(--tx);text-shadow:0 1px 2px rgba(0,0,0,.6)}
.bb-ticker.in{animation:bb-tick 3.4s ease forwards}

@keyframes bb-blink{50%{opacity:.4}}
@keyframes bb-lowhp{50%{filter:brightness(1.18) saturate(1.25)}}
@keyframes bb-flashLow{0%{opacity:.28}100%{opacity:0}}
@keyframes bb-flashA{0%{opacity:.5}100%{opacity:0}}
@keyframes bb-flashB{0%{opacity:.5}100%{opacity:0}}
@keyframes bb-shkA{0%{transform:translateX(-3px)}35%{transform:translateX(2px)}100%{transform:none}}
@keyframes bb-shkB{0%{transform:translateX(-3px)}35%{transform:translateX(2px)}100%{transform:none}}
@keyframes bb-spk{50%{filter:drop-shadow(0 0 1px rgba(255,176,32,.4))}}
@keyframes bb-slowmo{from{transform:translateX(-110%)}to{transform:translateX(260%)}}
@keyframes bb-sweep{to{transform:translateX(100%)}}
@keyframes bb-rdy{0%{color:#fff;filter:brightness(2)}100%{filter:none}}
@keyframes bb-rdyic{0%{transform:scale(1.5)}100%{transform:none}}
@keyframes bb-rdybar{0%{filter:brightness(2.4)}100%{filter:none}}
@keyframes bb-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes bb-slidein{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:none}}
@keyframes bb-ref{0%{opacity:0;transform:scale(1.35)}16%{opacity:1;transform:scale(.97)}28%{transform:scale(1.02)}38%{transform:scale(1)}88%{opacity:1}100%{opacity:0;transform:scale(1.04)}}
@keyframes bb-rcin{from{opacity:0;transform:translate(-50%,-46%)}to{opacity:1;transform:translate(-50%,-50%)}}
@keyframes bb-rcout{to{opacity:0;transform:translate(-50%,-54%)}}
@keyframes bb-tick{0%{opacity:0;transform:translateY(6px)}8%{opacity:1;transform:none}90%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-4px)}}
@keyframes bb-callpop{0%{opacity:0;transform:scale(1.5)}14%{opacity:1;transform:scale(.97)}26%{transform:scale(1)}78%{opacity:1}100%{opacity:0;transform:translateY(-10px) scale(1)}}
@keyframes bb-callwarn{0%{opacity:0;transform:scale(1.3)}10%{opacity:1;transform:scale(1)}25%{opacity:.4}40%{opacity:1}55%{opacity:.4}70%{opacity:1}100%{opacity:0}}
@keyframes bb-num{0%{opacity:0;transform:translate(-50%,-50%) scale(.6)}18%{opacity:1;transform:translate(-50%,-80%) scale(1.1)}65%{opacity:1;transform:translate(-50%,-125%) scale(1)}100%{opacity:0;transform:translate(-50%,-150%) scale(.9)}}
@keyframes bb-combo{0%{opacity:0;transform:scale(1.4)}100%{opacity:1;transform:scale(1)}}
@keyframes bb-count{0%{opacity:0;transform:scale(1.7)}20%{opacity:1;transform:scale(.96)}32%{transform:scale(1.02)}42%{transform:scale(1)}78%{opacity:1}100%{opacity:0;transform:scale(1.12)}}
@keyframes bb-spcL{0%{opacity:0;transform:translateY(-5px)}10%{opacity:1;transform:none}84%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-3px)}}
@keyframes bb-spcR{0%{opacity:0;transform:translateY(-5px)}10%{opacity:1;transform:none}84%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-3px)}}
@keyframes bb-cb{from{opacity:0;transform:translateY(10px) scale(.8)}to{opacity:1;transform:none}}
@keyframes bb-nope{25%{transform:translateX(-3px)}75%{transform:translateX(3px)}}
@keyframes bb-say{0%{opacity:0;transform:scale(.6) translateY(6px)}9%{opacity:1;transform:scale(1.04)}14%{transform:scale(1)}86%{opacity:1;transform:none}100%{opacity:0;transform:translateY(-4px)}}
@keyframes bb-cardL{from{opacity:0;transform:translateX(-30vw)}to{opacity:1;transform:none}}
@keyframes bb-cardR{from{opacity:0;transform:translateX(30vw)}to{opacity:1;transform:none}}
@keyframes bb-vs{from{opacity:0;transform:scale(1.8)}to{opacity:1;transform:none}}
@keyframes bb-fade{to{opacity:0}}
@keyframes bb-res{0%{opacity:0;transform:translateY(22px)}60%{opacity:1;transform:translateY(-2px)}100%{opacity:1;transform:none}}
@keyframes bb-cap{0%{opacity:0;transform:translateX(-50%) translateY(10px)}10%{opacity:1;transform:translateX(-50%)}86%{opacity:1}100%{opacity:0}}
`;
