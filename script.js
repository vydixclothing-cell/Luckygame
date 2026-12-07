/* Lucky Game - home catalog, search, filters and infinite lazy loading. */
document.addEventListener('DOMContentLoaded', () => {
    const gamesGrid = document.getElementById('games-grid');
    const searchInput = document.getElementById('game-search');
    const searchInputMobile = document.getElementById('game-search-mobile');
    const categoryItems = document.querySelectorAll('.sidebar-nav li[data-category]');
    const categoryTitle = document.getElementById('current-category-title');
    const noGamesMessage = document.getElementById('no-games');
    const gridTitle = document.getElementById('grid-title');
    const clearFiltersBtn = document.getElementById('clear-filters');
    const sentinel = document.getElementById('load-sentinel');
    const endMessage = document.getElementById('end-of-games');
    const errorBox = document.getElementById('games-error');
    const retryBtn = document.getElementById('retry-games');
    const randomGameBtn = document.getElementById('random-game-btn');
    const robotsMeta = document.querySelector('meta[name="robots"]');
    const descriptionMeta = document.querySelector('meta[name="description"]');
    const canonicalLink = document.querySelector('link[rel="canonical"]');
    const ogTitle = document.querySelector('meta[property="og:title"]');
    const ogDescription = document.querySelector('meta[property="og:description"]');
    const ogUrl = document.querySelector('meta[property="og:url"]');

    // Sidebar / mobile menu
    const sidebar = document.getElementById('sidebar');
    const mobileMenuToggle = document.getElementById('mobile-menu-toggle');
    const sidebarOverlay = document.getElementById('sidebar-overlay');

    const BATCH_SIZE = 20;
    const DEFAULT_TITLE = 'Lucky Game - 2000+ Free Online Games | Play Instantly';
    const DEFAULT_DESCRIPTION = 'Play 2000+ free online games on Lucky Game. Action, racing, puzzle, adventure, sports and arcade browser games. No download, no sign-up - play instantly on mobile and PC.';
    const SITE_BASE = 'https://luckygame.ct.ws/index.html';

    const state = {
        games: [],
        filtered: [],
        shown: 0,
        category: 'all',
        search: '',
        searchTimer: null,
        observer: null,
        fillScheduled: false
    };

    const escapeHtml = (value) => String(value || '').replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    }[char]));

    const slugify = (value) => String(value || '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/&/g, ' and ')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'game';

    const normalizeText = (value) => String(value || '')
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    const gameSlug = (game) => game.slug || slugify(game.name);
    const gameHref = (game) => `game-details.html?game=${encodeURIComponent(gameSlug(game))}`;

    // Shuffle the full catalog on every page load so returning players always
    // discover a different set of games. The previous first game is moved away
    // from the top so two consecutive refreshes never open with the same title.
    const shuffleCatalog = (games) => {
        const shuffled = games.slice();
        for (let i = shuffled.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
        }

        try {
            const lastFirst = window.localStorage.getItem('lucky-last-first-game');
            if (shuffled.length > 1 && gameSlug(shuffled[0]) === lastFirst) {
                const swapIndex = 1 + Math.floor(Math.random() * (shuffled.length - 1));
                [shuffled[0], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[0]];
            }
            if (shuffled.length) {
                window.localStorage.setItem('lucky-last-first-game', gameSlug(shuffled[0]));
            }
        } catch (error) {
            // Private browsing can block localStorage; shuffling still works.
        }

        return shuffled;
    };

    // --- Mobile menu -------------------------------------------------------
    const setSidebarState = (isOpen) => {
        if (!sidebar) return;
        sidebar.classList.toggle('active', isOpen);
        if (sidebarOverlay) sidebarOverlay.classList.toggle('active', isOpen);
        document.body.style.overflow = isOpen ? 'hidden' : '';

        if (mobileMenuToggle) {
            const icon = mobileMenuToggle.querySelector('i');
            if (icon) {
                icon.classList.toggle('fa-bars', !isOpen);
                icon.classList.toggle('fa-times', isOpen);
            }
            mobileMenuToggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        }
    };

    if (mobileMenuToggle) {
        mobileMenuToggle.setAttribute('aria-expanded', 'false');
        mobileMenuToggle.addEventListener('click', () => {
            setSidebarState(!sidebar.classList.contains('active'));
        });
    }

    if (sidebarOverlay) {
        sidebarOverlay.addEventListener('click', () => setSidebarState(false));
    }

    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && sidebar && sidebar.classList.contains('active')) {
            setSidebarState(false);
        }
    });

    window.addEventListener('resize', () => {
        if (window.innerWidth > 1024 && sidebar && sidebar.classList.contains('active')) {
            setSidebarState(false);
        }
    });

    // --- URL state ---------------------------------------------------------
    const params = new URLSearchParams(window.location.search);
    const initialCategory = params.get('category');
    const initialSearch = params.get('search') || '';

    if (initialCategory) {
        const match = Array.from(categoryItems).find((item) =>
            item.getAttribute('data-category').toLowerCase() === initialCategory.toLowerCase()
        );
        if (match) {
            state.category = match.getAttribute('data-category');
            categoryItems.forEach((item) => item.classList.toggle('active', item === match));
        }
    }

    if (initialSearch) {
        state.search = initialSearch;
        if (searchInput) searchInput.value = initialSearch;
        if (searchInputMobile) searchInputMobile.value = initialSearch;
    }

    const syncUrl = () => {
        const next = new URLSearchParams();
        if (state.category !== 'all') next.set('category', state.category);
        if (state.search.trim()) next.set('search', state.search.trim());

        const query = next.toString();
        window.history.replaceState(null, '', query ? `${window.location.pathname}?${query}` : window.location.pathname);
    };

    // --- Header, counts and filters ---------------------------------------
    const updateCounts = () => {
        const allCount = document.querySelector('li[data-category="all"] .count');
        if (allCount) allCount.textContent = state.games.length.toLocaleString();

        const counts = {};
        state.games.forEach((game) => {
            counts[game.category] = (counts[game.category] || 0) + 1;
        });

        categoryItems.forEach((item) => {
            const category = item.getAttribute('data-category');
            if (category === 'all') return;
            const countSpan = item.querySelector('.count');
            if (countSpan) countSpan.textContent = (counts[category] || 0).toLocaleString();
        });
    };

    const updateSeoState = () => {
        const query = state.search.trim();
        const isSearch = Boolean(query);
        const isCategory = state.category !== 'all';
        const count = state.filtered.length;

        let title = DEFAULT_TITLE;
        let description = DEFAULT_DESCRIPTION;
        let canonical = SITE_BASE;

        if (isSearch) {
            title = `Search: ${query} - Lucky Game`;
            description = `Search results for "${query}" in Lucky Game's catalog of 2,000+ free online browser games.`;
        } else if (isCategory) {
            title = `${state.category} Games - Lucky Game`;
            description = `Play ${count.toLocaleString()} free ${state.category} games online at Lucky Game. No downloads, no sign-up - instant browser gaming on mobile and PC.`;
            canonical = `${SITE_BASE}?category=${encodeURIComponent(state.category)}`;
        }

        document.title = title;

        if (robotsMeta) {
            robotsMeta.setAttribute('content', isSearch ? 'noindex, follow' : 'index, follow, max-image-preview:large');
        }
        if (descriptionMeta) descriptionMeta.setAttribute('content', description);
        if (canonicalLink) canonicalLink.setAttribute('href', canonical);
        if (ogTitle) ogTitle.setAttribute('content', title);
        if (ogDescription) ogDescription.setAttribute('content', description);
        if (ogUrl) ogUrl.setAttribute('content', canonical);
    };

    const updateHeader = () => {
        const displayTitle = state.category === 'all' ? 'All Games' : state.category;
        const count = state.filtered.length;
        const query = state.search.trim();

        if (categoryTitle) {
            if (query) {
                categoryTitle.textContent = `Search: "${query}"`;
            } else if (state.category === 'all') {
                categoryTitle.textContent = 'Free Online Games';
            } else {
                categoryTitle.textContent = `${state.category} Games`;
            }
        }

        if (gridTitle) {
            gridTitle.textContent = query
                ? `SEARCH RESULTS FOR "${query.toUpperCase()}" (${count.toLocaleString()} OF ${state.games.length.toLocaleString()})`
                : `${displayTitle.toUpperCase()} (${count.toLocaleString()})`;
        }

        if (clearFiltersBtn) {
            clearFiltersBtn.classList.toggle('hidden', state.category === 'all' && !query);
        }

        updateSeoState();
    };

    const updateLoadState = () => {
        const total = state.filtered.length;
        const remaining = total - state.shown;

        if (!total) {
            if (sentinel) sentinel.classList.add('hidden');
            if (endMessage) endMessage.classList.add('hidden');
            return;
        }

        if (remaining > 0) {
            if (sentinel) sentinel.classList.remove('hidden');
            if (endMessage) endMessage.classList.add('hidden');
            return;
        }

        if (sentinel) sentinel.classList.add('hidden');
        if (endMessage) {
            if (total > BATCH_SIZE) {
                endMessage.innerHTML = `<i class="fas fa-circle-check"></i> You've seen all ${total.toLocaleString()} games in this list.`;
                endMessage.classList.remove('hidden');
            } else {
                endMessage.classList.add('hidden');
            }
        }
    };

    // --- Card rendering ----------------------------------------------------
    const renderGameCard = (game, index) => {
        const card = document.createElement('article');
        card.className = 'game-card';
        card.dataset.slug = gameSlug(game);

        const badge = game.isNew
            ? '<span class="game-badge badge-new">New</span>'
            : game.isFeatured
                ? '<span class="game-badge badge-featured">Featured</span>'
                : '';

        // Only the first few cards load eagerly; the rest stay lazy.
        const imageLoading = index < 4
            ? 'loading="eager" fetchpriority="high"'
            : 'loading="lazy"';

        card.innerHTML = `
            <a href="${escapeHtml(gameHref(game))}" class="game-card-link">
                <div class="game-image-container">
                    ${badge}
                    <img
                        src="${escapeHtml(game.image)}"
                        alt="${escapeHtml(game.name)} - free ${escapeHtml(game.category)} game"
                        ${imageLoading}
                        decoding="async"
                        width="512"
                        height="384"
                        onerror="this.onerror=null;this.src='fallback-game.svg'"
                    >
                    <span class="game-play-overlay" aria-hidden="true">
                        <i class="fas fa-play"></i>
                        <span>PLAY NOW</span>
                    </span>
                </div>
                <div class="game-info">
                    <h3>${escapeHtml(game.name)}</h3>
                    <span>${escapeHtml(game.category)}</span>
                </div>
            </a>
        `;

        return card;
    };

    const appendNextBatch = () => {
        if (!gamesGrid || state.shown >= state.filtered.length) {
            updateLoadState();
            return;
        }

        const batch = state.filtered.slice(state.shown, state.shown + BATCH_SIZE);
        const fragment = document.createDocumentFragment();

        batch.forEach((game, offset) => {
            fragment.appendChild(renderGameCard(game, state.shown + offset));
        });

        gamesGrid.appendChild(fragment);
        state.shown += batch.length;
        updateLoadState();
        scheduleViewportFill();
    };

    const showNoGames = () => {
        if (gamesGrid) gamesGrid.classList.add('hidden');
        if (noGamesMessage) noGamesMessage.classList.remove('hidden');
        if (sentinel) sentinel.classList.add('hidden');
        if (endMessage) endMessage.classList.add('hidden');
    };

    const resetGrid = () => {
        state.shown = 0;
        if (gamesGrid) {
            gamesGrid.innerHTML = '';
            gamesGrid.classList.remove('hidden');
            gamesGrid.setAttribute('aria-busy', 'false');
        }
        if (noGamesMessage) noGamesMessage.classList.add('hidden');
        if (errorBox) errorBox.classList.add('hidden');
        if (endMessage) endMessage.classList.add('hidden');
        if (sentinel) sentinel.classList.add('hidden');

        updateHeader();

        if (!state.filtered.length) {
            showNoGames();
            return;
        }

        appendNextBatch();
    };

    const applyFilters = () => {
        const query = normalizeText(state.search);
        const queryWords = query.split(' ').filter(Boolean);

        state.filtered = state.games.filter((game) => {
            if (state.category !== 'all' && game.category !== state.category) return false;
            if (!queryWords.length) return true;

            // Search always runs against the complete catalog, using the game
            // title only - not just the cards currently rendered on screen.
            const title = normalizeText(game.name);
            return queryWords.every((word) => title.includes(word));
        });

        resetGrid();
    };

    // When the user is scrolled below the grid and changes the filter, the page
    // can shrink (fewer results) and the browser clamps the scroll position,
    // leaving the new results or the "no games" message off screen. Bring the
    // grid back into view whenever that happens.
    const scrollToGridTop = () => {
        const gridContainer = document.querySelector('.games-grid-container');
        if (!gridContainer) return;

        const gridTop = gridContainer.getBoundingClientRect().top + window.scrollY;
        if (window.scrollY > gridTop + 8) {
            // 80px clears the sticky header/search bar at the top.
            window.scrollTo({ top: Math.max(gridTop - 80, 0), behavior: 'smooth' });
        }
    };

    const scheduleViewportFill = () => {
        if (state.fillScheduled) return;
        state.fillScheduled = true;

        window.requestAnimationFrame(() => {
            state.fillScheduled = false;
            if (!sentinel || sentinel.classList.contains('hidden')) return;
            if (state.shown >= state.filtered.length) return;

            const rect = sentinel.getBoundingClientRect();
            if (rect.top < window.innerHeight + 500) {
                appendNextBatch();
            }
        });
    };

    // --- Infinite scroll ---------------------------------------------------
    const setupInfiniteScroll = () => {
        if (!sentinel || state.observer) return;

        if ('IntersectionObserver' in window) {
            state.observer = new IntersectionObserver((entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    appendNextBatch();
                }
            }, { rootMargin: '600px 0px' });

            state.observer.observe(sentinel);
        } else {
            // Very old browsers: load the next batch near the bottom.
            window.addEventListener('scroll', () => {
                if (sentinel.classList.contains('hidden')) return;
                if (sentinel.getBoundingClientRect().top < window.innerHeight + 400) {
                    appendNextBatch();
                }
            }, { passive: true });
        }
    };

    // --- Loading / skeleton / error ---------------------------------------
    const renderSkeletons = () => {
        if (!gamesGrid) return;
        gamesGrid.classList.remove('hidden');
        gamesGrid.setAttribute('aria-busy', 'true');
        gamesGrid.innerHTML = Array.from({ length: 8 }, () => `
            <div class="skeleton-card" aria-hidden="true">
                <div class="skeleton-image"></div>
                <div class="skeleton-info">
                    <div class="skeleton-line skeleton-line-lg"></div>
                    <div class="skeleton-line skeleton-line-sm"></div>
                </div>
            </div>
        `).join('');
    };

    const showLoadError = () => {
        if (gamesGrid) {
            gamesGrid.innerHTML = '';
            gamesGrid.classList.add('hidden');
            gamesGrid.setAttribute('aria-busy', 'false');
        }
        if (noGamesMessage) noGamesMessage.classList.add('hidden');
        if (errorBox) errorBox.classList.remove('hidden');
        if (sentinel) sentinel.classList.add('hidden');
        if (endMessage) endMessage.classList.add('hidden');
    };

    const loadCatalog = async () => {
        if (errorBox) errorBox.classList.add('hidden');
        renderSkeletons();

        try {
            const response = await fetch('games.json', { cache: 'no-cache' });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);

            const data = await response.json();
            if (!Array.isArray(data) || data.length === 0) {
                throw new Error('games.json is empty');
            }

            const validGames = data.filter((game) => game && game.name && game.image && game.url);
            if (!validGames.length) throw new Error('games.json has no valid games');

            state.games = shuffleCatalog(validGames);

            updateCounts();
            applyFilters();
            setupInfiniteScroll();
            window.setTimeout(scheduleViewportFill, 60);
        } catch (error) {
            console.error('Could not load games.json:', error);
            showLoadError();
        }
    };

    // --- Input handlers ----------------------------------------------------
    const handleSearch = (value) => {
        state.search = value;

        if (searchInput && searchInput.value !== value) searchInput.value = value;
        if (searchInputMobile && searchInputMobile.value !== value) searchInputMobile.value = value;

        // A title search covers every game in the catalog, so drop the category
        // filter while the user is searching.
        if (value.trim()) {
            state.category = 'all';
            categoryItems.forEach((item) => {
                item.classList.toggle('active', item.getAttribute('data-category') === 'all');
            });
        }

        window.clearTimeout(state.searchTimer);
        state.searchTimer = window.setTimeout(() => {
            applyFilters();
            syncUrl();
            scrollToGridTop();
        }, 180);
    };

    if (searchInput) {
        searchInput.addEventListener('input', (event) => handleSearch(event.target.value));
        searchInput.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') handleSearch('');
        });
    }

    if (searchInputMobile) {
        searchInputMobile.addEventListener('input', (event) => handleSearch(event.target.value));
        searchInputMobile.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') handleSearch('');
        });
    }

    categoryItems.forEach((item) => {
        item.addEventListener('click', () => {
            categoryItems.forEach((entry) => entry.classList.remove('active'));
            item.classList.add('active');
            state.category = item.getAttribute('data-category');

            // Sidebar is browse mode: drop any active search, otherwise the
            // previous search keeps filtering and "All Games" only shows the
            // old search results instead of the full 2,000 game catalog.
            state.search = '';
            window.clearTimeout(state.searchTimer);
            if (searchInput) searchInput.value = '';
            if (searchInputMobile) searchInputMobile.value = '';

            applyFilters();
            syncUrl();

            if (window.innerWidth <= 1024) {
                setSidebarState(false);
            }

            const gridContainer = document.querySelector('.games-grid-container');
            if (gridContainer && window.scrollY > 120) {
                gridContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
        });
    });

    if (clearFiltersBtn) {
        clearFiltersBtn.addEventListener('click', () => {
            state.category = 'all';
            state.search = '';
            categoryItems.forEach((item) => item.classList.toggle('active', item.getAttribute('data-category') === 'all'));
            if (searchInput) searchInput.value = '';
            if (searchInputMobile) searchInputMobile.value = '';
            applyFilters();
            syncUrl();
            scrollToGridTop();
        });
    }

    if (retryBtn) {
        retryBtn.addEventListener('click', loadCatalog);
    }

    if (randomGameBtn) {
        randomGameBtn.addEventListener('click', () => {
            // Prefer the current category/search results, but never fail when a
            // filter has zero matches - fall back to the whole catalog.
            const pool = state.filtered.length ? state.filtered : state.games;
            if (!pool.length) return;
            const pick = pool[Math.floor(Math.random() * pool.length)];
            window.location.href = gameHref(pick);
        });
    }

    // Start: show skeletons immediately, then fetch games.json once.
    renderSkeletons();
    loadCatalog();
});
