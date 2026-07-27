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
    { name: 'Livemint', url: 'https://www.livemint.com/rss/companies' },
    { name: 'Business Standard', url: 'https://www.business-standard.com/rss/finance-103.rss' },
    { name: 'Business Standard', url: 'https://www.business-standard.com/rss/economy-policy-102.rss' },
    { name: 'Moneycontrol', url: 'https://www.moneycontrol.com/rss/latestnews.xml' },
    { name: 'Moneycontrol', url: 'https://www.moneycontrol.com/rss/buzzingstocks.xml' },
    { name: 'BusinessLine', url: 'https://www.thehindubusinessline.com/news/feeder/default.rss' },
    { name: 'Economic Times', url: 'https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms' },
    { name: 'Economic Times', url: 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms' }
  ],
  world: [
    { name: 'CNBC', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=10000664' },
    { name: 'CNBC', url: 'https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258' },
    { name: 'Financial Times', url: 'https://www.ft.com/world?format=rss' },
    { name: 'WSJ', url: 'https://feeds.a.dj.com/rss/RSSWorldNews.xml' },
    { name: 'Yahoo Finance', url: 'https://finance.yahoo.com/news/rssindex' }
  ],
  logistics: [
    { name: 'Economic Times', url: 'https://supplychain.economictimes.indiatimes.com/rss/logistics-and-transport' },
    { name: 'Inbound Logistics', url: 'https://www.inboundlogistics.com/feed/' },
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

// Cleaning text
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
function formatEarningsReport(text) {
  const sentences = text.split(/(?<=[.!?])\s+/);
  const relevantSentences = [];
  
  const numberGrowthPattern = /\b(\d+|percent|%|crore|cr|lakh|million|billion|rose|fell|up|down|growth|profit|revenue|margin|ebitda|eps|pat|sales|increase|decrease|jumped|declined|surged|slumped)\b/i;
  const futurePlansPattern = /\b(plan|target|aim|will|expect|forecast|guidance|outlook|future|expansion|launch|invest|spend|project|next quarter|next year|fy27|fy26)\b/i;

  for (const sentence of sentences) {
    const hasNumberOrGrowth = numberGrowthPattern.test(sentence);
    const hasFuturePlan = futurePlansPattern.test(sentence);
    
    if (hasNumberOrGrowth || hasFuturePlan) {
      relevantSentences.push(sentence);
    }
  }

  if (relevantSentences.length === 0) return text;
  return relevantSentences.join(' ');
}

function truncateTo100Words(text, isEarnings = false) {
  let cleaned = cleanText(text);
  if (isEarnings) {
    cleaned = formatEarningsReport(cleaned);
  }

  const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(s => s.trim().length > 10);
  let summary = '';
  
  if (sentences.length >= 4) {
    summary = `${sentences[0]} ${sentences[1]} ${sentences[2]} ${sentences[3]}`;
  } else if (sentences.length >= 2) {
    summary = sentences.slice(0, sentences.length).join(' ');
  } else if (sentences.length === 1) {
    summary = sentences[0];
  } else {
    summary = cleaned;
  }

  const words = summary.split(' ');
  if (words.length <= 100) {
    return summary;
  }
  return words.slice(0, 100).join(' ') + '...';
}

// Sector & Industry Classifier
function detectSectors(title, summary) {
  const text = `${title} ${summary}`.toLowerCase();
  const sectors = [];

  if (/\b(bank|banking|rbi|npa|loans|lending|hdfc|icici|sbi|kotak|axis|fintech|deposit|credit|repo rate)\b/i.test(text)) sectors.push('Banking');
  if (/\b(it\b|tech|software|infosys|tcs|wipro|hcl|ai|artificial intelligence|semiconductor|chip|cloud|cyber|nasdaq)\b/i.test(text)) sectors.push('IT & Tech');
  if (/\b(auto|automobile|ev|electric vehicle|tata motors|maruti|mahindra|hyundai|battery|automotive)\b/i.test(text)) sectors.push('Auto & EV');
  if (/\b(pharma|healthcare|drug|hospital|fda|sun pharma|cipla|dr reddy|vaccine|biotech|medicine)\b/i.test(text)) sectors.push('Pharma');
  if (/\b(logistics|freight|shipping|port|supply chain|cargo|truck|railway|delivery|express|dfc|container)\b/i.test(text)) sectors.push('Logistics');
  if (/\b(energy|oil|gas|crude|renewable|solar|power|coal|grid|green hydrogen|reliance|ntpc|adani power|ongc)\b/i.test(text)) sectors.push('Energy & Infra');
  if (/\b(gdp|inflation|cpi|wpi|fed|fiscal|tax|gst|budget|central bank|rupee|dollar|economy|economic)\b/i.test(text)) sectors.push('MacroEconomy');
  if (/\b(realty|real estate|housing|property|construction|dlf|godrej prop|commercial space)\b/i.test(text)) sectors.push('Real Estate');

  if (sectors.length === 0) sectors.push('Markets');
  return sectors;
}

// Financial Sentiment Analyzer
function analyzeSentiment(title, summary) {
  const text = `${title} ${summary}`.toLowerCase();
  let score = 0;

  const positiveWords = ['surge', 'jump', 'gain', 'profit', 'rise', 'rally', 'beat', 'growth', 'upgrade', 'record', 'soar', 'expand', 'strong', 'inflow', 'boost', 'outperform', 'bullish', 'high'];
  const negativeWords = ['fall', 'drop', 'slump', 'loss', 'decline', 'miss', 'downgrade', 'plunge', 'warn', 'risk', 'slash', 'cut', 'outflow', 'fear', 'crisis', 'slumped', 'bearish', 'low'];

  positiveWords.forEach(w => { if (text.includes(w)) score += 1; });
  negativeWords.forEach(w => { if (text.includes(w)) score -= 1; });

  if (score > 0) return { label: 'Bullish', code: 'bullish' };
  if (score < 0) return { label: 'Bearish', code: 'bearish' };
  return { label: 'Neutral', code: 'neutral' };
}

// Generate 3-bullet Executive Summary (TL;DR)
function generateExecutiveBullets(title, summary) {
  if (!summary) return [title];
  const cleaned = cleanText(summary);
  const sentences = cleaned.split(/(?<=[.!?])\s+/).filter(s => s.trim().length > 15);

  if (sentences.length >= 3) {
    return [sentences[0], sentences[1], sentences[2]];
  } else if (sentences.length === 2) {
    return [
      sentences[0],
      sentences[1],
      `Key Takeaway: Investors are monitoring market & industry developments closely.`
    ];
  } else if (sentences.length === 1) {
    return [
      sentences[0],
      `Key Takeaway: Essential corporate & market metrics reported.`,
      `Impact: Further guidance expected in upcoming regulatory filings.`
    ];
  }
  return [
    title,
    `Summary: ${cleaned.slice(0, 120)}...`,
    `Impact: Monitor market reactions during active trading sessions.`
  ];
}

// Smart Deduplication & Grouping Engine
function getTitleTokens(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter(w => w.length > 3 && !['with', 'from', 'that', 'this', 'have', 'more', 'about', 'says', 'will', 'after', 'over', 'into', 'than', 'were', 'been'].includes(w));
}

function calculateJaccardSimilarity(textA, textB) {
  const setA = new Set(getTitleTokens(textA));
  const setB = new Set(getTitleTokens(textB));
  if (setA.size === 0 || setB.size === 0) return 0;
  
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return intersection / union;
}

function deduplicateAndGroupNews(articles) {
  const grouped = [];
  const visited = new Set();

  for (let i = 0; i < articles.length; i++) {
    if (visited.has(i)) continue;
    visited.add(i);

    const primary = { ...articles[i] };
    primary.sources = [{ name: primary.source, link: primary.link }];

    for (let j = i + 1; j < articles.length; j++) {
      if (visited.has(j)) continue;
      
      const similarity = calculateJaccardSimilarity(primary.title, articles[j].title);
      if (similarity >= 0.40) { // 40%+ token overlap indicates duplicate coverage
        visited.add(j);
        if (!primary.sources.some(s => s.name === articles[j].source)) {
          primary.sources.push({ name: articles[j].source, link: articles[j].link });
        }
        // Multi-source coverage priority boost
        primary.priority = Math.max(primary.priority, articles[j].priority) + 8;
      }
    }
    grouped.push(primary);
  }
  return grouped;
}

// Detect key market trends and sentiment/risk types
function detectTrendAndSentiment(title, content) {
  const text = `${title} ${content}`.toLowerCase();
  
  if (/\b(rate hike|hikes rates|tightening|hawkish)\b/i.test(text)) return { label: 'Rate Hike', type: 'alert' };
  if (/\b(rate cut|cuts rates|easing|dovish)\b/i.test(text)) return { label: 'Rate Cut', type: 'growth' };
  if (/\b(inflation|cpi|wpi|price rise)\b/i.test(text)) return { label: 'Inflation', type: 'alert' };
  if (/\b(geopolitical|sanctions|conflict|war|red sea|military|strike|blockade)\b/i.test(text)) return { label: 'Geopolitics', type: 'alert' };
  if (/\b(fii buy|net buyer|foreign inflows|capital inflow)\b/i.test(text)) return { label: 'FII Inflow', type: 'growth' };
  if (/\b(fii sell|net seller|foreign outflows|capital outflow)\b/i.test(text)) return { label: 'FII Outflow', type: 'alert' };
  if (/\b(gdp grow|growth accelerates|economic expansion)\b/i.test(text)) return { label: 'GDP Growth', type: 'growth' };
  if (/\b(profit jump|net profit up|revenue surge|beats estimates|earnings beat)\b/i.test(text)) return { label: 'Earnings Beat', type: 'growth' };
  if (/\b(profit fall|loss widen|revenue slip|misses estimates|earnings miss)\b/i.test(text)) return { label: 'Earnings Miss', type: 'alert' };
  if (/\b(merger|acquisition|acquires|takeover)\b/i.test(text)) return { label: 'M&A', type: 'neutral' };
  if (/\b(yield curve|bond yield|bond market)\b/i.test(text)) return { label: 'Yield Curve', type: 'neutral' };
  
  return null;
}

// Calculate priority score
function calculatePriority(item, sourceName, category) {
  let score = 10;
  const title = (item.title || '').toLowerCase();
  const content = (item.contentSnippet || item.content || item.description || '').toLowerCase();
  const textToCheck = `${title} ${content}`;

  const premiumSources = ['reuters', 'bloomberg', 'financial times', 'wsj', 'cnbc', 'the economist'];
  const nationalCredibleSources = ['mint', 'business standard', 'economic times', 'moneycontrol', 'financial express', 'et supplychain', 'supplychainbrain'];
  
  const sourceLower = sourceName.toLowerCase();
  if (premiumSources.some(src => sourceLower.includes(src))) {
    score += 15;
  } else if (nationalCredibleSources.some(src => sourceLower.includes(src))) {
    score += 10;
  }

  if (/\b(fed|rbi|interest rate|repo rate|yield curve|bond yield|central bank|monetary policy|powell|das)\b/i.test(textToCheck)) score += 25;
  if (/\b(inflation|cpi|wpi|price rise|deflation|gdp|fiscal deficit|gdp growth)\b/i.test(textToCheck)) score += 20;
  if (/\b(geopolitical|tariff|trade war|sanctions|customs duty|subsidy|election|biden|trump|modi|china|russia|ukraine|israel|red sea)\b/i.test(textToCheck)) score += 18;
  if (/\b(fii|dii|foreign institutional|domestic institutional|capital flow|net buyer|net seller|stock market|sensex|nifty|nasdaq|sp 500)\b/i.test(textToCheck)) score += 15;
  if (/\b(earnings|q1|q2|q3|q4|quarterly profit|merger|acquisition|takeover|dividend|buyback|ipo)\b/i.test(textToCheck)) score += 12;

  if (category === 'logistics') {
    const indianLogisticsKeywords = /\b(india|nhai|jnpt|adani|concor|delhivery|gati|blue dart|indian railways|dedicated freight corridor|dfc|gati shakti|major ports|shipping ministry|sagarmala|road transport|gadkari|truckers|nh-)\b/i;
    if (indianLogisticsKeywords.test(textToCheck)) score += 30;
  }

  const pubDate = new Date(item.pubDate || item.isoDate || Date.now());
  const hoursAgo = (Date.now() - pubDate.getTime()) / (1000 * 60 * 60);
  if (hoursAgo >= 0 && hoursAgo <= 24) {
    score += (24 - hoursAgo) * 0.5;
  }

  return Math.round(score);
}

// Robust fetch utility with custom headers
async function fetchXml(url) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
        'Accept': 'application/rss+xml, application/xml, text/xml, */*',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cache-Control': 'no-cache',
        'Pragma': 'no-cache'
      },
      signal: controller.signal
    });

    clearTimeout(timeoutId);
    if (!response.ok) throw new Error(`HTTP Status ${response.status}`);
    return await response.text();
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

// Fetch single feed safely
async function fetchFeed(feedSource, category) {
  try {
    const xmlText = await fetchXml(feedSource.url);
    const cleanedXml = xmlText.replace(/&(?![a-zA-Z0-9#]+;)/g, '&amp;');
    const parsed = await parser.parseString(cleanedXml);
    const now = Date.now();
    const limit24h = 24 * 60 * 60 * 1000;

    const filteredItems = parsed.items
      .map(item => {
        const pubDateStr = item.pubDate || item.isoDate;
        const pubDate = pubDateStr ? new Date(pubDateStr) : new Date();
        const timeDiff = now - pubDate.getTime();
        return { item, pubDate, timeDiff };
      })
      .filter(({ pubDate, timeDiff }) => {
        if (isNaN(pubDate.getTime())) return true;
        return timeDiff > 0 && timeDiff <= limit24h;
      })
      .map(({ item, pubDate }) => {
        const title = cleanText(item.title);
        const rawContent = item.contentSnippet || item.content || item.description || '';
        const isEarnings = /\b(earnings|q1|q2|q3|q4|net profit|quarterly results|financial results|revenue rose|revenue fell)\b/i.test(title + ' ' + rawContent);
        
        const summary = truncateTo100Words(rawContent, isEarnings);
        const bullets = generateExecutiveBullets(title, rawContent);
        const priorityScore = calculatePriority(item, feedSource.name, category);
        const trendInfo = detectTrendAndSentiment(title, rawContent);
        const sectors = detectSectors(title, summary);
        const sentiment = analyzeSentiment(title, summary);
        
        const articleId = Buffer.from(item.link || title).toString('base64').replace(/=/g, '').slice(-16);

        return {
          id: articleId,
          title,
          summary,
          bullets,
          link: item.link,
          source: feedSource.name,
          sources: [{ name: feedSource.name, link: item.link }],
          pubDate: pubDate.toISOString(),
          timeAgo: formatTimeAgo(pubDate),
          priority: priorityScore,
          isEarnings,
          trendLabel: trendInfo ? trendInfo.label : null,
          trendType: trendInfo ? trendInfo.type : null,
          sectors,
          sentiment
        };
      });

    return filteredItems;
  } catch (error) {
    console.error(`Error fetching feed ${feedSource.name} (${feedSource.url}):`, error.message);
    return [];
  }
}

// Format time ago
function formatTimeAgo(date) {
  const seconds = Math.floor((new Date() - date) / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) return `${hours}h ago`;
  if (minutes > 0) return `${minutes}m ago`;
  return 'Just now';
}

// Fetch all feeds and update cache with deduplication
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

    // Apply deduplication & grouping within each category
    const indiaDeduplicated = deduplicateAndGroupNews(results[0].flat());
    const worldDeduplicated = deduplicateAndGroupNews(results[1].flat());
    const logisticsDeduplicated = deduplicateAndGroupNews(results[2].flat());

    newsCache.india = indiaDeduplicated.sort((a, b) => b.priority - a.priority);
    newsCache.world = worldDeduplicated.sort((a, b) => b.priority - a.priority);
    newsCache.logistics = logisticsDeduplicated.sort((a, b) => b.priority - a.priority);
    
    newsCache.lastFetched = new Date().toISOString();
    console.log('Successfully updated & deduplicated cache.', {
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
