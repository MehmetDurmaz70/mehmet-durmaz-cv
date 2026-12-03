(() => {
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Hydrate sections dynamically ONLY when data/cv.json has entries;
  // otherwise leave the clean empty placeholder slots untouched.
  async function loadCv() {
    try {
      const res = await fetch('/api/cv');
      if (!res.ok) return;
      const cv = await res.json();

      const taglineEl = document.getElementById('hero-tagline');
      if (taglineEl && cv.profile?.tagline) {
        taglineEl.textContent = cv.profile.tagline;
      }

      if (cv.profile?.about && cv.profile.about.trim()) {
        const el = document.getElementById('about-content');
        if (el) el.innerHTML = `<p class="cv-prose">${escapeHtml(cv.profile.about)}</p>`;
      }

      if (Array.isArray(cv.projects) && cv.projects.length > 0) {
        const el = document.getElementById('projects-content');
        if (el) {
          el.innerHTML = cv.projects
            .map(
              (p) => `
              <article class="item-card">
                <div class="item-head">
                  <span class="item-title">${escapeHtml(p.title || '')}</span>
                  <span class="item-meta">${escapeHtml(p.year || '')}</span>
                </div>
                ${p.description ? `<p class="item-desc">${escapeHtml(p.description)}</p>` : ''}
                ${p.url ? `<a href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer" class="item-meta">View ↗</a>` : ''}
              </article>`
            )
            .join('');
        }
      }

      if (Array.isArray(cv.experience) && cv.experience.length > 0) {
        const el = document.getElementById('experience-content');
        if (el) {
          el.innerHTML = cv.experience
            .map(
              (item) => `
              <article class="item-card">
                <div class="item-head">
                  <span class="item-title">${escapeHtml(item.role || '')}</span>
                  <span class="item-meta">${escapeHtml(item.period || '')}</span>
                </div>
                ${item.organization ? `<div class="item-meta">${escapeHtml(item.organization)}</div>` : ''}
                ${item.detail ? `<p class="item-desc">${escapeHtml(item.detail)}</p>` : ''}
              </article>`
            )
            .join('');
        }
      }

      if (Array.isArray(cv.skills) && cv.skills.length > 0) {
        const el = document.getElementById('skills-content');
        if (el) {
          el.innerHTML = `<div class="skill-tags">${cv.skills
            .map((s) => `<span class="skill-tag">${escapeHtml(s)}</span>`)
            .join('')}</div>`;
        }
      }
    } catch {
      // Keep clean empty placeholder slots visible
    }
  }
  loadCv();

  // =========================================================================
  // MINIMAL FLOATING AI CHAT DOCK
  // =========================================================================
  const aiDock = document.getElementById('ai-dock');
  const aiSheet = document.getElementById('ai-sheet');
  const aiForm = document.getElementById('ai-form');
  const aiInput = document.getElementById('ai-input');
  const aiSendBtn = document.getElementById('ai-send-btn');
  const aiMessages = document.getElementById('ai-messages');
  const aiCloseBtn = document.getElementById('ai-close-btn');
  const aiClearBtn = document.getElementById('ai-clear-btn');
  const navAskBtn = document.getElementById('nav-ask-ai');

  const history = [];
  let sending = false;

  function openDock(focus = true) {
    aiDock?.classList.add('is-open');
    aiSheet?.setAttribute('aria-hidden', 'false');
    if (focus) aiInput?.focus();
  }

  function closeDock() {
    aiDock?.classList.remove('is-open');
    aiSheet?.setAttribute('aria-hidden', 'true');
  }

  aiInput?.addEventListener('focus', () => openDock(false));
  navAskBtn?.addEventListener('click', () => openDock(true));
  aiCloseBtn?.addEventListener('click', closeDock);

  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openDock(true);
    } else if (e.key === 'Escape' && aiDock?.classList.contains('is-open')) {
      closeDock();
      aiInput?.blur();
    }
  });

  function formatReply(raw) {
    const safe = escapeHtml(raw);
    return safe
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>');
  }

  function addBubble(role, content, isHtml = false) {
    const row = document.createElement('div');
    row.className = `msg msg-${role}`;
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    if (isHtml) bubble.innerHTML = content;
    else bubble.textContent = content;
    row.appendChild(bubble);
    aiMessages?.appendChild(row);
    if (aiMessages) aiMessages.scrollTop = aiMessages.scrollHeight;
    return bubble;
  }

  aiClearBtn?.addEventListener('click', () => {
    history.length = 0;
    if (aiMessages) {
      aiMessages.innerHTML = `<div class="msg msg-assistant"><div class="msg-bubble">Hi — ask me anything about Mehmet Durmaz.</div></div>`;
    }
  });

  aiForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = (aiInput?.value || '').trim();
    if (!text || sending) return;

    sending = true;
    openDock(false);
    if (aiInput) aiInput.value = '';
    if (aiSendBtn) aiSendBtn.disabled = true;

    addBubble('user', text, false);
    const loader = addBubble(
      'assistant',
      `<div class="shimmer-lines"><div class="shimmer-bar"></div><div class="shimmer-bar short"></div></div>`,
      true
    );

    try {
      const resp = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, history: history.slice(-8) })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.reply) {
        loader.textContent = data.error || 'Unable to respond right now.';
      } else {
        loader.innerHTML = formatReply(data.reply);
        history.push({ role: 'user', text });
        history.push({ role: 'model', text: data.reply });
      }
    } catch {
      loader.textContent = 'Connection interrupted. Please try again.';
    } finally {
      sending = false;
      if (aiSendBtn) aiSendBtn.disabled = false;
      if (aiMessages) aiMessages.scrollTop = aiMessages.scrollHeight;
    }
  });
})();
