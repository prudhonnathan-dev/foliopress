/**
 * FolioPress — Proxy CORS personnel (Cloudflare Worker gratuit)
 * Déployez ce script sur https://dash.cloudflare.com → Workers & Pages → Create Worker.
 * Collez ensuite l'URL obtenue dans FolioPress → Paramètres → Proxy CORS :
 *   https://votre-worker.votre-compte.workers.dev/?url=
 *
 * Plan gratuit Cloudflare : 100 000 requêtes / jour (largement suffisant pour un usage personnel).
 */

export default {
  async fetch(request) {
    // Gérer les requêtes pré-vol CORS (OPTIONS)
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type, Accept'
        }
      });
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Méthode non autorisée.', { status: 405 });
    }

    const reqUrl = new URL(request.url);
    const targetUrl = reqUrl.searchParams.get('url');

    if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
      return new Response('Paramètre ?url=https://... manquant ou invalide.', {
        status: 400,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }

    try {
      const upstream = await fetch(targetUrl, {
        redirect: 'follow',
        headers: {
          'User-Agent': 'FolioPress-Reader/1.0 (+https://github.com)',
          Accept: 'text/html,application/xhtml+xml,application/rss+xml,application/xml,text/xml;q=0.9,*/*;q=0.8'
        }
      });

      const headers = new Headers(upstream.headers);
      headers.set('Access-Control-Allow-Origin', '*');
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
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Access-Control-Allow-Origin': '*'
        }
      });
    }
  }
};
