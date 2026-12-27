/**
 * Matrix rain page transition.
 *
 * Include this script in <head>, before any slow script, on every page that takes part:
 *   <script src="matrix-transition.js"></script>
 *
 * Leaving a page:   call startMatrixTransition(href). Rain floods the screen, fades to
 *                   a solid dark colour, and only then does the browser navigate.
 * Arriving on one:  the page starts covered in that same solid colour from its very first
 *                   paint, and the cover fades away once the page is ready.
 *
 * The rain never has to continue across the page load, which is what used to
 * make it freeze and restart halfway through.
 */
(function () {
    const FLAG = 'matrix-transition';
    const COVER = '#020617';
    const root = document.documentElement;
    const CHARS = 'アカサタナハマヤラワイキシチニヒミリウクスツヌフムユルABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%&*';
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const style = document.createElement('style');
    style.textContent = [
        '.matrix-transition-overlay {',
        '    position: fixed;',
        '    inset: 0;',
        '    background: ' + COVER + ';',
        '    z-index: 9999;',
        '    opacity: 0;',
        '    transition: opacity 0.35s ease;',
        '}',
        '.matrix-transition-overlay.visible { opacity: 1; }',
        '.matrix-transition-overlay canvas { width: 100%; height: 100%; display: block; transition: opacity 0.3s ease; }',
        '.matrix-transition-overlay.drained canvas { opacity: 0; }',
        'html.matrix-arriving { background-color: ' + COVER + ' !important; }',
        'html.matrix-arriving::after, html.matrix-reveal::after {',
        '    content: "";',
        '    position: fixed;',
        '    inset: 0;',
        '    background: ' + COVER + ';',
        '    z-index: 9999;',
        '    pointer-events: none;',
        '}',
        'html.matrix-reveal::after { animation: matrix-reveal 0.7s ease-out forwards; }',
        '@keyframes matrix-reveal { to { opacity: 0; } }'
    ].join('\n');
    document.head.appendChild(style);

    /** Build the overlay and start the canvas rain, with the drops starting above the screen. */
    function createRainOverlay() {
        const overlay = document.createElement('div');
        overlay.className = 'matrix-transition-overlay';
        const canvas = document.createElement('canvas');
        overlay.appendChild(canvas);
        document.body.appendChild(overlay);

        const ctx = canvas.getContext('2d');
        const fontSize = 16;
        let width, height, drops, speeds;

        function resize() {
            width = canvas.width = window.innerWidth;
            height = canvas.height = window.innerHeight;
            const columns = Math.ceil(width / fontSize);
            drops = [];
            speeds = [];
            for (let i = 0; i < columns; i++) {
                drops.push(Math.random() * -40);
                speeds.push(0.6 + Math.random() * 0.7);
            }
        }
        resize();
        window.addEventListener('resize', resize);

        let rafId;
        function draw() {
            ctx.fillStyle = 'rgba(2, 6, 23, 0.14)'; // translucent fill = fading trails
            ctx.fillRect(0, 0, width, height);
            ctx.font = fontSize + 'px monospace';
            for (let i = 0; i < drops.length; i++) {
                const char = CHARS[(Math.random() * CHARS.length) | 0];
                const y = drops[i] * fontSize;
                ctx.fillStyle = Math.random() < 0.08 ? '#e0f2fe' : '#38bdf8';
                ctx.fillText(char, i * fontSize, y);
                if (y > height && Math.random() > 0.975) drops[i] = 0;
                drops[i] += speeds[i];
            }
            rafId = requestAnimationFrame(draw);
        }
        draw();

        return {
            overlay: overlay,
            stop: function () {
                cancelAnimationFrame(rafId);
                window.removeEventListener('resize', resize);
                overlay.remove();
            }
        };
    }

    // --- Leaving: rain in, fade to the solid cover, then navigate ---
    let leaving = null;
    window.startMatrixTransition = function (href) {
        if (reducedMotion) {
            window.location.href = href;
            return;
        }
        if (leaving) return; // ignore a second click while the rain is running
        leaving = createRainOverlay();
        requestAnimationFrame(function () { leaving.overlay.classList.add('visible'); });
        setTimeout(function () { leaving.overlay.classList.add('drained'); }, 1250);
        setTimeout(function () {
            try { sessionStorage.setItem(FLAG, '1'); } catch (err) { /* private mode */ }
            window.location.href = href;
        }, 1600);
    };

    // --- Arriving: covered from the first paint, then fade the cover away ---
    let arrived = false;
    try {
        arrived = sessionStorage.getItem(FLAG) === '1';
        if (arrived) sessionStorage.removeItem(FLAG);
    } catch (err) { /* private mode */ }

    if (arrived && !reducedMotion) {
        root.classList.add('matrix-arriving');
        let revealed = false;
        const reveal = function () {
            if (revealed) return;
            revealed = true;
            root.classList.add('matrix-reveal');
            root.classList.remove('matrix-arriving');
            setTimeout(function () { root.classList.remove('matrix-reveal'); }, 800);
        };
        document.addEventListener('DOMContentLoaded', function () {
            // Wait for the fonts (at most 0.8s) and two drawn frames, so the page is settled.
            const fonts = document.fonts ? document.fonts.ready : Promise.resolve();
            const limit = new Promise(function (done) { setTimeout(done, 800); });
            Promise.race([fonts, limit]).then(function () {
                requestAnimationFrame(function () { requestAnimationFrame(reveal); });
            });
        });
        setTimeout(reveal, 4000); // never leave the page covered if something is slow
    }

    // Pages restored with the Back button would keep a stuck overlay.
    window.addEventListener('pageshow', function (e) {
        if (e.persisted && leaving) {
            leaving.stop();
            leaving = null;
        }
    });
})();
