// === XBL auth snapshot (for debugging flerix build only) ===
import { readFileSync } from 'node:fs';

const auth = readFileSync('electron/auth.ts', 'utf8');

// Record XBL call site
const xblSite = auth.match(/const xbl = await postJson.*?(\{[\s\S]*?});/)?.[1]?.slice(0, 220) || 'XBL body NOT FOUND';
console.log('XBL postJson call site:', xblSite.replace(/\n/gm, ' '));

// XSTS call site
const xstsSite = auth.match(/const xsts = await postJson.*?(\{[\s\S]*?});/)?.[1]?.slice(0, 220) || 'XSTS body NOT FOUND';
console.log('XSTS postJson call site:', xstsSite.replace(/\n/gm, ' '));

// RelyingParty values
const rp = auth.match(/RelyingParty:\s*'([^']+)'/g)?.map(x => x.split("'")[1]) || [];
console.log('RelyingParty values in auth.ts:', rp);

// Microsoft client ID
const mcid = auth.match(/const MICROSOFT_CLIENT_ID\s*=\s*'([^']+)'/)?.[1] || 'not defined';
console.log('MICROSOFT_CLIENT_ID:', mcid);

// XBL site
const xblUrl = auth.match(/const XBL\s*=\s*'([^']+)'/)?.[1] || 'NOT FOUND';
console.log('XBL endpoint:', xblUrl);
