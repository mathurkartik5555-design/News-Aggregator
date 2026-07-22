const express = require('express');
const cors = require('cors');
const Parser = require('rss-parser');
const path = require('path');
const YahooFinance = require('yahoo-finance2').default;
const yahooFinance = new YahooFinance();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));

// Configure RSS Parser
const parser = new Parser();

// Curated feed lists from credible sources
const FEEDS = {
  india: [
    { name: 'Livemint', url: 'https://www.livemint.com/rss/news' },
    { name: 'Livemint Companies', url: 'https://www.livemint.com/rss/companies' },
    { name: 'Business Standard Markets', url: 'https://www.business-standard.com/rss/finance-103.rss' },
    { name: 'Business Standard Economy', url: 'https://www.business-standard.com/rss/economy-policy-102.rss' },
    { name: 'Moneycontrol Latest', url: 'https://www.moneycontrol.com/rss/latestnews.xml' },
    { name: 'Moneycontrol Stocks', url: 'https://www.moneycontrol.com/rss/buzzingstocks.xml' },
    { name: 'Financial Express Markets', url: 'https://www.financialexpress.com/market/feed/' },
    { name: 'Financial Express Economy', url: 'https://www.financialexpress.com/economy/feed/' },
    { name: 'Hindu BusinessLine', url: 'https://www.thehindubusinessline.com/news/feeder/default.rss' },
    { name: 'ET Economy', url: 'https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms' },
    { name: 'ET Markets', url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms' }
  ],
  world: [
    { name: 'CNBC Finance', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664' },
    { name: 'CNBC Economy', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258' },
    { name: 'Financial Times', url: 'https://www.ft.com/world?format=rss' },
    { name: 'WSJ World', url: 'https://feeds.a.dj.com/rss/RSSWorldNews.xml' },
    { name: 'Yahoo Finance News', url: 'https://finance.yahoo.com/news/rssindex' }
  ],
  logistics: [
    { name: 'ET SupplyChain', url: 'https://supplychain.economictimes.indiatimes.com/rss/logistics-and-transport' },
    { name: 'Logistics Insider', url: 'https://www.logisticsinsider.in/feed' },
    { name: 'FreightWaves', url: 'https://www.freightwaves.com/feed' },
    { name: 'ITLN', url: 'https://www.itln.in/feed' }
  ]
};

// Simple memory cache
let newsCache = {
  india: [],
  world: [],
  logistics: [],
  lastFetched: null,
  isFetching: false
};

// Cleaning and summarizing descriptions under 100 words
function cleanText(text) {
  if (!text) return '';
  return text
    .replace(/<[^>]*>/g, '') // remove HTML tags
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ') // normalize whitespace
    .trim();
}

// Special formatter for Corporate Earnings Reports
// Only return: number, growth, and future plans - nothing else.
function formatEarningsReport(text) {
  const sentences = text.split(/(?<=[.!?])\s+/);
  const relevantSentences = [];
  
  // RegEx patterns for numbers, growth, and future plans
  const numberGrowthPattern = /\b(\d+|percent|%|crore|cr|lakh|million|billion|rose|fell|up|down|growth|profit|revenue|margin|ebitda|eps|pat|sales|increase|decrease|jumped|declined|surged|slumped)\b/i;
  const futurePlansPattern = /\b(plan|target|aim|will|expect|forecast|guidance|outlook|future|expansion|launch|invest|spend|project|next quarter|next year|fy27|fy26)\b/i;

  for (const sentence of sentences) {
    const hasNumberOrGrowth = numberGrowthPattern.test(sentence);
    const hasFuturePlan = futurePlansPattern.test(sentence);
    
    if (hasNumberOrGrowth || hasFuturePlan) {
      relevantSentences.push(sentence);
    }
  }

  // If we couldn't find matches or it's empty, fall back to original (truncated)
  if (relevantSentences.length === 0) {
    return text;
  }

  return relevantSentences.join(' ');
}

// Truncate to strictly under 100 words
function truncateTo100Words(text, isEarnings = false) {
  let cleaned = cleanText(text);
  if (isEarnings) {
    cleaned = formatEarningsReport(cleaned);
  }

  const words = cleaned.split(' ');
  if (words.length <= 95) {
    return cleaned;
  }
}

// Detect key market trends and sentiment/risk types
function detectTrendAndSentiment(title, content) {
  const text = `${title} ${content}`.toLowerCase();
  
  if (/\b(rate hike|hikes rates|tightening|hawkish)\b/i.test(text)) {
    return { label: 'Rate Hike', type: 'alert' };
  }
  if (/\b(rate cut|cuts rates|easing|dovish)\b/i.test(text)) {
    return { label: 'Rate Cut', type: 'growth' };
  }
  if (/\b(inflation|cpi|wpi|price rise)\b/i.test(text)) {
    return { label: 'Inflation', type: 'alert' };
  }
  if (/\b(geopolitical|sanctions|conflict|war|red sea|military|strike|blockade)\b/i.test(text)) {
    return { label: 'Geopolitics', type: 'alert' };
  }
  if (/\b(fii buy|net buyer|foreign inflows|capital inflow)\b/i.test(text)) {
    return { label: 'FII Inflow', type: 'growth' };
  }
  if (/\b(fii sell|net seller|foreign outflows|capital outflow)\b/i.test(text)) {
    return { label: 'FII Outflow', type: 'alert' };
  }
  if (/\b(gdp grow|growth accelerates|economic expansion)\b/i.test(text)) {
    return { label: 'GDP Growth', type: 'growth' };
  }
  if (/\b(profit jump|net profit up|revenue surge|beats estimates|earnings beat)\b/i.test(text)) {
    return { label: 'Earnings Beat', type: 'growth' };
  }
  if (/\b(profit fall|loss widen|revenue slip|misses estimates|earnings miss)\b/i.test(text)) {
    return { label: 'Earnings Miss', type: 'alert' };
  }
  if (/\b(merger|acquisition|acquires|takeover)\b/i.test(text)) {
    return { label: 'M&A', type: 'neutral' };
  }
  if (/\b(yield curve|bond yield|bond market)\b/i.test(text)) {
    return { label: 'Yield Curve', type: 'neutral' };
  }
  
  return null; // No specific macro trend label
}

// Calculate the priority score of an article (higher = higher priority)
function calculatePriority(item, sourceName, category) {
  let score = 10; // Base score

  const title = (item.title || '').toLowerCase();
  const content = (item.contentSnippet || item.content || item.description || '').toLowerCase();
  const textToCheck = `${title} ${content}`;

  // 1. Source Credibility Boost
  const premiumSources = ['reuters', 'bloomberg', 'financial times', 'wsj', 'cnbc', 'the economist'];
  const nationalCredibleSources = ['mint', 'business standard', 'economic times', 'moneycontrol', 'financial express', 'et supplychain'];
  
  const sourceLower = sourceName.toLowerCase();
  if (premiumSources.some(src => sourceLower.includes(src))) {
    score += 15;
  } else if (nationalCredibleSources.some(src => sourceLower.includes(src))) {
    score += 10;
  }

  // 2. Central Bank Policy & Yield Curves (Highly critical)
  if (/\b(fed|rbi|interest rate|repo rate|yield curve|bond yield|central bank|monetary policy|powell|das)\b/i.test(textToCheck)) {
    score += 25;
  }

  // 3. Inflation & Macro economics
  if (/\b(inflation|cpi|wpi|price rise|deflation|gdp|fiscal deficit|gdp growth)\b/i.test(textToCheck)) {
    score += 20;
  }

  // 4. Geopolitics & Macro events
  if (/\b(geopolitical|tariff|trade war|sanctions|customs duty|subsidy|election|biden|trump|modi|china|russia|ukraine|israel|red sea)\b/i.test(textToCheck)) {
    score += 18;
  }

  // 5. FII / DII Flows & Markets
  if (/\b(fii|dii|foreign institutional|domestic institutional|capital flow|net buyer|net seller|stock market|sensex|nifty|nasdaq|sp 500)\b/i.test(textToCheck)) {
    score += 15;
  }

  // 6. Corporate Actions & Earnings
  if (/\b(earnings|q1|q2|q3|q4|quarterly profit|merger|acquisition|takeover|dividend|buyback|ipo)\b/i.test(textToCheck)) {
    score += 12;
  }

  // 7. Logistics Skew to India (specifically for Logistics category)
  if (category === 'logistics') {
    const indianLogisticsKeywords = /\b(india|nhai|jnpt|adani|concor|delhivery|gati|blue dart|indian railways|dedicated freight corridor|dfc|gati shakti|major ports|shipping ministry|sagarmala|road transport|gadkari|truckers|nh-)\b/i;
    if (indianLogisticsKeywords.test(textToCheck)) {
      score += 30; // Heavy skew to India logistics/transport
    }
  }

  // 8. Recency Boost: Add minor boost for very fresh articles (within same day)
  const pubDate = new Date(item.pubDate || item.isoDate || Date.now());
  const hoursAgo = (Date.now() - pubDate.getTime()) / (1000 * 60 * 60);
  if (hoursAgo >= 0 && hoursAgo <= 24) {
    score += (24 - hoursAgo) * 0.5; // Fresh articles get up to +12 extra score
  }

  return Math.round(score);
}

// Robust fetch utility with custom headers and timeout to bypass CORS/bot-blockers
async function fetchXml(url) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000); // 8 second timeout

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept': 'application/rss+xml, application/xml, text/xml, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
      },
      signal: controller.signal
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP Status ${response.status}`);
    }

    return await response.text();
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

// Fetch a single feed safely
async function fetchFeed(feedSource, category) {
  try {
    const xmlText = await fetchXml(feedSource.url);
    // Pre-clean unescaped ampersands in XML content to prevent XML parsing errors
    const cleanedXml = xmlText.replace(/&(?![a-zA-Z0-9#]+;)/g, '&amp;');
    const parsed = await parser.parseString(cleanedXml);
    const now = Date.now();
    const limit24h = 24 * 60 * 60 * 1000;

    const filteredItems = parsed.items
      .map(item => {
        const pubDateStr = item.pubDate || item.isoDate;
        const pubDate = pubDateStr ? new Date(pubDateStr) : new Date();
        const timeDiff = now - pubDate.getTime();
        
        return {
          item,
          pubDate,
          timeDiff
        };
      })
      // Keep only articles less than 24 hours old
      .filter(({ pubDate, timeDiff }) => {
        if (isNaN(pubDate.getTime())) return true; // Keep if no date parsed (fallback)
        return timeDiff > 0 && timeDiff <= limit24h;
      })
      .map(({ item, pubDate }) => {
        const title = cleanText(item.title);
        const rawContent = item.contentSnippet || item.content || item.description || '';
        
        // Detect if this is an earnings report
        const isEarnings = /\b(earnings|q1|q2|q3|q4|net profit|quarterly results|financial results|revenue rose|revenue fell)\b/i.test(title + ' ' + rawContent);
        
        const summary = truncateTo100Words(rawContent, isEarnings);
        const priorityScore = calculatePriority(item, feedSource.name, category);
        const trendInfo = detectTrendAndSentiment(title, rawContent);
        
        return {
          title,
          summary,
          link: item.link,
          source: feedSource.name,
          pubDate: pubDate.toISOString(),
          timeAgo: formatTimeAgo(pubDate),
          priority: priorityScore,
          isEarnings,
          trendLabel: trendInfo ? trendInfo.label : null,
          trendType: trendInfo ? trendInfo.type : null
        };
      });

    return filteredItems;
  } catch (error) {
    console.error(`Error fetching feed ${feedSource.name} (${feedSource.url}):`, error.message);
    return []; // Return empty array so other feeds aren't disrupted
  }
}

// Format time ago string
function formatTimeAgo(date) {
  const seconds = Math.floor((new Date() - date) / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) {
    return `${hours}h ago`;
  }
  if (minutes > 0) {
    return `${minutes}m ago`;
  }
  return 'Just now';
}

// Fetch all feeds and update cache
async function refreshAllFeeds() {
  if (newsCache.isFetching) return;
  newsCache.isFetching = true;
  console.log('Refreshing news feeds at', new Date().toISOString());

  try {
    const fetchPromises = {};
    for (const category of Object.keys(FEEDS)) {
      fetchPromises[category] = Promise.all(
        FEEDS[category].map(feed => fetchFeed(feed, category))
      );
    }

    const results = await Promise.all([
      fetchPromises.india,
      fetchPromises.world,
      fetchPromises.logistics
    ]);

    // Flatten lists and sort by priority (highest first)
    newsCache.india = results[0].flat().sort((a, b) => b.priority - a.priority);
    newsCache.world = results[1].flat().sort((a, b) => b.priority - a.priority);
    newsCache.logistics = results[2].flat().sort((a, b) => b.priority - a.priority);
    
    newsCache.lastFetched = new Date().toISOString();
    console.log('Successfully updated cache.', {
      india: newsCache.india.length,
      world: newsCache.world.length,
      logistics: newsCache.logistics.length
    });
  } catch (err) {
    console.error('Error during batch feed refresh:', err);
  } finally {
    newsCache.isFetching = false;
  }
}

// API Endpoints
app.get('/api/news', (req, res) => {
  res.json({
    success: true,
    lastFetched: newsCache.lastFetched,
    isFetching: newsCache.isFetching,
    data: {
      india: newsCache.india,
      world: newsCache.world,
      logistics: newsCache.logistics
    }
  });
});

app.post('/api/refresh', async (req, res) => {
  if (newsCache.isFetching) {
    return res.status(503).json({ success: false, message: 'Refresh already in progress.' });
  }
  await refreshAllFeeds();
  res.json({
    success: true,
    lastFetched: newsCache.lastFetched,
    data: {
      india: newsCache.india,
      world: newsCache.world,
      logistics: newsCache.logistics
    }
  });
});

app.get('/api/markets', async (req, res) => {
  try {
    const symbols = ['^NSEI', '^INDIAVIX', '^BSESN', '^GSPC', '^TNX', 'USDINR=X'];
    const gainerTickers = ['RELIANCE.NS', 'TCS.NS', 'HDFCBANK.NS', 'ICICIBANK.NS', 'INFY.NS', 'SBIN.NS', 'ITC.NS', 'BHARTIARTL.NS', 'LT.NS', 'TATASTEEL.NS'];
    
    const allQuotes = await yahooFinance.quote([...symbols, ...gainerTickers]);
    
    const names = {
      '^NSEI': 'Nifty 50',
      '^INDIAVIX': 'India VIX',
      '^BSESN': 'Sensex',
      '^GSPC': 'S&P 500',
      '^TNX': 'US 10Y Yield',
      'USDINR=X': 'USD/INR'
    };

    const mainIndices = allQuotes.filter(q => symbols.includes(q.symbol));
    const formatted = mainIndices.map(q => ({
      name: names[q.symbol],
      symbol: q.symbol,
      price: q.regularMarketPrice,
      change: q.regularMarketChange,
      changePercent: q.regularMarketChangePercent
    }));

    const stockQuotes = allQuotes.filter(q => gainerTickers.includes(q.symbol));
    if (stockQuotes.length > 0) {
      stockQuotes.sort((a, b) => (b.regularMarketChangePercent || 0) - (a.regularMarketChangePercent || 0));
      const top = stockQuotes[0];
      const cleanName = top.symbol.replace('.NS', '');
      
      formatted.push({
        name: `Top Gainer: ${cleanName}`,
        symbol: top.symbol,
        price: top.regularMarketPrice,
        change: top.regularMarketChange,
        changePercent: top.regularMarketChangePercent
      });
    }

    res.json({ success: true, data: formatted });
  } catch (error) {
    console.error('Error fetching market data:', error);
    res.status(500).json({ success: false, message: 'Failed to fetch market data' });
  }
});

// Fallback HTML router
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Initial load
refreshAllFeeds();

// Refresh feeds every 15 minutes automatically
setInterval(refreshAllFeeds, 15 * 60 * 1000);

const HOST = process.env.HOST || '0.0.0.0';
app.listen(PORT, HOST, () => {
  console.log(`Server is running on http://${HOST}:${PORT}`);
});
