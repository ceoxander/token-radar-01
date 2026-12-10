// Token Radar — static dashboard, no network.
// Reads window.RADAR from the data.js main.ts writes beside dashboard/, renders the ranked board, a
// detail drawer for every protocol and the farm plan. The valuation and farm-plan functions below
// mirror lib/model.ts line for line, so the page can show its own recomputation beside the data.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('app');
  if (!DATA || !app) {
    if (app) app.textContent = 'The radar data did not load: run main.ts to write data.js beside dashboard/.';
    return;
  }

  var state = {
    q: '',
    category: 'all',
    chain: 'all',
    watchlist: false,
    tab: 'pre-token',
    sort: 'implied',
    dir: -1,
    selected: null
  };

  // ------------------------------------------------------------ formatting
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    var a = Math.abs(n);
    if (a >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + Math.round(n);
  }
  function fmtUsdFull(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 730) return (days / 365).toFixed(1) + 'y';
    if (days >= 365) return '1y ' + Math.round((days - 365) / 30) + 'm';
    if (days >= 30) return Math.round(days / 30) + 'mo';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtGrowth(n) {
    if (n === null || n === undefined) return 'no 7d print';
    return fmtPct(n) + ' 7d';
  }
  function chainLine(r) {
    if (!r.chains || r.chains.length === 0) return 'unnamed chain';
    return r.chains.slice(0, 3).join(' · ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '');
  }
  // ------------------------------------------------------------ the model, mirrored
  function clampNum(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
  function fitMultiple(row, fit, m) {
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var growth = clampNum(row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d, m.growth_floor, m.growth_cap) / 100;
    var logTvl = clampNum(Math.log(Math.max(row.tvl_usd, 1)), fit.winsor.log_tvl_min, fit.winsor.log_tvl_max);
    var logAge = clampNum(Math.log(Math.max(age / 365, 1e-6)), fit.winsor.log_age_min, fit.winsor.log_age_max);
    return Math.exp(fit.coefficients.intercept + fit.coefficients.log_tvl * logTvl + fit.coefficients.growth * growth + fit.coefficients.log_age * logAge);
  }
  function priorMultiple(row, m) {
    var growth = clampNum(row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d, m.growth_floor, m.growth_cap) / 100;
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    return m.base_multiple * (1 + growth * m.growth_weight) * maturity;
  }
  function blendedMultiple(row, m) {
    var fit = DATA.model_fit;
    var fitM = clampNum(fitMultiple(row, fit, m), 1e-4, 10);
    var priorM = clampNum(priorMultiple(row, m), 1e-4, 10);
    var mlt = Math.exp(0.65 * Math.log(fitM) + 0.35 * Math.log(priorM));
    return clampNum(mlt, 0.005, 2.0);
  }
  function impliedOf(row, m) {
    var growth = Math.min(m.growth_cap, Math.max(m.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * m.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? m.unknown_age_days : row.age_days;
    var maturity = m.maturity_floor + (Math.min(Math.max(age, 0), m.maturity_days) / m.maturity_days) * m.maturity_range;
    var blended = blendedMultiple(row, m);
    return {
      base: row.tvl_usd * m.base_multiple,
      growth: growth,
      growthMult: growthMult,
      maturity: maturity,
      fitMult: fitMultiple(row, DATA.model_fit, m),
      priorMult: priorMultiple(row, m),
      blendedMult: blended,
      implied: Math.max(1, Math.round(row.tvl_usd * blended))
    };
  }

  function capitalFor(tvl) {
    if (tvl >= 5e9) return 250;
    if (tvl >= 1e9) return 150;
    if (tvl >= 1e8) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    if (age === null || age === undefined) return 30;
    if (age < 180) return 60;
    if (age < 365) return 45;
    return 30;
  }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase();
    var name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) {
      return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open through the next points snapshot.';
    }
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0 || c.indexOf('farm') >= 0) {
      return "Provide $" + capital + " of liquidity to " + name + "'s main pool on " + chain + ' and leave it in range for the next snapshot.';
    }
    if (c.indexOf('bridge') >= 0) {
      return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds once inside its app.';
    }
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) {
      return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the liquid receipt in the same wallet.';
    }
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0 || c.indexOf('basis') >= 0) {
      return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small, fully hedged position.';
    }
    if (c.indexOf('prediction') >= 0) {
      return 'Fund $' + capital + ' and place one market position on ' + name + ', keeping the receipt in your farm wallet.';
    }
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0 || c.indexOf('vault') >= 0) {
      return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the vault shares through the next snapshot.';
    }
    if (c.indexOf('stable') >= 0) {
      return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + ' and hold the balance.';
    }
    if (c.indexOf('rwa') >= 0) {
      return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it in the farm wallet.';
    }
    if (c.indexOf('insurance') >= 0) {
      return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy active for the season.';
    }
    if (c.indexOf('chain') >= 0) {
      return "Bridge $" + capital + ' of USDC onto ' + chain + " through " + name + "'s canonical route and use one app on the chain.";
    }
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open through the next snapshot.';
  }
  function farmSteps(p) {
    var chain = p.chains && p.chains.length ? p.chains[0] : 'its main chain';
    var spread = p.chains && p.chains.length > 1 ? chain + ' (' + p.chains.length + ' chains)' : chain;
    var capital = capitalFor(p.tvl_usd);
    var hold = holdDaysFor(p.age_days);
    var cadence = p.watchlist ? 'one qualifying action each week' : 'one qualifying action every two weeks';
    return [
      {
        text: 'Set aside a fresh wallet for ' + p.name + ' that holds only the funds you plan to farm, and keep its seed phrase offline.',
        cost: 'under $3 of gas for the first transaction',
        time: '5 minutes'
      },
      {
        text: actionFor(p, capital, chain),
        cost: '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas',
        time: '15 minutes to set up'
      },
      {
        text: 'Make ' + cadence + ', such as a deposit, a borrow, a swap or a vote, so the wallet has more than one dated interaction.',
        cost: 'about $2 of gas a week',
        time: '10 minutes a week'
      },
      {
        text: 'Hold the position for at least ' + hold + ' days on ' + spread + ' so the activity lands in more than one snapshot.',
        cost: 'the $' + capital + ' stays in the position',
        time: hold + ' days'
      },
      {
        text: "Save a screenshot of every transaction and check " + p.name + "'s own site or social account for its official points or claim page, never a link from a reply.",
        cost: 'no fee to check, and never pay to claim',
        time: '10 minutes'
      },
      {
        text: 'Log the wallet, the dates and the amount in a farm journal, then unwind or roll the position into the next protocol on the board.',
        cost: 'nothing but the log, plus gas to withdraw',
        time: '5 minutes to log, 10 to unwind'
      }
    ];
  }

  // ------------------------------------------------------------ DOM helpers
  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) {
        child.forEach(function (c) { if (c) node.appendChild(c); });
      } else if (typeof child === 'string') {
        node.appendChild(document.createTextNode(child));
      } else {
        node.appendChild(child);
      }
    }
    return node;
  }

  // ------------------------------------------------------------ filters and hash
  function readHash() {
    var raw = window.location.hash.replace(/^#/, '');
    if (!raw) return;
    var p = new URLSearchParams(raw);
    if (p.get('q')) state.q = p.get('q');
    if (p.get('category')) state.category = p.get('category');
    if (p.get('chain')) state.chain = p.get('chain');
    if (p.get('watchlist') === '1') state.watchlist = true;
    if (p.get('tab') === 'live') state.tab = 'live';
    if (p.get('sort')) state.sort = p.get('sort');
    if (p.get('dir') === '1') state.dir = 1;
    if (p.get('p')) state.selected = p.get('p');
  }
  function writeHash() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category !== 'all') p.set('category', state.category);
    if (state.chain !== 'all') p.set('chain', state.chain);
    if (state.watchlist) p.set('watchlist', '1');
    if (state.tab === 'live') p.set('tab', 'live');
    if (state.sort !== 'implied') p.set('sort', state.sort);
    if (state.dir !== -1) p.set('dir', String(state.dir));
    if (state.selected) p.set('p', state.selected);
    var next = p.toString();
    window.history.replaceState(null, '', next ? '#' + next : window.location.pathname + window.location.search);
  }

  function matches(r) {
    if (state.watchlist && !r.watchlist) return false;
    if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
    if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
    var q = state.q.trim().toLowerCase();
    if (!q) return true;
    var hay = [r.name, r.slug, r.category || '', (r.chains || []).join(' ')].join(' ').toLowerCase();
    return hay.indexOf(q) >= 0;
  }
  function visibleRows() {
    if (state.tab === 'live') {
      return DATA.live.filter(function (r) {
        if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
        if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
        var q = state.q.trim().toLowerCase();
        if (!q) return true;
        return [r.name, r.slug, r.category || '', (r.chains || []).join(' ')].join(' ').toLowerCase().indexOf(q) >= 0;
      });
    }
    return DATA.rows.filter(matches);
  }
  function sorted(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null || a.change_7d === undefined ? -Infinity : a.change_7d; bv = b.change_7d === null || b.change_7d === undefined ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null || a.age_days === undefined ? Infinity : a.age_days; bv = b.age_days === null || b.age_days === undefined ? Infinity : b.age_days; }
      else if (key === 'rank') { av = a.rank; bv = b.rank; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
    });
  }

  // ------------------------------------------------------------ sections
  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' },
        el('span', { class: 'radar-mark', 'aria-hidden': 'true' }),
        el('div', { class: 'brand-copy' },
          el('span', { class: 'brand-name', text: 'TOKEN RADAR' }),
          el('span', { class: 'brand-sub', text: 'Pre-token launch intelligence · static dashboard' })
        )
      ),
      el('div', { class: 'top-meta' },
        el('span', { class: 'pill' }, el('span', { class: 'dot' }), 'SNAPSHOT ' + DATA.as_of),
        el('span', { class: 'pill', text: DATA.model_version.toUpperCase() + ' MODEL' }),
        el('span', { class: 'pill amber' }, el('span', { class: 'dot' }), DATA.universe_size + ' PROTOCOLS SCANNED')
      )
    );
  }

  function hero() {
    var top = DATA.rows[0];
    return el('section', { class: 'hero' },
      el('div', null,
        el('div', { class: 'eyebrow', text: 'DEFILLAMA PROTOCOL INDEX · ' + DATA.as_of }),
        el('h1', null, 'The launch board.', el('br'), el('em', { text: DATA.watchlist_size + ' names. ' }), 'One radar.'),
        el('p', { class: 'hero-deck' },
          'A protocol with no token yet is a launch still to come. We rank ',
          el('b', { text: DATA.board_size + ' pre-token protocols' }),
          ' by what their launch would be worth if the record stayed as it is: TVL, seven-day growth and the time already spent with no token. The ',
          el('b', { text: DATA.watchlist_size + '-name watchlist' }),
          ' is the floor, not the ceiling; ',
          el('b', { text: String(DATA.early_size) }),
          ' larger protocols below the floor ride along in the early radar.',
          top ? el('span', { class: 'muted', text: ' Top of the board: ' + top.name + ' at ' + fmtUsd(top.implied_value_usd) + '.' }) : null
        )
      ),
      el('div', { class: 'stats' },
        el('div', { class: 'stat hi' }, el('b', null, String(DATA.watchlist_size), el('small', { text: ' / ' + DATA.watchlist_size })), el('span', { text: 'watchlist covered' })),
        el('div', { class: 'stat' }, el('b', { text: String(DATA.board_size) }), el('span', { text: 'pre-token rows scored' })),
        el('div', { class: 'stat' }, el('b', { text: String(DATA.early_size) }), el('span', { text: 'below-floor early rows' })),
        el('div', { class: 'stat' }, el('b', { text: String(DATA.live_size) }), el('span', { text: 'live-token set aside' }))
      )
    );
  }

  function signalCard(r, i) {
    return el('button', { class: 'signal' + (i === 0 ? ' signal-lead' : ''), type: 'button', onclick: function () { openDetail(r.slug); } },
      el('div', { class: 'signal-top' },
        el('span', { class: 'signal-rank', text: 'RANK ' + String(r.rank).padStart(3, '0') }),
        el('span', { class: 'signal-meta', text: r.category || 'Other' })
      ),
      el('div', { class: 'signal-name', text: r.name }),
      el('div', { class: 'signal-val', text: fmtUsd(r.implied_value_usd) }),
      el('div', { class: 'signal-foot' },
        el('span', { text: 'TVL ' + fmtUsd(r.tvl_usd) }),
        el('span', { class: (r.change_7d === null || r.change_7d >= 0) ? 'pos' : 'neg', text: fmtGrowth(r.change_7d) })
      )
    );
  }

  function signals() {
    var list = DATA.rows.slice(0, 3);
    if (list.length === 0) return null;
    return el('section', { class: 'signals' }, list.map(signalCard));
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (all, r) { return all.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', value: state.q, placeholder: 'Search protocol, ticker, sector or chain', 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var category = el('select', { id: 'category', 'aria-label': 'Filter by sector' },
      el('option', { value: 'all', text: 'All sectors' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    category.addEventListener('change', function () { state.category = category.value; writeHash(); render(); });
    var chain = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chain.addEventListener('change', function () { state.chain = chain.value; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token board', onclick: function () { state.tab = 'pre-token'; writeHash(); render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token book', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    var watch = el('button', { class: 'toggle', type: 'button', 'aria-pressed': state.watchlist ? 'true' : 'false', onclick: function () { state.watchlist = !state.watchlist; writeHash(); render(); } },
      el('span', { class: 'switch', 'aria-hidden': 'true' }), 'Watchlist only');
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Sector' }), category),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chain),
      el('div', { class: 'field' }, el('span', { class: 'label', text: 'Book' }), el('div', { class: 'seg' }, pre, live)),
      el('div', { class: 'field' }, el('span', { class: 'label', text: 'Scope' }), watch),
      el('span', { class: 'count' },
        el('b', { text: String(visibleRows().length) }),
        ' / ' + (state.tab === 'live' ? DATA.live.length : DATA.rows.length) + ' rows'
      )
    );
  }

  function chip(label, quiet, clear) {
    return el('span', { class: 'chip' + (quiet ? ' quiet' : '') }, label,
      clear ? el('button', { type: 'button', 'aria-label': 'Remove filter ' + label, text: '\u00d7', onclick: clear }) : null
    );
  }
  function chips() {
    var list = [];
    if (state.q) list.push(chip('“' + state.q + '”', false, function () { state.q = ''; writeHash(); render(); }));
    if (state.category !== 'all') list.push(chip(state.category, false, function () { state.category = 'all'; writeHash(); render(); }));
    if (state.chain !== 'all') list.push(chip(state.chain, false, function () { state.chain = 'all'; writeHash(); render(); }));
    if (state.watchlist) list.push(chip('Watchlist only', false, function () { state.watchlist = false; writeHash(); render(); }));
    if (list.length === 0) {
      list.push(chip('Watchlist floor: ' + DATA.watchlist_size + ' names', true, null));
      list.push(chip('Early radar: ' + DATA.early_size + ' below the floor', true, null));
      list.push(chip('Model: TVL × growth × maturity', true, null));
    } else {
      list.push(el('button', { class: 'btn', type: 'button', text: 'Clear all', onclick: function () {
        state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchlist = false; state.tab = 'pre-token'; writeHash(); render();
      } }));
    }
    return el('div', { class: 'chips' }, list);
  }

  function sortHeader(key, label) {
    var active = state.sort === key;
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = key === 'name' ? 1 : -1; }
        writeHash(); render();
      } },
        label,
        active ? el('span', { class: 'sort', 'aria-hidden': 'true', text: state.dir < 0 ? '\u2193' : '\u2191' }) : null
      )
    );
  }

  function boardTable() {
    var list = sorted(visibleRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h3', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear one chip, or search a sector such as Lending, RWA or Risk Curators to bring the board back.' }),
        el('button', { class: 'btn primary', type: 'button', text: 'Reset the board', onclick: function () {
          state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchlist = false; writeHash(); render();
        } })
      ));
    }
    var max = DATA.rows.length ? DATA.rows[0].implied_value_usd : 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growthClass = r.change_7d === null || r.change_7d === undefined ? 'dim' : r.change_7d >= 0 ? 'pos' : 'neg';
      var selected = state.selected === r.slug;
      var tr = el('tr', {
        'data-selected': selected ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', null, el('span', { class: 'rank' + (r.rank <= 3 ? ' top' : ''), text: String(r.rank).padStart(3, '0') })),
        el('td', null, el('div', { class: 'who' },
          el('b', { text: r.name }),
          el('span', { text: chainLine(r) })
        )),
        el('td', null, el('span', { class: 'sector' }, el('i', { 'aria-hidden': 'true' }), r.category || 'Other')),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: fmtPct(r.change_7d) }),
        el('td', { class: 'num ' + (r.age_days === null ? 'dim' : ''), text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('b', { text: fmtUsd(r.implied_value_usd) }),
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' }))
        )),
        el('td', null, el('span', { class: 'badge ' + (r.watchlist ? 'floor' : 'early'), text: r.watchlist ? 'watchlist' : 'early radar' }))
      );
      tbody.appendChild(tr);
    });
    return el('section', { class: 'panel' },
      el('div', { class: 'panel-head' },
        el('div', null, el('h2', { text: 'Pre-token launch board' }), el('p', { text: 'Ranked by implied launch value. Select a row for the valuation walk and the farm plan.' })),
        el('p', { text: 'Sort any column · click a row' })
      ),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'Rank is the model\u2019s claim, not the page order. Implied value is an estimate, not a price or a promise.' }),
          el('thead', null, el('tr', null,
            sortHeader('rank', 'Rank'),
            sortHeader('name', 'Protocol'),
            el('th', { scope: 'col', text: 'Sector' }),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Scope' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var list = sorted(visibleRows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h3', { text: 'No live protocol matches' }),
        el('p', { text: 'The live book is the top protocols whose token already trades; clear a filter to see it again.' })
      ));
    }
    var tbody = el('tbody');
    list.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('span', { class: 'rank', text: 'live' })),
        el('td', null, el('div', { class: 'who' }, el('b', { text: r.name }), el('span', { text: chainLine(r) }))),
        el('td', null, el('span', { class: 'sector' }, el('i', { 'aria-hidden': 'true' }), r.category || 'Other')),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d === null || r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'badge', text: 'token trades' }))
      ));
    });
    return el('section', { class: 'panel' },
      el('div', { class: 'panel-head' },
        el('div', null, el('h2', { text: 'Live token book' }), el('p', { text: 'A token that already trades has a market value, not a model value. These are set aside, never mixed into the ranking.' }))
      ),
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { text: 'The top ' + DATA.live_size + ' live-token protocols by market cap, straight from the snapshot.' }),
          el('thead', null, el('tr', null,
            el('th', { scope: 'col', text: 'Status' }),
            el('th', { scope: 'col', text: 'Protocol' }),
            el('th', { scope: 'col', text: 'Sector' }),
            el('th', { scope: 'col', text: 'TVL' }),
            el('th', { scope: 'col', text: '7d' }),
            el('th', { scope: 'col', text: 'Market cap' }),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    var m = DATA.model;
    return el('section', { class: 'panel model' },
      el('div', null,
        el('h2', { text: 'How the radar values a launch' }),
        el('p', { text: 'Every pre-token protocol runs through the same peer-trained model. No protocol name is special-cased, no row is hand-picked, and the page recomputes each score from the snapshot figures shown beside it.' }),
        el('div', { class: 'formula' },
          'implied <span>=</span> round( tvl_usd <span>×</span> blend( fit_multiple, prior_multiple ) ),  fit = Huber IRLS over live peers,  prior = ' + m.base_multiple + ' <span>×</span> (1 + growth <span>×</span> ' + m.growth_weight + ') <span>×</span> maturity,  blend = fit^0.65 \u00d7 prior^0.35'
        ),
        el('p', { text: 'The fit is trained on ' + (DATA.model_fit ? DATA.model_fit.training_n : 0) + ' live peers and shrunk toward the house prior. Held-out validation: Spearman ' + (DATA.model_fit ? DATA.model_fit.holdout.mean_spearman.toFixed(2) : 'n/a') + ', median log error ' + (DATA.model_fit ? DATA.model_fit.holdout.mean_median_log_error.toFixed(2) : 'n/a') + ', within 2\u00d7 ' + (DATA.model_fit ? DATA.model_fit.holdout.mean_within_2x_pct.toFixed(0) + '%' : 'n/a') + '. Each row carries an 80% bootstrap interval from ' + (DATA.model_fit ? DATA.model_fit.bootstrap.samples : 0) + ' resamples.' })
      ),
      el('div', { class: 'constants' },
        el('div', { class: 'constant' }, el('b', { text: String(m.base_multiple) }), el('span', { text: 'base multiple on TVL' })),
        el('div', { class: 'constant' }, el('b', { text: String(m.growth_weight) }), el('span', { text: 'growth weight' })),
        el('div', { class: 'constant' }, el('b', { text: String(m.maturity_floor) + '\u2013' + (m.maturity_floor + m.maturity_range).toFixed(1) }), el('span', { text: 'maturity band' })),
        el('div', { class: 'constant' }, el('b', { text: m.maturity_days / 365 + 'y' }), el('span', { text: 'maturity horizon' }))
      ),
      el('p', { text: 'Universe accounting: ' + (DATA.universe ? DATA.universe.total : DATA.universe_size) + ' protocols scanned \u00b7 ' + (DATA.universe ? DATA.universe.pre_token_total : 0) + ' pre-token \u00b7 ' + DATA.board_size + ' ranked \u00b7 ' + (DATA.universe ? DATA.universe.pre_token_held_back : 0) + ' held back \u00b7 ' + (DATA.universe ? DATA.universe.live_total : DATA.live_size) + ' live \u00b7 ' + DATA.live_size + ' shown.' })
    );
  }

  function footer() {
    return el('footer', { class: 'foot' },
      el('p', { text: 'Data: ' + DATA.source + '. The snapshot is a sealed record, not a live feed. Implied value is the entry\u2019s own model, never a make.fun claim, and nothing here is financial advice. Farm plans are illustrative; check each protocol\u2019s official channels before moving funds.' }),
      el('p', { text: DATA.model_version + ' · offline static build · ' + DATA.as_of })
    );
  }

  // ------------------------------------------------------------ detail
  var dialog = el('dialog', { class: 'detail', 'aria-labelledby': 'detail-title', tabindex: '-1' });
  dialog.addEventListener('close', function () { if (state.selected) { state.selected = null; writeHash(); } });
  dialog.addEventListener('click', function (e) { if (e.target === dialog) dialog.close(); });

  function openDetail(slug) {
    var row = null;
    for (var i = 0; i < DATA.rows.length; i++) if (DATA.rows[i].slug === slug) row = DATA.rows[i];
    if (!row) return;
    state.selected = slug;
    writeHash();
    var calc = impliedOf(row, DATA.model);
    var steps = row.farm_steps || [];
    var fit = DATA.model_fit;
    dialog.textContent = '';

    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('div', { class: 'detail-kicker', text: 'RANK ' + String(row.rank).padStart(3, '0') + ' / ' + DATA.board_size + ' · ' + (row.watchlist ? 'WATCHLIST FLOOR' : 'EARLY RADAR') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'detail-sub', text: (row.category || 'Other') + ' · ' + chainLine(row) + ' · first listed ' + (row.listed_at || 'unknown') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close protocol detail', text: '\u00d7', onclick: function () { dialog.close(); } })
    ));

    var body = el('div', { class: 'detail-body' },
      el('div', { class: 'detail-value' },
        el('div', null, el('b', { text: fmtUsd(row.implied_value_usd) }), el('span', { text: 'Implied launch value · ' + DATA.model_version + ' · 80% interval ' + fmtUsd(row.implied_low_usd) + '\u2013' + fmtUsd(row.implied_high_usd) })),
        el('span', { class: 'badge ' + (row.watchlist ? 'floor' : 'early'), text: row.watchlist ? 'on the watchlist' : 'early radar' })
      ),
      el('div', { class: 'detail-grid' },
        el('div', { class: 'detail-cell' }, el('span', { text: 'TVL' }), el('b', { text: fmtUsd(row.tvl_usd) })),
        el('div', { class: 'detail-cell' }, el('span', { text: '7-day growth' }), el('b', { class: (row.change_7d === null || row.change_7d >= 0) ? 'pos' : 'neg', text: fmtPct(row.change_7d) })),
        el('div', { class: 'detail-cell' }, el('span', { text: 'Age, no token' }), el('b', { text: fmtAge(row.age_days) })),
        el('div', { class: 'detail-cell' }, el('span', { text: 'Chains' }), el('b', { text: String((row.chains || []).length) }))
      ),
      el('section', { class: 'detail-section' },
        el('h3', null, 'Valuation walk', el('span', { text: 'SAME FUNCTION AS board.json' })),
        el('div', { class: 'walk' },
          el('div', { class: 'walk-row' },
            el('div', null, el('span', { text: 'TVL × base multiple' }), el('small', { text: fmtUsd(row.tvl_usd) + ' × ' + DATA.model.base_multiple })),
            el('b', { text: fmtUsdFull(calc.base) })
          ),
          el('div', { class: 'walk-row' },
            el('div', null, el('span', { text: 'Growth multiplier' }), el('small', { text: 'clamp(' + fmtPct(calc.growth) + ', ' + DATA.model.growth_floor + ', ' + DATA.model.growth_cap + ') × ' + DATA.model.growth_weight + ' weight' })),
            el('b', { text: '×' + calc.growthMult.toFixed(2) })
          ),
          el('div', { class: 'walk-row' },
            el('div', null, el('span', { text: 'Maturity multiplier' }), el('small', { text: fmtAge(row.age_days) + ' of record over a ' + (DATA.model.maturity_days / 365) + '-year horizon' })),
            el('b', { text: '×' + calc.maturity.toFixed(2) })
          ),
          el('div', { class: 'walk-row' },
            el('div', null, el('span', { text: 'Fitted peer multiple' }), el('small', { text: 'Huber IRLS on ' + fit.training_n + ' live peers, winsorised' })),
            el('b', { text: '\u00d7' + calc.fitMult.toFixed(3) })
          ),
          el('div', { class: 'walk-row' },
            el('div', null, el('span', { text: 'House prior multiple' }), el('small', { text: '0.30 base \u00d7 growth \u00d7 maturity' })),
            el('b', { text: '\u00d7' + calc.priorMult.toFixed(3) })
          ),
          el('div', { class: 'walk-row' },
            el('div', null, el('span', { text: 'Blended multiple (65 / 35)' }), el('small', { text: 'fit ^ 0.65 \u00d7 prior ^ 0.35, clamped to 0.005\u20132.00' })),
            el('b', { text: '\u00d7' + calc.blendedMult.toFixed(3) })
          ),
          el('div', { class: 'walk-row' },
            el('div', null, el('span', { text: 'Sector peers' }), el('small', { text: (row.peer_count || 0) + ' live peers \u00b7 median ' + (row.peer_median_multiple === null ? 'n/a' : row.peer_median_multiple.toFixed(2) + '\u00d7 TVL') })),
            el('b', { text: row.peer_median_tvl_usd === null ? 'n/a' : fmtUsd(row.peer_median_tvl_usd) })
          ),
          el('div', { class: 'walk-row total' },
            el('div', null, el('span', { text: 'Implied launch value' }), el('small', { text: calc.implied === row.implied_value_usd ? 'the page recomputes the number board.json carries' : 'page and board disagree: data is stale' })),
            el('b', { text: fmtUsd(row.implied_value_usd) })
          )
        )
      ),
      row.change_7d === null || row.age_days === null
        ? el('div', { class: 'note' }, el('b', { text: 'Partial record' }), el('span', { text: 'This protocol is missing a 7-day print or a first-listed date in the snapshot. The model fills the gap conservatively (flat growth, ' + DATA.model.unknown_age_days + '-day age) and marks the row lower confidence; it is still ranked.' }))
        : null,
      el('section', { class: 'detail-section' },
        el('h3', null, 'Farm plan', el('span', { text: steps.length + ' STEPS · COST + TIME' })),
        el('ol', { class: 'steps' }, steps.map(function (s) {
          return el('li', null,
            el('p', { text: s.text }),
            el('span', { class: 'cost' }, el('em', { text: 'Cost ' }), s.cost, '  ·  ', el('em', { text: 'Time ' }), s.time)
          );
        }))
      ),
      el('div', { class: 'note' }, el('b', { text: 'Read before farming' }), el('span', { text: 'A launch is not guaranteed by a watchlist row. Use only funds you can lock up, confirm the protocol\u2019s official domain and claim page yourself, and never pay to claim. The plan is a checklist, not an endorsement.' }))
    );

    dialog.appendChild(body);
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
    dialog.focus();
  }

  // ------------------------------------------------------------ render
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(hero());
    var s = signals();
    if (s) shell.appendChild(s);
    shell.appendChild(controls());
    shell.appendChild(chips());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    shell.appendChild(footer());
    app.appendChild(shell);
    if (!dialog.isConnected) app.appendChild(dialog);
    app.setAttribute('aria-busy', 'false');
    if (state.selected) {
      var keep = state.selected;
      state.selected = null;
      openDetail(keep);
    }
  }

  readHash();
  render();
  window.addEventListener('hashchange', function () {
    readHash();
    render();
  });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
