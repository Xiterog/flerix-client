import { readFileSync } from 'fs';

const authRaw = readFileSync('electron/auth.ts', 'utf8');

console.log('postJson signature:');
const sig = authRaw.match(/async function postJson<T>\([^)]*\)/)?.[0] || 'NOT FOUND';
console.log(sig);
console.log('\npostJson call sites:');
const calls = authRaw.match(/await postJson<[^>]*>\(/g) || [];
calls.forEach(c => console.log(c.replace(/await /,'')));

// Check if XBL body includes new RPS/site variation
const xblBody = authRaw.match(/const xbl = await postJson.*?(\{[\s\S]*?\});/)?.[1];
console.log('\nXBL postJson body snippet:');
console.log(xblBody?.slice(0,200) || 'NOT FOUND');

// Check per-site variation reference
const perSiteVariation = authRaw.includes('postJsonRpcXblSiteVariation') ||
                       authRaw.includes('xbl.auth.microsoftonline.com') ||
                       authRaw.includes('XBL_SITE');
console.log('\nXBL per-site variation in auth.ts:', perSiteVariation);

// RC variant hidden?
const rc = authRaw.match(/postJsonRc<[^>]*>\(/g);
console.log('postJsonRc calls:', rc?.length || 0);
