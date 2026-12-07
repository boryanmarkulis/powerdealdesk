/*! PowerDealDesk checkout email gate — intercepts paid CTAs.
 * Payment Link URLs live only in this file. HTML hrefs must not point at
 * buy.stripe.com: a GET of a Payment Link opens a Checkout Session, and
 * crawlers were doing that on every project page.
 * 2026-12-02: anchors carry the Stripe URL in data-buy (read first) and
 * href=/au/checkout/?p=<plan>&slug=<slug> (noindex, robots-disallowed), which
 * opens this same gate. Legacy /au/checkout-intent/?sku=&project= still works.
 */
(function () {
  'use strict';
  if (window.__pddCheckoutGate) return;
  window.__pddCheckoutGate = true;

  var URLS = {
    report: 'https://buy.stripe.com/3cI00kcMO2t6fDvg9K48006',
    featured: 'https://buy.stripe.com/8x26oI3ceebOezr6za48005',
    pro_yearly: 'https://buy.stripe.com/7sYdRa4gid7K3UN2iU48001',
    pro_monthly: 'https://buy.stripe.com/4gM8wQ146ffS9f74r248000',
    team_yearly: 'https://buy.stripe.com/eVq3cwaEG1p24YR6za48002',
    nsw_pack: 'https://buy.stripe.com/5kQdRafZ07Nqajb2iU48004'
  };
  var SKU = {
    '3cI00kcMO2t6fDvg9K48006': 'report',
    'aFaaEYfZ0aZCajbg9K48003': 'report',
    '8x26oI3ceebOezr6za48005': 'featured',
    '7sYdRa4gid7K3UN2iU48001': 'pro_yearly',
    '4gM8wQ146ffS9f74r248000': 'pro_monthly',
    'eVq3cwaEG1p24YR6za48002': 'team_yearly',
    '5kQdRafZ07Nqajb2iU48004': 'nsw_pack'
  };
  var LABELS = {
    report: 'Project report · US$79',
    featured: 'Featured listing · US$99/mo',
    pro_yearly: 'Pro yearly · US$1,490',
    pro_monthly: 'Pro monthly · US$149',
    team_yearly: 'Team yearly · US$3,900',
    nsw_pack: 'NSW State Pipeline Pack · US$299'
  };
  var FORMSUBMIT = 'https://formsubmit.co/ajax/deals@powerdealdesk.com';
  var pending = null; // { url, sku, slug }

  function skuFromUrl(href) {
    try {
      var u = new URL(href, location.href);
      var m = u.pathname.match(/\/([A-Za-z0-9]+)$/);
      var id = m ? m[1] : '';
      return SKU[id] || '';
    } catch (e) {
      return '';
    }
  }

  function slugFromUrl(href) {
    try {
      var u = new URL(href, location.href);
      return u.searchParams.get('client_reference_id') || u.searchParams.get('project') || '';
    } catch (e) {
      return '';
    }
  }

  function buyUrlFromLink(a) {
    if (!a) return '';
    var db = (a.getAttribute('data-buy') || '').trim();
    if (db) {
      try {
        var du = new URL(db, location.href);
        if (du.hostname === 'buy.stripe.com' && SKU[(du.pathname.match(/\/([A-Za-z0-9]+)$/) || [])[1]]) return du.toString();
      } catch (e0) {}
    }
    var sku = (a.getAttribute('data-pdd-sku') || '').trim();
    var slug = (a.getAttribute('data-pdd-slug') || '').trim();
    var href = a.getAttribute('href') || a.href || '';
    if (!sku && href) {
      if (/buy\.stripe\.com\//i.test(href)) {
        sku = skuFromUrl(href);
        slug = slug || slugFromUrl(href);
      } else {
        try {
          var u = new URL(href, location.href);
          sku = u.searchParams.get('p') || u.searchParams.get('sku') || sku;
          slug = slug || u.searchParams.get('slug') || u.searchParams.get('project') || u.searchParams.get('client_reference_id') || '';
        } catch (e) {}
      }
    }
    var base = URLS[sku];
    if (!base) {
      if (/buy\.stripe\.com\//i.test(href)) return href;
      return '';
    }
    try {
      var out = new URL(base);
      if (slug) out.searchParams.set('client_reference_id', slug);
      return out.toString();
    } catch (e2) {
      return base;
    }
  }

  function ensureModal() {
    var el = document.getElementById('pdd-checkout-gate');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'pdd-checkout-gate';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'pdd-cg-title');
    el.hidden = true;
    el.innerHTML =
      '<div class="pdd-cg-backdrop" data-pdd-cg-close></div>' +
      '<div class="pdd-cg-panel">' +
      '<button type="button" class="pdd-cg-x" data-pdd-cg-close aria-label="Close">×</button>' +
      '<h2 id="pdd-cg-title">Where should we send the receipt?</h2>' +
      '<p class="pdd-cg-sub">Confirm your spot, then continue to secure Stripe checkout.</p>' +
      '<p class="pdd-cg-sku" id="pdd-cg-sku"></p>' +
      '<form id="pdd-cg-form" novalidate>' +
      '<label>Work email <input type="email" name="email" id="pdd-cg-email" required autocomplete="email" placeholder="you@company.com"></label>' +
      '<label>Name <span class="pdd-cg-opt">(optional)</span> <input type="text" name="name" id="pdd-cg-name" autocomplete="name"></label>' +
      '<label>Company <span class="pdd-cg-opt">(optional)</span> <input type="text" name="company" id="pdd-cg-company" autocomplete="organization"></label>' +
      '<button type="submit" class="btn pdd-cg-go" id="pdd-cg-go">Continue to secure checkout</button>' +
      '<p class="pdd-cg-note muted">We use your email for the receipt and order follow-up. No account required.</p>' +
      '</form></div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (e) {
      if (e.target && e.target.getAttribute('data-pdd-cg-close') !== null) closeModal();
    });
    document.getElementById('pdd-cg-form').addEventListener('submit', onSubmit);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !el.hidden) closeModal();
    });
    return el;
  }

  function openModal(href) {
    if (!href) return;
    var sku = skuFromUrl(href);
    var slug = slugFromUrl(href);
    pending = { url: href, sku: sku || 'unknown', slug: slug };
    var el = ensureModal();
    var label = LABELS[sku] || sku || 'Checkout';
    if (slug) label += ' · ' + slug;
    document.getElementById('pdd-cg-sku').textContent = label;
    el.hidden = false;
    document.documentElement.classList.add('pdd-cg-open');
    setTimeout(function () {
      var inp = document.getElementById('pdd-cg-email');
      if (inp) inp.focus();
    }, 30);
  }

  function closeModal() {
    var el = document.getElementById('pdd-checkout-gate');
    if (el) el.hidden = true;
    document.documentElement.classList.remove('pdd-cg-open');
    pending = null;
  }

  function buildStripeUrl(baseHref, email) {
    var u = new URL(baseHref, location.href);
    u.searchParams.set('prefilled_email', email);
    return u.toString();
  }

  function recordIntent(payload) {
    // 2026-11-27 fix: the old path (sendBeacon with a JSON blob, then a hidden-iframe form) never delivered.
    // sendBeacon is credentialed, so the JSON preflight fails against FormSubmit's "Access-Control-Allow-Origin: *",
    // yet sendBeacon still returns true; and the iframe POST was aborted by the Stripe redirect 180 ms later.
    // Now: multipart FormData (CORS-simple, no preflight) via fetch with keepalive, and the caller waits for it.
    var fields = {
      _subject: payload._subject,
      _captcha: 'false',
      _template: 'table',
      email: payload.email,
      name: payload.name || '',
      company: payload.company || '',
      sku: payload.sku,
      project_slug: payload.project_slug || '',
      page_url: payload.page_url,
      stripe_url: payload.stripe_url,
      timestamp: payload.timestamp,
      source: 'checkout-gate'
    };
    function fd() {
      var f = new FormData();
      Object.keys(fields).forEach(function (k) { f.append(k, fields[k]); });
      return f;
    }
    function beacon() {
      try { if (navigator.sendBeacon) return navigator.sendBeacon(FORMSUBMIT, fd()); } catch (e) {}
      return false;
    }
    var done;
    if (window.pddSendForm) {
      // 2026-12-07: shared sender tries the configured intake endpoint(s), then FormSubmit.
      done = window.pddSendForm(fields, { timeout: 2400 }).then(function () {}, function () {});
    } else try {
      done = fetch(FORMSUBMIT, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: fd(),
        mode: 'cors',
        credentials: 'omit',
        keepalive: true
      }).then(function (r) {
        if (!r.ok) beacon();
      }, function () {
        beacon();
      });
    } catch (e) {
      beacon();
      done = Promise.resolve();
    }
    // Local mirror for same-session recovery / checkout-intent page
    try {
      var log = [];
      try {
        log = JSON.parse(sessionStorage.getItem('pdd_checkout_intents') || '[]');
      } catch (e5) {
        log = [];
      }
      log.push(payload);
      sessionStorage.setItem('pdd_checkout_intents', JSON.stringify(log.slice(-20)));
      sessionStorage.setItem('pdd_last_checkout_intent', JSON.stringify(payload));
    } catch (e6) {}
    return done;
  }

  function onSubmit(e) {
    e.preventDefault();
    if (!pending) return;
    var emailEl = document.getElementById('pdd-cg-email');
    var email = (emailEl && emailEl.value || '').trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      if (emailEl) {
        emailEl.focus();
        emailEl.setCustomValidity('Enter a valid work email');
        emailEl.reportValidity();
        emailEl.setCustomValidity('');
      }
      return;
    }
    var name = (document.getElementById('pdd-cg-name').value || '').trim();
    var company = (document.getElementById('pdd-cg-company').value || '').trim();
    var stripeUrl = buildStripeUrl(pending.url, email);
    var slug = pending.slug || '';
    var sku = pending.sku || 'unknown';
    var subject = 'Checkout intent: ' + sku + (slug ? ' | ' + slug : '');
    var payload = {
      _subject: subject,
      email: email,
      name: name,
      company: company,
      sku: sku,
      project_slug: slug,
      page_url: location.href,
      stripe_url: stripeUrl.split('?')[0],
      timestamp: new Date().toISOString(),
      source: 'checkout-gate'
    };
    var go = document.getElementById('pdd-cg-go');
    if (go) {
      go.disabled = true;
      go.textContent = 'Redirecting…';
    }
    try { sessionStorage.setItem('pdd_stripe_dest', stripeUrl); } catch (e7) {}
    var went = false;
    function go2() {
      if (went) return;
      went = true;
      location.href = stripeUrl;
    }
    // Wait for FormSubmit to accept the intent (usually <1 s), max 2.5 s, then continue to Stripe.
    var p = recordIntent(payload);
    if (p && p.then) p.then(go2, go2);
    setTimeout(go2, 2500);
  }

  function isPddBuy(a) {
    if (!a || !a.getAttribute) return null;
    if (a.getAttribute('data-buy') || a.getAttribute('data-pdd-sku')) return a;
    var cls = a.className || '';
    if (typeof cls === 'string' && /(^|\s)pdd-buy(\s|$)/.test(cls)) return a;
    var href = a.getAttribute('href') || '';
    if (/buy\.stripe\.com\//i.test(href)) return a;
    if (/\/au\/checkout(-intent)?\/?(\?|$)/i.test(href)) return a;
    return null;
  }

  document.addEventListener(
    'click',
    function (e) {
      var t = e.target;
      if (!t) return;
      var a = t.closest ? t.closest('a') : null;
      if (!a) {
        while (t && t !== document && t.tagName !== 'A') t = t.parentNode;
        a = t && t.tagName === 'A' ? t : null;
      }
      var link = isPddBuy(a);
      if (!link) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
      var dest = buyUrlFromLink(link);
      if (!dest) return;
      e.preventDefault();
      e.stopPropagation();
      openModal(dest);
    },
    true
  );

  // No-JS fallback lands on /au/checkout/?p=... (legacy /au/checkout-intent/?sku=...) — open the gate rather
  // than sending the browser (or a crawler) to buy.stripe.com unprompted.
  try {
    if (/\/au\/checkout(-intent)?\/?$/.test(location.pathname)) {
      var params = new URLSearchParams(location.search);
      var sku = params.get('p') || params.get('sku');
      if (sku && URLS[sku]) {
        var slug = params.get('slug') || params.get('project') || '';
        var u = new URL(URLS[sku]);
        if (slug) u.searchParams.set('client_reference_id', slug);
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', function () { openModal(u.toString()); });
        } else {
          openModal(u.toString());
        }
      }
    }
  } catch (e8) {}

  // Exposed for tests (do not call buy.stripe.com from automated checks).
  window.__pddBuyUrlFromLink = buyUrlFromLink;
  window.__pddOpenCheckoutModal = openModal;
})();

/*! PowerDealDesk form sender (2026-12-07).
 * FormSubmit.co went down (HTTP 521) on 2026-12-07, so every <form action="https://formsubmit.co/...">
 * is now submitted here with fetch. Order: configured intake endpoints (below), then FormSubmit's
 * AJAX endpoint (works again if the service recovers), then a mailto: fallback with the details
 * prefilled so no lead is lost. Honeypot (_honey) and _next redirects are kept as before.
 * To switch the backend, edit PDD_FORM_ENDPOINTS only:
 *   {type:'apps', url:'https://script.google.com/macros/s/<id>/exec'}  deals@ Apps Script intake (see relay/FORM_INTAKE.md)
 *   {type:'web3forms', key:'<public access key>'}                       Web3Forms free tier, emails the key's address
 */
(function () {
  'use strict';
  if (window.pddSendForm) return;
  var PDD_FORM_ENDPOINTS = [{type:'apps', url:"https://script.google.com/macros/s/AKfycbyPtZqhGDC_4bmZr6mnvD3mcnibFK2RkNqtihn4GJqZbTsa9KazYYpn2eRkf4b2jfXUcQ/exec"}];
  var FS_AJAX = 'https://formsubmit.co/ajax/deals@powerdealdesk.com';
  var TO = 'deals@powerdealdesk.com';

  function withTimeout(url, opts, ms) {
    if (window.AbortController) {
      var c = new AbortController();
      opts.signal = c.signal;
      setTimeout(function () { try { c.abort(); } catch (e) {} }, ms);
    }
    return fetch(url, opts);
  }
  function plain(fields) {
    var o = {};
    Object.keys(fields).forEach(function (k) { if (k.charAt(0) !== '_' && fields[k] !== '') o[k] = fields[k]; });
    return o;
  }
  function tryEndpoint(ep, fields, ms) {
    if (ep.type === 'apps') {
      return withTimeout(ep.url, {
        method: 'POST', redirect: 'follow', credentials: 'omit',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ pddForm: 1, subject: fields._subject || 'Website form', fields: plain(fields), page: location.href, ts: new Date().toISOString(), hp: fields._honey || '' })
      }, ms).then(function (r) { return r.json(); }).then(function (j) { return !!(j && j.ok); });
    }
    if (ep.type === 'web3forms') {
      var b = plain(fields);
      b.access_key = ep.key; b.subject = fields._subject || 'Website form'; b.from_name = 'PowerDealDesk site'; b.botcheck = '';
      return withTimeout('https://api.web3forms.com/submit', {
        method: 'POST', credentials: 'omit',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(b)
      }, ms).then(function (r) { return r.json(); }).then(function (j) { return !!(j && j.success); });
    }
    // FormSubmit AJAX: multipart FormData, CORS-simple
    var f = new FormData();
    Object.keys(fields).forEach(function (k) { f.append(k, fields[k]); });
    return withTimeout(FS_AJAX, { method: 'POST', headers: { Accept: 'application/json' }, body: f, mode: 'cors', credentials: 'omit' }, ms)
      .then(function (r) { return r.ok ? r.json().then(function (j) { return !(j && (j.success === 'false' || j.success === false)); }, function () { return true; }) : false; });
  }
  // fields: flat object of strings. Resolves true when any endpoint accepted it, false otherwise.
  window.pddSendForm = function (fields, opts) {
    var ms = (opts && opts.timeout) || 7000;
    var list = PDD_FORM_ENDPOINTS.concat([{ type: 'formsubmit' }]);
    var i = 0;
    function next() {
      if (i >= list.length) return Promise.resolve(false);
      var ep = list[i++];
      var p;
      try { p = tryEndpoint(ep, fields, ms); } catch (e) { p = Promise.resolve(false); }
      return p.then(function (ok) { return ok ? true : next(); }, function () { return next(); });
    }
    return next();
  };

  function mailtoFor(fields) {
    var lines = ['Sent from ' + location.href, ''];
    var o = plain(fields);
    Object.keys(o).forEach(function (k) { lines.push(k + ': ' + o[k]); });
    var body = lines.join('\n');
    if (body.length > 1500) body = body.slice(0, 1500);
    return 'mailto:' + TO + '?subject=' + encodeURIComponent(fields._subject || 'Website form') + '&body=' + encodeURIComponent(body);
  }
  function showFail(form, fields) {
    var box = form.querySelector('.pdd-form-fail');
    if (!box) {
      box = document.createElement('p');
      box.className = 'pdd-form-fail';
      box.setAttribute('role', 'alert');
      box.style.cssText = 'margin:.75em 0 0;padding:.6em .8em;border:1px solid #c9a227;border-radius:6px;background:#fff8e1;color:#333;font-size:.95em';
      form.appendChild(box);
    }
    box.innerHTML = 'We could not send this just now, and nothing was submitted. Please <a href="' + mailtoFor(fields).replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '">email it to ' + TO + '</a> (your details are filled in), or try again in a minute.';
  }

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM' || form.id === 'pdd-cg-form') return;
    var act = form.getAttribute('action') || '';
    if (act.indexOf('formsubmit.co') === -1 || form.hasAttribute('data-pdd-native')) return;
    e.preventDefault();
    if (form.__pddBusy) return;
    var fields = {};
    var fd = new FormData(form);
    fd.forEach(function (v, k) { if (typeof v === 'string') fields[k] = v; });
    var next = fields._next || '/au/thanks/';
    if (fields._honey) { location.href = next; return; } // bot: pretend success, send nothing
    var btn = form.querySelector('button, input[type=submit]');
    var label = btn ? (btn.tagName === 'BUTTON' ? btn.textContent : btn.value) : '';
    form.__pddBusy = true;
    if (btn) { btn.disabled = true; if (btn.tagName === 'BUTTON') btn.textContent = 'Sending…'; }
    var old = form.querySelector('.pdd-form-fail'); if (old) old.remove();
    window.pddSendForm(fields).then(function (ok) {
      if (ok) { location.href = next; return; }
      form.__pddBusy = false;
      if (btn) { btn.disabled = false; if (btn.tagName === 'BUTTON') btn.textContent = label; }
      showFail(form, fields);
    });
  }, true);
})();
