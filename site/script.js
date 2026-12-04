// AEGISCLAW Netlify Badge Hider
// Removes the "Powered by Netlify" badge that Netlify injects via JavaScript
// This works because the site CSP allows script-src 'self' (external scripts)

// Run on window load to ensure all injected elements are present
window.addEventListener('load', function() {
  // Find and remove Netlify-powered badges
  const badges = document.querySelectorAll('[class*="netlify"], [id*="netlify"]');
  
  badges.forEach(function(badge) {
    // Also check if the element contains "Powered by Netlify" text
    if (badge.innerText && badge.innerText.toLowerCase().includes('powered by netlify')) {
      badge.remove();
      console.log('AEGISCLAW: Removed Netlify badge');
    }
  });
  
  // Also check for any element with "Powered by Netlify" in text content
  const allElements = document.querySelectorAll('*');
  allElements.forEach(function(el) {
    if (el.innerText && el.innerText.toLowerCase().includes('powered by netlify')) {
      el.remove();
      console.log('AEGISCLAW: Removed Netlify badge (text match)');
    }
    if (el.textContent && el.textContent.toLowerCase().includes('powered by netlify')) {
      el.remove();
      console.log('AEGISCLAW: Removed Netlify badge (textContent match)');
    }
  });
  
  // Additional: remove any element that has 'netlify' in its class name
  const classBadges = document.querySelectorAll('[class*="netlify"]');
  classBadges.forEach(function(el) {
    el.style.display = 'none';
    // el.remove(); // Commented out to be less aggressive
  });
});