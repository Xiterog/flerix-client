// === MOCK AUTOMATICALLY (script to validate postJson + XBL pop / auth stub) ===
const fs = require('fs');
const authRaw = fs.readFileSync('electron/auth.ts', 'utf8');
console.log('postJson definitions in auth.ts:');
console.log(authRaw.match(/async function postJson<T>\([^)]*\)/)?.[0] || 'none found');
console.log('postJson call sites:');
const calls = authRaw.match(/await postJson<[^>]*>\(/g) || [];
console.log('calls:', calls.length);
calls.forEach((c, i) => console.log(i+1, c.replace(/await /,'')),);
// Check if any dynamic XBL / postJsonRpcXblSiteVariation is called
console.log('--- checking for postJsonRpcXblSiteVariation in other files ---');
const files = ['electron/main.ts','electron/preload.ts','src/lib/','src/pages/'];
files.forEach(f => {
  try {
    const fileContents = fs.readdirSync(f).filter(fn => fn.endsWith('.ts') || fn.endsWith('.tsx')).map(fn => f+'/'+fn);
    fileContents.forEach(fc => {
      try {
        const text = fs.readFileSync(fc,'utf8');
        if(text.includes('postJsonRpcXblSiteVariation')) console.log('found in', fc);
      } catch{}
    });
  } catch{}
});
