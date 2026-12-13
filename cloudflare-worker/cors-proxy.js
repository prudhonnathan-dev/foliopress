/**
 * FolioPress — Proxy CORS personnel (Cloudflare Worker)
 * Permet à la PWA FolioPress hébergée sur GitHub Pages de récupérer
 * des flux RSS et des articles anglophones sans blocage CORS, tout en
 * empêchant les abus tiers (filtrage Origin + protection anti-SSRF).
 *
 * URL de déploiement :
 *   https://foliopress-cors-proxy.klebermeal.workers.dev/?url=
 */

const ALLOWED_ORIGINS = [
  'https://prudhonnathan-dev.github.io'
];

function isAllowedOrigin(origin) {
  if (!origin) return true; // Requête directe sans en-tête Origin (ex. test navigateur)
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  // Autoriser localhost / 127.0.0.1 pour les tests locaux
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  return false;
}

/**
 * Bloque les cibles réseau privées/internes (protection SSRF).
 */
function isBlockedHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  if (h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) return true;
  return false;
}

function buildCorsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Accept',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';

    if (!isAllowedOrigin(origin)) {
      return new Response('Origine non autorisée par ce proxy personnel FolioPress.', {
        status: 403,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    }

    const corsHeaders = buildCorsHeaders(origin);

    // Pré-vol CORS
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Méthode non autorisée.', { status: 405, headers: corsHeaders });
    }

    const reqUrl = new URL(request.url);
    const targetParam = reqUrl.searchParams.get('url');

    if (!targetParam) {
      return new Response('FolioPress CORS Proxy actif. Utilisez ?url=https://...', {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          ...corsHeaders
        }
      });
    }

    let parsedTarget;
    try {
      parsedTarget = new URL(targetParam);
    } catch {
      return new Response('Paramètre ?url= invalide.', {
        status: 400,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', ...corsHeaders }
      });
    }

    if (parsedTarget.protocol !== 'http:' && parsedTarget.protocol !== 'https:') {
      return new Response('Seuls les protocoles http:// et https:// sont autorisés.', {
        status: 400,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', ...corsHeaders }
      });
    }

    if (isBlockedHost(parsedTarget.hostname)) {
      return new Response('Hôte cible interdit.', {
        status: 403,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', ...corsHeaders }
      });
    }

    try {
      const upstream = await fetch(parsedTarget.toString(), {
        redirect: 'follow',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; FolioPress-Reader/1.0; +https://prudhonnathan-dev.github.io/foliopress/)',
          Accept: 'text/html,application/xhtml+xml,application/rss+xml,application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-GB,en-US;q=0.9,en;q=0.8'
        }
      });

      const headers = new Headers(upstream.headers);
      for (const [k, v] of Object.entries(corsHeaders)) {
        headers.set(k, v);
      }
      headers.delete('Set-Cookie');
      headers.delete('Content-Security-Policy');
      headers.delete('X-Frame-Options');

      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers
      });
    } catch (err) {
      return new Response(`Erreur proxy upstream : ${err.message}`, {
        status: 502,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', ...corsHeaders }
      });
    }
  }
};
