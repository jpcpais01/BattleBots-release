/**
 * Fight HUD + spectator control styles (injected once inside the fight root; removed with it).
 *
 * Broadcast look: one scorebug at the top (two fighter plates around a round clock), a lower-third commentary line at the
 * bottom left, spectator controls at the bottom right, and full-width moments (VS, callouts, round card, result) in between.
 * Same fluid unit and palette as the menus (--u is about 4 px on an 844x390 phone). Animation is transform / opacity only.
 */
export const HUD_CSS = /* css */ `
.bb-fight{position:absolute;inset:0;pointer-events:none;overflow:hidden;-webkit-user-select:none;user-select:none;touch-action:none;-webkit-font-smoothing:antialiased;
  --u:clamp(3.6px,min(1.03vh,.474vw),6px);--pad:calc(var(--u)*3);
  --f-disp:'Barlow Condensed','Barlow',system-ui,sans-serif;--f-ui:'Barlow',system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;--f-num:'Oxanium','Barlow Condensed',system-ui,sans-serif;
  --brand:#ffb020;--brand2:#ff7b1c;--ink:#1b1204;--good:#3de68f;--warn:#ffc23a;--bad:#ff5262;--tx:#f2f6fc;--tx2:#b3bccd;--tx3:#7a8599;
  --t-xs:max(11px,calc(var(--u)*2.9));--t-s:max(12px,calc(var(--u)*3.3));--t-m:max(14px,calc(var(--u)*3.7));
  font-family:var(--f-ui);font-weight:600;color:var(--tx)}
.bb-fight *{box-sizing:border-box}
.bb-fight .ic{width:1em;height:1em;display:block;flex:0 0 auto}

/* ---------- scorebug ---------- */
.bb-top{position:absolute;left:calc(env(safe-area-inset-left,0px) + var(--pad));right:calc(env(safe-area-inset-right,0px) + var(--pad));top:calc(env(safe-area-inset-top,0px) + var(--u)*2.5);
  display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr);align-items:start;gap:calc(var(--u)*1.2);transition:opacity .35s,transform .5s cubic-bezier(.2,.8,.2,1)}
.bb-top.hide{opacity:0;transform:translateY(-36px)}
.bb-panel{position:relative;display:grid;grid-template-columns:minmax(0,1fr) calc(var(--u)*8.6);column-gap:calc(var(--u)*2.4);align-items:center;height:calc(var(--u)*17);padding:0 calc(var(--u)*3.4) 0 calc(var(--u)*4.2);
  background:linear-gradient(180deg,rgba(22,28,40,.92),rgba(9,12,19,.92));
  clip-path:polygon(0 0,calc(100% - var(--u)*3) 0,100% 100%,calc(var(--u)*2) 100%,0 calc(100% - var(--u)*2))}
.bb-panel.r{grid-template-columns:calc(var(--u)*8.6) minmax(0,1fr);padding:0 calc(var(--u)*4.2) 0 calc(var(--u)*3.4);
  clip-path:polygon(calc(var(--u)*3) 0,100% 0,100% calc(100% - var(--u)*2),calc(100% - var(--u)*2) 100%,0 100%)}
.bb-panel::before{content:"";position:absolute;left:0;top:0;bottom:0;width:calc(var(--u)*1.1);background:var(--ac)}
.bb-panel.r::before{left:auto;right:0}
.bb-panel::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;background:linear-gradient(90deg,var(--ac),transparent 70%);opacity:.8}
.bb-panel.r::after{background:linear-gradient(270deg,var(--ac),transparent 70%)}
.bb-info{min-width:0;display:flex;flex-direction:column}
.bb-who{display:flex;align-items:baseline;gap:calc(var(--u)*1.8);height:calc(var(--u)*6.6);white-space:nowrap;min-width:0}
.bb-panel.r .bb-who{flex-direction:row-reverse}
.bb-name{font:900 italic calc(var(--u)*6.2)/1 var(--f-disp);text-transform:uppercase;letter-spacing:.02em;overflow:hidden;text-overflow:ellipsis;min-width:0;text-shadow:0 2px 0 rgba(0,0,0,.45)}
.bb-mk{font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.14em;text-transform:uppercase;color:var(--ac);flex:0 0 auto;filter:brightness(1.25)}
.bb-pct{margin-left:auto;flex:0 0 auto;font:700 calc(var(--u)*4.4)/1 var(--f-num);font-variant-numeric:tabular-nums;color:var(--tx)}
.bb-pct i{font-style:normal;font-size:.62em;opacity:.65;margin-left:.1em}
.bb-panel.r .bb-pct{margin-left:0;margin-right:auto}
.bb-bar{--hpc:#3de68f;position:relative;height:calc(var(--u)*3.8);margin-top:calc(var(--u)*.4);background:rgba(0,0,0,.62);overflow:hidden;
  clip-path:polygon(calc(var(--u)*1.3) 0,100% 0,calc(100% - var(--u)*1.3) 100%,0 100%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.16)}
.bb-panel.r .bb-bar{clip-path:polygon(0 0,calc(100% - var(--u)*1.3) 0,100% 100%,calc(var(--u)*1.3) 100%)}
.bb-bar.mid{--hpc:#ffc23a}.bb-bar.low{--hpc:#ff5262}
.bb-fill,.bb-trail{position:absolute;inset:0;transform-origin:right center;will-change:transform}
.bb-panel.r .bb-fill,.bb-panel.r .bb-trail{transform-origin:left center}
.bb-fill{background:var(--hpc)}
.bb-fill::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,255,255,.42),rgba(255,255,255,0) 52%,rgba(0,0,0,.2))}
.bb-bar.low .bb-fill{animation:bb-blink .55s steps(2) infinite}
.bb-trail{background:#fff3d0;opacity:.9}
.bb-seg{position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0,transparent calc(10% - 1.5px),rgba(6,8,12,.9) calc(10% - 1.5px),rgba(6,8,12,.9) 10%)}
.bb-en{position:relative;height:calc(var(--u)*1.2);margin-top:calc(var(--u)*1.7);width:72%;background:rgba(0,0,0,.55);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12);border-radius:2px;overflow:hidden;align-self:flex-end}
.bb-panel.r .bb-en{align-self:flex-start}
.bb-enf{height:100%;background:linear-gradient(90deg,#2ea8ff,#8fe4ff);transform-origin:right center;will-change:transform}
.bb-panel.r .bb-enf{transform-origin:left center}
.bb-panel.lowen .bb-enf{background:linear-gradient(90deg,#ff5262,#ff9a7a);animation:bb-blink .5s steps(2) infinite}
.bb-sil{width:calc(var(--u)*8.6);height:calc(var(--u)*13.4);justify-self:center;filter:drop-shadow(0 1px 2px rgba(0,0,0,.7))}
.bb-panel.r .bb-sil{order:-1}
.bb-sil g[data-k]{fill:#3de68f;stroke:rgba(0,0,0,.7);stroke-width:1.2}
.bb-sil g[data-k].flash{animation:bb-blink .4s steps(2) infinite}
.bb-sil .bb-x{stroke:#fff;stroke-width:2.6;stroke-linecap:round;fill:none}
.bb-sil g[data-x]{display:none}
.bb-timer{position:relative;width:calc(var(--u)*24);height:calc(var(--u)*17);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(var(--u)*.8);
  background:linear-gradient(180deg,rgba(24,31,45,.94),rgba(10,13,20,.94));clip-path:polygon(0 0,100% 0,calc(100% - var(--u)*3) 100%,calc(var(--u)*3) 100%);padding-top:calc(var(--u)*1)}
.bb-timer::before{content:"";position:absolute;left:0;right:0;top:0;height:calc(var(--u)*.7);background:var(--brand)}
.bb-timer i.rd{font:800 var(--t-xs)/1 var(--f-ui);font-style:normal;letter-spacing:.24em;text-indent:.24em;color:var(--brand);text-transform:uppercase;white-space:nowrap}
.bb-timer b{display:block;font:800 calc(var(--u)*9.4)/.86 var(--f-num);font-variant-numeric:tabular-nums;letter-spacing:.01em;text-shadow:0 2px 0 rgba(0,0,0,.5)}
.bb-timer i.pips{display:flex;gap:calc(var(--u)*.9);font-style:normal}
.bb-timer i.pips s{display:block;width:calc(var(--u)*3.2);height:calc(var(--u)*.8);border-radius:1px;background:rgba(255,255,255,.2);text-decoration:none}
.bb-timer i.pips s.on{background:var(--brand)}
.bb-timer.low b{color:var(--bad);animation:bb-throb .5s ease-in-out infinite alternate}

/* ---------- callouts, damage numbers, combo, countdown ---------- */
.bb-call{position:absolute;left:0;right:0;top:24%;text-align:center;font:900 italic calc(var(--u)*10)/1 var(--f-disp);text-transform:uppercase;letter-spacing:.05em;opacity:0;white-space:nowrap;color:#fff;
  text-shadow:0 calc(var(--u)*.8) 0 rgba(0,0,0,.55),0 0 calc(var(--u)*5) rgba(0,0,0,.6);-webkit-text-stroke:calc(var(--u)*.35) rgba(0,0,0,.55);paint-order:stroke fill}
.bb-call.crit{color:#ffd23a;font-size:calc(var(--u)*8);top:20%}
.bb-call.detach{color:#ff6b3d;font-size:calc(var(--u)*13);top:22%}
.bb-call.warn{color:var(--bad);font-size:calc(var(--u)*10.5);top:26%}
.bb-call.info{color:#fff;font-size:calc(var(--u)*6.6);top:30%;letter-spacing:.12em}
.bb-call.block{color:#8fe4ff;font-size:calc(var(--u)*8);top:30%}
.bb-call.ko{color:#fff;font-size:calc(var(--u)*21);top:24%;letter-spacing:.02em}
.bb-call.pop{animation:bb-callpop 1.15s cubic-bezier(.2,.9,.2,1) forwards}
.bb-call.warn.pop{animation:bb-callwarn 1.35s ease-out forwards}
.bb-num{position:absolute;opacity:0;font:900 italic calc(var(--u)*6.4)/1 var(--f-disp);color:#fff;text-shadow:0 calc(var(--u)*.5) 0 rgba(0,0,0,.7),0 0 calc(var(--u)*2.5) rgba(255,176,32,.6);-webkit-text-stroke:calc(var(--u)*.25) rgba(0,0,0,.5);paint-order:stroke fill;transform:translate(-50%,-50%)}
.bb-num.me{color:#ff8f8f}
.bb-num.crit{color:#ffd23a;font-size:calc(var(--u)*9)}
.bb-num.pop{animation:bb-num .85s cubic-bezier(.15,.8,.3,1) forwards}
.bb-combo{position:absolute;top:38%;opacity:0;line-height:.9;display:flex;flex-direction:column;gap:calc(var(--u)*.8)}
.bb-combo.l{left:calc(env(safe-area-inset-left,0px) + var(--u)*8)}
.bb-combo.r{right:calc(env(safe-area-inset-right,0px) + var(--u)*8);align-items:flex-end}
.bb-combo b{display:block;font:900 italic calc(var(--u)*17)/.82 var(--f-disp);color:#ffd23a;text-shadow:0 calc(var(--u)*.9) 0 rgba(0,0,0,.6),0 0 calc(var(--u)*6) rgba(255,176,32,.5);padding-right:.06em}
.bb-combo span{font:800 var(--t-s)/1 var(--f-ui);letter-spacing:.3em;color:#fff;text-shadow:0 2px 0 rgba(0,0,0,.7)}
.bb-combo.pop{animation:bb-combo .34s cubic-bezier(.2,1.4,.4,1) forwards}
.bb-count{position:absolute;left:0;right:0;top:28%;text-align:center;font:900 italic calc(var(--u)*30)/.85 var(--f-disp);text-transform:uppercase;opacity:0;color:#fff;letter-spacing:.02em;
  text-shadow:0 calc(var(--u)*1.2) 0 rgba(0,0,0,.6),0 0 calc(var(--u)*9) rgba(130,190,255,.7)}
.bb-count.go{color:#ffd23a;font-size:calc(var(--u)*34);letter-spacing:.05em;text-shadow:0 calc(var(--u)*1.2) 0 rgba(0,0,0,.6),0 0 calc(var(--u)*10) rgba(255,160,30,.8)}
.bb-count.pop{animation:bb-count .85s cubic-bezier(.2,1.2,.3,1) forwards}

/* ---------- VS card ---------- */
.bb-vs{position:absolute;inset:0;display:none;align-items:center;justify-content:center;gap:calc(var(--u)*3);padding:0 calc(var(--u)*6);flex-wrap:wrap;align-content:center}
.bb-vs.in{display:flex}
.bb-vs.out{display:flex;animation:bb-fade .45s ease-in forwards}
.bb-vs-lab{flex:0 0 auto;margin:0 auto;padding:calc(var(--u)*1.6) calc(var(--u)*4);border-radius:99px;background:rgba(8,10,16,.82);box-shadow:inset 0 0 0 1px rgba(255,176,32,.35);text-align:center;font:800 var(--t-s)/1 var(--f-ui);letter-spacing:.26em;text-indent:.26em;text-transform:uppercase;color:var(--brand);animation:bb-rise .5s .1s both}
.bb-vs-row{display:flex;align-items:center;justify-content:center;gap:calc(var(--u)*3);flex:0 0 100%}
.bb-card{position:relative;flex:0 1 calc(var(--u)*78);min-width:0;padding:calc(var(--u)*3.4) calc(var(--u)*5) calc(var(--u)*3.6);background:linear-gradient(180deg,rgba(20,26,38,.95),rgba(8,10,16,.94));
  clip-path:polygon(0 0,calc(100% - var(--u)*4) 0,100% calc(var(--u)*4),100% 100%,calc(var(--u)*4) 100%,0 calc(100% - var(--u)*4));animation:bb-cardL .6s cubic-bezier(.2,.9,.2,1) both}
.bb-card::before{content:"";position:absolute;left:0;right:0;bottom:0;height:calc(var(--u)*1);background:var(--ac)}
.bb-card.r{text-align:right;clip-path:polygon(calc(var(--u)*4) 0,100% 0,100% calc(100% - var(--u)*4),calc(100% - var(--u)*4) 100%,0 100%,0 calc(var(--u)*4));animation-name:bb-cardR}
.bb-card small{display:block;font:800 var(--t-xs)/1 var(--f-ui);letter-spacing:.3em;text-transform:uppercase;color:var(--tx3)}
.bb-card b{display:block;margin-top:calc(var(--u)*1.6);font:900 italic calc(var(--u)*13)/.92 var(--f-disp);text-transform:uppercase;letter-spacing:.015em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding-right:.06em}
.bb-card i{display:block;margin-top:calc(var(--u)*2);font:700 var(--t-s)/1 var(--f-ui);font-style:normal;letter-spacing:.16em;text-transform:uppercase;color:var(--ac);filter:brightness(1.25)}
.bb-card i em{font-style:normal;color:var(--tx2);margin:0 .7em;opacity:.7}
.bb-vstxt{flex:0 0 auto;font:900 italic calc(var(--u)*24)/.8 var(--f-disp);color:var(--brand);padding-right:.08em;text-shadow:0 calc(var(--u)*1.2) 0 rgba(0,0,0,.6),0 0 calc(var(--u)*9) rgba(255,160,30,.55);animation:bb-vs .7s cubic-bezier(.2,1.4,.4,1) .35s both}

/* ---------- result banner / caption ---------- */
.bb-result{position:absolute;left:0;right:0;top:calc(env(safe-area-inset-top,0px) + var(--u)*4);text-align:center;opacity:0;pointer-events:none;padding:calc(var(--u)*2) 0 calc(var(--u)*3)}
.bb-result::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,transparent,rgba(5,7,12,.78) 22%,rgba(5,7,12,.78) 78%,transparent)}
.bb-result b{display:block;font:900 italic calc(var(--u)*24)/.86 var(--f-disp);letter-spacing:.04em;text-transform:uppercase;text-shadow:0 calc(var(--u)*1.2) 0 rgba(0,0,0,.6),0 0 calc(var(--u)*10) currentColor;padding-right:.06em}
.bb-result i{display:inline-flex;align-items:center;gap:calc(var(--u)*2.4);margin-top:calc(var(--u)*1.6);font:800 var(--t-m)/1 var(--f-ui);font-style:normal;letter-spacing:.32em;text-indent:.32em;text-transform:uppercase;color:var(--tx);text-shadow:0 2px 0 rgba(0,0,0,.7)}
.bb-result i::before,.bb-result i::after{content:"";width:calc(var(--u)*10);height:2px;background:currentColor;opacity:.5}
.bb-result.win{color:#ffc43c}.bb-result.lose{color:#ff6470}
.bb-result.in{animation:bb-res .9s cubic-bezier(.2,1.2,.3,1) forwards}
.bb-result.out{animation:bb-fade .5s ease-in forwards}
.bb-caption{position:absolute;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + var(--u)*22);transform:translateX(-50%);padding:calc(var(--u)*2) calc(var(--u)*5);font:800 italic calc(var(--u)*6)/1 var(--f-disp);letter-spacing:.04em;text-transform:uppercase;white-space:nowrap;opacity:0;
  background:linear-gradient(180deg,rgba(24,31,45,.94),rgba(9,12,19,.94));border-bottom:calc(var(--u)*.8) solid var(--brand);color:var(--tx);clip-path:polygon(calc(var(--u)*3) 0,100% 0,calc(100% - var(--u)*3) 100%,0 100%)}
.bb-caption.in{animation:bb-cap 4.2s ease forwards}

/* ---------- spectator controls ---------- */
.bb-spec{position:absolute;right:calc(env(safe-area-inset-right,0px) + var(--pad));bottom:calc(env(safe-area-inset-bottom,0px) + var(--u)*3);display:flex;gap:calc(var(--u)*2);pointer-events:none;z-index:6}
.bb-sb{pointer-events:auto;touch-action:manipulation;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:calc(var(--u)*1.6);min-width:max(48px,calc(var(--u)*12));height:max(48px,calc(var(--u)*12));padding:0 calc(var(--u)*3.4);border:0;border-radius:calc(var(--u)*3.2);
  background:rgba(10,13,19,.66);box-shadow:inset 0 0 0 1px rgba(255,255,255,.16);color:var(--tx);font:800 calc(var(--u)*4.6)/1 var(--f-disp);font-style:italic;letter-spacing:.06em;text-transform:uppercase;-webkit-tap-highlight-color:transparent;transition:transform .12s,background-color .15s,color .15s}
.bb-sb .ic{font-size:calc(var(--u)*5.4)}
.bb-sb:active{transform:scale(.92);background:rgba(44,53,72,.92)}
.bb-sb.speed .sp-t{text-transform:none}
.bb-sb.speed{min-width:max(56px,calc(var(--u)*14));padding:0 calc(var(--u)*3)}
.bb-sb.speed .ic{display:none}
.bb-spec.fast .bb-sb.speed{background:var(--brand);color:var(--ink);box-shadow:none}
.bb-spec.fast .bb-sb.speed .ic{display:block}
.bb-sb.pause{padding:0}
.bb-ff{position:absolute;left:0;right:0;bottom:calc(env(safe-area-inset-bottom,0px) + var(--u)*20);display:flex;justify-content:center;opacity:0;transition:opacity .2s}
.bb-ff span{display:inline-flex;align-items:center;gap:calc(var(--u)*2);padding:calc(var(--u)*1.8) calc(var(--u)*4);border-radius:99px;background:rgba(10,13,19,.78);box-shadow:inset 0 0 0 1px rgba(255,176,32,.5);font:800 var(--t-m)/1 var(--f-ui);letter-spacing:.24em;text-indent:.24em;text-transform:uppercase;color:var(--brand)}
.bb-ff .ic{font-size:calc(var(--u)*5)}
.bb-fight.skipping .bb-ff{opacity:1;animation:bb-blink 1s ease-in-out infinite}

/* ---------- referee count, round card ---------- */
.bb-ref{position:absolute;top:30%;text-align:center;opacity:0;line-height:.9}
.bb-ref b{display:block;font:900 italic calc(var(--u)*34)/.84 var(--f-disp);color:#fff;text-shadow:0 calc(var(--u)*1.2) 0 rgba(0,0,0,.65),0 0 calc(var(--u)*8) rgba(255,82,98,.6)}
.bb-ref span{display:inline-block;margin-top:calc(var(--u)*1.6);padding:calc(var(--u)*1) calc(var(--u)*2.4);font:800 var(--t-s)/1 var(--f-ui);letter-spacing:.3em;text-indent:.3em;color:#fff;background:rgba(255,82,98,.9);border-radius:calc(var(--u)*1)}
.bb-ref.l{left:calc(env(safe-area-inset-left,0px) + var(--u)*16)}.bb-ref.r{right:calc(env(safe-area-inset-right,0px) + var(--u)*16)}
.bb-ref.final b{color:var(--bad)}
.bb-ref.pop{animation:bb-ref .62s ease-out forwards}
.bb-rc{position:absolute;left:50%;top:51%;width:min(calc(var(--u)*118),86vw);transform:translate(-50%,-50%);padding:calc(var(--u)*3) calc(var(--u)*5) calc(var(--u)*3);background:linear-gradient(180deg,rgba(20,26,38,.95),rgba(8,10,16,.94));
  clip-path:polygon(0 0,100% 0,100% calc(100% - var(--u)*4),calc(100% - var(--u)*4) 100%,0 100%);opacity:0;pointer-events:none}
.bb-rc::before{content:"";position:absolute;left:0;right:0;top:0;height:calc(var(--u)*.9);background:linear-gradient(90deg,var(--a),var(--brand) 50%,var(--b))}
.bb-rc.in{animation:bb-rcin .45s cubic-bezier(.2,.9,.2,1) forwards}
.bb-rc.out{animation:bb-rcout .35s ease-in forwards}
.bb-rc h4{margin:0 0 calc(var(--u)*1.6);display:flex;align-items:baseline;justify-content:center;gap:calc(var(--u)*3);font:900 italic calc(var(--u)*7)/1 var(--f-disp);letter-spacing:.04em;text-transform:uppercase;color:var(--tx)}
.bb-rc h4 small{font:800 var(--t-xs)/1 var(--f-ui);font-style:normal;letter-spacing:.3em;color:var(--brand)}
.bb-rc .row{position:relative;display:grid;grid-template-columns:1fr calc(var(--u)*34) 1fr;gap:calc(var(--u)*2);align-items:center;padding:calc(var(--u)*1.1) 0 calc(var(--u)*2);font:700 calc(var(--u)*4.1)/1 var(--f-num);font-variant-numeric:tabular-nums}
.bb-rc .row+.row{border-top:1px solid rgba(255,255,255,.08)}
.bb-rc .row b{font-weight:700;text-align:right;color:var(--a)}
.bb-rc .row b+span+b{text-align:left;color:var(--b)}
.bb-rc .row span{font:700 var(--t-xs)/1 var(--f-ui);letter-spacing:.2em;text-align:center;text-transform:uppercase;color:var(--tx3);white-space:nowrap}
.bb-rc .row.head{padding-top:0;padding-bottom:calc(var(--u)*1.4)}
.bb-rc .row.head b{font:900 italic calc(var(--u)*5)/1 var(--f-disp);text-transform:uppercase;letter-spacing:.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bb-rc .row .sp{position:absolute;left:0;right:0;bottom:calc(var(--u)*.6);height:calc(var(--u)*.7);display:flex;gap:calc(var(--u)*.8)}
.bb-rc .row .sp i{display:block;height:100%;border-radius:1px;background:var(--a);opacity:.4}
.bb-rc .row .sp i+i{background:var(--b)}
.bb-rc .row .sp i.w{opacity:1}
.bb-rc .row.nil .sp i{background:rgba(255,255,255,.18);opacity:1}

/* ---------- replay bug, commentary lower third ---------- */
.bb-replay{position:absolute;left:calc(env(safe-area-inset-left,0px) + var(--pad));top:calc(env(safe-area-inset-top,0px) + var(--u)*22);display:none;align-items:center;gap:calc(var(--u)*2);height:calc(var(--u)*8.4);padding:0 calc(var(--u)*5) 0 calc(var(--u)*3.4);background:var(--bad);color:#fff;
  font:900 italic calc(var(--u)*5)/1 var(--f-disp);letter-spacing:.1em;text-transform:uppercase;clip-path:polygon(0 0,100% 0,calc(100% - var(--u)*2.4) 100%,0 100%)}
.bb-replay i{width:calc(var(--u)*2);height:calc(var(--u)*2);border-radius:50%;background:#fff;animation:bb-blink .9s steps(2) infinite}
.bb-replay.on{display:flex;animation:bb-slidein .4s cubic-bezier(.2,.9,.2,1) both}
.bb-replay small{font:700 var(--t-xs)/1 var(--f-ui);font-style:normal;letter-spacing:.2em;opacity:.9;margin-left:calc(var(--u)*.6)}
.bb-fight.replaying .bb-top{opacity:.5}
.bb-fight.replaying::before,.bb-fight.replaying::after{content:"";position:absolute;left:0;right:0;height:calc(var(--u)*5);background:#000;opacity:.7;z-index:1}
.bb-fight.replaying::before{top:0}.bb-fight.replaying::after{bottom:0}
.bb-ticker{position:absolute;left:calc(env(safe-area-inset-left,0px) + var(--pad));bottom:calc(env(safe-area-inset-bottom,0px) + var(--u)*3);max-width:calc(100% - env(safe-area-inset-left,0px) - env(safe-area-inset-right,0px) - var(--u)*66);
  display:flex;align-items:stretch;opacity:0;filter:none}
.bb-ticker b{display:flex;align-items:center;padding:0 calc(var(--u)*3);background:var(--brand);color:var(--ink);font:900 italic calc(var(--u)*3.6)/1 var(--f-disp);letter-spacing:.14em;text-transform:uppercase;
  clip-path:polygon(0 0,100% 0,calc(100% - var(--u)*1.6) 100%,0 100%);padding-right:calc(var(--u)*4)}
.bb-ticker span{display:flex;align-items:center;padding:calc(var(--u)*2) calc(var(--u)*4) calc(var(--u)*2) calc(var(--u)*2.4);margin-left:calc(var(--u)*-1.2);background:linear-gradient(180deg,rgba(20,26,38,.92),rgba(8,10,16,.92));
  font:600 var(--t-m)/1.2 var(--f-ui);letter-spacing:.01em;color:var(--tx);clip-path:polygon(calc(var(--u)*1.6) 0,100% 0,calc(100% - var(--u)*1.6) 100%,0 100%);padding-left:calc(var(--u)*3.6);
  display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
.bb-ticker.in{animation:bb-tick 3.6s ease forwards}

@keyframes bb-blink{50%{opacity:.4}}
@keyframes bb-throb{from{transform:scale(1)}to{transform:scale(1.1)}}
@keyframes bb-rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes bb-slidein{from{opacity:0;transform:translateX(-24px)}to{opacity:1;transform:none}}
@keyframes bb-ref{0%{opacity:0;transform:scale(2.2)}18%{opacity:1;transform:scale(.95)}30%{transform:scale(1.03)}40%{transform:scale(1)}85%{opacity:1}100%{opacity:0;transform:scale(1.1)}}
@keyframes bb-rcin{from{opacity:0;transform:translate(-50%,-44%)}to{opacity:1;transform:translate(-50%,-50%)}}
@keyframes bb-rcout{to{opacity:0;transform:translate(-50%,-56%)}}
@keyframes bb-tick{0%{opacity:0;transform:translateX(-28px)}8%{opacity:1;transform:none}90%{opacity:1;transform:none}100%{opacity:0;transform:translateX(-10px)}}
@keyframes bb-callpop{0%{opacity:0;transform:scale(2.1)}12%{opacity:1;transform:scale(.94)}22%{transform:scale(1.04)}30%{transform:scale(1)}78%{opacity:1}100%{opacity:0;transform:translateY(-18px) scale(1)}}
@keyframes bb-callwarn{0%{opacity:0;transform:scale(1.8)}10%{opacity:1;transform:scale(1)}25%{opacity:.35}40%{opacity:1}55%{opacity:.35}70%{opacity:1}100%{opacity:0}}
@keyframes bb-num{0%{opacity:0;transform:translate(-50%,-50%) scale(.4)}15%{opacity:1;transform:translate(-50%,-80%) scale(1.25)}60%{opacity:1;transform:translate(-50%,-150%) scale(1)}100%{opacity:0;transform:translate(-50%,-210%) scale(.9)}}
@keyframes bb-combo{0%{opacity:0;transform:scale(1.8)}100%{opacity:1;transform:scale(1)}}
@keyframes bb-count{0%{opacity:0;transform:scale(2.6)}20%{opacity:1;transform:scale(.92)}32%{transform:scale(1.04)}42%{transform:scale(1)}78%{opacity:1}100%{opacity:0;transform:scale(1.25)}}
@keyframes bb-cardL{from{opacity:0;transform:translateX(-60vw)}to{opacity:1;transform:none}}
@keyframes bb-cardR{from{opacity:0;transform:translateX(60vw)}to{opacity:1;transform:none}}
@keyframes bb-vs{from{opacity:0;transform:scale(3)}to{opacity:1;transform:none}}
@keyframes bb-fade{to{opacity:0;transform:scale(1.06)}}
@keyframes bb-res{0%{opacity:0;transform:scale(2.4)}35%{opacity:1;transform:scale(.95)}55%{transform:scale(1.03)}100%{opacity:1;transform:scale(1)}}
@keyframes bb-cap{0%{opacity:0;transform:translateX(-50%) translateY(18px) scale(.8)}10%{opacity:1;transform:translateX(-50%) scale(1.05)}16%{transform:translateX(-50%) scale(1)}86%{opacity:1}100%{opacity:0}}
`;
