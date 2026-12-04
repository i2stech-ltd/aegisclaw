const fetch = require('node-fetch');

fetch('https://aegisclaw.netlify.app/')
  .then(r => r.text())
  .then(t => {
    const lower = t.toLowerCase();
    console.log('=== NETLIFY BADGE CHECK ===');
    
    // Check for common patterns
    if (lower.includes('powered by netlify')) console.log('Found: Powered by Netlify text');
    if (lower.includes('netlify-badge')) console.log('Found: netlify-badge class');
    if (lower.includes('built with netlify')) console.log('Found: Built with Netlify');
    if (lower.includes('show netlify')) console.log('Found: Show netlify option');
    
    // Look for the Netlify hosting comment
    if (lower.includes('this site is hosted on netlify')) {
      console.log('Found: Netlify hosting comment');
      // Extract the comment section
      const commentMatch = t.match(/<!--[\s\S]*?-->/);
      if (commentMatch) console.log('Comment:', commentMatch[0].substring(0, 300));
    }
    
    // Look for script tags that might inject the badge
    const scriptMatches = t.match(/<script[^>]*>[\s\S]*?<\/script>/gi);
    if (scriptMatches) {
      console.log('\n=== SCRIPT TAGS ===');
      scriptMatches.forEach((s, i) => {
        const lowerS = s.toLowerCase();
        if (lowerS.includes('netlify') || lowerS.includes('badge')) {
          console.log('Script', i, 'contains netlify/badge');
          console.log('  Content:', s.substring(0, 200));
        }
      });
    }
    
    // Look for any element with netlify in class/id
    const elRegex = /<[^>]*(?:netlify|badge)[^>]*>/gi;
    let match;
    while ((match = elRegex.exec(t)) !== null) {
      console.log('Element found:', match[0].substring(0, 200));
    }
    
    // Print last 3000 chars for injected content
    console.log('\n=== LAST 3000 CHARS ===');
    console.log(t.substring(Math.max(0, t.length-3000)));
  })
  .catch(e => console.error('Error:', e));