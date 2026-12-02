/* SkiQuality - Widget de réservation de location de ski (Alpy.com)
 *
 * Usage (un ou plusieurs widgets par page) :
 *   <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/kanaganbis/skiquality-widget@main/booking.css">
 *   <div class="sq-booking" data-format="bandeau"></div>
 *   <script src="https://cdn.jsdelivr.net/gh/kanaganbis/skiquality-widget@main/booking.js" defer></script>
 *
 * Attributs du <div> (tous facultatifs) :
 *   data-format   bandeau | carre | vertical (défaut : carre)
 *   data-station  slug CMS de la station à présélectionner (ex. avoriaz)
 *   data-alpy     lien Alpy de la station (champ CMS « Lien affilié ALPY »),
 *                 utilisé si la station n'est pas dans stations-alpy.json
 *   data-name     nom de la station (avec data-alpy)
 *   data-title    titre affiché à la place du titre par défaut
 *   data-src      autre adresse pour stations-alpy.json
 *
 * Sur skiquality.com, seules les stations dont la fiche est publiée sont
 * proposées, y compris les nouvelles (voir « Liste des stations » plus bas).
 *
 * Le bouton est un vrai lien (rel="sponsored noopener", nouvel onglet) vers
 * la page Alpy de la station, avec dates, personnes et ?referer=skiquality.com.
 */
(function () {
  'use strict';

  var ALPY_BASE = 'https://www.alpy.com/fr/location-ski/';
  var REFERER = 'skiquality.com';
  var ADULT_AGE = 36; // âge utilisé par Alpy pour un adulte
  var MAX_ADULTS = 20;
  var MAX_CHILDREN = 10;
  var FORMATS = ['bandeau', 'carre', 'vertical'];

  var script = document.currentScript;
  var BASE_URL = script && script.src ? script.src.replace(/[^\/]*$/, '') : '';
  var stationsPromise = null;

  /* ---------- Liste des stations ----------
   * stations-alpy.json donne le nom, le massif et le lien Alpy des stations
   * connues. Sur skiquality.com, le widget lit aussi le sitemap du site (la
   * liste publique des pages publiées) :
   *  - il ne montre que les stations dont la fiche est publiée ;
   *  - une fiche publiée absente du fichier est lue une fois (titre de la page
   *    et lien Alpy de la fiche), puis gardée 12 h dans le navigateur.
   * Sans sitemap (autre site, page de test), tout le fichier est affiché.
   */
  var SITEMAP = '/sitemap.xml';
  var CACHE_KEY = 'sq-bk-fiches-v1';
  var CACHE_TTL = 12 * 3600 * 1000;
  var MAX_PAGES = 20; // fiches lues au plus par visite

  function getText(url) {
    return fetch(url, { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
      return r.text();
    });
  }

  // Slugs des fiches stations publiées, ou null si le sitemap est indisponible.
  function publishedSlugs() {
    return getText(SITEMAP).then(function (xml) {
      var slugs = [];
      var re = /<loc>[^<]*\/stations\/([a-z0-9\-]+)\/?<\/loc>/g;
      var m;
      while ((m = re.exec(xml))) if (slugs.indexOf(m[1]) < 0) slugs.push(m[1]);
      return slugs.length ? slugs : null;
    }).catch(function () { return null; });
  }

  // Nom, massif et lien Alpy lus sur une fiche station publiée.
  // Le titre suit le modèle « Nom : Station de ski Massif | SkiQuality ».
  function readStationPage(slug) {
    return getText('/stations/' + slug).then(function (html) {
      var doc = new DOMParser().parseFromString(html, 'text/html');
      var link = doc.querySelector('a[href*="alpy.com/fr/location-ski/"], a[href*="alpinresorts.com/fr/location-ski/"]');
      var path = link ? alpyPath(link.getAttribute('href')) : '';
      if (!path) return null;
      var title = (doc.title || '').trim();
      var m = title.match(/^(.+?)\s*:\s*Station de ski\s*(.*?)\s*\|/i);
      var h1 = doc.querySelector('h1');
      var name = m ? m[1] : (h1 ? h1.textContent.split(':')[0].trim() : '');
      return { name: name || slug.replace(/-/g, ' '), massif: m ? m[2] : '', alpy: path };
    }).catch(function () { return undefined; }); // undefined = réessayer plus tard
  }

  function readCache() {
    try {
      var c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
      if (c && Date.now() - c.t < CACHE_TTL) return c.fiches || {};
    } catch (e) { /* navigation privée, stockage bloqué */ }
    return {};
  }
  function writeCache(fiches) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), fiches: fiches })); } catch (e) { /* idem */ }
  }

  function filterPublished(data, slugs) {
    var known = data.stations || {};
    if (!slugs) return { massifs: data.massifs, stations: known, all: known };
    var shown = {};
    var skip = data.sansAlpy || [];
    var cache = readCache();
    var toRead = [];
    slugs.forEach(function (slug) {
      if (known[slug]) shown[slug] = known[slug];
      else if (skip.indexOf(slug) < 0) {
        if (cache.hasOwnProperty(slug)) { if (cache[slug]) shown[slug] = cache[slug]; }
        else if (toRead.length < MAX_PAGES) toRead.push(slug);
      }
    });
    return Promise.all(toRead.map(readStationPage)).then(function (found) {
      toRead.forEach(function (slug, i) {
        if (found[i] === undefined) return;
        cache[slug] = found[i];
        if (found[i]) shown[slug] = found[i];
      });
      if (toRead.length) writeCache(cache);
      return { massifs: data.massifs, stations: shown, all: known };
    });
  }

  function loadStations(src) {
    if (!stationsPromise) {
      var file = fetch(src)
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .catch(function (err) {
          console.warn('[SQ Booking] Liste des stations indisponible :', err.message);
          return { massifs: [], stations: {} };
        });
      stationsPromise = Promise.all([file, publishedSlugs()]).then(function (res) {
        return filterPublished(res[0], res[1]);
      });
    }
    return stationsPromise;
  }

  /* ---------- Dates ---------- */

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function iso(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseIso(s) {
    var p = (s || '').split('-');
    if (p.length !== 3) return null;
    var d = new Date(+p[0], +p[1] - 1, +p[2]);
    return isNaN(d.getTime()) ? null : d;
  }
  function addDays(d, n) { var r = new Date(d.getTime()); r.setDate(r.getDate() + n); return r; }
  function today() { var d = new Date(); d.setHours(0, 0, 0, 0); return d; }

  // Par défaut : le prochain samedi à au moins 3 jours, pour 6 jours de ski.
  function defaultStart() {
    var d = addDays(today(), 3);
    while (d.getDay() !== 6) d = addDays(d, 1);
    return d;
  }

  /* ---------- Lien Alpy ---------- */

  // Chemin Alpy (france/rhone-alpes/avoriaz) à partir d'un lien complet ou d'un chemin.
  function alpyPath(link) {
    if (!link) return '';
    var m = String(link).match(/location-ski\/([^?#]+)/);
    var path = m ? m[1] : String(link).replace(/^\/+/, '').split(/[?#]/)[0];
    return /^[a-z0-9\-]+(\/[a-z0-9\-]+){2}\/?$/.test(path) ? path.replace(/\/$/, '') : '';
  }

  function buildUrl(state) {
    if (!state.path) return ALPY_BASE + '?referer=' + REFERER;
    var q = ['startDate=' + state.start, 'endDate=' + state.end];
    var i;
    for (i = 0; i < state.adults; i++) q.push('personAges[]=' + ADULT_AGE);
    for (i = 0; i < state.children.length; i++) {
      if (state.children[i] !== '') q.push('personAges[]=' + state.children[i]);
    }
    q.push('referer=' + REFERER);
    return ALPY_BASE + state.path + '?' + q.join('&');
  }

  /* ---------- Petits outils DOM ---------- */

  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) {
      for (var k in attrs) {
        if (!Object.prototype.hasOwnProperty.call(attrs, k) || attrs[k] == null) continue;
        if (k === 'text') e.textContent = attrs[k];
        else if (k === 'html') e.innerHTML = attrs[k];
        else e.setAttribute(k, attrs[k]);
      }
    }
    (children || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }

  var ICONS = {
    pin: '<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.8c1.8.7 3 2.4 3.5 5.2"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>'
  };
  function icon(name, cls) {
    var s = el('span', { 'class': cls || 'sq-bk-icon', 'aria-hidden': 'true' });
    s.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + ICONS[name] + '</svg>';
    return s;
  }

  var uid = 0;

  /* ---------- Widget ---------- */

  function init(root, data) {
    if (root.getAttribute('data-sq-ready')) return;
    root.setAttribute('data-sq-ready', '1');
    uid++;
    var id = 'sq-bk-' + uid;

    var format = (root.getAttribute('data-format') || 'carre').toLowerCase();
    if (FORMATS.indexOf(format) < 0) format = 'carre';

    var stations = data.stations || {};
    var slug = root.getAttribute('data-station') || '';
    var ownLink = root.getAttribute('data-alpy') || '';
    var ownName = root.getAttribute('data-name') || '';
    var current = stations[slug] || (data.all || {})[slug];
    if (!current && alpyPath(ownLink)) {
      current = { name: ownName || slug.replace(/-/g, ' '), alpy: alpyPath(ownLink), massif: '' };
    }

    var start = defaultStart();
    var state = {
      path: current ? current.alpy : '',
      stationName: current ? current.name : '',
      start: iso(start),
      end: iso(addDays(start, 6)),
      adults: 2,
      children: []
    };

    root.innerHTML = '';
    root.classList.add('sq-booking', 'sq-bk--' + format);

    /* En-tête */
    var title = root.getAttribute('data-title');
    if (!title) {
      if (format === 'bandeau') title = 'Réservez votre location de ski';
      else if (format === 'carre') title = current ? 'Réservez vos skis à ' + current.name : 'Réservez votre location de ski';
      else title = 'Vos skis vous attendent en station';
    }
    var head = el('div', { 'class': 'sq-bk-head' }, [
      format === 'vertical' ? el('span', { 'class': 'sq-bk-eyebrow', text: 'Location de ski' }) : null,
      el('p', { 'class': 'sq-bk-title', role: 'heading', 'aria-level': '3', text: title }),
      format !== 'vertical' ? el('p', { 'class': 'sq-bk-sub', html: 'Avec notre partenaire Alpy.com, <strong>jusqu’à −65 %</strong> en réservant en ligne' }) : null
    ]);

    /* Station */
    var select = el('select', { id: id + '-station', 'class': 'sq-bk-input', required: 'required' });
    select.appendChild(el('option', { value: '', text: 'Choisir une station' }));
    var groups = {};
    var massifs = (data.massifs || []).slice();
    Object.keys(stations).forEach(function (k) {
      var m = stations[k].massif || 'Autres stations';
      if (massifs.indexOf(m) < 0) massifs.push(m);
    });
    massifs.forEach(function (m) { groups[m] = el('optgroup', { label: m }); });
    Object.keys(stations).map(function (k) { return stations[k]; })
      .sort(function (a, b) { return a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }); })
      .forEach(function (s) {
        groups[s.massif || 'Autres stations'].appendChild(el('option', { value: s.alpy, text: s.name }));
      });
    massifs.forEach(function (m) { if (groups[m].children.length) select.appendChild(groups[m]); });
    if (current && !stations[slug]) {
      select.insertBefore(el('option', { value: current.alpy, text: current.name }), select.children[1]);
    }
    if (current) select.value = current.alpy;

    var fStation = el('label', { 'class': 'sq-bk-field sq-bk-field--station', 'for': id + '-station' }, [
      el('span', { 'class': 'sq-bk-label' }, [icon('pin'), document.createTextNode('Station')]),
      select
    ]);

    /* Dates */
    var inStart = el('input', { id: id + '-start', 'class': 'sq-bk-input', type: 'date', value: state.start, min: iso(today()), required: 'required' });
    var inEnd = el('input', { id: id + '-end', 'class': 'sq-bk-input', type: 'date', value: state.end, min: state.start, required: 'required' });
    var fStart = el('label', { 'class': 'sq-bk-field sq-bk-field--start', 'for': id + '-start' }, [
      el('span', { 'class': 'sq-bk-label' }, [icon('cal'), document.createTextNode('1er jour')]), inStart
    ]);
    var fEnd = el('label', { 'class': 'sq-bk-field sq-bk-field--end', 'for': id + '-end' }, [
      el('span', { 'class': 'sq-bk-label' }, [icon('cal'), document.createTextNode('Dernier jour')]), inEnd
    ]);

    /* Personnes : résumé (bandeau large) + panneau */
    var summaryText = el('span', { 'class': 'sq-bk-summary-text' });
    var summary = el('button', { type: 'button', 'class': 'sq-bk-field sq-bk-summary', 'aria-expanded': 'false', 'aria-controls': id + '-people' }, [
      el('span', { 'class': 'sq-bk-label' }, [icon('users'), document.createTextNode('Skieurs')]), summaryText
    ]);

    function stepper(label, hint, key, min, max) {
      var out = el('span', { 'class': 'sq-bk-count', 'aria-live': 'polite' });
      var minus = el('button', { type: 'button', 'class': 'sq-bk-step sq-bk-step--minus', 'aria-label': label + ' : un de moins', text: '−' });
      var plus = el('button', { type: 'button', 'class': 'sq-bk-step sq-bk-step--plus', 'aria-label': label + ' : un de plus', text: '+' });
      function get() { return key === 'adults' ? state.adults : state.children.length; }
      function set(n) {
        n = Math.max(min, Math.min(max, n));
        if (key === 'adults') state.adults = n;
        else {
          while (state.children.length < n) state.children.push('');
          state.children.length = n;
        }
        refresh();
      }
      minus.addEventListener('click', function () { set(get() - 1); });
      plus.addEventListener('click', function () { set(get() + 1); });
      var row = el('div', { 'class': 'sq-bk-row' }, [
        el('span', { 'class': 'sq-bk-row-label' }, [
          document.createTextNode(label + ' '),
          hint ? el('span', { 'class': 'sq-bk-hint', text: hint }) : null
        ]),
        el('span', { 'class': 'sq-bk-stepper' }, [minus, out, plus])
      ]);
      return { row: row, out: out, minus: minus, plus: plus, get: get, min: min, max: max };
    }
    var stA = stepper('Adultes', '', 'adults', 0, MAX_ADULTS);
    var stC = stepper('Enfants', '(− 18 ans)', 'children', 0, MAX_CHILDREN);
    var ages = el('div', { 'class': 'sq-bk-ages' });
    var done = el('button', { type: 'button', 'class': 'sq-bk-done', text: 'Valider' });
    var people = el('div', { id: id + '-people', 'class': 'sq-bk-people' }, [stA.row, stC.row, ages, done]);
    var fPeople = el('div', { 'class': 'sq-bk-people-wrap' }, [summary, people]);

    /* Bouton (vrai lien) */
    var cta = el('a', { 'class': 'sq-bk-cta', href: buildUrl(state), target: '_blank', rel: 'sponsored noopener' }, [
      el('span', { text: 'Voir les offres' }), icon('arrow', 'sq-bk-icon sq-bk-icon--cta')
    ]);
    var error = el('p', { 'class': 'sq-bk-error', role: 'alert' });

    var perks = format === 'vertical'
      ? el('ul', { 'class': 'sq-bk-perks' }, ['Jusqu’à −65 % en réservant en ligne', 'Annulation et modifications gratuites', 'Magasins partenaires vérifiés'].map(function (t) {
          return el('li', null, [icon('check', 'sq-bk-icon sq-bk-icon--check'), document.createTextNode(t)]);
        }))
      : null;

    var fields = el('div', { 'class': 'sq-bk-fields' }, [fStation, fStart, fEnd, fPeople, cta]);
    var body = el('div', { 'class': 'sq-bk-body' }, [fields, error, perks]);
    root.appendChild(el('div', { 'class': 'sq-bk-card' }, [head, body]));

    /* Âges des enfants */
    function renderAges() {
      var keep = state.children.slice();
      ages.innerHTML = '';
      if (!keep.length) return;
      ages.appendChild(el('p', { 'class': 'sq-bk-ages-label', text: 'Âge de chaque enfant au début de la location' }));
      var grid = el('div', { 'class': 'sq-bk-ages-grid' });
      keep.forEach(function (age, i) {
        var s = el('select', { 'class': 'sq-bk-input sq-bk-age', 'aria-label': 'Âge de l’enfant ' + (i + 1) });
        s.appendChild(el('option', { value: '', text: 'Enfant ' + (i + 1) + ' : âge ?' }));
        for (var a = 0; a < 18; a++) s.appendChild(el('option', { value: String(a), text: a < 2 ? a + ' an' : a + ' ans' }));
        s.value = age;
        s.addEventListener('change', function () { state.children[i] = s.value; refresh(true); });
        grid.appendChild(s);
      });
      ages.appendChild(grid);
    }

    function peopleText() {
      var a = state.adults, c = state.children.length;
      var parts = [];
      if (a) parts.push(a + (a > 1 ? ' adultes' : ' adulte'));
      if (c) parts.push(c + (c > 1 ? ' enfants' : ' enfant'));
      return parts.length ? parts.join(', ') : 'Ajoutez des skieurs';
    }

    function problem() {
      if (!state.path) return 'Choisissez votre station.';
      if (!state.start || !state.end || state.end < state.start) return 'Vérifiez vos dates de location.';
      if (!state.adults && !state.children.length) return 'Ajoutez au moins un skieur.';
      if (state.children.indexOf('') >= 0) return 'Indiquez l’âge de chaque enfant.';
      return '';
    }

    var agesCount = -1;
    function refresh(keepAges) {
      stA.out.textContent = state.adults;
      stC.out.textContent = state.children.length;
      stA.minus.disabled = state.adults <= stA.min;
      stA.plus.disabled = state.adults >= stA.max;
      stC.minus.disabled = state.children.length <= stC.min;
      stC.plus.disabled = state.children.length >= stC.max;
      if (!keepAges && agesCount !== state.children.length) renderAges();
      agesCount = state.children.length;
      summaryText.textContent = peopleText();
      cta.href = buildUrl(state);
      if (error.textContent && !problem()) error.textContent = '';
    }

    select.addEventListener('change', function () {
      state.path = select.value;
      var opt = select.options[select.selectedIndex];
      state.stationName = state.path && opt ? opt.textContent : '';
      refresh(true);
    });
    inStart.addEventListener('change', function () {
      state.start = inStart.value;
      inEnd.min = state.start;
      var s = parseIso(state.start), e = parseIso(state.end);
      if (s && (!e || e < s)) { state.end = iso(addDays(s, 6)); inEnd.value = state.end; }
      refresh(true);
    });
    inEnd.addEventListener('change', function () { state.end = inEnd.value; refresh(true); });

    function setOpen(open) {
      root.classList.toggle('sq-bk-open', open);
      summary.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    summary.addEventListener('click', function () { setOpen(!root.classList.contains('sq-bk-open')); });
    done.addEventListener('click', function () { setOpen(false); summary.focus(); });
    document.addEventListener('click', function (ev) {
      if (root.classList.contains('sq-bk-open') && !fPeople.contains(ev.target)) setOpen(false);
    });
    root.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && root.classList.contains('sq-bk-open')) { setOpen(false); summary.focus(); }
    });

    cta.addEventListener('click', function (ev) {
      var p = problem();
      if (p) {
        ev.preventDefault();
        ev.stopPropagation(); // sinon le clic « hors du panneau » le refermerait aussitôt
        error.textContent = p;
        if (!state.path) select.focus();
        else if (state.children.indexOf('') >= 0) {
          setOpen(true);
          var empty = ages.querySelector('select');
          for (var i = 0; i < state.children.length; i++) {
            if (state.children[i] === '') { empty = ages.querySelectorAll('select')[i]; break; }
          }
          if (empty) empty.focus();
        }
        return;
      }
      if (typeof window.gtag === 'function') {
        window.gtag('event', 'clic_alpy_reservation', { station: state.stationName, format: format });
      }
    });

    refresh();
  }

  function initAll() {
    var nodes = document.querySelectorAll('.sq-booking:not([data-sq-ready])');
    if (!nodes.length) return;
    var src = nodes[0].getAttribute('data-src') || BASE_URL + 'stations-alpy.json';
    loadStations(src).then(function (data) {
      Array.prototype.forEach.call(nodes, function (n) {
        try { init(n, data); } catch (err) { console.error('[SQ Booking]', err); }
      });
    });
  }

  window.SQBooking = { init: initAll, buildUrl: buildUrl, alpyPath: alpyPath };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initAll);
  else initAll();
})();
