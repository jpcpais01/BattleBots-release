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
  --u:clamp(2.7px,min(.8vh,.37vw),5px);--pad:max(14px,calc(var(--u)*5));
  --f-disp:'Barlow Condensed','Barlow',system-ui,sans-serif;--f-ui:'Barlow',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--f-num:'Oxanium','Barlow Condensed',system-ui,sans-serif;
  --brand:#ffb020;--brand2:#ff7b1c;--ink:#1b1204;--good:#3de68f;--warn:#ffc23a;--bad:#ff5262;--tx:#f2f6fc;--tx2:#b3bccd;--tx3:#7a8599;
  --t-xs:max(9.5px,calc(var(--u)*3));--t-s:max(10.5px,calc(var(--u)*3.4));--t-m:max(12px,calc(var(--u)*3.9));
  font-family:var(--f-ui);font-weight:600;color:var(--tx)}
.bb-fight *{box-sizing:border-box}
.bb-fight .ic{width:1em;height:1em;display:block;flex:0 0 auto}

/* ---------- scorebug ---------- */
.bb-top{position:absolute;left:calc(env(safe-area-inset-left,0px) + var(--pad));right:calc(env(safe-area-inset-right,0px) + var(--pad));top:calc(env(safe-area-inset-top,0px) + var(--u)*2);
  display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:start;gap:calc(var(--u)*3.4);transition:opacity .35s,transform .5s cubic-bezier(.2,.8,.2,1)}
.bb-top::before{content:"";position:absolute;left:calc(var(--pad)*-1);right:calc(var(--pad)*-1);top:calc(var(--u)*-2);height:calc(var(--u)*17);background:linear-gradient(180deg,rgba(3,5,9,.5),transparent);pointer-events:none;z-index:-1}
.bb-top.hide{opacity:0;transform:translateY(-20px)}
.bb-panel{position:relative;display:flex;flex-direction:column;gap:calc(var(--u)*1.2);min-width:0}
.bb-bar{--hpc:#3de68f;position:relative;order:0;height:max(4px,calc(var(--u)*1.5));background:rgba(0,0,0,.55);overflow:hidden;border-radius:99px;box-shadow:0 0 0 1px rgba(255,255,255,.1)}
.bb-bar.mid{--hpc:#ffc23a}.bb-bar.low{--hpc:#ff5262}
.bb-fill,.bb-trail{position:absolute;inset:0;transform-origin:right center;will-change:transform;border-radius:inherit}
.bb-panel.r .bb-fill,.bb-panel.r .bb-trail{transform-origin:left center}
.bb-fill{background:var(--hpc)}
.bb-bar.low .bb-fill{animation:bb-blink .7s steps(2) infinite}
.bb-trail{background:#fff3d0;opacity:.85}
.bb-seg{display:none}
.bb-row{display:flex;align-items:flex-start;gap:calc(var(--u)*2);min-width:0}
.bb-panel.r .bb-row{flex-direction:row-reverse}
.bb-info{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:calc(var(--u)*1)}
.bb-who{display:flex;align-items:baseline;gap:calc(var(--u)*2);white-space:nowrap;min-width:0}
.bb-panel.r .bb-who{flex-direction:row-reverse}
.bb-who::before{content:"";align-self:center;width:calc(var(--u)*1.6);height:calc(var(--u)*1.6);min-width:5px;min-height:5px;border-radius:50%;background:var(--ac);flex:0 0 auto}
.bb-name{font:800 italic max(13px,calc(var(--u)*4.4))/1 var(--f-disp);text-transform:uppercase;letter-spacing:.03em;overflow:hidden;text-overflow:ellipsis;min-width:0;text-shadow:0 1px 2px rgba(0,0,0,.7)}
.bb-mk{display:none}
.bb-pct{flex:0 0 auto;font:700 var(--t-xs)/1 var(--f-num);font-variant-numeric:tabular-nums;color:var(--tx2);text-shadow:0 1px 2px rgba(0,0,0,.7)}
.bb-pct i{font-style:normal;opacity:.7;margin-left:.1em}
.bb-en{position:relative;height:max(2px,calc(var(--u)*.7));width:62%;background:rgba(0,0,0,.5);border-radius:2px;overflow:hidden}
.bb-panel.r .bb-en{align-self:flex-end}
.bb-enf{height:100%;background:#5ab8ff;transform-origin:right center;will-change:transform}
.bb-panel.r .bb-enf{transform-origin:left center}
.bb-panel.lowen .bb-enf{background:#ff6a5a;animation:bb-blink .6s steps(2) infinite}
.bb-sil{width:calc(var(--u)*5);height:calc(var(--u)*8);min-width:12px;min-height:19px;flex:0 0 auto;filter:drop-shadow(0 1px 1.5px rgba(0,0,0,.7))}
.bb-sil g[data-k]{fill:#3de68f;stroke:rgba(0,0,0,.65);stroke-width:1.6}
.bb-sil g[data-k].flash{animation:bb-blink .5s steps(2) infinite}
.bb-sil .bb-x{stroke:#fff;stroke-width:3;stroke-linecap:round;fill:none}
.bb-sil g[data-x]{display:none}
.bb-timer{position:relative;min-width:calc(var(--u)*14);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u)*.6);padding:calc(var(--u)*1.2) calc(var(--u)*3) calc(var(--u)*1.4);
  background:rgba(8,10,16,.66);border-radius:calc(var(--u)*2);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
.bb-timer i.rd{font:700 max(8.5px,calc(var(--u)*2.6))/1 var(--f-ui);font-style:normal;letter-spacing:.18em;text-indent:.18em;color:var(--tx3);text-transform:uppercase;white-space:nowrap}
.bb-timer b{display:block;font:700 max(16px,calc(var(--u)*5.4))/1 var(--f-num);font-variant-numeric:tabular-nums;letter-spacing:.01em}
.bb-timer i.pips{display:none}
.bb-timer.low b{color:var(--bad)}

/* ---------- callouts, damage numbers, combo, countdown ---------- */
.bb-call{position:absolute;left:0;right:0;top:22%;text-align:center;font:800 italic calc(var(--u)*7)/1 var(--f-disp);text-transform:uppercase;letter-spacing:.06em;opacity:0;white-space:nowrap;color:#fff;
  text-shadow:0 1px 0 rgba(0,0,0,.6),0 0 calc(var(--u)*3) rgba(0,0,0,.7)}
.bb-call.crit{color:#ffd23a;font-size:calc(var(--u)*6);top:20%}
.bb-call.detach{color:#ff7a4a;font-size:calc(var(--u)*8.5);top:21%}
.bb-call.warn{color:var(--bad);font-size:calc(var(--u)*7);top:25%}
.bb-call.info{color:#fff;font-size:calc(var(--u)*4.6);top:28%;letter-spacing:.14em}
.bb-call.block{color:#8fe4ff;font-size:calc(var(--u)*6);top:28%}
.bb-call.ko{color:#fff;font-size:calc(var(--u)*14);top:22%;letter-spacing:.04em}
.bb-call.pop{animation:bb-callpop 1.1s cubic-bezier(.2,.9,.2,1) forwards}
.bb-call.warn.pop{animation:bb-callwarn 1.2s ease-out forwards}
.bb-num{position:absolute;opacity:0;font:800 italic calc(var(--u)*4.6)/1 var(--f-disp);color:#fff;text-shadow:0 1px 0 rgba(0,0,0,.7),0 0 calc(var(--u)*2) rgba(0,0,0,.6);transform:translate(-50%,-50%)}
.bb-num.me{color:#ff9a9a}
.bb-num.crit{color:#ffd23a;font-size:calc(var(--u)*6.4)}
.bb-num.pop{animation:bb-num .8s cubic-bezier(.15,.8,.3,1) forwards}
.bb-combo{position:absolute;top:34%;opacity:0;line-height:.9;display:flex;flex-direction:column;gap:calc(var(--u)*.6)}
.bb-combo.l{left:calc(env(safe-area-inset-left,0px) + var(--pad))}
.bb-combo.r{right:calc(env(safe-area-inset-right,0px) + var(--pad));align-items:flex-end}
.bb-combo b{display:block;font:800 italic calc(var(--u)*10)/.85 var(--f-disp);color:#ffd23a;text-shadow:0 1px 0 rgba(0,0,0,.6),0 0 calc(var(--u)*3) rgba(0,0,0,.6);padding-right:.06em}
.bb-combo span{font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.24em;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.8)}
.bb-combo.pop{animation:bb-combo .28s cubic-bezier(.2,1.2,.4,1) forwards}
.bb-count{position:absolute;left:0;right:0;top:26%;text-align:center;font:800 italic calc(var(--u)*18)/.85 var(--f-disp);text-transform:uppercase;opacity:0;color:#fff;letter-spacing:.02em;
  text-shadow:0 1px 0 rgba(0,0,0,.6),0 0 calc(var(--u)*5) rgba(0,0,0,.6)}
.bb-count.go{color:#ffd23a;font-size:calc(var(--u)*20);letter-spacing:.05em}
.bb-count.pop{animation:bb-count .8s cubic-bezier(.2,1,.3,1) forwards}

/* ---------- VS card ---------- */
.bb-vs{position:absolute;inset:0;display:none;align-items:center;justify-content:center;gap:calc(var(--u)*2.4);padding:0 calc(var(--u)*6);flex-wrap:wrap;align-content:center}
.bb-vs.in{display:flex}
.bb-vs.out{display:flex;animation:bb-fade .4s ease-in forwards}
.bb-vs-lab{flex:0 0 auto;margin:0 auto;padding:calc(var(--u)*1.2) calc(var(--u)*3);border-radius:99px;background:rgba(8,10,16,.66);text-align:center;font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.22em;text-indent:.22em;text-transform:uppercase;color:var(--tx2);animation:bb-rise .4s .1s both}
.bb-vs-row{display:flex;align-items:center;justify-content:center;gap:calc(var(--u)*3);flex:0 0 100%}
.bb-card{position:relative;flex:0 1 calc(var(--u)*62);min-width:0;padding:calc(var(--u)*2.4) calc(var(--u)*4);background:rgba(8,10,16,.68);border-radius:calc(var(--u)*2.4);box-shadow:inset 0 -2px 0 var(--ac);animation:bb-cardL .45s cubic-bezier(.2,.9,.2,1) both}
.bb-card.r{text-align:right;animation-name:bb-cardR}
.bb-card small{display:block;font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.24em;text-transform:uppercase;color:var(--tx3)}
.bb-card b{display:block;margin-top:calc(var(--u)*1.2);font:800 italic calc(var(--u)*8.4)/.95 var(--f-disp);text-transform:uppercase;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-right:.06em}
.bb-card i{display:block;margin-top:calc(var(--u)*1.4);font:700 var(--t-xs)/1 var(--f-ui);font-style:normal;letter-spacing:.14em;text-transform:uppercase;color:var(--tx2)}
.bb-card i em{font-style:normal;margin:0 .6em;opacity:.6}
.bb-vstxt{flex:0 0 auto;font:900 italic calc(var(--u)*13)/.8 var(--f-disp);color:var(--brand);padding-right:.08em;text-shadow:0 2px 0 rgba(0,0,0,.5);animation:bb-vs .5s cubic-bezier(.2,1,.4,1) .25s both}

/* ---------- result banner / caption ---------- */
.bb-result{position:absolute;left:0;right:0;top:calc(env(safe-area-inset-top,0px) + var(--u)*14);text-align:center;opacity:0;pointer-events:none;padding:calc(var(--u)*1.6) 0 calc(var(--u)*2.2)}
.bb-result::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,transparent,rgba(5,7,12,.6) 24%,rgba(5,7,12,.6) 76%,transparent)}
.bb-result b{display:block;font:900 italic calc(var(--u)*13)/.9 var(--f-disp);letter-spacing:.05em;text-transform:uppercase;text-shadow:0 2px 0 rgba(0,0,0,.5);padding-right:.06em}
.bb-result i{display:inline-flex;align-items:center;gap:calc(var(--u)*2.4);margin-top:calc(var(--u)*1.4);font:700 var(--t-xs)/1 var(--f-ui);font-style:normal;letter-spacing:.26em;text-indent:.26em;text-transform:uppercase;color:var(--tx);text-shadow:0 1px 2px rgba(0,0,0,.7)}
.bb-result i::before,.bb-result i::after{content:"";width:calc(var(--u)*6);height:1px;background:currentColor;opacity:.45}
.bb-result.win{color:#ffc43c}.bb-result.lose{color:#ff6470}
.bb-result.in{animation:bb-res .6s cubic-bezier(.2,1,.3,1) forwards}
.bb-result.out{animation:bb-fade .45s ease-in forwards}
.bb-caption{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + var(--u)*16);transform:translateX(-50%);padding:calc(var(--u)*1.6) calc(var(--u)*4);font:800 italic calc(var(--u)*4.4)/1 var(--f-disp);letter-spacing:.05em;text-transform:uppercase;white-space:nowrap;opacity:0;
  background:rgba(8,10,16,.66);border-radius:99px;color:var(--tx)}
.bb-caption.in{animation:bb-cap 4.2s ease forwards}

/* ---------- spectator controls: small round buttons, 44 px hit areas ---------- */
.bb-spec{position:absolute;right:calc(env(safe-area-inset-right,0px) + var(--pad) - 5px);bottom:calc(env(safe-area-inset-bottom,0px) + var(--u)*1.2);display:flex;gap:max(8px,calc(var(--u)*2.6));pointer-events:none;z-index:6}
.bb-sb{position:relative;pointer-events:auto;touch-action:manipulation;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:calc(var(--u)*1.2);min-width:max(32px,calc(var(--u)*10));height:max(32px,calc(var(--u)*10));padding:0 calc(var(--u)*2.4);border:0;border-radius:99px;
  background:rgba(8,10,16,.5);box-shadow:inset 0 0 0 1px rgba(255,255,255,.14);color:var(--tx2);font:800 max(11px,calc(var(--u)*3.5))/1 var(--f-disp);font-style:italic;letter-spacing:.05em;text-transform:uppercase;-webkit-tap-highlight-color:transparent;transition:transform .12s,background-color .15s,color .15s}
.bb-sb::after{content:"";position:absolute;inset:-6px}
.bb-sb .ic{font-size:max(13px,calc(var(--u)*4))}
.bb-sb:active{transform:scale(.92);background:rgba(44,53,72,.85);color:#fff}
.bb-sb.skip span{display:none}
.bb-sb.speed .sp-t{text-transform:none}
.bb-sb.speed .ic{display:none}
.bb-spec.fast .bb-sb.speed{background:var(--brand);color:var(--ink);box-shadow:none}
.bb-sb.pause{padding:0}
.bb-ff{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + var(--u)*14);display:flex;justify-content:center;opacity:0;transition:opacity .2s}
.bb-ff span{display:inline-flex;align-items:center;gap:calc(var(--u)*1.8);padding:calc(var(--u)*1.4) calc(var(--u)*3.4);border-radius:99px;background:rgba(8,10,16,.66);font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.2em;text-indent:.2em;text-transform:uppercase;color:var(--brand)}
.bb-ff .ic{font-size:calc(var(--u)*4)}
.bb-fight.skipping .bb-ff{opacity:1;animation:bb-blink 1.2s ease-in-out infinite}

/* ---------- referee count, round card ---------- */
.bb-ref{position:absolute;top:28%;text-align:center;opacity:0;line-height:.9}
.bb-ref b{display:block;font:800 italic calc(var(--u)*22)/.86 var(--f-disp);color:#fff;text-shadow:0 1px 0 rgba(0,0,0,.65),0 0 calc(var(--u)*4) rgba(0,0,0,.6)}
.bb-ref span{display:inline-block;margin-top:calc(var(--u)*1.2);padding:calc(var(--u)*.8) calc(var(--u)*2);font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.26em;text-indent:.26em;color:#fff;background:rgba(255,82,98,.85);border-radius:calc(var(--u)*.8)}
.bb-ref.l{left:calc(env(safe-area-inset-left,0px) + var(--u)*14)}.bb-ref.r{right:calc(env(safe-area-inset-right,0px) + var(--u)*14)}
.bb-ref.final b{color:var(--bad)}
.bb-ref.pop{animation:bb-ref .62s ease-out forwards}
.bb-rc{position:absolute;left:50%;top:50%;width:min(calc(var(--u)*84),86vw);transform:translate(-50%,-50%);padding:calc(var(--u)*2.6) calc(var(--u)*4) calc(var(--u)*2.4);background:rgba(8,10,16,.78);border-radius:calc(var(--u)*2.6);box-shadow:inset 0 0 0 1px rgba(255,255,255,.08);opacity:0;pointer-events:none}
.bb-rc.in{animation:bb-rcin .4s cubic-bezier(.2,.9,.2,1) forwards}
.bb-rc.out{animation:bb-rcout .3s ease-in forwards}
.bb-rc h4{margin:0 0 calc(var(--u)*1.6);display:flex;align-items:baseline;justify-content:center;gap:calc(var(--u)*2.4);font:800 italic calc(var(--u)*5.4)/1 var(--f-disp);letter-spacing:.05em;text-transform:uppercase;color:var(--tx)}
.bb-rc h4 small{display:none}
.bb-rc .row{position:relative;display:grid;grid-template-columns:1fr calc(var(--u)*26) 1fr;gap:calc(var(--u)*2);align-items:center;padding:calc(var(--u)*1) 0 calc(var(--u)*1.8);font:700 var(--t-s)/1 var(--f-num);font-variant-numeric:tabular-nums}
.bb-rc .row+.row{border-top:1px solid rgba(255,255,255,.07)}
.bb-rc .row b{font-weight:700;text-align:right;color:var(--a)}
.bb-rc .row b+span+b{text-align:left;color:var(--b)}
.bb-rc .row span{font:700 max(8.5px,calc(var(--u)*2.7))/1 var(--f-ui);letter-spacing:.16em;text-align:center;text-transform:uppercase;color:var(--tx3);white-space:nowrap}
.bb-rc .row.head{padding-top:0;padding-bottom:calc(var(--u)*1.2)}
.bb-rc .row.head b{font:800 italic calc(var(--u)*4)/1 var(--f-disp);text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bb-rc .row .sp{position:absolute;left:0;right:0;bottom:calc(var(--u)*.4);height:calc(var(--u)*.5);display:flex;gap:calc(var(--u)*.6)}
.bb-rc .row .sp i{display:block;height:100%;border-radius:1px;background:var(--a);opacity:.35}
.bb-rc .row .sp i+i{background:var(--b)}
.bb-rc .row .sp i.w{opacity:1}
.bb-rc .row.nil .sp i{background:rgba(255,255,255,.16);opacity:1}

/* ---------- replay bug, commentary line ---------- */
.bb-replay{position:absolute;left:calc(env(safe-area-inset-left,0px) + var(--pad));top:calc(env(safe-area-inset-top,0px) + var(--u)*17);display:none;align-items:center;gap:calc(var(--u)*1.8);height:calc(var(--u)*6);padding:0 calc(var(--u)*3);background:rgba(255,82,98,.9);color:#fff;
  font:800 italic calc(var(--u)*3.6)/1 var(--f-disp);letter-spacing:.12em;text-transform:uppercase;border-radius:99px}
.bb-replay i{width:calc(var(--u)*1.4);height:calc(var(--u)*1.4);min-width:5px;min-height:5px;border-radius:50%;background:#fff;animation:bb-blink 1s steps(2) infinite}
.bb-replay.on{display:flex;animation:bb-slidein .35s cubic-bezier(.2,.9,.2,1) both}
.bb-replay small{font:700 max(8.5px,calc(var(--u)*2.6))/1 var(--f-ui);font-style:normal;letter-spacing:.16em;opacity:.9}
.bb-fight.replaying .bb-top{opacity:.55}
.bb-fight.replaying::before,.bb-fight.replaying::after{content:"";position:absolute;left:0;right:0;height:calc(var(--u)*4);background:#000;opacity:.55;z-index:1}
.bb-fight.replaying::before{top:0}.bb-fight.replaying::after{bottom:0}
.bb-ticker{position:absolute;left:calc(env(safe-area-inset-left,0px) + var(--pad));bottom:calc(env(safe-area-inset-bottom,0px) + var(--u)*3);max-width:calc(100% - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px) - var(--pad)*2 - max(112px,calc(var(--u)*36)));
  display:flex;align-items:stretch;opacity:0}
.bb-ticker b{display:none}
.bb-ticker span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;padding:calc(var(--u)*1.4) calc(var(--u)*3);background:rgba(8,10,16,.55);border-radius:calc(var(--u)*1.8);
  font:600 var(--t-s)/1.25 var(--f-ui);letter-spacing:.01em;color:var(--tx);text-shadow:0 1px 2px rgba(0,0,0,.6)}
.bb-ticker.in{animation:bb-tick 3.4s ease forwards}

@keyframes bb-blink{50%{opacity:.4}}
@keyframes bb-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes bb-slidein{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:none}}
@keyframes bb-ref{0%{opacity:0;transform:scale(1.5)}18%{opacity:1;transform:scale(.97)}30%{transform:scale(1.02)}40%{transform:scale(1)}85%{opacity:1}100%{opacity:0;transform:scale(1.06)}}
@keyframes bb-rcin{from{opacity:0;transform:translate(-50%,-46%)}to{opacity:1;transform:translate(-50%,-50%)}}
@keyframes bb-rcout{to{opacity:0;transform:translate(-50%,-54%)}}
@keyframes bb-tick{0%{opacity:0;transform:translateX(-14px)}8%{opacity:1;transform:none}90%{opacity:1;transform:none}100%{opacity:0;transform:translateX(-6px)}}
@keyframes bb-callpop{0%{opacity:0;transform:scale(1.5)}14%{opacity:1;transform:scale(.97)}26%{transform:scale(1)}78%{opacity:1}100%{opacity:0;transform:translateY(-10px) scale(1)}}
@keyframes bb-callwarn{0%{opacity:0;transform:scale(1.3)}10%{opacity:1;transform:scale(1)}25%{opacity:.4}40%{opacity:1}55%{opacity:.4}70%{opacity:1}100%{opacity:0}}
@keyframes bb-num{0%{opacity:0;transform:translate(-50%,-50%) scale(.6)}15%{opacity:1;transform:translate(-50%,-80%) scale(1.1)}60%{opacity:1;transform:translate(-50%,-140%) scale(1)}100%{opacity:0;transform:translate(-50%,-190%) scale(.9)}}
@keyframes bb-combo{0%{opacity:0;transform:scale(1.4)}100%{opacity:1;transform:scale(1)}}
@keyframes bb-count{0%{opacity:0;transform:scale(1.7)}20%{opacity:1;transform:scale(.96)}32%{transform:scale(1.02)}42%{transform:scale(1)}78%{opacity:1}100%{opacity:0;transform:scale(1.12)}}
@keyframes bb-cardL{from{opacity:0;transform:translateX(-30vw)}to{opacity:1;transform:none}}
@keyframes bb-cardR{from{opacity:0;transform:translateX(30vw)}to{opacity:1;transform:none}}
@keyframes bb-vs{from{opacity:0;transform:scale(1.8)}to{opacity:1;transform:none}}
@keyframes bb-fade{to{opacity:0}}
@keyframes bb-res{0%{opacity:0;transform:scale(1.4)}60%{opacity:1;transform:scale(.98)}100%{opacity:1;transform:scale(1)}}
@keyframes bb-cap{0%{opacity:0;transform:translateX(-50%) translateY(10px)}10%{opacity:1;transform:translateX(-50%)}86%{opacity:1}100%{opacity:0}}
`;
