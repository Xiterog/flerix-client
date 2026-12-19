// === ADJUSTMENTS FOR XBL/RPS/SITE_NAME (applies for XBL version flerix only briefly ===

import { postJson } from './auth';

type XblResponse = {
  Token?: string;
  DisplayClaims?: { xui?: Array<{ uhs?: string }> };
};

const XBL = 'https://user.auth.xboxlive.com/user/authenticate';

export async function xblAuthenticateAzure(microsoftAccessToken: string): Promise<XblResponse> {
  const body = {
    Properties: {
      AuthMethod: 'RPS',
      SiteName: 'user.auth.xboxlive.com',
      RpsTicket: `d=${microsoftAccessToken}`,
    },
    RelyingParty: 'http://auth.xboxlive.com',
    TokenType: 'JWT',
  };
  const response = await postJson<XblResponse>(XBL, body);
  if (response.status !== 200) {
    throw new Error(`XBL authentication failed (${response.status})`);
  }
  if (!response.data.Token) {
    throw new Error('XBL authentication returned no token');
  }
  return response;
}
