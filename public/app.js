// FRONTEND LOGIC - NEWS AGGREGATOR

document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const btnRefresh = document.getElementById('btn-refresh');
  const lastUpdatedText = document.getElementById('last-updated-text');
  const containerIndia = document.getElementById('container-india');
  const containerWorld = document.getElementById('container-world');
  const containerLogistics = document.getElementById('container-logistics');
  const tabButtons = document.querySelectorAll('.tab-button');
  const btnThemeToggle = document.getElementById('btn-theme-toggle');
  const searchInput = document.getElementById('search-input');
  
  // Inshorts mode elements
  const btnViewMode = document.getElementById('btn-view-mode');
  const btnExitInshorts = document.getElementById('btn-exit-inshorts');
  const inshortsPrev = document.getElementById('inshorts-prev');
  const inshortsNext = document.getElementById('inshorts-next');
  const inshortsCardSlot = document.getElementById('inshorts-card-slot');
  const inshortsCounter = document.getElementById('inshorts-counter');
  const btnToggleMobileFrame = document.getElementById('btn-toggle-mobile-frame');
  
  const feedColumns = {
    india: document.getElementById('col-india'),
    world: document.getElementById('col-world'),
    logistics: document.getElementById('col-logistics')
  };

  // State
  let activeTab = 'india';
  let rawNewsData = null; // Original data from backend
  let activeSort = 'priority-desc';
  let activeSearchQuery = '';
  let activeFilters = {
    'high-priority': false,
    'earnings': false
  };

  // Inshorts mode state
  let isInshortsMode = false;
  let inshortsIndex = 0;
  let inshortsList = [];

  // Read/Unread Articles local persistence
  const readArticles = new Set(JSON.parse(localStorage.getItem('readArticles') || '[]'));

  // Theme Caching and Initialization
  const currentTheme = localStorage.getItem('theme') || 'light';
  if (currentTheme === 'dark') {
    document.body.classList.add('dark-theme');
    updateThemeIcons(true);
  }

  // Initialize: Fetch news on load
  fetchNews(false);
  renderTicker();

  // Refresh market data every 30 seconds (real-time when open, otherwise latest day's close)
  setInterval(renderTicker, 30 * 1000);

  // Event Listeners
  btnRefresh.addEventListener('click', () => {
    fetchNews(true);
  });

  // Mobile Tabs
  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTab = btn.getAttribute('data-tab');
      switchTab(targetTab);
    });
  });

  // Theme Toggle Event
  btnThemeToggle.addEventListener('click', () => {
    const isDark = document.body.classList.toggle('dark-theme');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
    updateThemeIcons(isDark);
  });

  // Inshorts Mode Event Listeners
  if (btnViewMode) btnViewMode.addEventListener('click', toggleInshortsMode);
  if (btnExitInshorts) btnExitInshorts.addEventListener('click', () => { if (isInshortsMode) toggleInshortsMode(); });
  if (inshortsPrev) inshortsPrev.addEventListener('click', navigateInshortsPrev);
  if (inshortsNext) inshortsNext.addEventListener('click', navigateInshortsNext);

  // Mobile View simulation frame toggle listener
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
  
  function startDrag(y) {
    dragStartY = y;
    isDragging = true;
  }
  
  function endDrag(y) {
    if (!isDragging) return;
    isDragging = false;
    const diff = dragStartY - y;
    const threshold = 50; // drag threshold
    if (diff > threshold) {
      navigateInshortsNext();
    } else if (diff < -threshold) {
      navigateInshortsPrev();
    }
  }

  if (inshortsCardSlot) {
    // Touch Drag support
    inshortsCardSlot.addEventListener('touchstart', e => {
      startDrag(e.touches[0].clientY);
    }, { passive: true });
    inshortsCardSlot.addEventListener('touchend', e => {
      endDrag(e.changedTouches[0].clientY);
    }, { passive: true });

    // Mouse Drag support (simulates mobile touch dragging)
    inshortsCardSlot.addEventListener('mousedown', e => {
      startDrag(e.clientY);
      inshortsCardSlot.style.cursor = 'grabbing';
    });
    inshortsCardSlot.addEventListener('mouseup', e => {
      endDrag(e.clientY);
      inshortsCardSlot.style.cursor = 'grab';
    });
    inshortsCardSlot.addEventListener('mouseleave', e => {
      if (isDragging) {
        endDrag(e.clientY);
        inshortsCardSlot.style.cursor = 'grab';
      }
    });
    // Set default cursor to grab for card slot in Inshorts view
    inshortsCardSlot.style.cursor = 'grab';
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

  async function renderTicker() {
    const container = document.getElementById('ticker-container');
    if (!container) return;
    
    const track = container.querySelector('.ticker-track');
    const isInitialLoad = !track || track.querySelector('span')?.textContent.includes('Loading') || track.querySelector('span')?.textContent.includes('unavailable');
    
    try {
      const res = await fetch('/api/markets');
      const json = await res.json();
      if (!json.success) throw new Error('Failed');
      
      if (isInitialLoad) {
        let itemsHtml = '';
        json.data.forEach((item, idx) => {
          const isPos = item.change >= 0;
          const colorClass = isPos ? 'positive' : 'negative';
          const sign = isPos ? '+' : '';
          const isCurrency = item.symbol === 'USDINR=X';
          const decimals = isCurrency ? 4 : 2;
          const price = (item.price || 0).toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
          const change = (item.change || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          const pct = (item.changePercent || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          
          itemsHtml += `
            <div class="ticker-item" data-index="${idx}">
              <span class="ticker-name">${item.name}</span>
              <span class="ticker-price">${price}</span>
              <span class="ticker-change ${colorClass}">${sign}${change} (${sign}${pct}%)</span>
            </div>
          `;
        });
        container.innerHTML = `<div class="ticker-track">${itemsHtml}${itemsHtml}</div>`;
      } else {
        const items = container.querySelectorAll('.ticker-item');
        json.data.forEach((item, idx) => {
          const instances = [items[idx], items[idx + json.data.length]];
          instances.forEach(inst => {
            if (!inst) return;
            const priceEl = inst.querySelector('.ticker-price');
            const changeEl = inst.querySelector('.ticker-change');
            
            const isPos = item.change >= 0;
            const colorClass = isPos ? 'positive' : 'negative';
            const sign = isPos ? '+' : '';
            const isCurrency = item.symbol === 'USDINR=X';
            const decimals = isCurrency ? 4 : 2;
            const priceText = (item.price || 0).toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
            const changeText = (item.change || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            const pctText = (item.changePercent || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            
            if (priceEl) priceEl.textContent = priceText;
            if (changeEl) {
              changeEl.textContent = `${sign}${changeText} (${sign}${pctText}%)`;
              changeEl.className = `ticker-change ${colorClass}`;
            }
          });
        });
      }
    } catch (e) {
      if (isInitialLoad) {
        container.innerHTML = '<div class="ticker-track"><span style="color:var(--text-muted)">Market data unavailable</span></div>';
      }
    }
  }

  // Search Input Event
  searchInput.addEventListener('input', (e) => {
    activeSearchQuery = e.target.value.trim();
    processAndRenderFeeds();
  });

  // Sort Pills Events
  const sortPills = document.querySelectorAll('#sort-pills .pill');
  sortPills.forEach(pill => {
    pill.addEventListener('click', () => {
      sortPills.forEach(p => p.classList.remove('active'));
      pill.classList.add('active');
      activeSort = pill.getAttribute('data-sort');
      processAndRenderFeeds();
    });
  });

  // Filter Pills Events
  const filterPills = document.querySelectorAll('#filter-pills .pill-toggle');
  filterPills.forEach(pill => {
    pill.addEventListener('click', () => {
      pill.classList.toggle('active');
      const filterType = pill.getAttribute('data-filter');
      activeFilters[filterType] = pill.classList.contains('active');
      processAndRenderFeeds();
    });
  });

  // Mark Article as Read Helper
  function markAsRead(link, cardElement) {
    if (!readArticles.has(link)) {
      readArticles.add(link);
      localStorage.setItem('readArticles', JSON.stringify(Array.from(readArticles)));
      if (cardElement) {
        cardElement.classList.add('read');
      }
    }
  }

  // Process rawNewsData based on active search, filters & sort, then render
  function processAndRenderFeeds() {
    if (!rawNewsData) return;

    const processedData = {};
    for (const category of ['india', 'world', 'logistics']) {
      let items = [...(rawNewsData[category] || [])];

      // 1. Apply Search Query Filter
      if (activeSearchQuery) {
        const q = activeSearchQuery.toLowerCase();
        items = items.filter(item => 
          item.title.toLowerCase().includes(q) || 
          item.summary.toLowerCase().includes(q) ||
          item.source.toLowerCase().includes(q)
        );
      }

      // 2. Apply Curation Filters
      if (activeFilters['high-priority']) {
        items = items.filter(item => item.priority > 35);
      }
      if (activeFilters['earnings']) {
        items = items.filter(item => item.isEarnings);
      }

      // 3. Apply Sorting
      items.sort((a, b) => {
        if (activeSort === 'priority-desc') {
          return b.priority - a.priority;
        } else if (activeSort === 'priority-asc') {
          return a.priority - b.priority;
        } else if (activeSort === 'date-desc') {
          return new Date(b.pubDate) - new Date(a.pubDate);
        } else if (activeSort === 'date-asc') {
          return new Date(a.pubDate) - new Date(b.pubDate);
        }
        return 0;
      });

      processedData[category] = items;
    }

    renderFeeds(processedData);
  }

  // Fetch News from Backend
  async function fetchNews(isForceRefresh = false) {
    try {
      setLoadingState(true);
      const url = isForceRefresh ? '/api/refresh' : '/api/news';
      const method = isForceRefresh ? 'POST' : 'GET';
      
      const response = await fetch(url, {
        method: method,
        headers: { 'Content-Type': 'application/json' }
      });
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const result = await response.json();
      
      if (result.success && result.data) {
        rawNewsData = result.data;
        processAndRenderFeeds();
        updateLastFetched(result.lastFetched);
      } else {
        renderError('Failed to parse news payload.');
      }
    } catch (error) {
      console.error('Error fetching news:', error);
      renderError('Unable to connect to news server.');
    } finally {
      setLoadingState(false);
    }
  }

  // Set loading states
  function setLoadingState(isLoading) {
    if (isLoading) {
      btnRefresh.classList.add('loading');
      btnRefresh.disabled = true;
      btnRefresh.querySelector('span').textContent = 'Refreshing...';
      
      // If containers are empty, show skeleton loaders
      if (containerIndia.children.length === 0 || containerIndia.querySelector('.empty-state')) {
        showSkeletons();
      }
    } else {
      btnRefresh.classList.remove('loading');
      btnRefresh.disabled = false;
      btnRefresh.querySelector('span').textContent = 'Refresh';
    }
  }

  // Render Skeleton cards
  function showSkeletons() {
    const skeletonHTML = `
      <div class="skeleton-card"></div>
      <div class="skeleton-card"></div>
      <div class="skeleton-card"></div>
    `;
    containerIndia.innerHTML = skeletonHTML;
    containerWorld.innerHTML = skeletonHTML;
    containerLogistics.innerHTML = skeletonHTML;
  }

  // Render feeds into their respective columns
  function renderFeeds(data) {
    renderCategoryFeed(containerIndia, data.india || [], 'India');
    renderCategoryFeed(containerWorld, data.world || [], 'World');
    renderCategoryFeed(containerLogistics, data.logistics || [], 'Logistics & Transport');
  }

  function renderCategoryFeed(container, items, categoryName) {
    container.innerHTML = '';
    
    if (items.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          No news from the last 24 hours.
        </div>
      `;
      return;
    }

    items.forEach(item => {
      const card = document.createElement('article');
      const isRead = readArticles.has(item.link);
      card.className = `news-card${isRead ? ' read' : ''}`;
      
      // Determine if it is High Priority
      const isHighPriority = item.priority > 35;
      const priorityBadge = isHighPriority ? `<span class="priority-pill">High Priority</span>` : '';
      const earningsBadge = item.isEarnings ? `<span class="earnings-badge">Earnings</span>` : '';
      
      // Trend & Sentiment Label Badge
      let trendBadge = '';
      if (item.trendLabel) {
        const trendTypeClass = item.trendType ? ` trend-${item.trendType}` : '';
        trendBadge = `<span class="trend-badge${trendTypeClass}">${escapeHTML(item.trendLabel)}</span>`;
      }

      card.innerHTML = `
        <div class="card-meta">
          <div class="card-source-time">
            <span class="source-tag">${escapeHTML(item.source)}</span>
            <span>•</span>
            <span>${escapeHTML(item.timeAgo)}</span>
          </div>
          <div class="card-badges">
            ${trendBadge}
            ${earningsBadge}
            ${priorityBadge}
          </div>
        </div>
        <a href="${escapeHTML(item.link)}" target="_blank" rel="noopener noreferrer" class="card-title">
          ${highlightEquityMetrics(item.title)}
        </a>
        <p class="card-summary">${highlightEquityMetrics(item.summary)}</p>
        <a href="${escapeHTML(item.link)}" target="_blank" rel="noopener noreferrer" class="card-link">
          Read Full Source
          <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5l7 7m0 0l-7 7m7-7H3" />
          </svg>
        </a>
      `;

      // Mark as read when clicking the title link or full source link
      card.querySelectorAll('a').forEach(link => {
        link.addEventListener('click', () => {
          markAsRead(item.link, card);
        });
      });

      container.appendChild(card);
    });
  }

  // Update last fetched text
  let lastFetchedTime = null;
  function updateLastFetched(timestamp) {
    if (!timestamp) return;
    lastFetchedTime = new Date(timestamp);
    updateTimeText();
  }

  function updateTimeText() {
    if (!lastFetchedTime) return;
    const diffMs = new Date() - lastFetchedTime;
    const diffMins = Math.floor(diffMs / (1000 * 60));
    
    if (diffMins < 1) {
      lastUpdatedText.textContent = 'Updated just now';
    } else {
      lastUpdatedText.textContent = `Updated ${diffMins}m ago`;
    }
  }

  // Keep the relative last updated text correct
  setInterval(updateTimeText, 60 * 1000);

  // Switch tabs (Mobile only)
  function switchTab(tabId) {
    activeTab = tabId;
    
    // Update buttons
    tabButtons.forEach(btn => {
      if (btn.getAttribute('data-tab') === tabId) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    // Update columns
    Object.keys(feedColumns).forEach(colKey => {
      if (colKey === tabId) {
        feedColumns[colKey].classList.add('active');
      } else {
        feedColumns[colKey].classList.remove('active');
      }
    });
  }

  // Trigger initial column display for mobile
  switchTab(activeTab);

  // Helper to prevent HTML injections
  function escapeHTML(str) {
    if (!str) return '';
    return str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // Highlight equity metrics for equity research enthusiasts
  function highlightEquityMetrics(text) {
    if (!text) return '';
    let escaped = escapeHTML(text);
    
    // Bold stock symbols/tickers
    escaped = escaped.replace(/\b(RELIANCE|TCS|HDFCBANK|ICICIBANK|INFY|SBIN|ITC|BHARTIARTL|L&amp;T|TATASTEEL|NIFTY|SENSEX|Adani|Tata|Infosys|Reliance)\b/g, '<strong>$1</strong>');
    
    // Bold financial metrics
    escaped = escaped.replace(/\b(EBITDA|PAT|P\/E|EPS|CAGR|ROIC|ROE|Revenue|Net Profit|Operating Margin|Gross Margin|Free Cash Flow|FCF|Capex|Valuation|Debt-to-Equity|Target Price|Brokerage|Guidance|Buy|Sell|Neutral|Outperform)\b/gi, '<strong>$1</strong>');
    
    // Bold currency/number figures like Rs 500 cr, 15.5%
    escaped = escaped.replace(/(\b(Rs|USD|\$|€|£)\s*\d+([.,]\d+)?\s*(crore|cr|lakh|million|m|billion|b|trillion|t)?\b)/gi, '<strong>$1</strong>');
    escaped = escaped.replace(/(\b\d+([.,]\d+)?\s*%\b)/g, '<strong>$1</strong>');
    
    return escaped;
  }

  // Inshorts Mode Controller Functions
  function toggleInshortsMode() {
    isInshortsMode = !isInshortsMode;
    document.body.classList.toggle('inshorts-active', isInshortsMode);
    
    if (btnViewMode) {
      btnViewMode.textContent = isInshortsMode ? 'Exit Inshorts' : 'Inshorts Mode';
    }
    
    if (isInshortsMode) {
      buildInshortsPool();
      inshortsIndex = 0;
      renderActiveInshortsCard();
    } else {
      processAndRenderFeeds();
    }
  }

  function buildInshortsPool() {
    if (!rawNewsData) {
      inshortsList = [];
      return;
    }
    
    let combined = [
      ...(rawNewsData.india || []),
      ...(rawNewsData.world || []),
      ...(rawNewsData.logistics || [])
    ];
    
    const seen = new Set();
    combined = combined.filter(item => {
      if (seen.has(item.link)) return false;
      seen.add(item.link);
      return true;
    });
    
    if (activeSearchQuery) {
      const q = activeSearchQuery.toLowerCase();
      combined = combined.filter(item => 
        (item.title && item.title.toLowerCase().includes(q)) ||
        (item.summary && item.summary.toLowerCase().includes(q)) ||
        (item.source && item.source.toLowerCase().includes(q))
      );
    }
    
    if (activeFilters['high-priority']) {
      combined = combined.filter(item => item.priority > 35);
    }
    if (activeFilters['earnings']) {
      combined = combined.filter(item => item.isEarnings);
    }
    
    combined.sort((a, b) => (b.priority || 0) - (a.priority || 0));
    inshortsList = combined;
  }

  function renderActiveInshortsCard() {
    if (!inshortsCardSlot || !inshortsCounter) return;
    
    if (inshortsList.length === 0) {
      inshortsCardSlot.innerHTML = `
        <div class="news-card">
          <div class="card-meta">
            <span class="source-tag">Alert</span>
          </div>
          <a class="card-title" href="#">No Articles Match Filters</a>
          <p class="card-summary">Try clearing your search query or toggling off the "High Priority Only" / "Earnings Only" filters to load news cards.</p>
        </div>
      `;
      inshortsCounter.textContent = '0 of 0';
      return;
    }
    
    const item = inshortsList[inshortsIndex];
    const isRead = readArticles.has(item.link);
    const isHighPriority = item.priority > 35;
    const priorityBadge = isHighPriority ? `<span class="priority-pill">High Priority</span>` : '';
    const earningsBadge = item.isEarnings ? `<span class="earnings-badge">Earnings</span>` : '';
    
    let trendBadge = '';
    if (item.trendLabel) {
      const trendTypeClass = item.trendType ? ` trend-${item.trendType}` : '';
      trendBadge = `<span class="trend-badge${trendTypeClass}">${escapeHTML(item.trendLabel)}</span>`;
    }
    
    inshortsCardSlot.innerHTML = `
      <article class="news-card${isRead ? ' read' : ''}">
        <div class="card-meta">
          <div class="card-source-time">
            <span class="source-tag">${escapeHTML(item.source)}</span>
            <span>•</span>
            <span>${escapeHTML(item.timeAgo)}</span>
          </div>
          <div class="card-badges">
            ${trendBadge}
            ${earningsBadge}
            ${priorityBadge}
          </div>
        </div>
        <a href="${escapeHTML(item.link)}" target="_blank" rel="noopener noreferrer" class="card-title">
          ${highlightEquityMetrics(item.title)}
        </a>
        <p class="card-summary">${highlightEquityMetrics(item.summary)}</p>
        <a href="${escapeHTML(item.link)}" target="_blank" rel="noopener noreferrer" class="card-link">
          Read Full Source
          <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M14 5l7 7m0 0l-7 7m7-7H3" />
          </svg>
        </a>
      </article>
    `;
    
    const card = inshortsCardSlot.querySelector('.news-card');
    card.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        markAsRead(item.link, card);
      });
    });
    
    inshortsCounter.textContent = `${inshortsIndex + 1} of ${inshortsList.length}`;
  }

  function navigateInshortsPrev() {
    if (inshortsIndex > 0) {
      inshortsIndex--;
      renderActiveInshortsCard();
    }
  }

  function navigateInshortsNext() {
    if (inshortsIndex < inshortsList.length - 1) {
      inshortsIndex++;
      renderActiveInshortsCard();
    }
  }

  // Render error message in all containers
  function renderError(message) {
    const errorHTML = `
      <div class="empty-state" style="color: var(--accent-color); border-color: var(--accent-color);">
        ${escapeHTML(message)}
      </div>
    `;
    containerIndia.innerHTML = errorHTML;
    containerWorld.innerHTML = errorHTML;
    containerLogistics.innerHTML = errorHTML;
  }
});
