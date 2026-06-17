document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const feedList = document.getElementById('feedList');
  const refreshBtn = document.getElementById('refreshBtn');
  const searchInput = document.getElementById('searchInput');
  const filterChips = document.querySelectorAll('.filter-chip');
  const statusTime = document.getElementById('statusTime');
  const statusIndicator = document.getElementById('statusIndicator');
  
  // Tweet Dialog Elements
  const tweetDialog = document.getElementById('tweetDialog');
  const tweetTextarea = document.getElementById('tweetTextarea');
  const charCounter = document.getElementById('charCounter');
  const postTweetBtn = document.getElementById('postTweetBtn');
  const copyTextBtn = document.getElementById('copyTextBtn');
  const closeDialogBtn = document.getElementById('closeDialogBtn');
  const tweetSourcePreview = document.getElementById('tweetSourcePreview');

  // Application State
  let allUpdates = [];
  let currentFilter = 'all';
  let searchQuery = '';

  // Initialize
  fetchNotes();

  // Event Listeners
  refreshBtn.addEventListener('click', () => fetchNotes(true));
  
  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase().trim();
    renderFeed();
  });

  filterChips.forEach(chip => {
    chip.addEventListener('click', () => {
      filterChips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      currentFilter = chip.dataset.type;
      renderFeed();
    });
  });

  // Dialog actions
  closeDialogBtn.addEventListener('click', () => tweetDialog.close());

  // Close dialog on clicking backdrop (Fallback for browsers that don't support closedby="any")
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    tweetDialog.addEventListener('click', (event) => {
      if (event.target !== tweetDialog) return;
      
      const rect = tweetDialog.getBoundingClientRect();
      const isInside = (
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width
      );
      
      if (!isInside) {
        tweetDialog.close();
      }
    });
  }

  // Character counter for Tweeting
  tweetTextarea.addEventListener('input', updateCharCount);

  // Copy text to clipboard
  copyTextBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(tweetTextarea.value)
      .then(() => {
        const originalText = copyTextBtn.innerHTML;
        copyTextBtn.innerHTML = `
          <svg class="icon" viewBox="0 0 24 24"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>
          Copied!
        `;
        copyTextBtn.style.borderColor = '#10b981';
        copyTextBtn.style.color = '#10b981';
        setTimeout(() => {
          copyTextBtn.innerHTML = originalText;
          copyTextBtn.style.borderColor = '';
          copyTextBtn.style.color = '';
        }, 2000);
      })
      .catch(err => {
        console.error('Could not copy text: ', err);
      });
  });

  // Post Tweet on X (formerly Twitter)
  postTweetBtn.addEventListener('click', () => {
    const text = encodeURIComponent(tweetTextarea.value);
    const twitterUrl = `https://twitter.com/intent/tweet?text=${text}`;
    window.open(twitterUrl, '_blank', 'noopener,noreferrer');
  });

  // Fetch data from Flask API
  function fetchNotes(forceRefresh = false) {
    showSkeletons();
    refreshBtn.classList.add('loading');
    refreshBtn.disabled = true;

    const url = forceRefresh ? '/api/notes?refresh=true' : '/api/notes';

    fetch(url)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP error! status: ${res.status}`);
        return res.json();
      })
      .then(response => {
        if (response.status === 'success' || response.status === 'partial_success') {
          allUpdates = response.data;
          updateStatus(response.last_fetched, response.source);
          renderFeed();
        } else {
          showError(response.message || 'Failed to fetch release notes.');
        }
      })
      .catch(err => {
        console.error('Fetch error:', err);
        showError(`Failed to load release notes: ${err.message}`);
      })
      .finally(() => {
        refreshBtn.classList.remove('loading');
        refreshBtn.disabled = false;
      });
  }

  // Render Skeleton Cards while loading
  function showSkeletons() {
    feedList.innerHTML = Array(3).fill(0).map(() => `
      <div class="skeleton-card"></div>
    `).join('');
  }

  // Update Status metadata banner
  function updateStatus(timestamp, source) {
    const date = new Date(timestamp * 1000);
    const timeStr = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const dateStr = date.toLocaleDateString();
    
    let sourceLabel = 'Live Feed';
    if (source.includes('cache')) {
      sourceLabel = 'Cached (Instant)';
    }

    statusTime.textContent = `Last sync: ${dateStr} ${timeStr} (${sourceLabel})`;
    
    // Green indicator for live, amber for cache/fallback
    const indicatorDot = statusIndicator.querySelector('.status-dot');
    if (source === 'live') {
      indicatorDot.className = 'status-dot';
    } else {
      indicatorDot.className = 'status-dot stale';
    }
  }

  // Render Updates Feed based on filter and search
  function renderFeed() {
    // Filter cards
    const filtered = allUpdates.filter(item => {
      // 1. Type Filter
      if (currentFilter !== 'all') {
        const itemType = item.type.toLowerCase();
        if (currentFilter === 'feature' && itemType !== 'feature') return false;
        if (currentFilter === 'announcement' && itemType !== 'announcement') return false;
        if (currentFilter === 'issue' && itemType !== 'issue' && itemType !== 'bug fix') return false;
        if (currentFilter === 'deprecation' && itemType !== 'deprecation') return false;
        if (currentFilter === 'general' && ['feature', 'announcement', 'issue', 'bug fix', 'deprecation'].includes(itemType)) return false;
      }

      // 2. Search Query Filter
      if (searchQuery) {
        const textContent = stripHtml(item.body).toLowerCase();
        const typeMatch = item.type.toLowerCase().includes(searchQuery);
        const bodyMatch = textContent.includes(searchQuery);
        const dateMatch = item.date.toLowerCase().includes(searchQuery);
        return typeMatch || bodyMatch || dateMatch;
      }

      return true;
    });

    if (filtered.length === 0) {
      feedList.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">📂</div>
          <div class="empty-title">No updates found</div>
          <div class="empty-desc">
            ${searchQuery ? `We couldn't find any results matching "${searchQuery}".` : 'No release notes matching the selected filter.'}
          </div>
        </div>
      `;
      return;
    }

    feedList.innerHTML = filtered.map(item => {
      // Create a clean CSS class name based on type
      const normalizedType = item.type.toLowerCase().replace(/\s+/g, '-');
      let badgeClass = 'badge-general';
      if (['feature', 'announcement', 'issue', 'deprecation', 'change', 'update'].includes(normalizedType)) {
        badgeClass = `badge-${normalizedType}`;
      } else if (normalizedType === 'bug-fix') {
        badgeClass = 'badge-issue'; // Align bug fixes with issues visually
      }

      return `
        <article class="note-card" id="card-${item.id}">
          <div class="card-header">
            <div class="card-meta-left">
              <span class="card-date">${item.date}</span>
              <span class="badge ${badgeClass}">${item.type}</span>
            </div>
            <div class="card-actions">
              <button class="btn btn-card btn-tweet" data-id="${item.id}">
                <svg class="icon" viewBox="0 0 24 24" style="margin-right: 4px;">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                </svg>
                Tweet Update
              </button>
            </div>
          </div>
          <div class="card-content">
            ${item.body}
          </div>
        </article>
      `;
    }).join('');

    // Attach click listeners to Tweet buttons
    document.querySelectorAll('.btn-tweet').forEach(btn => {
      btn.addEventListener('click', (e) => {
        // Handle clicking SVG path vs button
        const targetBtn = e.target.closest('.btn-tweet');
        const updateId = targetBtn.dataset.id;
        openTweetComposer(updateId);
      });
    });
  }

  // Open Tweet Modal with pre-populated text
  function openTweetComposer(updateId) {
    const item = allUpdates.find(u => u.id === updateId);
    if (!item) return;

    // Save source details preview
    tweetSourcePreview.innerHTML = `
      <strong>Previewing:</strong> BigQuery ${item.type} Update from ${item.date}
    `;

    // Compose Tweet Text
    const composedText = formatTweetText(item);
    tweetTextarea.value = composedText;
    
    // Update counter
    updateCharCount();

    // Show Dialog
    tweetDialog.showModal();
  }

  // Convert HTML to Plain Text & Add Custom Tweeting Enhancements
  function stripHtml(html) {
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;
    
    // Add custom structural formatting for list items to look great in text
    tempDiv.querySelectorAll('li').forEach(li => {
      li.prepend('• ');
      li.append('\n');
    });
    
    // Strip links but retain their text label to conserve characters
    tempDiv.querySelectorAll('a').forEach(a => {
      a.replaceWith(a.textContent);
    });

    // Strip code elements, replace formatting backticks for modern feel
    tempDiv.querySelectorAll('code').forEach(code => {
      code.replaceWith(`\`${code.textContent}\``);
    });
    
    return tempDiv.textContent || tempDiv.innerText || '';
  }

  // Generate standard template for the tweet, preserving character limits
  function formatTweetText(item) {
    const date = item.date;
    const type = item.type;
    const link = item.link || 'https://cloud.google.com/bigquery';
    
    const rawBody = stripHtml(item.body).trim();
    
    // Build prefix and suffix lengths to allocate character space
    const prefix = `BigQuery ${type} Update (${date}):\n`;
    const suffix = `\n\nRead more: ${link}`;
    
    const maxBodyLength = 280 - prefix.length - suffix.length;
    
    let body = rawBody;
    if (body.length > maxBodyLength) {
      body = body.substring(0, maxBodyLength - 3) + '...';
    }
    
    return `${prefix}${body}${suffix}`;
  }

  // Recalculate character counts and adapt UI warning colors/buttons
  function updateCharCount() {
    const length = tweetTextarea.value.length;
    charCounter.textContent = `${length} / 280`;

    // Clear alert classes
    charCounter.className = 'tweet-counter';
    postTweetBtn.disabled = false;

    if (length > 280) {
      charCounter.classList.add('error');
      postTweetBtn.disabled = true;
    } else if (length > 250) {
      charCounter.classList.add('warning');
    }
  }

  // Global Error display handler
  function showError(msg) {
    feedList.innerHTML = `
      <div class="empty-state" style="border-color: #ef4444;">
        <div class="empty-icon" style="color: #ef4444;">⚠️</div>
        <div class="empty-title" style="color: #ef4444;">Error Loading Feed</div>
        <div class="empty-desc">${msg}</div>
        <button class="btn btn-primary" onclick="window.location.reload()" style="margin-top: 1rem;">
          Retry Page Load
        </button>
      </div>
    `;
  }
});
