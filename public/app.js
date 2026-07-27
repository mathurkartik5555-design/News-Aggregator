// FRONTEND LOGIC - NEWS AGGREGATOR & EQUITY RESEARCH DASHBOARD

document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const btnRefresh = document.getElementById('btn-refresh');
  const lastUpdatedText = document.getElementById('last-updated-text');
  const cardsContainer = document.getElementById('cards-container');
  const viewTitle = document.getElementById('view-title');
  const btnThemeToggle = document.getElementById('btn-theme-toggle');
  const searchInput = document.getElementById('search-input');
  
  // Sidebar elements
  const appSidebar = document.getElementById('app-sidebar');
  const btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
  const btnHideSidebar = document.getElementById('btn-hide-sidebar');
  const navItems = document.querySelectorAll('.nav-item');
  const badgeIndia = document.getElementById('badge-india');
  const badgeWorld = document.getElementById('badge-world');
  const badgeLogistics = document.getElementById('badge-logistics');
  const badgeBookmarks = document.getElementById('badge-bookmarks');
  const badgeWatchlistCount = document.getElementById('badge-watchlist-count');

  // Breaking News Banner
  const breakingBanner = document.getElementById('breaking-banner');
  const breakingText = document.getElementById('breaking-text');
  const breakingLink = document.getElementById('breaking-link');
  const btnCloseBreaking = document.getElementById('btn-close-breaking');

  // Market Scorecard Widget
  const scorecardGrid = document.getElementById('scorecard-grid');

  // Watchlist Modal
  const btnManageWatchlist = document.getElementById('btn-manage-watchlist');
  const watchlistModal = document.getElementById('watchlist-modal');
  const btnCloseWatchlist = document.getElementById('btn-close-watchlist');
  const btnSaveWatchlist = document.getElementById('btn-save-watchlist');
  const inputWatchlistTag = document.getElementById('input-watchlist-tag');
  const btnAddWatchlistTag = document.getElementById('btn-add-watchlist-tag');
  const watchlistTagsList = document.getElementById('watchlist-tags-list');

  // Inshorts Mode Elements
  const btnViewMode = document.getElementById('btn-view-mode');
  const btnExitInshorts = document.getElementById('btn-exit-inshorts');
  const inshortsPrev = document.getElementById('inshorts-prev');
  const inshortsNext = document.getElementById('inshorts-next');
  const inshortsCardSlot = document.getElementById('inshorts-card-slot');
  const inshortsCounter = document.getElementById('inshorts-counter');
  const btnToggleMobileFrame = document.getElementById('btn-toggle-mobile-frame');

  // STATE
  let activeFeedCategory = 'india'; // 'india', 'world', 'logistics', 'all', 'bookmarks', 'watchlist'
  let rawNewsData = { india: [], world: [], logistics: [] };
  let activeSector = 'all';
  let activeSearchQuery = '';
  let activeFilters = {
    'high-priority': false,
    'earnings': false,
    'watchlist': false
  };

  // Local Storage State
  let userWatchlist = JSON.parse(localStorage.getItem('userWatchlist') || '["TCS", "RELIANCE", "RBI", "HDFCBANK", "Inflation"]');
  let userBookmarks = JSON.parse(localStorage.getItem('userBookmarks') || '{}'); // { articleId: articleObj }
  const readArticles = new Set(JSON.parse(localStorage.getItem('readArticles') || '[]'));

  // Inshorts mode state
  let isInshortsMode = false;
  let inshortsIndex = 0;
  let inshortsList = [];

  // Theme setup
  const currentTheme = localStorage.getItem('theme') || 'light';
  if (currentTheme === 'dark') {
    document.body.classList.add('dark-theme');
    updateThemeIcons(true);
  }

  // Initialize
  fetchNews(false);
  renderTickerAndScorecard();
  updateWatchlistBadge();
  updateBookmarksBadge();

  setInterval(renderTickerAndScorecard, 30 * 1000);

  // EVENT LISTENERS
  btnRefresh.addEventListener('click', () => fetchNews(true));

  // Sidebar navigation
  navItems.forEach(item => {
    item.addEventListener('click', () => {
      navItems.forEach(i => i.classList.remove('active'));
      item.classList.add('active');
      const feed = item.getAttribute('data-feed');
      switchCategory(feed);
      
      // Close sidebar on mobile after tap
      if (window.innerWidth <= 900) {
        appSidebar.classList.remove('open');
      }
    });
  });

  if (btnToggleSidebar) {
    btnToggleSidebar.addEventListener('click', () => {
      const container = document.querySelector('.dashboard-container');
      if (window.innerWidth > 900 && container.classList.contains('sidebar-hidden')) {
        container.classList.remove('sidebar-hidden');
      } else {
        appSidebar.classList.toggle('open');
      }
    });
  }

  if (btnHideSidebar) {
    btnHideSidebar.addEventListener('click', () => {
      document.querySelector('.dashboard-container').classList.add('sidebar-hidden');
    });
  }

  // Theme toggle
  btnThemeToggle.addEventListener('click', () => {
    const isDark = document.body.classList.toggle('dark-theme');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
    updateThemeIcons(isDark);
  });

  // Watchlist Modal controls
  if (btnManageWatchlist) {
    btnManageWatchlist.addEventListener('click', () => {
      renderWatchlistModalTags();
      watchlistModal.classList.remove('hidden');
    });
  }

  if (btnCloseWatchlist) {
    btnCloseWatchlist.addEventListener('click', () => watchlistModal.classList.add('hidden'));
  }
  if (btnSaveWatchlist) {
    btnSaveWatchlist.addEventListener('click', () => watchlistModal.classList.add('hidden'));
  }

  if (btnAddWatchlistTag) {
    btnAddWatchlistTag.addEventListener('click', addWatchlistTag);
  }
  if (inputWatchlistTag) {
    inputWatchlistTag.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') addWatchlistTag();
    });
  }

  // Breaking banner close
  if (btnCloseBreaking) {
    btnCloseBreaking.addEventListener('click', () => breakingBanner.classList.add('hidden'));
  }

  // Sector Pill Filter Buttons
  const sectorPills = document.querySelectorAll('#sector-pills .pill');
  sectorPills.forEach(pill => {
    pill.addEventListener('click', () => {
      sectorPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      activeSector = pill.getAttribute('data-sector');
      renderCurrentFeed();
    });
  });

  // Filter Toggles
  const filterPills = document.querySelectorAll('#filter-pills .pill-toggle');
  filterPills.forEach(pill => {
    pill.addEventListener('click', () => {
      const filterType = pill.getAttribute('data-filter');
      activeFilters[filterType] = !activeFilters[filterType];
      pill.classList.toggle('active', activeFilters[filterType]);
      renderCurrentFeed();
    });
  });

  // Density Toggle Listener
  let activeDensity = 'comfortable';
  const densityPills = document.querySelectorAll('#density-pills .pill');
  densityPills.forEach(pill => {
    pill.addEventListener('click', () => {
      densityPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      activeDensity = pill.getAttribute('data-density');
      if (cardsContainer) {
        cardsContainer.classList.toggle('compact-mode', activeDensity === 'compact');
      }
      renderCurrentFeed();
    });
  });

  // Search input
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      activeSearchQuery = e.target.value.toLowerCase().trim();
      renderCurrentFeed();
    });
  }

  // Inshorts Mode Event Listeners
  if (btnViewMode) btnViewMode.addEventListener('click', toggleInshortsMode);
  if (btnExitInshorts) btnExitInshorts.addEventListener('click', () => { if (isInshortsMode) toggleInshortsMode(); });
  if (inshortsPrev) inshortsPrev.addEventListener('click', navigateInshortsPrev);
  if (inshortsNext) inshortsNext.addEventListener('click', navigateInshortsNext);

  if (btnToggleMobileFrame) {
    btnToggleMobileFrame.addEventListener('click', () => {
      const container = document.getElementById('inshorts-container');
      if (container) {
        container.classList.toggle('mobile-frame-active');
        const isActive = container.classList.contains('mobile-frame-active');
        btnToggleMobileFrame.querySelector('span').textContent = isActive ? 'Desktop View' : 'Mobile Mode';
      }
    });
  }

  // Keyboard navigation for Inshorts
  window.addEventListener('keydown', (e) => {
    if (!isInshortsMode) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      navigateInshortsNext();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      navigateInshortsPrev();
    }
  });

  // Touch and Mouse drag-to-scroll swipe navigation
  let dragStartY = 0;
  let isDragging = false;
  function startDrag(y) { dragStartY = y; isDragging = true; }
  function endDrag(y) {
    if (!isDragging) return;
    isDragging = false;
    const diff = dragStartY - y;
    if (diff > 50) navigateInshortsNext();
    else if (diff < -50) navigateInshortsPrev();
  }

  if (inshortsCardSlot) {
    inshortsCardSlot.addEventListener('touchstart', e => startDrag(e.touches[0].clientY), { passive: true });
    inshortsCardSlot.addEventListener('touchend', e => endDrag(e.changedTouches[0].clientY), { passive: true });
    inshortsCardSlot.addEventListener('mousedown', e => { startDrag(e.clientY); inshortsCardSlot.style.cursor = 'grabbing'; });
    inshortsCardSlot.addEventListener('mouseup', e => { endDrag(e.clientY); inshortsCardSlot.style.cursor = 'grab'; });
    inshortsCardSlot.addEventListener('mouseleave', e => { if (isDragging) { endDrag(e.clientY); inshortsCardSlot.style.cursor = 'grab'; } });
  }

  // FETCH NEWS DATA
  async function fetchNews(isManualRefresh = false) {
    if (isManualRefresh) {
      btnRefresh.querySelector('span').textContent = 'Refreshing...';
      btnRefresh.style.opacity = '0.7';
    }

    try {
      const endpoint = isManualRefresh ? '/api/refresh' : '/api/news';
      const method = isManualRefresh ? 'POST' : 'GET';
      const response = await fetch(endpoint, { method });
      const json = await response.json();

      if (json.success) {
        rawNewsData = json.data;
        updateSidebarBadges();
        updateLastUpdated(json.lastFetched);
        triggerBreakingBanner();
        renderCurrentFeed();
      }
    } catch (err) {
      console.error('Error fetching news:', err);
    } finally {
      if (isManualRefresh) {
        btnRefresh.querySelector('span').textContent = 'Refresh';
        btnRefresh.style.opacity = '1';
      }
    }
  }

  function updateLastUpdated(timestampStr) {
    if (!timestampStr) return;
    const date = new Date(timestampStr);
    lastUpdatedText.textContent = `Updated ${formatTimeAgo(date)}`;
  }

  function updateSidebarBadges() {
    if (badgeIndia) badgeIndia.textContent = rawNewsData.india ? rawNewsData.india.length : 0;
    if (badgeWorld) badgeWorld.textContent = rawNewsData.world ? rawNewsData.world.length : 0;
    if (badgeLogistics) badgeLogistics.textContent = rawNewsData.logistics ? rawNewsData.logistics.length : 0;
    updateBookmarksBadge();
    updateWatchlistBadge();
  }

  function updateBookmarksBadge() {
    const count = Object.keys(userBookmarks).length;
    if (badgeBookmarks) badgeBookmarks.textContent = count;
  }

  function updateWatchlistBadge() {
    if (badgeWatchlistCount) badgeWatchlistCount.textContent = userWatchlist.length;
  }

  // SWITCH CATEGORY FEED
  function switchCategory(category) {
    activeFeedCategory = category;
    const titleMap = {
      india: 'India Markets Feed',
      world: 'Global / World News',
      logistics: 'Logistics & Transport Feed',
      all: 'All Feeds (Combined Overview)',
      bookmarks: 'Saved Research Bookmarks',
      watchlist: 'Watchlist Alerts Feed'
    };
    if (viewTitle) viewTitle.textContent = titleMap[category] || 'News Feed';

    if (isInshortsMode) {
      prepareInshortsList();
      renderInshortsCard();
    } else {
      renderCurrentFeed();
    }
  }

  // GET ACTIVE ARTICLES ARRAY
  function getRawCategoryArticles() {
    if (activeFeedCategory === 'india') return rawNewsData.india || [];
    if (activeFeedCategory === 'world') return rawNewsData.world || [];
    if (activeFeedCategory === 'logistics') return rawNewsData.logistics || [];
    if (activeFeedCategory === 'all') return [...(rawNewsData.india || []), ...(rawNewsData.world || []), ...(rawNewsData.logistics || [])];
    if (activeFeedCategory === 'bookmarks') return Object.values(userBookmarks);
    if (activeFeedCategory === 'watchlist') {
      const combined = [...(rawNewsData.india || []), ...(rawNewsData.world || []), ...(rawNewsData.logistics || [])];
      return combined.filter(article => isWatchlistMatch(article));
    }
    return rawNewsData.india || [];
  }

  // FILTER & PROCESS ARTICLES
  function getFilteredArticles() {
    let articles = getRawCategoryArticles();

    // Sector Filter
    if (activeSector !== 'all') {
      articles = articles.filter(a => a.sectors && a.sectors.includes(activeSector));
    }

    // High Priority Filter
    if (activeFilters['high-priority']) {
      articles = articles.filter(a => a.priority >= 30);
    }

    // Earnings Filter
    if (activeFilters['earnings']) {
      articles = articles.filter(a => a.isEarnings);
    }

    // Watchlist Match Filter
    if (activeFilters['watchlist']) {
      articles = articles.filter(a => isWatchlistMatch(a));
    }

    // Search query
    if (activeSearchQuery) {
      articles = articles.filter(a => {
        const title = (a.title || '').toLowerCase();
        const summary = (a.summary || '').toLowerCase();
        const source = (a.source || '').toLowerCase();
        return title.includes(activeSearchQuery) || summary.includes(activeSearchQuery) || source.includes(activeSearchQuery);
      });
    }

    return articles;
  }

  function isWatchlistMatch(article) {
    if (!userWatchlist || userWatchlist.length === 0) return false;
    const text = `${article.title || ''} ${article.summary || ''}`.toLowerCase();
    return userWatchlist.some(term => text.includes(term.toLowerCase()));
  }

  // RENDER CURRENT FEED CARDS
  function renderCurrentFeed() {
    if (!cardsContainer) return;
    const articles = getFilteredArticles();

    if (articles.length === 0) {
      cardsContainer.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 3rem 1rem; color: var(--text-muted);">
          <p style="font-size: 1.1rem; font-weight: 600;">No articles match your active search or filters.</p>
          <p style="font-size: 0.85rem; margin-top: 0.5rem;">Try resetting your sector filters or search keywords.</p>
        </div>
      `;
      return;
    }

    cardsContainer.innerHTML = '';
    articles.forEach(article => {
      const cardEl = createNewsCardElement(article);
      cardsContainer.appendChild(cardEl);
    });
  }

  // CREATE SINGLE NEWS CARD DOM ELEMENT
  function createNewsCardElement(article) {
    const card = document.createElement('article');
    const isMatched = isWatchlistMatch(article);
    const isBookmarked = !!userBookmarks[article.id];
    const isRead = readArticles.has(article.link);

    card.className = `news-card ${isMatched ? 'watchlist-matched-card' : ''} ${isRead ? 'read' : ''}`;
    
    // Multi-source pill rendering
    let sourceHtml = `<span class="source-tag">${escapeHtml(article.source)}</span>`;
    if (article.sources && article.sources.length > 1) {
      sourceHtml = `<span class="sources-group-badge" title="Covered by ${article.sources.map(s => s.name).join(', ')}">${escapeHtml(article.source)} +${article.sources.length - 1} sources</span>`;
    }

    // Sentiment badge
    const sentiment = article.sentiment || { label: 'Neutral', code: 'neutral' };
    const sentimentClass = sentiment.code || 'neutral';
    const sentimentIcon = sentimentClass === 'bullish' ? '🟢' : (sentimentClass === 'bearish' ? '🔴' : '⚪');

    // Limit to max 2 badges per card to prevent clutter
    const badgeElements = [];
    if (isMatched) {
      badgeElements.push(`<span class="watchlist-badge">★ Watchlist</span>`);
    }
    badgeElements.push(`<span class="sentiment-badge ${sentimentClass}">${sentimentIcon} ${sentiment.label}</span>`);
    if (badgeElements.length < 2 && article.isEarnings) {
      badgeElements.push(`<span class="earnings-badge">EARNINGS</span>`);
    }
    if (badgeElements.length < 2 && article.priority >= 35) {
      badgeElements.push(`<span class="priority-pill">HIGH PRIORITY</span>`);
    }

    // Sector tags
    const sectorHtml = (article.sectors || []).map(sec => `<span class="sector-chip">#${escapeHtml(sec)}</span>`).join('');

    card.innerHTML = `
      <div class="card-header-row">
        <div class="card-source-time">
          ${sourceHtml}
          <span>•</span>
          <span class="time-tag">${article.timeAgo || 'Recent'}</span>
        </div>
        <div class="card-badges">
          ${badgeElements.join('')}
        </div>
      </div>

      <h3 class="card-title">${boldFinancialTerms(escapeHtml(article.title))}</h3>
      
      <p class="card-summary">${boldFinancialTerms(escapeHtml(article.summary))}</p>

      <div class="card-sectors">
        ${sectorHtml}
      </div>

      <div class="card-footer">
        <a href="${article.link}" target="_blank" rel="noopener" class="card-link" data-link="${article.link}">
          <span>Read Full Story</span>
          <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5l7 7m0 0l-7 7m7-7H3"/></svg>
        </a>

        <button class="btn-bookmark ${isBookmarked ? 'bookmarked' : ''}" data-id="${article.id}" aria-label="Bookmark story">
          <svg fill="${isBookmarked ? 'currentColor' : 'none'}" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"/>
          </svg>
        </button>
      </div>
    `;

    // Bookmark toggle
    const btnBm = card.querySelector('.btn-bookmark');
    btnBm.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleBookmark(article, btnBm);
    });

    // Mark as read on link click
    const linkEl = card.querySelector('.card-link');
    linkEl.addEventListener('click', () => {
      readArticles.add(article.link);
      localStorage.setItem('readArticles', JSON.stringify(Array.from(readArticles)));
      card.classList.add('read');
    });

    return card;
  }

  // BOOKMARK TOGGLE
  function toggleBookmark(article, btnElement) {
    if (userBookmarks[article.id]) {
      delete userBookmarks[article.id];
      btnElement.classList.remove('bookmarked');
      btnElement.querySelector('svg').setAttribute('fill', 'none');
    } else {
      userBookmarks[article.id] = article;
      btnElement.classList.add('bookmarked');
      btnElement.querySelector('svg').setAttribute('fill', 'currentColor');
    }
    localStorage.setItem('userBookmarks', JSON.stringify(userBookmarks));
    updateBookmarksBadge();

    if (activeFeedCategory === 'bookmarks') {
      renderCurrentFeed();
    }
  }

  // BREAKING NEWS FLASH BANNER
  function triggerBreakingBanner() {
    const all = [...(rawNewsData.india || []), ...(rawNewsData.world || []), ...(rawNewsData.logistics || [])];
    const topBreaking = all.find(a => a.priority >= 40 && a.timeAgo && (a.timeAgo.includes('m ago') || a.timeAgo === 'Just now'));

    if (topBreaking && breakingBanner && breakingText && breakingLink) {
      breakingText.textContent = topBreaking.title;
      breakingLink.href = topBreaking.link;
      breakingBanner.classList.remove('hidden');
    }
  }

  // MARKET SCORECARD WIDGET
  async function renderTickerAndScorecard() {
    try {
      const res = await fetch('/api/markets');
      const json = await res.json();

      if (json.success && json.data) {
        // Ticker track
        const tickerContainer = document.getElementById('ticker-container');
        if (tickerContainer) {
          const itemsHtml = json.data.map(item => {
            const isPos = (item.change || 0) >= 0;
            const sign = isPos ? '+' : '';
            return `
              <div class="ticker-item">
                <span class="ticker-name">${escapeHtml(item.name)}</span>
                <span class="ticker-price">${item.price ? item.price.toFixed(2) : '-'}</span>
                <span class="ticker-change ${isPos ? 'positive' : 'negative'}">
                  ${sign}${item.change ? item.change.toFixed(2) : '0.00'} (${sign}${item.changePercent ? item.changePercent.toFixed(2) : '0.00'}%)
                </span>
              </div>
            `;
          }).join('');

          tickerContainer.innerHTML = `<div class="ticker-track">${itemsHtml}${itemsHtml}</div>`;
        }

        // Market Scorecard grid
        if (scorecardGrid) {
          scorecardGrid.innerHTML = json.data.slice(0, 4).map(item => {
            const isPos = (item.change || 0) >= 0;
            const sign = isPos ? '+' : '';
            return `
              <div class="scorecard-card">
                <span class="scorecard-name">${escapeHtml(item.name)}</span>
                <span class="scorecard-val ${isPos ? 'positive' : 'negative'}" style="color: ${isPos ? '#10b981' : '#ef4444'}">
                  ${item.price ? item.price.toFixed(2) : '-'} <small>(${sign}${item.changePercent ? item.changePercent.toFixed(2) : '0'}%)</small>
                </span>
              </div>
            `;
          }).join('');
        }
      }
    } catch (err) {
      console.error('Error loading market scorecard:', err);
    }
  }

  // WATCHLIST MODAL CONTROLS
  function renderWatchlistModalTags() {
    if (!watchlistTagsList) return;
    watchlistTagsList.innerHTML = userWatchlist.map(tag => `
      <div class="watchlist-tag-item">
        <span>${escapeHtml(tag)}</span>
        <button class="btn-remove-tag" data-tag="${escapeHtml(tag)}">&times;</button>
      </div>
    `).join('');

    watchlistTagsList.querySelectorAll('.btn-remove-tag').forEach(btn => {
      btn.addEventListener('click', () => {
        const tag = btn.getAttribute('data-tag');
        userWatchlist = userWatchlist.filter(t => t !== tag);
        localStorage.setItem('userWatchlist', JSON.stringify(userWatchlist));
        updateWatchlistBadge();
        renderWatchlistModalTags();
        renderCurrentFeed();
      });
    });
  }

  function addWatchlistTag() {
    const val = inputWatchlistTag.value.trim();
    if (val && !userWatchlist.includes(val)) {
      userWatchlist.push(val);
      localStorage.setItem('userWatchlist', JSON.stringify(userWatchlist));
      inputWatchlistTag.value = '';
      updateWatchlistBadge();
      renderWatchlistModalTags();
      renderCurrentFeed();
    }
  }

  // INSHORTS MODE LOGIC
  function toggleInshortsMode() {
    isInshortsMode = !isInshortsMode;
    document.body.classList.toggle('inshorts-active', isInshortsMode);
    
    const inshortsContainer = document.getElementById('inshorts-container');
    if (inshortsContainer) inshortsContainer.classList.toggle('active', isInshortsMode);

    if (btnViewMode) {
      btnViewMode.textContent = isInshortsMode ? 'Grid View' : 'Inshorts';
    }

    if (isInshortsMode) {
      prepareInshortsList();
      inshortsIndex = 0;
      renderInshortsCard();
    }
  }

  function prepareInshortsList() {
    inshortsList = getFilteredArticles();
  }

  function renderInshortsCard() {
    if (!inshortsCardSlot || inshortsList.length === 0) {
      if (inshortsCardSlot) {
        inshortsCardSlot.innerHTML = `<div class="news-card"><h3 class="card-title">No articles found in active view.</h3></div>`;
      }
      return;
    }

    if (inshortsIndex >= inshortsList.length) inshortsIndex = 0;
    if (inshortsIndex < 0) inshortsIndex = inshortsList.length - 1;

    const article = inshortsList[inshortsIndex];
    inshortsCardSlot.innerHTML = '';
    const cardEl = createNewsCardElement(article);
    inshortsCardSlot.appendChild(cardEl);

    if (inshortsCounter) {
      inshortsCounter.textContent = `${inshortsIndex + 1} of ${inshortsList.length}`;
    }
  }

  function navigateInshortsNext() {
    if (!isInshortsMode || inshortsList.length === 0) return;
    inshortsIndex++;
    if (inshortsIndex >= inshortsList.length) inshortsIndex = 0;
    renderInshortsCard();
  }

  function navigateInshortsPrev() {
    if (!isInshortsMode || inshortsList.length === 0) return;
    inshortsIndex--;
    if (inshortsIndex < 0) inshortsIndex = inshortsList.length - 1;
    renderInshortsCard();
  }

  // SELECTIVE FINANCIAL HIGHLIGHTER (clean & non-cluttered)
  function boldFinancialTerms(text) {
    if (!text) return '';

    // Only bold primary financial currency figures & percentage changes (e.g. $85 billion, +12.5%, 17.4%)
    const patterns = [
      /\b(\d+(\.\d+)?\s*(percent|%|bps))\b/gi,
      /\b(USD\s*\d+(\.\d+)?(\s*(billion|million|trillion|B|M))?)\b/gi,
      /\b(Rs\.?\s*\d+(\.\d+)?(\s*(cr|crore|lakh|billion|million))?)\b/gi,
      /\b(\$\d+(\.\d+)?(\s*(billion|million|trillion|B|M))?)\b/gi,
      /\b(EBITDA|PAT|P\/E|EPS|CAGR)\b/g
    ];

    let processed = text;
    patterns.forEach(pattern => {
      processed = processed.replace(pattern, '<strong>$&</strong>');
    });

    return processed;
  }

  function updateThemeIcons(isDark) {
    const moon = btnThemeToggle.querySelector('.moon-icon');
    const sun = btnThemeToggle.querySelector('.sun-icon');
    if (isDark) {
      moon.classList.add('hidden');
      sun.classList.remove('hidden');
    } else {
      moon.classList.remove('hidden');
      sun.classList.add('hidden');
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function formatTimeAgo(date) {
    const seconds = Math.floor((new Date() - date) / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    if (hours > 0) return `${hours}h ago`;
    if (minutes > 0) return `${minutes}m ago`;
    return 'Just now';
  }
});
