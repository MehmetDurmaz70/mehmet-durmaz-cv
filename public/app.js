(() => {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // =========================================================================
  // 1. SINGLE-IMAGE STOP-MOTION TYPING ANIMATION (Zero duplicate images!)
  // =========================================================================
  const deskImg = document.getElementById('desk-figure');
  const FRAME_A = '/assets/mehmet-desk.jpg';
  const FRAME_B = '/assets/mehmet-desk-2.jpg';

  let frameBReady = false;
  let fastTyping = false;
  let showingB = false;

  const preloadB = new Image();
  preloadB.onload = () => {
    frameBReady = true;
  };
  preloadB.src = FRAME_B;

  function tickTyping() {
    const delay = fastTyping
      ? 160 + Math.random() * 80
      : 340 + Math.random() * 240;

    setTimeout(() => {
      if (!prefersReducedMotion && frameBReady && deskImg) {
        showingB = !showingB;
        deskImg.src = showingB ? FRAME_B : FRAME_A;
        deskImg.classList.toggle('typing-bob', showingB);
      }
      tickTyping();
    }, delay);
  }
  if (!prefersReducedMotion) tickTyping();

  // Gently fade out fixed bottom-left signature when user scrolls down to CV cards
  const heroSig = document.querySelector('.hero-bottom-left');
  if (heroSig) {
    window.addEventListener('scroll', () => {
      heroSig.classList.toggle('is-scrolled', window.scrollY > 140);
    }, { passive: true });
  }

  // =========================================================================
  // 2. MINIMAL APPLE-STYLE FLOATING AI CHAT DOCK
  // =========================================================================
  const aiDock = document.getElementById('ai-dock');
  const aiSheet = document.getElementById('ai-sheet');
  const aiForm = document.getElementById('ai-form');
  const aiInput = document.getElementById('ai-input');
  const aiSendBtn = document.getElementById('ai-send-btn');
  const aiMessages = document.getElementById('ai-messages');
  const aiCloseBtn = document.getElementById('ai-close-btn');
  const aiClearBtn = document.getElementById('ai-clear-btn');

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
      aiMessages.innerHTML = `<div class="msg msg-assistant"><div class="msg-bubble">Hi — ask me anything about Mehmet's MIS background, Utrecht summer school, Python &amp; data skills, or athletics and speedcubing.</div></div>`;
    }
  });

  aiForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = (aiInput?.value || '').trim();
    if (!text || sending) return;

    sending = true;
    fastTyping = true;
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
      fastTyping = false;
      if (aiSendBtn) aiSendBtn.disabled = false;
      if (aiMessages) aiMessages.scrollTop = aiMessages.scrollHeight;
    }
  });
})();
