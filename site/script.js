'use strict';

(function () {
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

  var year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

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

  var revealItems = document.querySelectorAll('[data-reveal]');
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Progressive enhancement: only hide items for animation when the observer
  // is available and the visitor has not asked for reduced motion. Without
  // JavaScript, every section stays fully readable.
  if (!('IntersectionObserver' in window) || reduceMotion) {
    return;
  }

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
})();
