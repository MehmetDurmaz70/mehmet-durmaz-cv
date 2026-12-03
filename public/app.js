(() => {
  const htmlEl = document.documentElement;
  htmlEl.classList.add('js-ready');

  // =========================================================================
  // 1. THEME TOGGLE (Warm Scandinavian Bone <-> Obsidian Paper)
  // =========================================================================
  const themeBtn = document.getElementById('theme-toggle');
  const savedTheme = localStorage.getItem('md-cv-theme');
  if (savedTheme === 'dark' || savedTheme === 'light') {
    htmlEl.setAttribute('data-theme', savedTheme);
  }

  themeBtn?.addEventListener('click', () => {
    const next = htmlEl.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    htmlEl.setAttribute('data-theme', next);
    localStorage.setItem('md-cv-theme', next);
  });

  // =========================================================================
  // 2. LIVE ISTANBUL TABULAR CLOCK (Europe/Istanbul)
  // =========================================================================
  const clockEl = document.getElementById('istanbul-clock');
  function updateClock() {
    if (!clockEl) return;
    try {
      const timeStr = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Europe/Istanbul',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
      }).format(new Date());
      clockEl.textContent = `IST ${timeStr}`;
    } catch {
      clockEl.textContent = 'IST';
    }
  }
  updateClock();
  setInterval(updateClock, 30000);

  // =========================================================================
  // 3. RAUNO-INSPIRED PRECISION TICK-MARK SCROLL RULER
  // =========================================================================
  const rulerEl = document.getElementById('scroll-ruler');
  const TICK_COUNT = 27;
  const ticks = [];

  if (rulerEl) {
    for (let i = 0; i < TICK_COUNT; i++) {
      const tick = document.createElement('span');
      tick.className = 'ruler-tick' + (i % 6 === 0 ? ' major' : '');
      rulerEl.appendChild(tick);
      ticks.push(tick);
    }

    function syncRuler() {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      const activeIdx = Math.round(ratio * (TICK_COUNT - 1));
      rulerEl.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));

      ticks.forEach((t, idx) => {
        t.classList.toggle('active', idx === activeIdx);
      });
    }

    let rafPending = false;
    window.addEventListener('scroll', () => {
      if (!rafPending) {
        rafPending = true;
        requestAnimationFrame(() => {
          syncRuler();
          rafPending = false;
        });
      }
    }, { passive: true });
    syncRuler();

    rulerEl.addEventListener('click', (e) => {
      const rect = rulerEl.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo({ top: ratio * maxScroll, behavior: 'smooth' });
    });
  }

  // =========================================================================
  // 4. INTERSECTION OBSERVER SCROLL REVEALS (No scroll event reflows)
  // =========================================================================
  const revealBlocks = document.querySelectorAll('.reveal-block');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });

    revealBlocks.forEach((el) => io.observe(el));
  } else {
    revealBlocks.forEach((el) => el.classList.add('in-view'));
  }

  // Print / Save PDF handler
  document.getElementById('print-cv-btn')?.addEventListener('click', () => {
    window.print();
  });

  // =========================================================================
  // 5. HYDRATE FROM SINGLE-SOURCE /api/cv (Keeps UI synced with data/cv.json)
  // =========================================================================
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function syncCvData() {
    try {
      const res = await fetch('/api/cv');
      if (!res.ok) return;
      const cv = await res.json();

      if (cv.profile?.summary) {
        const sumEl = document.getElementById('hero-summary');
        if (sumEl) sumEl.textContent = cv.profile.summary;
      }
      if (cv.profile?.coordinates) {
        const coordEl = document.getElementById('dossier-coord');
        if (coordEl) coordEl.textContent = cv.profile.coordinates;
      }
      if (Array.isArray(cv.starterPrompts) && cv.starterPrompts.length > 0) {
        const promptsWrap = document.getElementById('ai-prompts');
        if (promptsWrap) {
          promptsWrap.innerHTML = cv.starterPrompts
            .map((p) => `<button type="button" class="prompt-chip" data-prompt="${escapeHtml(p)}">${escapeHtml(p)}</button>`)
            .join('');
        }
      }
    } catch {
      // Static HTML fallback remains cleanly visible
    }
  }
  syncCvData();

  // =========================================================================
  // 6. FLOATING LIQUID-GLASS GEMINI AI ASSISTANT DOCK
  // =========================================================================
  const aiDock = document.getElementById('ai-dock');
  const aiSheet = document.getElementById('ai-sheet');
  const aiForm = document.getElementById('ai-form');
  const aiInput = document.getElementById('ai-input');
  const aiSendBtn = document.getElementById('ai-send-btn');
  const aiMessages = document.getElementById('ai-messages');
  const aiPrompts = document.getElementById('ai-prompts');
  const aiCloseBtn = document.getElementById('ai-close-btn');
  const aiClearBtn = document.getElementById('ai-clear-btn');
  const navAskBtn = document.getElementById('nav-ask-ai');
  const heroAskBtn = document.getElementById('hero-ask-ai');

  const chatHistory = [];
  let isSending = false;

  function openDock(focusInput = true) {
    aiDock?.classList.add('is-open');
    aiSheet?.setAttribute('aria-hidden', 'false');
    if (focusInput) aiInput?.focus();
  }

  function closeDock() {
    aiDock?.classList.remove('is-open');
    aiSheet?.setAttribute('aria-hidden', 'true');
  }

  aiInput?.addEventListener('focus', () => openDock(false));
  navAskBtn?.addEventListener('click', () => openDock(true));
  heroAskBtn?.addEventListener('click', () => openDock(true));
  aiCloseBtn?.addEventListener('click', closeDock);

  // Keyboard shortcuts: Cmd/Ctrl+K or '/' to focus AI bar; Escape to minimize
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (aiDock?.classList.contains('is-open') && document.activeElement === aiInput) {
        closeDock();
        aiInput?.blur();
      } else {
        openDock(true);
      }
      return;
    }

    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (e.key === '/' && tag !== 'input' && tag !== 'textarea') {
      e.preventDefault();
      openDock(true);
      return;
    }

    if (e.key === 'Escape' && aiDock?.classList.contains('is-open')) {
      closeDock();
      aiInput?.blur();
    }
  });

  // Safe lightweight markdown formatter (**bold**, `code`, bullet lists, links)
  function renderSafeMarkdown(raw) {
    const escaped = escapeHtml(raw);
    const lines = escaped.split(/\r?\n/);
    const htmlParts = [];
    let inList = false;

    const inlineFmt = (s) =>
      s
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/`([^`]+)`/g, '<code>$1</code>')
        .replace(
          /(https?:\/\/[^\s<]+)/g,
          '<a href="$1" target="_blank" rel="noopener noreferrer" style="text-decoration:underline">$1</a>'
        );

    for (const line of lines) {
      const trimmed = line.trim();
      if (/^[-*]\s+/.test(trimmed)) {
        if (!inList) {
          htmlParts.push('<ul>');
          inList = true;
        }
        htmlParts.push(`<li>${inlineFmt(trimmed.replace(/^[-*]\s+/, ''))}</li>`);
      } else {
        if (inList) {
          htmlParts.push('</ul>');
          inList = false;
        }
        if (trimmed) {
          htmlParts.push(`<p>${inlineFmt(trimmed)}</p>`);
        }
      }
    }
    if (inList) htmlParts.push('</ul>');
    return htmlParts.join('');
  }

  function appendMessage(role, contentHtml, isRawHtml = false) {
    const wrap = document.createElement('div');
    wrap.className = `msg msg-${role}`;
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    if (isRawHtml) {
      bubble.innerHTML = contentHtml;
    } else {
      bubble.textContent = contentHtml;
    }
    wrap.appendChild(bubble);
    aiMessages?.appendChild(wrap);
    if (aiMessages) aiMessages.scrollTop = aiMessages.scrollHeight;
    return bubble;
  }

  aiClearBtn?.addEventListener('click', () => {
    chatHistory.length = 0;
    if (aiMessages) {
      aiMessages.innerHTML = `
        <div class="msg msg-assistant">
          <div class="msg-bubble">
            Conversation cleared. Ask anything about Mehmet's projects, education, or stack.
          </div>
        </div>
      `;
    }
  });

  async function sendQuestion(questionText) {
    const trimmed = questionText.trim();
    if (!trimmed || isSending) return;

    isSending = true;
    openDock(false);
    if (aiInput) aiInput.value = '';
    if (aiSendBtn) aiSendBtn.disabled = true;

    appendMessage('user', trimmed, false);

    // Calm directional shimmer skeleton while Gemini responds
    const loadingBubble = appendMessage(
      'assistant',
      `<div class="shimmer-lines" aria-label="Generating response"><div class="shimmer-bar"></div><div class="shimmer-bar short"></div></div>`,
      true
    );

    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: chatHistory.slice(-8)
        })
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.reply) {
        loadingBubble.textContent = data.error || 'Unable to generate a response right now.';
      } else {
        loadingBubble.innerHTML = renderSafeMarkdown(data.reply);
        chatHistory.push({ role: 'user', text: trimmed });
        chatHistory.push({ role: 'model', text: data.reply });
      }
    } catch {
      loadingBubble.textContent = 'Network connection interrupted. Please try again.';
    } finally {
      isSending = false;
      if (aiSendBtn) aiSendBtn.disabled = false;
      if (aiMessages) aiMessages.scrollTop = aiMessages.scrollHeight;
    }
  }

  aiForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (aiInput) sendQuestion(aiInput.value);
  });

  aiPrompts?.addEventListener('click', (e) => {
    const chip = e.target.closest('.prompt-chip');
    if (chip && chip.dataset.prompt) {
      sendQuestion(chip.dataset.prompt);
    }
  });
})();
