// === XBL auth transformer (Flerix v1.1.0 — no changes applied) ===

import { readFileSync } from 'node:fs';

const authRaw = readFileSync('electron/auth.ts', 'utf8');

// Normalize call site body (no whitespace)
const xblCallSite = authRaw.match(/const xbl = await postJson.*?(\{[\s\S]*?}\);/)?.[0] ?? 'XBL_NOT_FOUND';
console.log('XBL call site (normalized):');
console.log(xblCallSite.replace(/\s+/gm, ' '));

// Normalize XSTS call site body
const xstsCallSite = authRaw.match(/const xsts = await postJson.*?(\{[\s\S]*?}\);/)?.[0] ?? 'XSTS_NOT_FOUND';
console.log('\nXSTS call site (normalized):');
console.log(xstsCallSite.replace(/\s+/gm, ' '));

// RelyingParty values
const rpValues = authRaw.match(/RelyingParty:\s*'([^']+)'/g)?.map(x => x.split("'")[1]) ?? [];
console.log('\nRelyingParty values:', rpValues);

// XBL auth body properties
const xblProps = authRaw.match(/Properties:\s*\{([\s\S]*?)\}/)?.[1].replace(/\s+/gm,' ');
console.log('\nXBL Properties:', xblProps);

// Site identification
const xblSiteId = xblProps.replace(/\s+/gm, ' ').includes('user.auth.xboxlive.com') ? 'user.auth.xboxlive.com' : 'unknown';
console.log('XBL SiteName detected:', xblSiteId);
