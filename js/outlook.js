// Lecture du dossier Outlook « Veille » (Microsoft 365) : OAuth PKCE + Microsoft Graph, en lecture seule.

import { state } from './store.js';

const MS_SCOPES = 'openid profile offline_access User.Read Mail.Read';
const MS_KEY = 'psp.ms';
const PKCE_KEY = 'psp.pkce';
const GRAPH = 'https://graph.microsoft.com/v1.0';

export const redirectUri = () => location.origin + location.pathname;
// Compte personnel (outlook.com, hotmail, live, msn) : point de connexion « consumers », le seul qui accepte ces comptes.
const PERSONAL = /^(outlook|hotmail|live|msn)\.[a-z.]+$/i;
const msTenant = () => {
  const typed = (state.settings.msTenant || '').trim();
  const domain = ((state.settings.msLoginHint || '').split('@')[1] || '').trim();
  if (PERSONAL.test(typed) || (!typed && PERSONAL.test(domain))) return 'consumers';
  return typed || domain || 'organizations';
};
const msAuthority = () => `https://login.microsoftonline.com/${encodeURIComponent(msTenant())}/oauth2/v2.0`;

function readTokens() {
  try { return JSON.parse(localStorage.getItem(MS_KEY) || 'null'); } catch { return null; }
}
function saveTokens(t) {
  const prev = readTokens() || {};
  let account = prev.account || null;
  if (t.id_token) {
    try {
      const payload = JSON.parse(decodeURIComponent(escape(atob(t.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))));
      account = { name: payload.name || '', email: payload.preferred_username || payload.email || '' };
    } catch { /* jeton illisible : on garde l'ancien compte */ }
  }
  localStorage.setItem(MS_KEY, JSON.stringify({
    access_token: t.access_token,
    refresh_token: t.refresh_token || prev.refresh_token,
    expiresAt: Date.now() + (t.expires_in || 3600) * 1000,
    account,
  }));
}
export const msAccount = () => readTokens()?.account || null;
export function msSignOut() { localStorage.removeItem(MS_KEY); }

const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomString = n => b64url(crypto.getRandomValues(new Uint8Array(n)));

export async function msSignIn() {
  if (!state.settings.msClientId) throw new Error("Renseignez d'abord l'identifiant de l'application Microsoft dans Réglages.");
  const verifier = randomString(48);
  const challenge = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const st = randomString(16);
  sessionStorage.setItem(PKCE_KEY, JSON.stringify({ verifier, state: st }));
  const params = new URLSearchParams({
    client_id: state.settings.msClientId,
    response_type: 'code',
    redirect_uri: redirectUri(),
    response_mode: 'fragment',
    scope: MS_SCOPES,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state: st,
  });
  if (state.settings.msLoginHint) params.set('login_hint', state.settings.msLoginHint);
  location.assign(`${msAuthority()}/authorize?${params}`);
}

async function tokenRequest(body) {
  const res = await fetch(`${msAuthority()}/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: state.settings.msClientId, scope: MS_SCOPES, ...body }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json.error_description || json.error || `Erreur ${res.status}`).split(/\r?\n/)[0]);
  return json;
}

// Retour de la page de connexion Microsoft (#code=…&state=…).
export async function msHandleRedirect() {
  const hash = location.hash.slice(1);
  if (!/(^|&)(code|error)=/.test(hash)) return { handled: false };
  const p = new URLSearchParams(hash);
  history.replaceState(null, '', location.pathname + location.search + '#/reglages');
  const saved = JSON.parse(sessionStorage.getItem(PKCE_KEY) || 'null');
  sessionStorage.removeItem(PKCE_KEY);
  if (p.get('error')) throw new Error(`Connexion Microsoft refusée : ${(p.get('error_description') || p.get('error')).split(/\r?\n/)[0]}`);
  if (!saved || saved.state !== p.get('state')) throw new Error('Réponse de connexion inattendue, réessayez.');
  saveTokens(await tokenRequest({ grant_type: 'authorization_code', code: p.get('code'), redirect_uri: redirectUri(), code_verifier: saved.verifier }));
  return { handled: true };
}

async function msAccessToken() {
  const t = readTokens();
  if (!t) return null;
  if (t.expiresAt - 60000 > Date.now()) return t.access_token;
  if (t.refresh_token) {
    try {
      const fresh = await tokenRequest({ grant_type: 'refresh_token', refresh_token: t.refresh_token });
      saveTokens(fresh);
      return fresh.access_token;
    } catch { /* session expirée : nouvelle connexion nécessaire */ }
  }
  return null;
}

export class NeedsLogin extends Error {
  constructor() { super('Connexion Outlook expirée : reconnectez-vous dans Réglages.'); this.needsLogin = true; }
}

async function graphGet(url, headers = {}) {
  const token = await msAccessToken();
  if (!token) throw new NeedsLogin();
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, ...headers } });
    if (res.status === 401) throw new NeedsLogin();
    if ((res.status === 429 || res.status >= 500) && attempt < 2) { await new Promise(r => setTimeout(r, 3000 * (attempt + 1))); continue; }
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      throw new Error(`Microsoft 365 : ${json.error?.message || `erreur ${res.status}`}`);
    }
    return res.json();
  }
}

// Le dossier est cherché à la racine de la boîte, puis sous la boîte de réception.
async function findFolder(name) {
  const filter = `?$filter=${encodeURIComponent(`displayName eq '${name.replace(/'/g, "''")}'`)}`;
  for (const path of ['/me/mailFolders', '/me/mailFolders/inbox/childFolders']) {
    const hit = (await graphGet(`${GRAPH}${path}${filter}`)).value?.[0];
    if (hit) return hit.id;
  }
  throw new Error(`Dossier Outlook « ${name} » introuvable (ni à la racine, ni dans la boîte de réception).`);
}

// E-mails reçus dans le dossier depuis `sinceIso`, en texte brut, du plus ancien au plus récent.
export async function veilleMessages(folderName, sinceIso) {
  const folder = await findFolder(folderName);
  const params = new URLSearchParams({
    $filter: `receivedDateTime ge ${sinceIso}`,
    $select: 'id,subject,from,receivedDateTime,body',
    $orderby: 'receivedDateTime asc',
    $top: '50',
  });
  const headers = { Prefer: 'outlook.body-content-type="text"' };
  const out = [];
  let page = await graphGet(`${GRAPH}/me/mailFolders/${folder}/messages?${params}`, headers);
  for (;;) {
    out.push(...(page.value || []));
    if (!page['@odata.nextLink'] || out.length >= 300) break;
    page = await graphGet(page['@odata.nextLink'], headers);
  }
  return out.map(m => ({
    id: m.id,
    subject: m.subject || '',
    from: m.from?.emailAddress?.address || '',
    receivedAt: m.receivedDateTime,
    body: m.body?.content || '',
  }));
}
