(function() {
  // 1. Inject the main React app script (preserve existing functionality)
  const script = document.createElement('script');
  script.src = chrome.runtime.getURL('assets/main.js');
  script.type = 'module';
  (document.head || document.documentElement).appendChild(script);

  // 2. Create and style the popup button
  const popup = document.createElement('div');
  popup.id = 'txspeak-selection-popup';
  popup.innerHTML = `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
    </svg>
    <span>Ask AI</span>
  `;
  
  Object.assign(popup.style, {
    position: 'absolute',
    display: 'none',
    padding: '6px 10px',
    background: '#6C5CE7',
    color: 'white',
    borderRadius: '8px',
    cursor: 'pointer',
    zIndex: '2147483647', // Max z-index
    boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
    fontSize: '14px',
    fontFamily: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`,
    alignItems: 'center',
    gap: '8px',
    transition: 'opacity 0.1s ease-in-out, top 0.1s ease-in-out',
    opacity: '0',
  });
  document.body.appendChild(popup);

  let selectedText = '';

  // 3. Listen for text selection
  document.addEventListener('mouseup', (e) => {
    // Don't trigger if we are interacting with our own UI
    if (e.target.closest('.side-panel, #txspeak-selection-popup')) {
      return;
    }

    // Use a small delay to allow for double-click selections
    setTimeout(() => {
      const selection = window.getSelection();
      const text = selection.toString().trim();

      if (text.length > 5) { // Only show for reasonably long selections
        selectedText = text;

        popup.style.display = 'flex';
        const popupWidth = popup.offsetWidth;
        const popupHeight = popup.offsetHeight;

        // Position using the mouse event coordinates for accuracy
        let top = window.scrollY + e.clientY - popupHeight - 15; // 15px offset above cursor
        let left = window.scrollX + e.clientX - popupWidth / 2;

        // Boundary checks to prevent going off-screen
        if (top < window.scrollY) {
          top = window.scrollY + e.clientY + 20; // Show below cursor
        }
        if (left < window.scrollX) {
          left = window.scrollX + 5;
        }
        if ((left + popupWidth) > (window.scrollX + window.innerWidth)) {
          left = window.scrollX + window.innerWidth - popupWidth - 5;
        }

        popup.style.left = `${left}px`;
        popup.style.top = `${top}px`;
        popup.style.opacity = '1';

      } else {
        if (popup.style.opacity === '1') {
          popup.style.opacity = '0';
          setTimeout(() => { popup.style.display = 'none'; }, 100);
        }
      }
    }, 10);
  });

  // Hide on any click down, unless it's on the popup itself
  document.addEventListener('mousedown', (e) => {
    if (e.target.closest('#txspeak-selection-popup')) {
      return;
    }
    if (popup.style.opacity === '1') {
      popup.style.opacity = '0';
      setTimeout(() => { popup.style.display = 'none'; }, 100);
    }
  });

  // 4. Handle popup click
  popup.addEventListener('click', () => {
    if (selectedText) {
      const event = new CustomEvent('txspeak-ask-selection', {
        detail: { text: selectedText }
      });
      document.dispatchEvent(event);
    }
    popup.style.opacity = '0';
    setTimeout(() => { popup.style.display = 'none'; }, 100);
  });

})();