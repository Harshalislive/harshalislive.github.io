/**
 * Search bar for the whole website.
 *
 * Every page needs a button with the class "search-open" and this script in <head>:
 *   <script defer src="search.js"></script>
 *
 * There is no separate list to keep up to date. The first time someone opens the search,
 * the pages below are read and split up by their headings, so new text is found by itself.
 *   data-search="extra words"      on a heading or section adds words people may type
 *   data-search-title="A title"    on a heading changes how it is named in the results
 * Nothing that is typed leaves the visitor's browser.
 */
(function () {
    const PAGES = [
        { file: 'index.html', name: 'Home' },
        { file: 'achievements.html', name: 'Achievements' },
        { file: 'creative.html', name: 'Creative' }
    ];
    const EXTRA = [
        { title: 'CV (PDF)', place: 'Opens in a new tab', text: '', words: 'cv resume curriculum vitae download pdf', url: 'assets/Harshal-Chavan-CV.pdf', newTab: true }
    ];
    const SKIP = 'nav, footer, script, style, svg, noscript, template, button, canvas, iframe, dialog, [aria-hidden="true"]';
    const TITLES = 'h1, h2:not(#hero h2), h3, h4, .video-title';
    const COMMON = new Set('a an the of in on at to for and or is are was be do does did what which who where when how his her their your my i you me about with from'.split(' '));
    const MAX = 8;
    const here = location.pathname.split('/').pop() || 'index.html';

    // ---------- Reading the pages ----------

    /** Lower case without accents, always the same length as the original so positions still match. */
    const fold = text => text.split('').map(c => {
        const plain = c.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        return plain.length === 1 ? plain : c;
    }).join('');

    function entry(title, page, place, url, words) {
        return { title, page, place, url, words: words || '', text: '', chunks: [] };
    }

    function addText(item, node) {
        const text = node.data.replace(/\s+/g, ' ');
        if (!text.trim()) return;
        const block = node.parentElement.closest('p, li, div, figcaption, blockquote, span, summary, strong.block');
        const last = item.chunks[item.chunks.length - 1];
        if (last && last.block === block) last.text += text;
        else item.chunks.push({ block, text });
    }

    function finish(item) {
        item.text = item.chunks.map(c => c.text.trim()).reduce((all, t) =>
            !all ? t : all + (/[.!?:,]$/.test(all) || /^[,.;:)]/.test(t) ? (/^[,.;:)]/.test(t) ? '' : ' ') : ' · ') + t, '');
        delete item.chunks;
        item.fTitle = fold(item.title);
        item.fPlace = fold(item.place);
        item.fWords = fold(item.words);
        item.fText = fold(item.text);
        return item;
    }

    /** Every piece of visible text in this part of a page, in reading order. */
    function textsIn(root) {
        const texts = [];
        const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, node =>
            node.nodeType === 1 && node.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) if (node.nodeType === 3 && !node.parentElement.closest(TITLES)) texts.push(node);
        return texts;
    }

    /** The heading a piece of text belongs to: the last one before it in the same card, or else the card's first. */
    function headingOf(node, root) {
        let box = node.parentElement;
        while (box !== root && !box.querySelector(TITLES)) box = box.parentElement;
        const titles = [...box.querySelectorAll(TITLES)];
        return titles.filter(h => h.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING).pop() || titles[0];
    }

    function readPage(doc, page) {
        const main = doc.querySelector('main') || doc.body;
        const items = [];
        // Projects with a pop-up: the pop-up holds the full text, so it replaces the short card
        const popups = new Map();
        doc.querySelectorAll('.project-dialog').forEach(dialog => {
            const title = dialog.querySelector('h2').textContent.trim();
            const item = entry(title, page, page.name + ' › Projects', page.file + '?open=' + dialog.id + '#projects', 'project');
            item.popup = dialog.id;
            textsIn(dialog).forEach(node => addText(item, node));
            popups.set(title, item);
        });
        const byHeading = new Map();
        main.querySelectorAll(TITLES).forEach(heading => {
            if (heading.closest(SKIP)) return;
            const title = (heading.dataset.searchTitle || heading.textContent).replace(/\s+/g, ' ').trim();
            let item = popups.get(title);
            if (!item) {
                const section = heading.closest('section');
                const sectionTitle = section && section.querySelector('h1, h2');
                const isSection = sectionTitle === heading;
                const place = sectionTitle && !isSection ? page.name + ' › ' + sectionTitle.textContent.replace(/\s+/g, ' ').trim() : page.name;
                const id = isSection && section.id ? section.id : heading.id || (section && section.id) || '';
                const words = [heading.dataset.search, isSection && section.dataset.search].filter(Boolean).join(' ');
                item = entry(title, page, place, page.file + (id ? '#' + id : ''), words);
                item.film = heading.matches('.video-title');
            }
            byHeading.set(heading, item);
            items.push(item);
        });
        textsIn(main).forEach(node => { const item = byHeading.get(headingOf(node, main)); if (item) addText(item, node); });
        return items.map(finish);
    }

    let index = null, loading = null;
    function load() {
        if (loading) return loading;
        loading = Promise.all(PAGES.map(async page => {
            try {
                const answer = await fetch(page.file);
                if (!answer.ok) throw new Error(answer.status);
                return readPage(new DOMParser().parseFromString(await answer.text(), 'text/html'), page);
            } catch (error) {
                if (page.file === here) return readPage(document, page);
                loading = null; // offline or a slow connection: try again the next time search is opened
                return [];
            }
        })).then(lists => {
            const seen = new Set();
            index = lists.flat().concat(EXTRA.map(e => finish({ ...e, chunks: [{ text: '' }] })))
                .filter(item => { const key = item.title + (item.film ? '' : item.url); return !seen.has(key) && seen.add(key); }); // the same films are on two pages
        });
        return loading;
    }

    // ---------- Finding ----------

    const isLetter = c => c !== undefined && /[\p{L}\p{N}]/u.test(c);
    /** Where a word starts with this term, or -1. */
    function wordStart(text, term) {
        for (let at = text.indexOf(term); at > -1; at = text.indexOf(term, at + 1)) if (!isLetter(text[at - 1])) return at;
        return -1;
    }
    /** "podcasts" should find "podcast", and "editing" should find "editor". */
    const stem = term => term.length > 6 && term.endsWith('ing') ? term.slice(0, -3) : term.length > 3 && /[^s]s$/.test(term) ? term.slice(0, -1) : term;

    function scoreTerm(item, term) {
        const root = stem(term);
        const exact = wordStart(item.fTitle, term);
        if (exact > -1) return isLetter(item.fTitle[exact + term.length]) ? 10 : 12;
        if (wordStart(item.fTitle, root) > -1) return 9;
        if (wordStart(item.fWords, root) > -1) return 8;
        if (wordStart(item.fPlace, root) > -1) return 4;
        if (wordStart(item.fText, root) > -1) return 3;
        if (root.length > 2 && item.fTitle.includes(root)) return 3;
        if (root.length > 3 && item.fText.includes(root)) return 1;
        return 0;
    }

    function rank(terms) {
        return index.map((item, order) => {
            const scores = terms.map(term => scoreTerm(item, term));
            return { item, order, score: scores.includes(0) ? 0 : scores.reduce((a, b) => a + b, 0) };
        }).filter(r => r.score).sort((a, b) => b.score - a.score || a.order - b.order).map(r => r.item);
    }

    /** Number of typing mistakes between two words (a swap of two letters counts as one). */
    function mistakes(a, b) {
        const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
        for (let j = 1; j <= b.length; j++) d[0][j] = j;
        for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
            d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        }
        return d[a.length][b.length];
    }

    let vocabulary = null;
    function correct(term) {
        if (term.length < 4 || index.some(item => scoreTerm(item, term))) return term;
        vocabulary = vocabulary || [...new Set(index.flatMap(i => (i.fTitle + ' ' + i.fWords + ' ' + i.fText).match(/[\p{L}\p{N}]{4,}/gu) || []))];
        let best = term, least = term.length > 7 ? 3 : 2;
        for (const word of vocabulary) {
            if (Math.abs(word.length - term.length) >= least) continue;
            const n = mistakes(term, word);
            if (n < least) { least = n; best = word; }
        }
        return best;
    }

    function find(query) {
        let terms = fold(query).match(/[\p{L}\p{N}]+/gu) || [];
        const useful = terms.filter(t => !COMMON.has(t));
        if (useful.length) terms = useful;
        if (!terms.length) return { terms, results: [] };
        let results = rank(terms), corrected = null;
        if (!results.length) {
            const fixed = terms.map(correct);
            if (fixed.join() !== terms.join()) { results = rank(fixed); terms = fixed; corrected = results.length ? fixed.join(' ') : null; }
        }
        return { terms, results: results.slice(0, MAX), corrected };
    }

    // ---------- The search window ----------

    const style = document.createElement('style');
    style.textContent = `
        #site-search { width: min(42rem, calc(100vw - 1.5rem)); max-width: none; max-height: none; margin: max(0.75rem, 9vh) auto auto; padding: 0; border: 1px solid #475569; border-radius: 1rem; background: #172033; color: #cbd5e1; box-shadow: 0 25px 60px rgba(0,0,0,.6); overflow: hidden; }
        #site-search::backdrop { background: rgba(2,6,23,.75); }
        #site-search form { display: flex; align-items: center; gap: .75rem; padding: .5rem .5rem .5rem 1.25rem; }
        #site-search form > svg { width: 1.375rem; height: 1.375rem; flex: none; color: #38bdf8; }
        #site-search input { flex: 1; min-width: 0; height: 3rem; background: transparent; border: 0; outline: 0; color: #fff; font: inherit; font-size: 1.2rem; }
        #site-search input::placeholder { color: #94a3b8; opacity: 1; }
        #site-search form:focus-within { box-shadow: inset 0 -2px 0 #38bdf8; }
        #site-search .search-close { flex: none; width: 2.75rem; height: 2.75rem; display: grid; place-items: center; border-radius: .6rem; color: #cbd5e1; }
        #site-search .search-close:hover, #site-search .search-close:focus-visible { background: #334155; color: #fff; }
        #site-search .search-close svg { width: 1.25rem; height: 1.25rem; }
        #search-status { padding: .75rem 1.25rem; font-size: 1rem; }
        #search-status:empty { display: none; }
        #search-results { max-height: min(60vh, 34rem); overflow-y: auto; overscroll-behavior: contain; }
        #search-results:not(:empty) { padding: 0 .5rem .5rem; }
        #search-results a { display: block; padding: .7rem .75rem; border-radius: .6rem; border-left: 3px solid transparent; text-decoration: none; }
        #search-results a.active { background: #26344f; border-left-color: #38bdf8; }
        #search-results b { display: block; color: #fff; font-weight: 600; font-size: 1.1rem; line-height: 1.35; }
        #search-results small { display: block; color: #7dd3fc; font-size: .9rem; }
        #search-results span { display: block; color: #cbd5e1; font-size: 1rem; line-height: 1.45; }
        #search-results mark { background: none; color: #fbbf24; }
        h2:target, h3:target, h4:target { animation: search-found 2.6s ease-out; }
        @keyframes search-found { 0%, 45% { background: rgba(56,189,248,.35); box-shadow: 0 0 0 .4rem rgba(56,189,248,.35); border-radius: .2rem; } }
        @media (prefers-reduced-motion: no-preference) { #site-search[open] { animation: search-in .2s ease-out; } }
        @keyframes search-in { from { opacity: 0; transform: translateY(-8px); } }
    `;
    document.head.appendChild(style);

    const dialog = document.createElement('dialog');
    dialog.id = 'site-search';
    dialog.setAttribute('aria-label', 'Search this website');
    dialog.innerHTML = `
        <form role="search">
            <svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
            <input type="text" id="search-input" role="combobox" aria-label="Search this website" aria-controls="search-results" aria-expanded="false" aria-autocomplete="list" placeholder="Search projects, skills, films…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go">
            <button type="button" class="search-close" aria-label="Close search"><svg fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
        </form>
        <p id="search-status" role="status"></p>
        <div id="search-results" role="listbox" aria-label="Search results"></div>`;
    document.body.appendChild(dialog);

    const input = dialog.querySelector('input'), list = dialog.querySelector('#search-results'), status = dialog.querySelector('#search-status');
    let active = -1;

    function setActive(next) {
        const rows = [...list.children];
        active = rows.length ? (next + rows.length) % rows.length : -1;
        rows.forEach((row, i) => { row.classList.toggle('active', i === active); row.setAttribute('aria-selected', String(i === active)); });
        if (active > -1) { input.setAttribute('aria-activedescendant', rows[active].id); rows[active].scrollIntoView({ block: 'nearest' }); }
        else input.removeAttribute('aria-activedescendant');
    }

    /** Put text into an element with the searched words marked. */
    function marked(element, text, folded, terms) {
        const spots = [];
        terms.map(stem).forEach(term => { for (let at = folded.indexOf(term); at > -1; at = folded.indexOf(term, at + term.length)) if (term.length > 3 || !isLetter(folded[at - 1])) spots.push([at, at + term.length]); });
        spots.sort((a, b) => a[0] - b[0]);
        let from = 0;
        spots.forEach(([start, end]) => {
            while (isLetter(folded[end])) end++; // mark the whole word
            if (start < from) return;
            const mark = document.createElement('mark');
            mark.textContent = text.slice(start, end);
            element.append(text.slice(from, start), mark);
            from = end;
        });
        element.append(text.slice(from));
    }

    /** The part of the text around the first searched word. */
    function excerpt(item, terms) {
        const places = terms.map(stem).map(term => { const at = wordStart(item.fText, term); return at > -1 ? at : item.fText.indexOf(term); }).filter(at => at > -1);
        const first = places.length ? Math.min(...places) : 0;
        let from = first > 50 ? item.text.lastIndexOf(' ', first - 40) + 1 : 0;
        let to = Math.min(item.text.length, from + 130);
        if (to < item.text.length) to = Math.max(item.text.lastIndexOf(' ', to), from + 1);
        return [(from ? '… ' : '') + item.text.slice(from, to) + (to < item.text.length ? ' …' : ''), (from ? '… ' : '') + item.fText.slice(from, to) + (to < item.text.length ? ' …' : '')];
    }

    function show() {
        const query = input.value.trim();
        list.textContent = '';
        if (!query) status.textContent = '';
        else if (!index) status.textContent = 'Loading…';
        else {
            const { terms, results, corrected } = find(query);
            results.forEach((item, i) => {
                const row = document.createElement('a');
                row.id = 'search-result-' + i;
                row.setAttribute('role', 'option');
                row.tabIndex = -1;
                row.href = item.url.startsWith(here + '#') ? item.url.slice(here.length) : item.url;
                if (item.newTab) { row.target = '_blank'; row.rel = 'noopener'; }
                const title = document.createElement('b'), place = document.createElement('small'), text = document.createElement('span');
                marked(title, item.title, item.fTitle, terms);
                place.textContent = item.place;
                row.append(title, place);
                if (item.text) { marked(text, ...excerpt(item, terms), terms); row.append(text); }
                row.addEventListener('click', event => {
                    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                    dialog.close();
                    const popup = item.popup && here === 'index.html' && document.getElementById(item.popup);
                    if (popup) { event.preventDefault(); popup.showModal(); }
                    else if (row.getAttribute('href').startsWith('#')) settle(row.getAttribute('href').slice(1));
                });
                row.addEventListener('mousemove', () => { if (active !== i) setActive(i); });
                list.append(row);
            });
            status.textContent = !results.length ? 'Nothing found. Try a shorter word, like “protein”, “iGEM” or “podcast”.'
                : corrected ? 'Showing results for “' + corrected + '”' : results.length === 1 ? '1 result' : results.length + ' results';
        }
        input.setAttribute('aria-expanded', String(list.children.length > 0));
        list.scrollTop = 0;
        setActive(0);
    }

    function open() {
        if (dialog.open) return;
        const menu = document.getElementById('menu-btn');
        if (menu && menu.getAttribute('aria-expanded') === 'true') menu.click();
        dialog.showModal();
        input.focus();
        input.select();
        load().then(show);
    }

    input.addEventListener('input', show);
    input.addEventListener('keydown', event => {
        if (event.key === 'ArrowDown') { event.preventDefault(); setActive(active + 1); }
        else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(active - 1); }
        else if (event.key === 'Escape') { event.preventDefault(); dialog.close(); }
    });
    dialog.querySelector('form').addEventListener('submit', event => {
        event.preventDefault();
        if (active > -1) list.children[active].click();
    });
    dialog.querySelector('.search-close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); }); // outside the window
    document.querySelectorAll('.search-open').forEach(button => {
        button.addEventListener('click', open);
        button.addEventListener('pointerenter', load, { once: true });
    });
    document.addEventListener('keydown', event => {
        const typing = event.target.closest && event.target.closest('input, textarea, select, [contenteditable]');
        const shortcut = (event.key === '/' && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k');
        if (!shortcut || document.querySelector('dialog[open]')) return;
        event.preventDefault();
        open();
    });

    // ---------- Landing in the right place ----------

    /**
     * Line a section up again once the page has settled, because fonts and pictures that load
     * late can still move things. Stops as soon as the visitor scrolls, touches or types.
     */
    function settle(id) {
        const target = id && document.getElementById(id);
        if (!target) return;
        let visitorMoved = false;
        ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(type =>
            window.addEventListener(type, () => { visitorMoved = true; }, { once: true, passive: true }));
        const allowed = target.closest('.reveal') ? 60 : 2; // cards slide a little while they fade in
        const lineUp = () => {
            const off = target.getBoundingClientRect().top - parseFloat(getComputedStyle(target).scrollMarginTop || 0);
            if (!visitorMoved && Math.abs(off) > allowed) target.scrollIntoView();
        };
        // Straight away whenever the page changes height, and a few times once everything has loaded
        let soon;
        const resized = new ResizeObserver(() => { clearTimeout(soon); soon = setTimeout(lineUp, 150); });
        resized.observe(document.body);
        const checks = () => { [1200, 2200, 3500].forEach(ms => setTimeout(lineUp, ms)); setTimeout(() => resized.disconnect(), 5000); };
        if (document.readyState === 'complete') checks();
        else window.addEventListener('load', checks);
    }
    settle(location.hash.slice(1));

    // Arriving from a search on another page: open the project that was picked
    const wanted = new URLSearchParams(location.search).get('open');
    const popup = wanted && document.getElementById(wanted);
    if (popup && popup.matches('.project-dialog')) {
        history.replaceState(null, '', location.pathname + location.hash);
        popup.showModal();
    }
})();
