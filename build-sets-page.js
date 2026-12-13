// Builds breakout-set-files.html + copies .set/.png assets from the Breakout EA backtest folder.
const fs = require('fs');
const path = require('path');

const SRC = 'C:\\Users\\Admin\\Downloads\\DATA\\Breakout EA\\Breakout EA Backtests on real ticks';
const DEST = path.join(__dirname, 'breakout-set-files');
const PAGE = path.join(__dirname, 'breakout-set-files.html');

fs.rmSync(DEST, { recursive: true, force: true });
fs.mkdirSync(DEST, { recursive: true });

const entries = fs.readdirSync(SRC, { withFileTypes: true }).filter(e => e.isDirectory());
const sets = [];

// Pull the summary numbers out of an MT5 strategy-tester report (.htm)
function parseReport(file) {
  const buf = fs.readFileSync(file);
  const raw = (buf[0] === 0xFF && buf[1] === 0xFE) ? buf.toString('utf16le') : buf.toString('utf8');
  const text = raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ');
  const num = s => {
    if (!s) return null;
    const v = parseFloat(String(s).replace(/\s/g, '').replace(/,/g, ''));
    return isNaN(v) ? null : v;
  };
  const grab = re => { const m = text.match(re); return m ? m[1] : null; };
  return {
    net:     num(grab(/Total Net Profit:\s*(-?[\d .,]+)/)),
    pf:      num(grab(/Profit Factor:\s*([\d.]+)/)),
    trades:  num(grab(/Total Trades:\s*(\d+)/)),
    winPct:  num(grab(/Profit Trades \(% of total\):\s*\d+ \(([\d.]+)%\)/)),
    sharpe:  num(grab(/Sharpe Ratio:\s*([\d.]+)/)),
    deposit: num(grab(/Initial Deposit:\s*([\d .,]+)/)),
    period:  grab(/Period:\s*\S+\s*\(([^)]+)\)/)
  };
}

for (const e of entries) {
  const dir = path.join(SRC, e.name);
  const files = fs.readdirSync(dir);
  const pick = list => {
    const exact = list.find(f => path.basename(f, path.extname(f)) === e.name);
    if (exact) return exact;
    const plain = list.find(f => !/\(\d+\)/.test(f));
    return plain || list[0];
  };
  const setFile = files.filter(f => f.toLowerCase().endsWith('.set'));
  const pngFile = files.filter(f => f.toLowerCase().endsWith('.png'));
  if (!setFile.length) continue;

  const m = e.name.match(/([-\d.]+)%roi per month\s+\+?([-\d.]+)% total roi\s+([-\d.]+)% total max dd/i);
  const featured = !m;
  const monthly = featured ? 9.0 : parseFloat(m[1]);
  const total   = featured ? 179.6 : parseFloat(m[2]);
  const dd      = featured ? 4.08 : parseFloat(m[3]);

  const slug = featured ? 'featured-10m' : `roi${monthly}-total${total}-dd${dd}`;
  const setName = slug + '.set';
  const pngName = slug + '.png';
  fs.copyFileSync(path.join(dir, pick(setFile)), path.join(DEST, setName));
  const png = pngFile.length ? pick(pngFile) : null;
  if (png) fs.copyFileSync(path.join(dir, png), path.join(DEST, pngName));
  const report = files.find(f => /\.html?$/i.test(f));
  const stats = report ? parseReport(path.join(dir, report)) : {};

  sets.push({ folder: e.name, monthly, total, dd, setName, pngName: png ? pngName : null, featured, stats });
}

const norm = sets.filter(s => !s.featured).sort((a, b) => b.monthly - a.monthly);
const feat = sets.find(s => s.featured);
const avgMonthly = (norm.reduce((a, s) => a + s.monthly, 0) / norm.length).toFixed(1);
const minDD = Math.min(...norm.map(s => s.dd));
const maxTotal = Math.max(...norm.map(s => s.total));

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function riskOf(dd) {
  if (dd <= 3) return { label: 'Conservative', cls: 'low' };
  if (dd <= 10) return { label: 'Balanced', cls: 'mid' };
  return { label: 'Aggressive', cls: 'high' };
}

const card = s => {
  const risk = riskOf(s.dd);
  const meter = Math.min(100, (s.dd / 32) * 100).toFixed(1);
  const title = `${s.monthly}% / month · ${s.dd}% max DD`;
  const st = s.stats || {};
  const deposit = (st.deposit && st.deposit > 0) ? st.deposit : 1000;
  // minimum capital = the worst drawdown in money + a 40% buffer
  // (e.g. $1,000 balance with 5% max DD = $50 -> $70 minimum)
  const minCap = Math.ceil((deposit * s.dd / 100 * 1.4) / 10) * 10;
  const MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const shortPeriod = (function (p) {
    if (!p) return '--';
    const m = p.match(/(\d{4})\.(\d{2})\.\d{2}\s*-\s*(\d{4})\.(\d{2})\.\d{2}/);
    if (!m) return p;
    const a = MON[(+m[2]) - 1], b = MON[(+m[4]) - 1];
    return m[1] === m[3] ? a + '-' + b + ' ' + m[1] : a + ' ' + m[1] + ' - ' + b + ' ' + m[3];
  })(st.period);
  const net = (st.net === null || st.net === undefined) ? null : st.net;
  const netTxt = net === null ? '--' : (net >= 0 ? '+$' : '-$') + Math.abs(net).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const pfTxt = st.pf != null ? st.pf.toFixed(2) : '--';
  const tradesTxt = st.trades != null ? st.trades : '--';
  const winTxt = st.winPct != null ? st.winPct.toFixed(1) + '%' : '--';
  return `
        <article class="sf-card reveal" data-monthly="${s.monthly}" data-total="${s.total}" data-dd="${s.dd}">
          ${s.pngName ? `<button class="sf-shot" type="button" data-img="breakout-set-files/${s.pngName}" data-title="${esc(title)}">
            <img src="breakout-set-files/${s.pngName}" alt="Equity curve: ${esc(title)}" loading="lazy">
            <span class="sf-zoom">View graph</span>
          </button>` : `<div class="sf-shot sf-shot-empty"><span>No graph</span></div>`}
          <div class="sf-body">
            <div class="sf-top">
              <div class="sf-roi"><b>${s.monthly}%</b><span>per month</span></div>
              <span class="sf-dd">DD ${s.dd}%</span>
            </div>
            <div class="sf-meter"><i style="width:${meter}%"></i></div>
            <div class="sf-grid">
              <div class="sf-cell"><span>Net Profit</span><b class="${net !== null && net >= 0 ? 'pos' : 'neg'}">${netTxt}</b></div>
              <div class="sf-cell"><span>Profit Factor</span><b>${pfTxt}</b></div>
              <div class="sf-cell"><span>Trades</span><b>${tradesTxt}</b></div>
              <div class="sf-cell"><span>Win Rate</span><b>${winTxt}</b></div>
              <div class="sf-cell"><span>Start Balance</span><b>$${deposit.toLocaleString('en-US')}</b></div>
              <div class="sf-cell" title="${esc(st.period || '')}"><span>Test Period</span><b>${shortPeriod}</b></div>
            </div>
            <div class="sf-meta">
              <span>Total <b>+${s.total}%</b></span>
              <span class="sf-tags">
                <span class="sf-risk ${risk.cls}">${risk.label}</span>
                <span class="sf-mincap" title="Minimum capital = worst drawdown in money + 40% buffer ($${deposit.toLocaleString('en-US')} backtest balance x ${s.dd}% max DD).">Min $${minCap.toLocaleString('en-US')}</span>
              </span>
            </div>
            <a class="sf-dl" href="breakout-set-files/${s.setName}" download="BreakoutEA-${s.setName}">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
              Download .set
            </a>
          </div>
        </article>`;
};

const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0, viewport-fit=cover" />
  <meta name="theme-color" content="#020B16" />
  <title>Breakout EA Set Files — EA Suite</title>
  <meta name="description" content="Breakout EA set files: real-tick backtested presets with monthly ROI, total ROI and max drawdown. Download the .set and view the equity graph." />
  <link rel="icon" type="image/png" href="founder.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,100..900&family=Space+Grotesk:wght@300..700&family=DM+Mono:wght@300;400;500&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #020B16; --bg-2: #04111E; --card: #071B2B; --card-2: #061624;
      --line: #1CDEA8; --line-dim: #117068; --grid: #183446;
      --text: #F3F7FF; --muted: #B8CCE2; --dim: #7E96AD;
      --green: #16F080; --red: #FF4D62; --gold: #D9AE63;
    }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    html { scroll-behavior: smooth; }
    body {
      background: radial-gradient(ellipse 90% 36% at 50% 0%, rgba(17,112,104,0.2), transparent 62%), var(--bg);
      color: var(--text); font-family: 'Inter', system-ui, sans-serif; font-weight: 300;
      -webkit-font-smoothing: antialiased; overflow-x: hidden; min-height: 100vh;
    }
    a { color: inherit; text-decoration: none; }
    img, svg { display: block; }
    button { font: inherit; color: inherit; background: none; border: none; cursor: pointer; }

    /* --- suite chrome --- */
    .suite-bar { position: fixed; top: 0; left: 0; right: 0; z-index: 50; height: 56px; display: flex; align-items: center;
      background: rgba(5,6,9,0.7); backdrop-filter: blur(20px) saturate(1.5); -webkit-backdrop-filter: blur(20px) saturate(1.5);
      border-bottom: 1px solid rgba(255,255,255,0.06); box-shadow: 0 10px 40px rgba(0,0,0,0.35); }
    .suite-bar::before { content: ""; position: absolute; left: 0; right: 0; bottom: -1px; height: 1px;
      background: linear-gradient(90deg, transparent, var(--line), transparent); opacity: 0.75; }
    .suite-bar-inner { width: 100%; max-width: 1440px; margin: 0 auto; padding: 0 16px; height: 100%;
      display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 14px; }
    .suite-brand { display: inline-flex; align-items: center; gap: 10px; min-width: 0; }
    .suite-brand svg { width: 24px; height: 24px; color: var(--line); filter: drop-shadow(0 0 6px rgba(28,222,168,0.42)); flex-shrink: 0; }
    .suite-brand-name { font-family: 'Space Grotesk', sans-serif; font-size: 0.72rem; font-weight: 600; letter-spacing: 0.22em; text-transform: uppercase; white-space: nowrap; }
    .suite-brand-name b { color: var(--line); font-weight: 600; }
    .suite-brand-sub { font-family: 'Inter', sans-serif; font-size: 0.56rem; letter-spacing: 0.02em; color: #9BA6B4; padding-left: 10px; border-left: 1px solid rgba(255,255,255,0.12); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .suite-tabs { display: flex; width: 100%; min-width: 0; gap: 8px; padding: 3px; border-radius: 999px; }
    .suite-tab { display: inline-flex; align-items: center; justify-content: center; gap: 8px; flex: 1 1 0; min-width: 0; padding: 8px 16px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.12); background: rgba(255,255,255,0.025); font-family: 'DM Mono', monospace; font-size: 0.64rem; letter-spacing: 0.12em; text-transform: uppercase; color: #C9CDD4; transition: 0.3s; white-space: nowrap; }
    .suite-tab:hover { color: #fff; border-color: rgba(255,255,255,0.26); }
    .suite-tab.active { color: #03110C; font-weight: 700; border-color: transparent; background: linear-gradient(135deg, #8CF7D6 0%, #1CDEA8 55%, #117068 100%); box-shadow: 0 0 20px rgba(28,222,168,0.42), inset 0 1px 0 rgba(255,255,255,0.4); }
    .suite-tab-ver { font-size: 0.52rem; padding: 1px 5px; border-radius: 4px; background: rgba(255,255,255,0.1); }
    .suite-tab.active .suite-tab-ver { background: rgba(0,0,0,0.16); }
    .suite-live { justify-self: end; display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.09); background: rgba(255,255,255,0.03); font-family: 'DM Mono', monospace; font-size: 0.62rem; letter-spacing: 0.16em; text-transform: uppercase; color: var(--muted); transition: 0.3s; white-space: nowrap; }
    .suite-live:hover { border-color: var(--line); color: var(--line); }
    .suite-live .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--green); box-shadow: 0 0 8px var(--green); animation: pulse 2s infinite; }
    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }
    @media (max-width: 760px) {
      .suite-bar-inner { grid-template-columns: 1fr; justify-items: center; }
      .suite-brand, .suite-live { display: none; }
      .suite-tab { padding: 7px 12px; font-size: 0.54rem; }
    }

    /* --- page --- */
    .page { max-width: 1240px; margin: 0 auto; padding: 120px 24px 40px; }
    .crumbs { display: flex; align-items: center; gap: 8px; font-family: 'DM Mono', monospace; font-size: 0.64rem; letter-spacing: 0.16em; text-transform: uppercase; color: var(--dim); margin-bottom: 22px; }
    .crumbs a { color: var(--line); }
    .crumbs a:hover { text-decoration: underline; }
    .crumbs span { color: var(--dim); }
    .hero-label { font-family: 'DM Mono', monospace; font-size: 0.7rem; letter-spacing: 0.2em; text-transform: uppercase; color: var(--line); margin-bottom: 12px; }
    .hero-label::before { content: "// "; color: var(--line-dim); }
    .hero-title { font-family: 'Space Grotesk', sans-serif; font-size: clamp(2.2rem, 6vw, 4rem); font-weight: 700; letter-spacing: 0.02em; line-height: 1; margin-bottom: 16px; }
    .hero-title span { background: linear-gradient(135deg, #8CF7D6, #1CDEA8 55%, #117068); -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; }
    .hero-sub { max-width: 640px; color: var(--muted); font-size: 0.95rem; line-height: 1.8; margin-bottom: 26px; }
    .hero-stats { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 34px; }
    .hstat { display: inline-flex; align-items: baseline; gap: 7px; padding: 9px 14px; border-radius: 10px; background: var(--card); border: 1px solid rgba(17,112,104,0.55); font-family: 'DM Mono', monospace; font-size: 0.68rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--dim); }
    .hstat b { font-family: 'Space Grotesk', sans-serif; font-size: 1.02rem; color: var(--text); letter-spacing: 0; }
    .hstat.mint b { color: var(--line); }
    .hstat.red b { color: var(--red); }

    /* featured strip */
    .featured-set {
      position: relative; overflow: hidden; display: grid; grid-template-columns: 1fr auto; gap: 18px; align-items: center;
      padding: 22px 24px; border-radius: 16px; margin-bottom: 36px;
      background: radial-gradient(ellipse 70% 120% at 0% 0%, rgba(28,222,168,0.12), transparent 55%), linear-gradient(170deg, #0A2637, #030D18);
      border: 1px solid rgba(28,222,168,0.55);
      box-shadow: 0 18px 50px rgba(0,0,0,0.45), 0 0 34px rgba(28,222,168,0.08);
    }
    .featured-set .fs-badge { display: inline-flex; align-items: center; gap: 7px; padding: 4px 11px; border-radius: 999px; background: rgba(28,222,168,0.1); border: 1px solid rgba(28,222,168,0.4); color: var(--line); font-family: 'DM Mono', monospace; font-size: 0.58rem; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; margin-bottom: 10px; }
    .featured-set .fs-badge i { width: 5px; height: 5px; border-radius: 50%; background: var(--green); box-shadow: 0 0 7px var(--green); animation: pulse 2s infinite; }
    .featured-set h2 { font-family: 'Space Grotesk', sans-serif; font-size: 1.25rem; font-weight: 700; margin-bottom: 6px; }
    .featured-set p { font-size: 0.86rem; color: var(--muted); line-height: 1.7; max-width: 560px; }
    .featured-set .fs-nums { display: flex; gap: 18px; flex-wrap: wrap; margin-top: 12px; font-family: 'DM Mono', monospace; font-size: 0.64rem; letter-spacing: 0.08em; text-transform: uppercase; color: var(--dim); }
    .featured-set .fs-nums b { display: block; font-family: 'Space Grotesk', sans-serif; font-size: 1.2rem; color: var(--green); margin-bottom: 2px; }
    .featured-set .fs-nums .dd b { color: var(--red); }
    .featured-set .fs-actions { display: flex; flex-direction: column; gap: 8px; }
    .featured-set .fs-graph { grid-column: 1 / -1; margin: 6px 0 0; border-radius: 12px; overflow: hidden; border: 1px solid rgba(28,222,168,0.25); background: #030D18; }
    .featured-set .fs-graph img { display: block; width: 100%; height: auto; }
    .featured-set .fs-graph figcaption { padding: 8px 12px; font-family: 'DM Mono', monospace; font-size: 0.56rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); border-top: 1px solid rgba(28,222,168,0.12); }
    .btn-solid, .btn-ghost { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 12px 20px; border-radius: 10px; font-family: 'Space Grotesk', sans-serif; font-size: 0.72rem; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; transition: 0.25s; white-space: nowrap; }
    .btn-solid { color: #02120D; background: linear-gradient(135deg, #8CF7D6, #1CDEA8 60%, #0FA67D); box-shadow: 0 6px 20px rgba(28,222,168,0.22); }
    .btn-solid:hover { filter: brightness(1.08); transform: translateY(-1px); }
    .btn-ghost { color: #8CF7D6; border: 1px solid rgba(28,222,168,0.35); background: rgba(7,27,43,0.6); }
    .btn-ghost:hover { border-color: var(--line); background: rgba(28,222,168,0.08); }
    @media (max-width: 720px) { .featured-set { grid-template-columns: 1fr; } .featured-set .fs-actions { flex-direction: row; flex-wrap: wrap; } }

    /* toolbar */
    .toolbar { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-bottom: 22px; }
    .filters { display: flex; gap: 7px; flex-wrap: wrap; }
    .sf-filter { padding: 8px 14px; border-radius: 999px; border: 1px solid rgba(28,222,168,0.2); background: rgba(7,27,43,0.6); font-family: 'DM Mono', monospace; font-size: 0.64rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--muted); transition: 0.25s; }
    .sf-filter:hover { border-color: rgba(28,222,168,0.5); color: var(--text); }
    .sf-filter.active { color: #02120D; font-weight: 700; background: linear-gradient(135deg, #8CF7D6, #1CDEA8); border-color: transparent; box-shadow: 0 0 16px rgba(28,222,168,0.3); }
    .tool-right { display: flex; align-items: center; gap: 12px; }
    .tool-count { font-family: 'DM Mono', monospace; font-size: 0.64rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); }
    .tool-count b { color: var(--line); }
    .sort-wrap { display: inline-flex; align-items: center; gap: 8px; font-family: 'DM Mono', monospace; font-size: 0.64rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); }
    .sort-wrap select { appearance: none; padding: 8px 30px 8px 12px; border-radius: 9px; border: 1px solid rgba(28,222,168,0.25); background: rgba(7,27,43,0.8) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' fill='none' stroke='%231CDEA8' stroke-width='2'%3E%3Cpath d='M1 1l4 4 4-4'/%3E%3C/svg%3E") no-repeat right 11px center; color: var(--text); font-family: 'DM Mono', monospace; font-size: 0.66rem; letter-spacing: 0.06em; cursor: pointer; }
    .sort-wrap select:focus { outline: 2px solid rgba(28,222,168,0.4); outline-offset: 2px; }

    /* cards */
    .sf-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(255px, 1fr)); gap: 18px; }
    .sf-card { display: flex; flex-direction: column; overflow: hidden; border-radius: 14px; background: linear-gradient(170deg, rgba(7,27,43,0.94), rgba(3,13,24,0.97)); border: 1px solid rgba(17,112,104,0.5); transition: transform 0.3s cubic-bezier(0.16,1,0.3,1), border-color 0.3s, box-shadow 0.3s; }
    .sf-card:hover { transform: translateY(-4px); border-color: rgba(28,222,168,0.7); box-shadow: 0 16px 40px rgba(0,0,0,0.45), 0 0 28px rgba(28,222,168,0.08); }
    .sf-shot { position: relative; display: block; width: 100%; padding: 0; background: #030D18; border-bottom: 1px solid rgba(28,222,168,0.14); cursor: zoom-in; overflow: hidden; }
    .sf-shot img { width: 100%; height: 108px; object-fit: cover; object-position: center; transition: transform 0.4s; opacity: 0.92; }
    .sf-shot:hover img { transform: scale(1.06); }
    .sf-zoom { position: absolute; right: 8px; bottom: 8px; padding: 3px 8px; border-radius: 999px; background: rgba(2,18,13,0.8); border: 1px solid rgba(28,222,168,0.4); color: #8CF7D6; font-family: 'DM Mono', monospace; font-size: 0.52rem; letter-spacing: 0.1em; text-transform: uppercase; opacity: 0; transition: 0.25s; }
    .sf-shot:hover .sf-zoom { opacity: 1; }
    .sf-shot-empty { height: 108px; display: flex; align-items: center; justify-content: center; font-family: 'DM Mono', monospace; font-size: 0.5rem; letter-spacing: 0.14em; text-transform: uppercase; color: var(--dim); }
    .sf-body { display: flex; flex-direction: column; gap: 10px; padding: 14px 14px 14px; flex: 1; }
    .sf-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
    .sf-roi b { font-family: 'Space Grotesk', sans-serif; font-size: 1.3rem; font-weight: 700; color: var(--line); }
    .sf-roi span { font-family: 'DM Mono', monospace; font-size: 0.55rem; letter-spacing: 0.1em; text-transform: uppercase; color: var(--dim); margin-left: 4px; }
    .sf-dd { font-family: 'DM Mono', monospace; font-size: 0.62rem; font-weight: 700; letter-spacing: 0.06em; color: #FF8A7A; background: rgba(255,77,98,0.08); border: 1px solid rgba(255,77,98,0.3); padding: 3px 7px; border-radius: 5px; white-space: nowrap; }
    .sf-meter { height: 5px; border-radius: 3px; background: #092032; border: 1px solid #48687C; overflow: hidden; }
    .sf-meter i { display: block; height: 100%; border-radius: 2px; background: linear-gradient(90deg, #16F080, #F2C875 55%, #FF4D62); }
    .sf-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-family: 'DM Mono', monospace; font-size: 0.6rem; letter-spacing: 0.05em; text-transform: uppercase; color: var(--dim); }
    .sf-meta b { color: var(--green); font-weight: 700; }
    .sf-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
    .sf-cell { min-width: 0; padding: 7px 9px; border-radius: 7px; background: rgba(28,222,168,0.03); border: 1px solid rgba(28,222,168,0.1); }
    .sf-cell span { display: block; font-family: 'Inter', sans-serif; font-size: 0.52rem; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--dim); margin-bottom: 2px; }
    .sf-cell b { display: block; font-family: 'Space Grotesk', sans-serif; font-size: 0.82rem; font-weight: 700; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sf-cell b.pos { color: var(--green); }
    .sf-cell b.neg { color: var(--red); }
    .sf-risk { padding: 2px 7px; border-radius: 5px; font-size: 0.52rem; font-weight: 700; letter-spacing: 0.08em; }
    .sf-risk.low { color: #16F080; background: rgba(22,240,128,0.07); border: 1px solid rgba(22,240,128,0.28); }
    .sf-risk.mid { color: #F2C875; background: rgba(242,200,117,0.07); border: 1px solid rgba(242,200,117,0.28); }
    .sf-risk.high { color: #FF7A6B; background: rgba(255,77,98,0.07); border: 1px solid rgba(255,77,98,0.3); }
    .sf-tags { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; justify-content: flex-end; }
    .sf-mincap { padding: 2px 7px; border-radius: 5px; font-family: 'Inter', sans-serif; font-size: 0.52rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #8CF7D6; background: rgba(28,222,168,0.08); border: 1px solid rgba(28,222,168,0.3); white-space: nowrap; }
    .sf-dl { display: flex; align-items: center; justify-content: center; gap: 7px; margin-top: 2px; padding: 9px; border-radius: 8px; color: #8CF7D6; border: 1px solid rgba(28,222,168,0.28); background: rgba(28,222,168,0.05); font-family: 'Space Grotesk', sans-serif; font-size: 0.68rem; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; transition: 0.25s; }
    .sf-dl:hover { border-color: var(--line); background: rgba(28,222,168,0.12); color: #C8FFEA; }

    .disclaimer { margin-top: 36px; padding: 14px 16px; border-radius: 10px; border: 1px dashed rgba(28,222,168,0.18); font-family: 'DM Mono', monospace; font-size: 0.66rem; letter-spacing: 0.04em; line-height: 1.9; color: var(--dim); }
    .disclaimer b { color: var(--muted); font-weight: 500; }

    footer { margin-top: 60px; border-top: 1px solid rgba(28,222,168,0.14); padding: 26px 24px 34px; text-align: center; }
    footer p { font-family: 'DM Mono', monospace; font-size: 0.6rem; letter-spacing: 0.1em; color: var(--dim); opacity: 0.6; line-height: 1.9; }
    footer a { color: var(--line); }

    /* lightbox */
    .sf-lightbox { position: fixed; inset: 0; z-index: 200; display: none; align-items: center; justify-content: center; background: rgba(2,7,12,0.94); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); padding: 28px; }
    .sf-lightbox.open { display: flex; }
    .sf-lb-inner { position: relative; max-width: min(1000px, 94vw); }
    .sf-lightbox img { max-width: 100%; max-height: 78vh; border-radius: 10px; border: 1px solid rgba(28,222,168,0.3); box-shadow: 0 30px 90px rgba(0,0,0,0.7); background: #030D18; }
    .sf-lb-cap { margin-top: 12px; text-align: center; font-family: 'DM Mono', monospace; font-size: 0.66rem; letter-spacing: 0.14em; text-transform: uppercase; color: #8CF7D6; }
    .sf-lb-close { position: absolute; top: -46px; right: 0; width: 38px; height: 38px; border-radius: 10px; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.14); color: #fff; font-size: 1.05rem; transition: 0.2s; }
    .sf-lb-close:hover { background: rgba(28,222,168,0.25); }

    @media (max-width: 600px) {
      .page { padding: 104px 16px 30px; }
      .hero-sub { font-size: 0.85rem; }
      .featured-set { padding: 18px; }
      .sf-grid { grid-template-columns: 1fr; }
      .toolbar { align-items: flex-start; flex-direction: column; }
    }
  </style>
</head>
<body>

  <header class="suite-bar">
    <div class="suite-bar-inner">
      <a class="suite-brand" href="index.html">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><polygon points="12 2 22 8.5 22 15.5 12 22 2 15.5 2 8.5"/><line x1="12" y1="22" x2="12" y2="15.5"/><polyline points="22 8.5 12 15.5 2 8.5"/></svg>
        <span class="suite-brand-name">I'AM <b>AHMAD KHAN</b></span>
        <span class="suite-brand-sub">developed successfully profitable systems and tools over the past years</span>
      </a>
      <div class="suite-tabs" role="tablist" aria-label="Switch between EA websites">
        <a class="suite-tab" href="index.html#site-amrax" role="tab">AMRAX <span class="suite-tab-ver">v2.0</span></a>
        <a class="suite-tab active" href="index.html#site-breakout" role="tab" aria-selected="true">BREAKOUT EA <span class="suite-tab-ver">v1.0</span></a>
      </div>
      <a class="suite-live" href="index.html#bk-live-monitoring"><span class="dot"></span>Live Accounts</a>
    </div>
  </header>

  <main class="page">
    <div class="crumbs"><a href="index.html#site-breakout">Breakout EA</a><span>/</span>Set Files</div>

    <p class="hero-label">Real-tick backtested presets</p>
    <h1 class="hero-title">Breakout EA <span>Set Files</span></h1>
    <p class="hero-sub">Har set file real ticks par backtest hui hai. Neeche har preset ka monthly ROI, total return, max drawdown, equity graph aur ready-to-download .set file available hai - apna risk profile chunein aur seedha MT5 mein load karein.</p>

    <div class="hero-stats">
      <span class="hstat mint"><b>${norm.length}</b> Set files</span>
      <span class="hstat"><b>${avgMonthly}%</b> Avg / month</span>
      <span class="hstat red"><b>${minDD}%</b> Lowest DD</span>
      <span class="hstat"><b>+${maxTotal}%</b> Best total</span>
    </div>

    ${feat ? `
    <div class="featured-set">
      <div>
        <span class="fs-badge"><i></i>Top set file</span>
        <h2>Top and best set file</h2>
        <p>The full-year real-tick test: average ~9% per month, minimum ~2% per month, only 4.08% max equity drawdown - the profile I use as the default recommendation.</p>
        <div class="fs-nums">
          <span><b>9%</b>Avg / month</span>
          <span><b>+179.6%</b>Total return</span>
          <span class="dd"><b>4.08%</b>Max drawdown</span>
          <span><b>$60</b>Min capital</span>
          <span><b>5.14</b>Profit factor</span>
          <span><b>78.7%</b>Win rate</span>
          <span><b>$1,000</b>Start balance</span>
          <span><b>Jan-Dec 2026</b>Test period</span>
        </div>
      </div>
      <div class="fs-actions">
        <a class="btn-solid" href="breakout-set-files/${feat.setName}" download="BreakoutEA-${feat.setName}">Download .set</a>
      </div>
      ${feat.pngName ? `<figure class="fs-graph">
        <img src="breakout-set-files/${feat.pngName}" alt="Equity curve - Top set file, 10-month real-tick backtest" loading="lazy">
        <figcaption>Equity curve · 10-month real-tick backtest · XAUUSD</figcaption>
      </figure>` : ''}
    </div>` : ''}

    <div class="toolbar">
      <div class="filters" role="group" aria-label="Filter set files">
        <button class="sf-filter active" data-filter="all">All</button>
        <button class="sf-filter" data-filter="low">Conservative · DD ≤ 3%</button>
        <button class="sf-filter" data-filter="mid">Balanced · DD 3-10%</button>
        <button class="sf-filter" data-filter="high">Aggressive · DD 10%+</button>
      </div>
      <div class="tool-right">
        <span class="tool-count"><b id="sfCount">${norm.length}</b> shown</span>
        <label class="sort-wrap">Sort
          <select id="sfSort" aria-label="Sort set files">
            <option value="roi">Monthly ROI ↓</option>
            <option value="dd">Max DD ↑</option>
            <option value="total">Total ROI ↓</option>
          </select>
        </label>
      </div>
    </div>

    <div class="sf-grid" id="sfGrid">${norm.map(card).join('')}
    </div>

    <div class="disclaimer"><b>Note:</b> All numbers come from real-tick strategy-tester reports on XAUUSD · M5. Past performance is not a guarantee of future results - always start on a demo account and pick the set that matches your risk tolerance. .set files load in MT5 via the EA inputs → Load.</div>
  </main>

  <footer>
    <p>&copy; 2026 BREAKOUT EA · Built by Ahmad Khan · <a href="index.html#site-breakout">Back to Breakout EA site</a><br>Trading involves substantial risk of loss. Not financial advice.</p>
  </footer>

  <div class="sf-lightbox" id="sfLightbox" role="dialog" aria-modal="true" aria-label="Equity graph viewer">
    <div class="sf-lb-inner">
      <button class="sf-lb-close" type="button" aria-label="Close">✕</button>
      <img id="sfLightboxImg" alt="" />
      <p class="sf-lb-cap" id="sfLightboxCap"></p>
    </div>
  </div>

  <script>
    (function () {
      var grid = document.getElementById('sfGrid');
      var cards = Array.prototype.slice.call(grid.children);
      var chips = Array.prototype.slice.call(document.querySelectorAll('.sf-filter'));
      var sortSel = document.getElementById('sfSort');
      var countEl = document.getElementById('sfCount');
      var filter = 'all';

      function apply() {
        var shown = 0;
        cards.forEach(function (c) {
          var dd = parseFloat(c.getAttribute('data-dd'));
          var ok = filter === 'all' ||
            (filter === 'low' && dd <= 3) ||
            (filter === 'mid' && dd > 3 && dd <= 10) ||
            (filter === 'high' && dd > 10);
          c.style.display = ok ? '' : 'none';
          if (ok) shown++;
        });
        countEl.textContent = shown;
      }

      function sort() {
        var v = sortSel.value;
        cards.slice().sort(function (a, b) {
          if (v === 'roi') return parseFloat(b.getAttribute('data-monthly')) - parseFloat(a.getAttribute('data-monthly'));
          if (v === 'dd') return parseFloat(a.getAttribute('data-dd')) - parseFloat(b.getAttribute('data-dd'));
          return parseFloat(b.getAttribute('data-total')) - parseFloat(a.getAttribute('data-total'));
        }).forEach(function (c) { grid.appendChild(c); });
      }

      chips.forEach(function (ch) {
        ch.addEventListener('click', function () {
          chips.forEach(function (x) { x.classList.remove('active'); });
          ch.classList.add('active');
          filter = ch.getAttribute('data-filter');
          apply();
        });
      });
      sortSel.addEventListener('change', function () { sort(); apply(); });
      sort();
      apply();

      // lightbox
      var lb = document.getElementById('sfLightbox');
      var lbImg = document.getElementById('sfLightboxImg');
      var lbCap = document.getElementById('sfLightboxCap');
      grid.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('.sf-shot') : null;
        if (!btn) return;
        lbImg.src = btn.getAttribute('data-img');
        lbImg.alt = btn.getAttribute('data-title');
        lbCap.textContent = btn.getAttribute('data-title');
        lb.classList.add('open');
      });
      lb.addEventListener('click', function (e) {
        if (e.target === lb || e.target.classList.contains('sf-lb-close')) lb.classList.remove('open');
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') lb.classList.remove('open');
      });
    })();
  </script>

</body>
</html>
`;

fs.writeFileSync(PAGE, html, 'utf8');
console.log('copied', sets.length, 'sets; featured:', !!feat, '| page written:', PAGE);
console.log('avg monthly', avgMonthly, '| min dd', minDD, '| max total', maxTotal);
