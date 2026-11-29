import { NextResponse } from 'next/server';
import { appUrl } from '@/lib/mailer';
import { resourceUrl } from '@/lib/oauth';

// Métadonnées de la ressource protégée (RFC 9728) : le serveur MCP de Syllig et son serveur d'autorisation
export function GET() {
  return NextResponse.json({ resource: resourceUrl(), authorization_servers: [appUrl()], bearer_methods_supported: ['header'], scopes_supported: ['cours'],
    resource_name: 'Syllig Study — rédaction des cours' }, { headers: { 'access-control-allow-origin': '*' } });
}
