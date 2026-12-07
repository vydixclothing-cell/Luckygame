/* Shared theme handling: keeps dark/light mode in sync on every page. */
(function () {
    const STORAGE_KEY = 'theme';
    const root = document.documentElement;

    function applyTheme(theme) {
        if (theme === 'light') {
            root.setAttribute('data-theme', 'light');
        } else {
            root.removeAttribute('data-theme');
        }
    }

    function readTheme() {
        try {
            return localStorage.getItem(STORAGE_KEY) || 'dark';
        } catch (e) {
            return 'dark';
        }
    }

    function saveTheme(theme) {
        try {
            localStorage.setItem(STORAGE_KEY, theme);
        } catch (e) {
            /* storage disabled - theme still works for this page */
        }
    }

    // The inline script in <head> already does this before paint; this keeps
    // things correct even if that script is skipped.
    applyTheme(readTheme());

    function initToggles() {
        const toggles = document.querySelectorAll('.theme-toggle');

        toggles.forEach(function (toggle) {
            if (toggle.dataset.themeReady === 'true') return;
            toggle.dataset.themeReady = 'true';

            toggle.setAttribute('role', 'button');
            toggle.setAttribute('tabindex', '0');
            toggle.setAttribute('aria-label', 'Toggle dark and light theme');
            toggle.setAttribute('aria-pressed', root.getAttribute('data-theme') === 'light' ? 'true' : 'false');

            function toggleTheme() {
                const next = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
                applyTheme(next);
                saveTheme(next);

                toggles.forEach(function (item) {
                    item.setAttribute('aria-pressed', next === 'light' ? 'true' : 'false');
                });
            }

            toggle.addEventListener('click', toggleTheme);
            toggle.addEventListener('keydown', function (event) {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    toggleTheme();
                }
            });
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initToggles);
    } else {
        initToggles();
    }
})();
