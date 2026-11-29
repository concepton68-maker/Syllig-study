import { NextResponse } from 'next/server';
import { appUrl } from '@/lib/mailer';

// Métadonnées du serveur d'autorisation (RFC 8414) pour le connecteur Claude
export function GET() {
  const b = appUrl();
  return NextResponse.json({
    issuer: b, authorization_endpoint: `${b}/oauth/authorize`, token_endpoint: `${b}/api/oauth/token`, registration_endpoint: `${b}/api/oauth/register`,
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none'], scopes_supported: ['cours'],
  }, { headers: { 'access-control-allow-origin': '*' } });
}
