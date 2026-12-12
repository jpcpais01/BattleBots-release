/** Fight HUD + spectator control styles (injected once inside the fight root; removed with it). */
export const HUD_CSS = /* css */ `
.bb-fight{position:absolute;inset:0;pointer-events:none;font-family:'Oxanium','Chakra Petch',system-ui,sans-serif;color:#eaf2ff;overflow:hidden;-webkit-user-select:none;user-select:none;touch-action:none;
  --u:min(1vw,1.9vh);}
.bb-fight *{box-sizing:border-box}
/* ---------- top bar ---------- */
.bb-top{position:absolute;left:0;right:0;top:calc(env(safe-area-inset-top,0px) + 1.4vh);display:flex;justify-content:space-between;align-items:flex-start;padding:0 2.2vw;gap:1.4vw;transition:opacity .35s,transform .35s}
.bb-top.hide{opacity:0;transform:translateY(-30px)}
.bb-panel{position:relative;flex:1 1 0;max-width:41vw;padding:calc(var(--u)*.9) calc(var(--u)*1.6) calc(var(--u)*.9);background:linear-gradient(180deg,rgba(18,24,34,.82),rgba(9,12,18,.78));
  clip-path:polygon(0 0,calc(100% - 16px) 0,100% 16px,100% 100%,16px 100%,0 calc(100% - 16px));border-bottom:2px solid var(--ac);min-height:calc(var(--u)*7.4)}
.bb-panel.l{padding-right:calc(var(--u)*6.6)}
.bb-panel.r{padding-left:calc(var(--u)*6.6)}
.bb-panel.r{clip-path:polygon(16px 0,100% 0,100% calc(100% - 16px),calc(100% - 16px) 100%,0 100%,0 16px);text-align:right}
.bb-panel::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--ac);box-shadow:0 0 10px var(--ac)}
.bb-panel.r::before{left:auto;right:0}
.bb-who{display:flex;align-items:baseline;gap:.7em;font-weight:800;letter-spacing:.05em;font-size:calc(var(--u)*1.7);line-height:1;margin-bottom:calc(var(--u)*.55);white-space:nowrap}
.bb-panel.r .bb-who{flex-direction:row-reverse}
.bb-name{text-transform:uppercase;overflow:hidden;text-overflow:ellipsis;max-width:55%}
.bb-mk{font-size:.62em;font-weight:600;letter-spacing:.18em;color:var(--ac);opacity:.95}
.bb-pct{margin-left:auto;font-weight:600;font-size:.72em;opacity:.8;font-variant-numeric:tabular-nums}
.bb-panel.r .bb-pct{margin-left:0;margin-right:auto}
.bb-bar{position:relative;height:calc(var(--u)*1.7);background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.18);transform:skewX(-14deg);overflow:hidden}
.bb-panel.r .bb-bar{transform:skewX(14deg)}
.bb-fill,.bb-trail{position:absolute;inset:0;transform-origin:right center;will-change:transform}
.bb-panel.r .bb-fill,.bb-panel.r .bb-trail{transform-origin:left center}
.bb-fill{background:linear-gradient(180deg,#9dffb8,#25d96a 55%,#13a84c);box-shadow:0 0 12px rgba(61,245,138,.55)}
.bb-trail{background:linear-gradient(180deg,#fff2c4,#ffb441);opacity:.95}
.bb-seg{position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0,transparent calc(5% - 2px),rgba(8,10,14,.85) calc(5% - 2px),rgba(8,10,14,.85) 5%)}
.bb-en{margin-top:calc(var(--u)*.55);height:calc(var(--u)*.7);background:rgba(0,0,0,.5);border:1px solid rgba(255,255,255,.14);transform:skewX(-14deg);overflow:hidden;width:78%}
.bb-panel.r .bb-en{transform:skewX(14deg);margin-left:auto}
.bb-enf{height:100%;background:linear-gradient(90deg,#2ea8ff,#7ee0ff);box-shadow:0 0 8px #2ea8ff;transform-origin:right center;transition:none}
.bb-panel.r .bb-enf{transform-origin:left center}
.bb-panel.lowen .bb-enf{background:linear-gradient(90deg,#ff4a3a,#ff9a7a);animation:bb-blink .5s steps(2) infinite}
.bb-sil{position:absolute;top:calc(var(--u)*.7);width:calc(var(--u)*3.6);height:calc(var(--u)*5.8);opacity:.96;filter:drop-shadow(0 0 3px rgba(0,0,0,.8))}
.bb-panel.l .bb-sil{right:calc(var(--u)*1.2)}
.bb-panel.r .bb-sil{left:calc(var(--u)*1.2)}
.bb-sil g[data-k]{fill:#3df58a;stroke:rgba(0,0,0,.65);stroke-width:1}
.bb-sil g[data-k].flash{animation:bb-pulse .38s ease-in-out infinite alternate}
.bb-sil .bb-x{stroke:#fff;stroke-width:2.4;stroke-linecap:round;fill:none}
.bb-sil g[data-x]{display:none}
.bb-timer{flex:0 0 auto;min-width:calc(var(--u)*9.4);height:calc(var(--u)*7.4);display:flex;flex-direction:column;align-items:center;justify-content:center;background:rgba(10,14,20,.86);
  clip-path:polygon(14px 0,calc(100% - 14px) 0,100% 100%,0 100%);border-bottom:2px solid #8fb4ff;padding-top:calc(var(--u)*.2)}
.bb-timer b{font-size:calc(var(--u)*3.9);font-weight:800;line-height:.95;font-variant-numeric:tabular-nums;letter-spacing:.02em}
.bb-timer i{font-style:normal;font-size:calc(var(--u)*.9);letter-spacing:.3em;opacity:.6;font-weight:600}
.bb-timer.low b{color:#ff4a4a;animation:bb-pulse .5s ease-in-out infinite alternate}
/* ---------- callouts, numbers, combo ---------- */
.bb-call{position:absolute;left:0;right:0;top:21%;text-align:center;font-weight:800;font-size:calc(var(--u)*5.6);letter-spacing:.06em;font-style:italic;opacity:0;white-space:nowrap;
  text-shadow:0 3px 0 rgba(0,0,0,.65),0 0 24px rgba(0,0,0,.7);-webkit-text-stroke:1.5px rgba(0,0,0,.6);transform:skewX(-8deg)}
.bb-call.crit{color:#ffd23a;font-size:calc(var(--u)*4.2);top:13%}
.bb-call.detach{color:#ff5a3a;font-size:calc(var(--u)*7.4);top:18%}
.bb-call.warn{color:#ff3b3b;font-size:calc(var(--u)*6.2)}
.bb-call.info{color:#fff;font-size:calc(var(--u)*3.6);top:26%}
.bb-call.block{color:#7ee0ff;font-size:calc(var(--u)*4.4);top:26%}
.bb-call.ko{color:#fff;font-size:calc(var(--u)*11);top:24%}
.bb-call.pop{animation:bb-callpop 1.15s cubic-bezier(.2,.9,.2,1) forwards}
.bb-call.warn.pop{animation:bb-callwarn 1.35s ease-out forwards}
.bb-num{position:absolute;opacity:0;font-weight:800;font-size:calc(var(--u)*2.7);color:#fff;text-shadow:0 2px 0 rgba(0,0,0,.7),0 0 10px rgba(255,200,60,.6);-webkit-text-stroke:1px rgba(0,0,0,.5);transform:translate(-50%,-50%)}
.bb-num.me{color:#ff8a7a}
.bb-num.crit{color:#ffd23a;font-size:calc(var(--u)*3.8)}
.bb-num.pop{animation:bb-num .85s cubic-bezier(.15,.8,.3,1) forwards}
.bb-combo{position:absolute;top:36%;opacity:0;font-weight:800;text-shadow:0 2px 0 rgba(0,0,0,.7);line-height:.9}
.bb-combo.l{left:3.4vw}.bb-combo.r{right:3.4vw;text-align:right}
.bb-combo b{display:block;font-size:calc(var(--u)*6.8);color:#ffd23a;font-style:italic}
.bb-combo span{font-size:calc(var(--u)*1.7);letter-spacing:.25em}
.bb-combo.pop{animation:bb-combo .34s cubic-bezier(.2,1.4,.4,1) forwards}
.bb-count{position:absolute;left:0;right:0;top:30%;text-align:center;font-weight:800;font-size:calc(var(--u)*13);opacity:0;font-style:italic;text-shadow:0 5px 0 rgba(0,0,0,.6),0 0 40px rgba(130,190,255,.7)}
.bb-count.go{color:#ffd23a;font-size:calc(var(--u)*15);letter-spacing:.05em}
.bb-count.pop{animation:bb-count .85s cubic-bezier(.2,1.2,.3,1) forwards}
/* ---------- VS / result / caption ---------- */
.bb-vs{position:absolute;inset:0;display:none;align-items:center;justify-content:center;gap:2vw}
.bb-vs.in{display:flex}
.bb-vs.out{display:flex;animation:bb-fade .45s ease-in forwards}
.bb-card{flex:0 1 32vw;padding:calc(var(--u)*1.6) calc(var(--u)*2.4);background:linear-gradient(180deg,rgba(14,19,28,.92),rgba(8,10,16,.9));border-bottom:3px solid var(--ac);box-shadow:0 0 30px rgba(0,0,0,.6);
  clip-path:polygon(0 0,calc(100% - 22px) 0,100% 22px,100% 100%,22px 100%,0 calc(100% - 22px));animation:bb-cardL .6s cubic-bezier(.2,.9,.2,1) both}
.bb-card.r{text-align:right;clip-path:polygon(22px 0,100% 0,100% calc(100% - 22px),calc(100% - 22px) 100%,0 100%,0 22px);animation-name:bb-cardR}
.bb-card small{display:block;font-size:calc(var(--u)*1.2);letter-spacing:.35em;color:var(--ac);font-weight:600}
.bb-card b{display:block;font-size:calc(var(--u)*4.4);font-weight:800;letter-spacing:.04em;text-transform:uppercase;line-height:1.05;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bb-card i{font-style:normal;font-size:calc(var(--u)*1.5);letter-spacing:.3em;opacity:.8}
.bb-vstxt{font-size:calc(var(--u)*7);font-weight:800;font-style:italic;color:#ffd23a;text-shadow:0 0 22px rgba(255,190,40,.7),0 4px 0 rgba(0,0,0,.7);animation:bb-vs .7s cubic-bezier(.2,1.4,.4,1) .35s both}
.bb-result{position:absolute;left:0;right:0;top:3.5%;text-align:center;opacity:0;pointer-events:none}
.bb-result b{display:block;line-height:1;font-size:calc(var(--u)*7.6);font-weight:800;font-style:italic;letter-spacing:.08em;text-shadow:0 5px 0 rgba(0,0,0,.6),0 0 44px currentColor}
.bb-result i{display:block;font-style:normal;font-size:calc(var(--u)*2);letter-spacing:.4em;margin-top:.3em;opacity:.9;text-shadow:0 2px 0 rgba(0,0,0,.7)}
.bb-result.win{color:#ffd23a}.bb-result.lose{color:#ff5a5a}
.bb-result.in{animation:bb-res .9s cubic-bezier(.2,1.2,.3,1) forwards}
.bb-result.out{animation:bb-fade .5s ease-in forwards}
.bb-caption{position:absolute;left:50%;bottom:19%;transform:translateX(-50%);padding:calc(var(--u)*1) calc(var(--u)*2.4);font-size:calc(var(--u)*2.7);font-weight:800;font-style:italic;letter-spacing:.03em;white-space:nowrap;opacity:0;
  background:rgba(12,18,28,.86);border:2px solid #7ee0ff;border-radius:calc(var(--u)*2);color:#e8fbff;box-shadow:0 0 24px rgba(80,200,255,.5)}
.bb-caption.in{animation:bb-cap 4.2s ease forwards}
/* ---------- spectator controls ---------- */
.bb-spec{position:absolute;right:calc(env(safe-area-inset-right,0px) + var(--u)*1.6);bottom:calc(env(safe-area-inset-bottom,0px) + var(--u)*1.4);display:flex;gap:calc(var(--u)*.8);pointer-events:none;z-index:6}
.bb-sb{pointer-events:auto;touch-action:manipulation;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:calc(var(--u)*.6);min-width:max(44px,calc(var(--u)*6));height:max(40px,calc(var(--u)*4.8));padding:0 calc(var(--u)*1.4);border:0;
  background:rgba(10,14,20,.74);color:#dce9ff;font:800 calc(var(--u)*1.7)/1 'Oxanium','Chakra Petch',system-ui,sans-serif;letter-spacing:.14em;clip-path:polygon(8px 0,100% 0,calc(100% - 8px) 100%,0 100%);border-bottom:2px solid rgba(180,210,255,.5)}
.bb-sb:active{filter:brightness(1.6);transform:scale(.95)}
.bb-spec.fast .bb-sb.speed{color:#ffd23a;border-bottom-color:#ffd23a}
.bb-sb.skip i{display:block;width:0;height:0;border-left:calc(var(--u)*1.3) solid currentColor;border-top:calc(var(--u)*.8) solid transparent;border-bottom:calc(var(--u)*.8) solid transparent;margin-left:calc(var(--u)*.2)}
.bb-sb.pause u{display:block;width:calc(var(--u)*.7);min-width:4px;height:calc(var(--u)*2.2);min-height:13px;background:currentColor;text-decoration:none}
.bb-ff{position:absolute;left:0;right:0;bottom:calc(var(--u)*9);text-align:center;font-weight:800;font-size:calc(var(--u)*2.4);letter-spacing:.5em;font-style:italic;color:#ffd23a;opacity:0;text-shadow:0 2px 0 rgba(0,0,0,.7);transition:opacity .2s}
.bb-fight.skipping .bb-ff{opacity:.9;animation:bb-blink .8s steps(2) infinite}
/* ---------- rounds: ref count, break card ---------- */
.bb-timer i.rd{font-size:calc(var(--u)*1.05);letter-spacing:.2em;white-space:nowrap;opacity:.8;color:#ffd23a;margin-bottom:calc(var(--u)*.1)}
.bb-timer i.pips{display:flex;gap:calc(var(--u)*.45);margin-top:calc(var(--u)*.25);opacity:1}
.bb-timer i.pips s{display:block;width:calc(var(--u)*.9);height:calc(var(--u)*.35);background:rgba(255,255,255,.22);text-decoration:none}
.bb-timer i.pips s.on{background:#ffd23a;box-shadow:0 0 6px #ffd23a}
.bb-ref{position:absolute;top:30%;text-align:center;font-weight:800;opacity:0;line-height:.9;text-shadow:0 4px 0 rgba(0,0,0,.65),0 0 30px rgba(255,80,60,.6)}
.bb-ref b{display:block;font-size:calc(var(--u)*15);font-style:italic;color:#fff}
.bb-ref span{display:block;font-size:calc(var(--u)*1.6);letter-spacing:.4em;color:#ff9a8a;margin-top:calc(var(--u)*.5)}
.bb-ref.l{left:8vw}.bb-ref.r{right:8vw}
.bb-ref.final b{color:#ff4a4a}
.bb-ref.pop{animation:bb-ref .62s ease-out forwards}
.bb-rc{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);min-width:44vw;padding:calc(var(--u)*1.4) calc(var(--u)*2.6) calc(var(--u)*1.8);background:linear-gradient(180deg,rgba(14,19,28,.93),rgba(8,10,16,.92));
  border-top:3px solid #ffd23a;clip-path:polygon(0 0,100% 0,100% calc(100% - 18px),calc(100% - 18px) 100%,0 100%);opacity:0;pointer-events:none}
.bb-rc.in{animation:bb-rcin .45s cubic-bezier(.2,.9,.2,1) forwards}
.bb-rc.out{animation:bb-rcout .35s ease-in forwards}
.bb-rc h4{margin:0 0 calc(var(--u)*1);text-align:center;font-size:calc(var(--u)*2.1);letter-spacing:.4em;font-weight:800;color:#ffd23a;font-style:italic}
.bb-rc .row{display:grid;grid-template-columns:1fr auto 1fr;gap:calc(var(--u)*1.6);align-items:baseline;font-size:calc(var(--u)*1.75);font-variant-numeric:tabular-nums;padding:calc(var(--u)*.35) 0;border-bottom:1px solid rgba(255,255,255,.08)}
.bb-rc .row b{font-weight:800;text-align:right;color:var(--a)}
.bb-rc .row b+span+b{text-align:left;color:var(--b)}
.bb-rc .row span{font-size:.62em;letter-spacing:.3em;opacity:.65;text-align:center}
.bb-rc .row.head b{font-size:1.2em;letter-spacing:.06em}
.bb-rc .row.head span{opacity:0}
/* ---------- replay / ticker ---------- */
.bb-replay{position:absolute;left:calc(var(--u)*2.4);top:calc(var(--u)*11);display:none;align-items:center;gap:calc(var(--u)*.8);padding:calc(var(--u)*.6) calc(var(--u)*1.6);background:rgba(255,48,48,.92);color:#fff;
  font-weight:800;font-size:calc(var(--u)*2);letter-spacing:.28em;font-style:italic;clip-path:polygon(10px 0,100% 0,calc(100% - 10px) 100%,0 100%);box-shadow:0 0 22px rgba(255,60,60,.5)}
.bb-replay i{width:calc(var(--u)*1.1);height:calc(var(--u)*1.1);border-radius:50%;background:#fff;animation:bb-blink .8s steps(2) infinite}
.bb-replay.on{display:flex}
.bb-replay small{font-size:.5em;letter-spacing:.2em;opacity:.85;font-style:normal}
.bb-fight.replaying .bb-top{opacity:.55}
.bb-ticker{position:absolute;left:50%;bottom:calc(var(--u)*1.8);transform:translateX(-50%);max-width:70vw;padding:calc(var(--u)*.7) calc(var(--u)*2.2);background:linear-gradient(90deg,rgba(10,14,22,.0),rgba(10,14,22,.82) 14%,rgba(10,14,22,.82) 86%,rgba(10,14,22,0));
  font-weight:700;font-size:calc(var(--u)*1.9);letter-spacing:.06em;color:#eaf2ff;opacity:0;white-space:nowrap;text-shadow:0 2px 0 rgba(0,0,0,.6)}
.bb-ticker b{color:#ffd23a;font-weight:800;margin-right:.6em;letter-spacing:.2em;font-size:.7em}
.bb-ticker.in{animation:bb-tick 3.4s ease forwards}
@keyframes bb-blink{50%{opacity:.4}}
@keyframes bb-ref{0%{opacity:0;transform:scale(2.2)}18%{opacity:1;transform:scale(.95)}30%{transform:scale(1.03)}40%{transform:scale(1)}85%{opacity:1}100%{opacity:0;transform:scale(1.1)}}
@keyframes bb-rcin{from{opacity:0;transform:translate(-50%,-44%)}to{opacity:1;transform:translate(-50%,-50%)}}
@keyframes bb-rcout{to{opacity:0;transform:translate(-50%,-56%)}}
@keyframes bb-tick{0%{opacity:0;transform:translateX(-50%) translateY(14px)}9%{opacity:1;transform:translateX(-50%)}88%{opacity:1}100%{opacity:0}}
@keyframes bb-pulse{from{filter:brightness(1)}to{filter:brightness(2.2)}}
@keyframes bb-callpop{0%{opacity:0;transform:skewX(-8deg) scale(2.1)}12%{opacity:1;transform:skewX(-8deg) scale(.94)}22%{transform:skewX(-8deg) scale(1.04)}30%{transform:skewX(-8deg) scale(1)}78%{opacity:1}100%{opacity:0;transform:skewX(-8deg) translateY(-18px) scale(1)}}
@keyframes bb-callwarn{0%{opacity:0;transform:skewX(-8deg) scale(1.8)}10%{opacity:1;transform:skewX(-8deg) scale(1)}25%{opacity:.35}40%{opacity:1}55%{opacity:.35}70%{opacity:1}100%{opacity:0}}
@keyframes bb-num{0%{opacity:0;transform:translate(-50%,-50%) scale(.4)}15%{opacity:1;transform:translate(-50%,-80%) scale(1.25)}60%{opacity:1;transform:translate(-50%,-150%) scale(1)}100%{opacity:0;transform:translate(-50%,-210%) scale(.9)}}
@keyframes bb-combo{0%{opacity:0;transform:scale(1.8)}100%{opacity:1;transform:scale(1)}}
@keyframes bb-count{0%{opacity:0;transform:scale(2.6)}20%{opacity:1;transform:scale(.92)}32%{transform:scale(1.04)}42%{transform:scale(1)}78%{opacity:1}100%{opacity:0;transform:scale(1.25)}}
@keyframes bb-cardL{from{opacity:0;transform:translateX(-60vw)}to{opacity:1;transform:none}}
@keyframes bb-cardR{from{opacity:0;transform:translateX(60vw)}to{opacity:1;transform:none}}
@keyframes bb-vs{from{opacity:0;transform:scale(3)}to{opacity:1;transform:none}}
@keyframes bb-fade{to{opacity:0;transform:scale(1.06)}}
@keyframes bb-res{0%{opacity:0;transform:scale(2.4)}35%{opacity:1;transform:scale(.95)}55%{transform:scale(1.03)}100%{opacity:1;transform:scale(1)}}
@keyframes bb-cap{0%{opacity:0;transform:translateX(-50%) translateY(18px) scale(.8)}10%{opacity:1;transform:translateX(-50%) scale(1.05)}16%{transform:translateX(-50%) scale(1)}86%{opacity:1}100%{opacity:0}}
@keyframes bb-ready{from{box-shadow:0 0 6px rgba(255,210,60,.4),inset 0 0 14px rgba(255,210,60,.1)}to{box-shadow:0 0 24px rgba(255,210,60,.95),inset 0 0 18px rgba(255,210,60,.45)}}
`;
