/* ====================================================
   MoviePulse - Main Application JavaScript
   TMDB API Integration, Search, Theme Toggle, etc.
   ==================================================== */

(function ($) {
    'use strict';

    // ===== TMDB API Configuration =====
    const API_KEY = 'a1f155253b915ca9b749fb62b118509d';
    const BASE_URL = 'https://api.themoviedb.org/3';
    const IMG_BASE = 'https://image.tmdb.org/t/p/';
    const POSTER_SIZE = 'w500';
    const BACKDROP_SIZE = 'w1280';
    const PROFILE_SIZE = 'w185';
    const LANGUAGE = 'tr-TR';
    const REGION = 'TR';

    // ===== State =====
    let currentPage = 1;
    let totalPages = 1;
    let currentSection = 'popular'; // popular, top_rated, upcoming, search
    let currentQuery = '';
    let currentGenre = '';
    let genreMap = {};
    let searchTimeout = null;
    let trendingSlideIndex = 0;

    // ===== DOM Elements =====
    const $searchInput = $('#searchInput');
    const $searchBtn = $('#searchBtn');
    const $searchSuggestions = $('#searchSuggestions');
    const $moviesGrid = $('#moviesGrid');
    const $loadingSpinner = $('#loadingSpinner');
    const $noResults = $('#noResults');
    const $paginationWrapper = $('#paginationWrapper');
    const $paginationList = $('#paginationList');
    const $mainSectionTitle = $('#mainSectionTitle');
    const $genreSelect = $('#genreSelect');
    const $trendingTrack = $('#trendingTrack');
    const $themeToggle = $('#themeToggleBtn');
    const $backToTop = $('#backToTopBtn');

    // ===== Initialize =====
    $(document).ready(function () {
        initTheme();
        loadGenres();
        loadTrending();
        loadMovies('popular', 1);
        bindEvents();
    });

    // ===== THEME MANAGEMENT =====
    function initTheme() {
        const savedTheme = localStorage.getItem('moviepulse-theme') || 'dark';
        $('html').attr('data-theme', savedTheme);
    }

    function toggleTheme() {
        const current = $('html').attr('data-theme');
        const next = current === 'dark' ? 'light' : 'dark';
        $('html').attr('data-theme', next);
        localStorage.setItem('moviepulse-theme', next);

        // Add rotation animation
        $themeToggle.addClass('rotating');
        setTimeout(() => $themeToggle.removeClass('rotating'), 500);
    }

    // ===== API HELPERS =====
    function apiGet(endpoint, params = {}) {
        params.api_key = API_KEY;
        params.language = LANGUAGE;
        return $.ajax({
            url: `${BASE_URL}${endpoint}`,
            method: 'GET',
            data: params,
            dataType: 'json'
        });
    }

    function getPosterUrl(path) {
        if (!path) return 'https://via.placeholder.com/500x750/1a2035/64748b?text=Poster+Yok';
        return `${IMG_BASE}${POSTER_SIZE}${path}`;
    }

    function getBackdropUrl(path) {
        if (!path) return '';
        return `${IMG_BASE}${BACKDROP_SIZE}${path}`;
    }

    function getProfileUrl(path) {
        if (!path) return 'https://via.placeholder.com/185x185/1a2035/64748b?text=?';
        return `${IMG_BASE}${PROFILE_SIZE}${path}`;
    }

    function getGenreNames(genreIds) {
        if (!genreIds) return [];
        return genreIds.map(id => genreMap[id] || '').filter(Boolean);
    }

    function formatDate(dateStr) {
        if (!dateStr) return 'Bilinmiyor';
        const d = new Date(dateStr);
        return d.toLocaleDateString('tr-TR', { year: 'numeric', month: 'long', day: 'numeric' });
    }

    function formatYear(dateStr) {
        if (!dateStr) return '—';
        return dateStr.substring(0, 4);
    }

    // ===== LOAD GENRES =====
    function loadGenres() {
        apiGet('/genre/movie/list').done(function (data) {
            if (data.genres) {
                data.genres.forEach(function (g) {
                    genreMap[g.id] = g.name;
                    $genreSelect.append(`<option value="${g.id}">${g.name}</option>`);
                });
            }
        });
    }

    // ===== LOAD TRENDING =====
    function loadTrending() {
        apiGet('/trending/movie/week').done(function (data) {
            if (data.results && data.results.length) {
                renderTrending(data.results.slice(0, 15));
            }
        });
    }

    function renderTrending(movies) {
        $trendingTrack.empty();
        movies.forEach(function (movie, index) {
            const card = `
                <div class="trending-card" data-id="${movie.id}">
                    <img src="${getPosterUrl(movie.poster_path)}" alt="${movie.title}" loading="lazy">
                    <div class="trending-overlay">
                        <h6>${movie.title}</h6>
                    </div>
                    <div class="trending-rank">${index + 1}</div>
                </div>
            `;
            $trendingTrack.append(card);
        });
    }

    // ===== TRENDING SLIDER CONTROLS =====
    function slideTrending(direction) {
        const track = $trendingTrack[0];
        const cardWidth = 220; // min-width + gap
        const visibleWidth = track.parentElement.offsetWidth;
        const maxScroll = track.scrollWidth - visibleWidth;

        if (direction === 'next') {
            trendingSlideIndex = Math.min(trendingSlideIndex + cardWidth * 2, maxScroll);
        } else {
            trendingSlideIndex = Math.max(trendingSlideIndex - cardWidth * 2, 0);
        }
        $trendingTrack.css('transform', `translateX(-${trendingSlideIndex}px)`);
    }

    // ===== LOAD MOVIES =====
    function loadMovies(section, page, genre) {
        showLoading();
        $noResults.hide();
        $paginationWrapper.hide();
        currentSection = section;
        currentPage = page;
        currentGenre = genre || '';

        let endpoint = '';
        let params = { page: page, region: REGION };

        if (section === 'search') {
            endpoint = '/search/movie';
            params.query = currentQuery;
        } else if (genre) {
            // Liste uçları (popular vb.) with_genres desteklemez; tür için discover kullanılır
            endpoint = '/discover/movie';
            params.with_genres = String(genre);
            if (section === 'popular') {
                params.sort_by = 'popularity.desc';
            } else if (section === 'top_rated') {
                params.sort_by = 'vote_average.desc';
                params['vote_count.gte'] = 200;
            } else if (section === 'upcoming') {
                params.sort_by = 'primary_release_date.asc';
                params['primary_release_date.gte'] = new Date().toISOString().split('T')[0];
            } else {
                params.sort_by = 'popularity.desc';
            }
        } else {
            endpoint = `/movie/${section}`;
        }

        apiGet(endpoint, params)
            .done(function (data) {
                hideLoading();
                totalPages = Math.min(data.total_pages || 1, 500);
                if (data.results && data.results.length > 0) {
                    renderMovies(data.results);
                    renderPagination();
                } else {
                    $moviesGrid.empty();
                    $noResults.show();
                }
            })
            .fail(function () {
                hideLoading();
                $moviesGrid.empty();
                $noResults.show();
            });
    }

    // ===== RENDER MOVIES =====
    function renderMovies(movies) {
        $moviesGrid.empty();
        movies.forEach(function (movie) {
            const genres = getGenreNames(movie.genre_ids);
            const genreBadges = genres.slice(0, 2).map(g => `<span class="genre-badge">${g}</span>`).join('');
            const rating = movie.vote_average ? movie.vote_average.toFixed(1) : '—';

            const card = `
                <div class="col-xl-3 col-lg-3 col-md-4 col-sm-6 col-6">
                    <div class="movie-card" data-id="${movie.id}">
                        <div class="movie-card-poster">
                            <img src="${getPosterUrl(movie.poster_path)}" alt="${movie.title}" loading="lazy">
                            <div class="movie-rating-badge">
                                <i class="bi bi-star-fill"></i> ${rating}
                            </div>
                            <div class="movie-card-overlay">
                                <button class="overlay-btn">
                                    <i class="bi bi-info-circle"></i> Detay
                                </button>
                            </div>
                        </div>
                        <div class="movie-card-body">
                            <h5 class="movie-card-title">${movie.title}</h5>
                            <div class="movie-card-meta">
                                <span><i class="bi bi-calendar3"></i> ${formatYear(movie.release_date)}</span>
                                <span><i class="bi bi-star-fill" style="color:var(--star-color)"></i> ${rating}</span>
                            </div>
                            <div class="movie-card-genres">${genreBadges}</div>
                        </div>
                    </div>
                </div>
            `;
            $moviesGrid.append(card);
        });
    }

    // ===== RENDER PAGINATION =====
    function renderPagination() {
        if (totalPages <= 1) {
            $paginationWrapper.hide();
            return;
        }

        $paginationWrapper.show();
        $paginationList.empty();

        // Prev
        $paginationList.append(`
            <li class="page-item ${currentPage === 1 ? 'disabled' : ''}">
                <a class="page-link" href="#" data-page="${currentPage - 1}">
                    <i class="bi bi-chevron-left"></i>
                </a>
            </li>
        `);

        // Page numbers
        const maxVisible = 5;
        let startPage = Math.max(1, currentPage - Math.floor(maxVisible / 2));
        let endPage = Math.min(totalPages, startPage + maxVisible - 1);
        if (endPage - startPage < maxVisible - 1) {
            startPage = Math.max(1, endPage - maxVisible + 1);
        }

        if (startPage > 1) {
            $paginationList.append(`
                <li class="page-item"><a class="page-link" href="#" data-page="1">1</a></li>
            `);
            if (startPage > 2) {
                $paginationList.append(`<li class="page-item disabled"><span class="page-link">...</span></li>`);
            }
        }

        for (let i = startPage; i <= endPage; i++) {
            $paginationList.append(`
                <li class="page-item ${i === currentPage ? 'active' : ''}">
                    <a class="page-link" href="#" data-page="${i}">${i}</a>
                </li>
            `);
        }

        if (endPage < totalPages) {
            if (endPage < totalPages - 1) {
                $paginationList.append(`<li class="page-item disabled"><span class="page-link">...</span></li>`);
            }
            $paginationList.append(`
                <li class="page-item"><a class="page-link" href="#" data-page="${totalPages}">${totalPages}</a></li>
            `);
        }

        // Next
        $paginationList.append(`
            <li class="page-item ${currentPage === totalPages ? 'disabled' : ''}">
                <a class="page-link" href="#" data-page="${currentPage + 1}">
                    <i class="bi bi-chevron-right"></i>
                </a>
            </li>
        `);
    }

    // ===== SEARCH =====
    function performSearch(query) {
        if (!query.trim()) return;
        currentQuery = query.trim();
        $searchSuggestions.removeClass('active').empty();
        updateSectionTitle('search');
        loadMovies('search', 1);
        scrollToContent();
    }

    function fetchSuggestions(query) {
        if (!query.trim()) {
            $searchSuggestions.removeClass('active').empty();
            return;
        }

        apiGet('/search/movie', { query: query, page: 1 }).done(function (data) {
            if (data.results && data.results.length) {
                renderSuggestions(data.results.slice(0, 6));
            } else {
                $searchSuggestions.removeClass('active').empty();
            }
        });
    }

    function renderSuggestions(movies) {
        $searchSuggestions.empty();
        movies.forEach(function (movie) {
            const year = formatYear(movie.release_date);
            const rating = movie.vote_average ? movie.vote_average.toFixed(1) : '—';
            const item = `
                <div class="suggestion-item" data-id="${movie.id}" data-title="${movie.title}">
                    <img src="${getPosterUrl(movie.poster_path)}" alt="${movie.title}" class="suggestion-poster" loading="lazy">
                    <div class="suggestion-info">
                        <h6>${movie.title}</h6>
                        <small>${year} · ⭐ ${rating}</small>
                    </div>
                </div>
            `;
            $searchSuggestions.append(item);
        });
        $searchSuggestions.addClass('active');
    }

    // ===== MOVIE DETAIL MODAL =====
    function openMovieDetail(movieId) {
        const $modal = $('#movieModal');
        const $body = $('#movieModalBody');
        const $title = $('#movieModalLabel');

        $body.html(`
            <div class="loading-container" style="min-height:300px;">
                <div class="spinner-wrapper">
                    <div class="spinner"></div>
                    <p>Film detayları yükleniyor...</p>
                </div>
            </div>
        `);

        const movieModal = new bootstrap.Modal($modal[0]);
        movieModal.show();

        // Fetch movie details + credits + videos
        $.when(
            apiGet(`/movie/${movieId}`),
            apiGet(`/movie/${movieId}/credits`),
            apiGet(`/movie/${movieId}/videos`)
        ).done(function (movieData, creditsData, videosData) {
            const movie = movieData[0];
            const credits = creditsData[0];
            const videos = videosData[0];

            $title.text(movie.title);
            renderMovieModal(movie, credits, videos);
        }).fail(function () {
            $body.html(`
                <div class="no-results" style="padding:40px;">
                    <i class="bi bi-exclamation-circle"></i>
                    <h3>Hata oluştu</h3>
                    <p>Film detayları yüklenemedi.</p>
                </div>
            `);
        });
    }

    function renderMovieModal(movie, credits, videos) {
        const $body = $('#movieModalBody');
        const backdropUrl = getBackdropUrl(movie.backdrop_path);
        const posterUrl = getPosterUrl(movie.poster_path);
        const rating = movie.vote_average ? movie.vote_average.toFixed(1) : '—';
        const voteCount = movie.vote_count ? movie.vote_count.toLocaleString('tr-TR') : '0';
        const runtime = movie.runtime ? `${Math.floor(movie.runtime / 60)}s ${movie.runtime % 60}dk` : 'Bilinmiyor';

        // Genres
        const genreBadges = (movie.genres || []).map(g => `<span class="modal-genre-badge">${g.name}</span>`).join('');

        // Cast (top 10)
        const cast = (credits.cast || []).slice(0, 10);
        const castCards = cast.map(function (c) {
            return `
                <div class="cast-card">
                    <img src="${getProfileUrl(c.profile_path)}" alt="${c.name}" loading="lazy">
                    <span class="cast-name">${c.name}</span>
                    <span class="cast-role">${c.character || ''}</span>
                </div>
            `;
        }).join('');

        // Trailer
        const trailer = (videos.results || []).find(v => v.type === 'Trailer' && v.site === 'YouTube');
        let trailerHtml = '';
        if (trailer) {
            trailerHtml = `
                <div class="modal-trailer">
                    <h5><i class="bi bi-play-circle"></i> Fragman</h5>
                    <div class="trailer-wrapper">
                        <iframe src="https://www.youtube.com/embed/${trailer.key}" 
                            title="${movie.title} Trailer" 
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" 
                            allowfullscreen loading="lazy"></iframe>
                    </div>
                </div>
            `;
        }

        // Director
        const director = (credits.crew || []).find(c => c.job === 'Director');
        const directorName = director ? director.name : 'Bilinmiyor';

        const html = `
            <div class="modal-backdrop-overlay">
                ${backdropUrl ? `<img src="${backdropUrl}" alt="${movie.title}" class="modal-backdrop-img">` : '<div style="height:180px;background:var(--bg-tertiary);"></div>'}
            </div>
            <div class="modal-detail-content">
                <div class="modal-detail-top">
                    <img src="${posterUrl}" alt="${movie.title}" class="modal-poster">
                    <div class="modal-info">
                        <h2 class="modal-movie-title">${movie.title}</h2>
                        ${movie.tagline ? `<p class="modal-movie-tagline">"${movie.tagline}"</p>` : ''}
                        <div class="modal-rating-large">
                            <i class="bi bi-star-fill"></i>
                            <span class="score">${rating}</span>
                            <span class="votes">(${voteCount} oy)</span>
                        </div>
                        <div class="modal-meta">
                            <div class="modal-meta-item">
                                <i class="bi bi-calendar3"></i>
                                <span>${formatDate(movie.release_date)}</span>
                            </div>
                            <div class="modal-meta-item">
                                <i class="bi bi-clock"></i>
                                <span>${runtime}</span>
                            </div>
                            <div class="modal-meta-item">
                                <i class="bi bi-megaphone"></i>
                                <span>${directorName}</span>
                            </div>
                        </div>
                        <div class="modal-genres">${genreBadges}</div>
                    </div>
                </div>

                ${movie.overview ? `
                <div class="modal-overview">
                    <h5><i class="bi bi-file-text"></i> Özet</h5>
                    <p>${movie.overview}</p>
                </div>
                ` : ''}

                ${castCards ? `
                <div class="modal-cast">
                    <h5><i class="bi bi-people"></i> Oyuncular</h5>
                    <div class="cast-grid">${castCards}</div>
                </div>
                ` : ''}

                ${trailerHtml}
            </div>
        `;

        $body.html(html);
    }

    // ===== SECTION TITLE UPDATE =====
    function updateSectionTitle(section, genreId) {
        const gid = genreId != null && genreId !== '' ? parseInt(genreId, 10) : NaN;
        if (!Number.isNaN(gid) && genreMap[gid]) {
            $mainSectionTitle.html(`<i class="bi bi-tag-fill"></i> ${genreMap[gid]} — Tür filtresi`);
            return;
        }
        const titles = {
            popular: '<i class="bi bi-fire"></i> Popüler Filmler',
            top_rated: '<i class="bi bi-star"></i> En İyi Puanlı Filmler',
            upcoming: '<i class="bi bi-calendar-event"></i> Yakında Vizyona Girecek Filmler',
            search: `<i class="bi bi-search"></i> "${currentQuery}" için sonuçlar`
        };
        $mainSectionTitle.html(titles[section] || titles.popular);
    }

    // ===== UI HELPERS =====
    function showLoading() {
        $moviesGrid.empty();
        $loadingSpinner.show();
    }

    function hideLoading() {
        $loadingSpinner.hide();
    }

    function scrollToContent() {
        $('html, body').animate({ scrollTop: $('#mainContent').offset().top - 80 }, 500);
    }

    // ===== EVENT BINDINGS =====
    function bindEvents() {

        // Theme toggle
        $themeToggle.on('click', toggleTheme);

        // Navbar scroll effect
        $(window).on('scroll', function () {
            const scrollTop = $(this).scrollTop();
            if (scrollTop > 60) {
                $('#mainNavbar').addClass('scrolled');
            } else {
                $('#mainNavbar').removeClass('scrolled');
            }

            // Back to top
            if (scrollTop > 400) {
                $backToTop.addClass('visible');
            } else {
                $backToTop.removeClass('visible');
            }
        });

        // Back to top
        $backToTop.on('click', function () {
            $('html, body').animate({ scrollTop: 0 }, 600);
        });

        // Search input with debounce
        $searchInput.on('input', function () {
            const query = $(this).val();
            clearTimeout(searchTimeout);
            searchTimeout = setTimeout(function () {
                fetchSuggestions(query);
            }, 350);
        });

        // Search submit
        $searchBtn.on('click', function () {
            performSearch($searchInput.val());
        });

        $searchInput.on('keypress', function (e) {
            if (e.which === 13) {
                performSearch($(this).val());
            }
        });

        // Suggestion click
        $(document).on('click', '.suggestion-item', function () {
            const movieId = $(this).data('id');
            $searchSuggestions.removeClass('active');
            openMovieDetail(movieId);
        });

        // Close suggestions on outside click
        $(document).on('click', function (e) {
            if (!$(e.target).closest('.search-wrapper').length) {
                $searchSuggestions.removeClass('active');
            }
        });

        // Hero tags
        $(document).on('click', '.hero-tag', function () {
            const genreId = $(this).data('genre');
            
            // 1. Arama çubuğunu temizle
            $searchInput.val('');
            currentQuery = '';

            // 2. Sayfanın altındaki Select (Dropdown) kutusunu da senkronize et
            $genreSelect.val(genreId);

            // 3. Bölümü 'popular' yap, başlığı güncelle ve seçili türe göre listele (discover API)
            currentSection = 'popular';
            updateSectionTitle('popular', genreId);
            loadMovies('popular', 1, genreId);
            
            // 4. Kullanıcıyı sonuçları görmesi için aşağı kaydır
            scrollToContent();
        });

        // Nav links
        $(document).on('click', '.nav-link[data-section]', function (e) {
            e.preventDefault();
            const section = $(this).data('section');

            // Update active state
            $('.nav-link').removeClass('active');
            $(this).addClass('active');

            if (section === 'home') {
                $('html, body').animate({ scrollTop: 0 }, 500);
                return;
            }

            currentQuery = '';
            $searchInput.val('');
            $genreSelect.val('');
            updateSectionTitle(section);
            loadMovies(section, 1);
            scrollToContent();
        });

        // Footer links
        $(document).on('click', '.footer-links a[data-section]', function (e) {
            e.preventDefault();
            const section = $(this).data('section');
            if (section === 'home') {
                $('html, body').animate({ scrollTop: 0 }, 500);
                return;
            }
            // Update nav active
            $('.nav-link').removeClass('active');
            $(`.nav-link[data-section="${section}"]`).addClass('active');

            currentQuery = '';
            $searchInput.val('');
            updateSectionTitle(section);
            loadMovies(section, 1);
            scrollToContent();
        });

        // Genre filter
        $genreSelect.on('change', function () {
            const genre = $(this).val();
            if (currentSection === 'search') {
                currentSection = 'popular';
            }
            updateSectionTitle(currentSection, genre);
            loadMovies(currentSection, 1, genre);
        });

        // Movie card click
        $(document).on('click', '.movie-card', function () {
            const movieId = $(this).data('id');
            openMovieDetail(movieId);
        });

        // Trending card click
        $(document).on('click', '.trending-card', function () {
            const movieId = $(this).data('id');
            openMovieDetail(movieId);
        });

        // Pagination click
        $(document).on('click', '.page-link[data-page]', function (e) {
            e.preventDefault();
            const page = parseInt($(this).data('page'));
            if (page < 1 || page > totalPages || page === currentPage) return;
            loadMovies(currentSection, page, currentGenre);
            scrollToContent();
        });

        // Trending slider controls
        $('#trendPrev').on('click', function () {
            slideTrending('prev');
        });
        $('#trendNext').on('click', function () {
            slideTrending('next');
        });

        // Trending slider touch support
        let touchStartX = 0;
        let touchEndX = 0;
        const trendingSlider = document.getElementById('trendingSlider');
        if (trendingSlider) {
            trendingSlider.addEventListener('touchstart', function (e) {
                touchStartX = e.changedTouches[0].screenX;
            }, { passive: true });
            trendingSlider.addEventListener('touchend', function (e) {
                touchEndX = e.changedTouches[0].screenX;
                if (touchStartX - touchEndX > 60) {
                    slideTrending('next');
                } else if (touchEndX - touchStartX > 60) {
                    slideTrending('prev');
                }
            }, { passive: true });
        }

        // Stop video on modal close
        $('#movieModal').on('hidden.bs.modal', function () {
            $('#movieModalBody').find('iframe').attr('src', '');
        });
    }

})(jQuery);
