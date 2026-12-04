'use strict';

(function () {
  // ---------- Navigation toggle ----------
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('primary-nav');

  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = toggle.getAttribute('aria-expanded') === 'true';
      toggle.setAttribute('aria-expanded', String(!open));
      nav.classList.toggle('is-open', !open);
    });

    nav.addEventListener('click', function (event) {
      if (event.target.closest('a')) {
        toggle.setAttribute('aria-expanded', 'false');
        nav.classList.remove('is-open');
      }
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && nav.classList.contains('is-open')) {
        toggle.setAttribute('aria-expanded', 'false');
        nav.classList.remove('is-open');
        toggle.focus();
      }
    });
  }

  // ---------- Footer year ----------
  var year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  // ---------- Copy button ----------
  var copyButton = document.querySelector('.copy-button');
  if (copyButton) {
    copyButton.addEventListener('click', function () {
      var selector = copyButton.getAttribute('data-copy');
      var source = selector ? document.querySelector(selector) : null;
      if (!source) return;

      var text = source.textContent || '';
      var original = copyButton.textContent;

      function done(ok) {
        copyButton.textContent = ok ? 'Copied' : 'Press Ctrl+C';
        window.setTimeout(function () {
          copyButton.textContent = original;
        }, 1800);
      }

      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          done(true);
        }).catch(function () {
          done(false);
        });
      } else {
        var range = document.createRange();
        range.selectNodeContents(source);
        var selection = window.getSelection();
        if (selection) {
          selection.removeAllRanges();
          selection.addRange(range);
        }
        done(false);
      }
    });
  }

  // ---------- Reveal animation (progressive enhancement) ----------
  var revealItems = document.querySelectorAll('[data-reveal]');
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if ('IntersectionObserver' in window && !reduceMotion) {
    document.documentElement.classList.add('js-reveal');

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

    Array.prototype.forEach.call(revealItems, function (item, index) {
      item.style.transitionDelay = Math.min(index % 4, 3) * 60 + 'ms';
      observer.observe(item);
    });
  }

  // ---------- Hide "Powered by Netlify" badge ----------
  // Netlify injects this iframe (#nl-badge-frame) via /.netlify/scripts/hud
  // after page load. Remove it and watch for late re-injection.
  function removeNetlifyBadge() {
    var badge = document.getElementById('nl-badge-frame');
    if (badge) {
      badge.remove();
    }
    // Also catch any iframe carrying the Netlify badge title
    document.querySelectorAll('iframe[title*="Netlify" i]').forEach(function (el) {
      el.remove();
    });
  }

  removeNetlifyBadge();
  window.addEventListener('load', removeNetlifyBadge);
  setTimeout(removeNetlifyBadge, 500);
  setTimeout(removeNetlifyBadge, 1500);
  setTimeout(removeNetlifyBadge, 4000);

  // Watch for the HUD script re-injecting the badge later
  if ('MutationObserver' in window) {
    var badgeObserver = new MutationObserver(removeNetlifyBadge);
    badgeObserver.observe(document.body, { childList: true, subtree: true });
  }
})();
