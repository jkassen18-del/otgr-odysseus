const ACCESS_HEADER = "cf-access-jwt-assertion";
const MAX_BODY_BYTES = 16 * 1024;
const VALID_PRIORITIES = new Set(["low", "normal", "high", "urgent"]);
const VALID_STATUSES = new Set(["open", "in_progress", "waiting", "resolved", "closed"]);
let cachedJwks;
let cachedJwksAt = 0;

const APP_HTML = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#111318"><title>Odysseus — Service workspace</title>
<style>
:root{color-scheme:dark;--bg:#111318;--panel:#191c23;--line:#2a2f39;--muted:#929aaa;--text:#f4f5f8;--accent:#bac6ff;font:14px/1.5 Inter,ui-sans-serif,system-ui,sans-serif}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text)}button,input,textarea,select{font:inherit}button{cursor:pointer}.shell{min-height:100vh;display:grid;grid-template-columns:238px 1fr}.sidebar{background:#14161c;border-right:1px solid var(--line);padding:22px 14px}.brand{display:flex;align-items:center;gap:10px;padding:0 10px 28px;font-weight:700;letter-spacing:-.03em}.mark{width:28px;height:28px;border-radius:8px;background:linear-gradient(145deg,#dbe2ff,#8799f7);color:#151823;display:grid;place-items:center;font-weight:800}.workspace{margin:0 5px 26px;padding:11px 12px;border:1px solid var(--line);background:var(--panel);border-radius:9px;color:var(--muted);font-size:11px}.workspace strong{display:block;color:var(--text);font-size:13px}.label{padding:0 11px 8px;color:#737b89;font-size:10px;text-transform:uppercase;letter-spacing:.12em;font-weight:700}.nav{display:grid;gap:4px}.nav div{padding:9px 11px;border-radius:7px;color:#aeb5c2}.nav .active{background:#252a36;color:#fff}.nav .active b{color:var(--accent)}.nav b{display:inline-block;width:22px;color:#8f98a9}.foot{position:fixed;bottom:18px;color:#707887;font-size:10px;line-height:1.7;padding:0 11px}.main{min-width:0}.top{height:62px;border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;padding:0 34px;color:var(--muted);font-size:12px}.avatar{width:30px;height:30px;border-radius:50%;background:#343b4d;color:#e2e7ff;display:grid;place-items:center}.content{max-width:1160px;margin:auto;padding:42px 34px}.head{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;margin-bottom:30px}.eyebrow{font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.13em;font-weight:700}.head h1{font-size:28px;letter-spacing:-.045em;margin:5px 0}.sub{margin:0;color:var(--muted)}.primary{background:#cbd5ff;color:#171a25;border:0;border-radius:7px;padding:9px 14px;font-weight:700}.primary:hover{background:#e0e6ff}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:24px}.stat,.tablebox{background:var(--panel);border:1px solid var(--line);border-radius:10px}.stat{padding:16px 18px}.stat small{color:var(--muted)}.stat strong{display:block;font-size:24px;letter-spacing:-.04em;margin-top:5px}.toolbar{padding:14px 16px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between}.toolbar span{color:var(--muted);font-size:12px}.table{width:100%;border-collapse:collapse}.table th{text-align:left;color:#818a99;text-transform:uppercase;letter-spacing:.08em;font-size:10px;padding:11px 16px}.table td{padding:14px 16px;border-top:1px solid #252a33}.muted{color:var(--muted)}.empty{text-align:center;padding:48px 16px;color:var(--muted)}.empty strong{display:block;color:var(--text);margin-bottom:4px}.pill{display:inline-block;padding:3px 8px;border-radius:20px;background:#2a303d;color:#d0d6e3;font-size:11px}.high,.urgent{color:#ef9696}.normal{color:#e8c47c}.low{color:#7bd0a4}.notice{min-height:20px;color:#e8c47c;font-size:12px}.backdrop{position:fixed;inset:0;background:#050609bb;display:none;align-items:center;justify-content:center;padding:20px}.modal{width:min(520px,100%);background:#1a1e26;border:1px solid var(--line);border-radius:12px;padding:22px}.modal h2{margin:0 0 16px}.field{display:grid;gap:6px;margin:13px 0}.field label{font-size:12px;color:#bdc4d0}.field input,.field textarea,.field select{width:100%;background:#11141a;color:var(--text);border:1px solid #39404c;border-radius:7px;padding:10px}.field textarea{min-height:100px;resize:vertical}.actions{display:flex;justify-content:flex-end;gap:9px;margin-top:18px}.secondary{background:#292f3a;color:#e0e4ed;border:1px solid #3a414e;border-radius:7px;padding:8px 13px}@media(max-width:800px){.shell{grid-template-columns:1fr}.sidebar{display:none}.top{padding:0 18px}.content{padding:28px 18px}.stats{grid-template-columns:repeat(2,1fr)}}@media(max-width:480px){.head{display:block}.head .primary{margin-top:16px}.table th,.table td{padding:12px 9px}.table th:nth-child(3),.table td:nth-child(3){display:none}}
</style></head>
<body><div class="shell"><aside class="sidebar"><div class="brand"><span class="mark">O</span> odysseus</div><div class="workspace"><strong id="workspace">Your workspace</strong>Service operations</div><div class="label">Workspace</div><nav class="nav"><div class="active"><b>▦</b> Overview</div><div><b>▤</b> Tickets</div><div><b>◉</b> Customers</div><div><b>⌁</b> Reports</div></nav><div class="foot">OFF THE GROUND RUNNING<br>ODYSSEUS · SERVICE OPERATIONS</div></aside><main class="main"><header class="top"><span>Workspace / Overview</span><span class="avatar" id="avatar">OT</span></header><section class="content"><div class="head"><div><div class="eyebrow">Service operations</div><h1>Good to have you back.</h1><p class="sub">A clear view of the work that needs your team's attention.</p></div><button class="primary" id="create">＋ Create ticket</button></div><div class="stats"><div class="stat"><small>Open tickets</small><strong id="open">—</strong></div><div class="stat"><small>In progress</small><strong id="progress">—</strong></div><div class="stat"><small>Waiting</small><strong id="waiting">—</strong></div><div class="stat"><small>Resolved</small><strong id="resolved">—</strong></div></div><div class="tablebox"><div class="toolbar"><strong>Recent tickets</strong><span>Latest service activity</span></div><table class="table"><thead><tr><th>Ticket</th><th>Status</th><th>Priority</th><th>Updated</th></tr></thead><tbody id="tickets"><tr><td colspan="4" class="empty">Loading workspace…</td></tr></tbody></table></div><p class="notice" id="notice" role="status" aria-live="polite"></p></section></main></div>
<div class="backdrop" id="backdrop"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><h2 id="modal-title">Create a ticket</h2><form id="form"><div class="field"><label for="title">Title</label><input id="title" maxlength="160" required autocomplete="off"></div><div class="field"><label for="description">Description</label><textarea id="description" maxlength="10000"></textarea></div><div class="field"><label for="priority">Priority</label><select id="priority"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="urgent">Urgent</option></select></div><p class="notice" id="form-error" role="alert"></p><div class="actions"><button type="button" class="secondary" id="cancel">Cancel</button><button class="primary" type="submit">Create ticket</button></div></form></section></div>
<script>
const el=(id)=>document.getElementById(id);const backdrop=el("backdrop");function message(value){el("notice").textContent=value}async function api(path,options={}){const response=await fetch(path,{...options,headers:{"content-type":"application/json",...(options.headers||{})},credentials:"same-origin"});const data=await response.json().catch(()=>({detail:"Unexpected response"}));if(!response.ok)throw new Error(data.detail||"Request failed");return data}function close(){backdrop.style.display="none";el("form").reset();el("form-error").textContent=""}el("create").addEventListener("click",()=>{backdrop.style.display="flex";el("title").focus()});el("cancel").addEventListener("click",close);backdrop.addEventListener("click",(event)=>{if(event.target===backdrop)close()});document.addEventListener("keydown",(event)=>{if(event.key==="Escape")close()});function render(rows){const body=el("tickets");body.replaceChildren();const counts={open:0,in_progress:0,waiting:0,resolved:0};rows.forEach((ticket)=>{if(Object.hasOwn(counts,ticket.status))counts[ticket.status]++});el("open").textContent=counts.open;el("progress").textContent=counts.in_progress;el("waiting").textContent=counts.waiting;el("resolved").textContent=counts.resolved;if(!rows.length){const row=document.createElement("tr");const cell=document.createElement("td");cell.colSpan=4;cell.className="empty";const strong=document.createElement("strong");strong.textContent="No tickets yet";cell.append(strong,document.createTextNode("Create your first ticket to get the workspace moving."));row.append(cell);body.append(row);return}rows.forEach((ticket)=>{const row=document.createElement("tr");const title=document.createElement("td");const strong=document.createElement("strong");strong.textContent=ticket.title;const number=document.createElement("div");number.className="muted";number.textContent="#"+ticket.ticket_number;title.append(strong,number);const status=document.createElement("td");const pill=document.createElement("span");pill.className="pill";pill.textContent=ticket.status.replaceAll("_"," ");status.append(pill);const priority=document.createElement("td");priority.className=ticket.priority;priority.textContent=ticket.priority;const updated=document.createElement("td");updated.className="muted";updated.textContent=new Date(ticket.updated_at).toLocaleDateString();row.append(title,status,priority,updated);body.append(row)})}async function load(){try{const pair=await Promise.all([api("/api/v1/session"),api("/api/v1/tickets?limit=50")]);el("workspace").textContent=pair[0].organization.name;el("avatar").textContent=(pair[0].user.display_name||pair[0].user.email).slice(0,2).toUpperCase();render(pair[1].data)}catch(error){message(error.message);el("tickets").textContent="Unable to load tickets. Refresh to retry."}}el("form").addEventListener("submit",async(event)=>{event.preventDefault();const button=el("form").querySelector('button[type="submit"]');button.disabled=true;el("form-error").textContent="";try{await api("/api/v1/tickets",{method:"POST",body:JSON.stringify({title:el("title").value,description:el("description").value,priority:el("priority").value})});close();message("Ticket created.");await load()}catch(error){el("form-error").textContent=error.message}finally{button.disabled=false}});load();
</script></body></html>`;

export function validateTicketPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "A JSON object is required." };
  const title = typeof value.title === "string" ? value.title.trim() : "";
  const description = typeof value.description === "string" ? value.description : "";
  const priority = value.priority === undefined ? "normal" : value.priority;
  if (!title || title.length > 160) return { error: "Title is required and must be 160 characters or fewer." };
  if (description.length > 10000) return { error: "Description must be 10,000 characters or fewer." };
  if (!VALID_PRIORITIES.has(priority)) return { error: "Priority must be low, normal, high, or urgent." };
  return { value: { title, description, priority } };
}

export function isSameOrigin(request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
function problem(status, title, detail) {
  return new Response(JSON.stringify({ type: "about:blank", title, status, detail }), { status, headers: { "content-type": "application/problem+json; charset=utf-8", "cache-control": "no-store" } });
}
function decodePart(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}
function parsePart(value) { return JSON.parse(new TextDecoder().decode(decodePart(value))); }

async function getJwks(teamDomain) {
  if (cachedJwks && Date.now() - cachedJwksAt < 300000) return cachedJwks;
  const response = await fetch("https://" + teamDomain + "/cdn-cgi/access/certs", { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("Access signing keys are unavailable.");
  const keys = await response.json();
  if (!Array.isArray(keys.keys)) throw new Error("Invalid Access signing key response.");
  cachedJwks = keys; cachedJwksAt = Date.now(); return keys;
}

export async function verifyAccessJwt(token, env, now = Math.floor(Date.now() / 1000)) {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) throw new Error("Cloudflare Access is not configured.");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid access token.");
  const header = parsePart(parts[0]); const claims = parsePart(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new Error("Unsupported access token.");
  const issuer = "https://" + env.ACCESS_TEAM_DOMAIN;
  const audienceMatches = Array.isArray(claims.aud) ? claims.aud.includes(env.ACCESS_AUD) : claims.aud === env.ACCESS_AUD;
  if (claims.iss !== issuer || !audienceMatches) throw new Error("Access token issuer or audience is invalid.");
  if (!Number.isFinite(claims.exp) || claims.exp <= now || (claims.nbf && claims.nbf > now)) throw new Error("Access token is not active.");
  const jwks = await getJwks(env.ACCESS_TEAM_DOMAIN);
  const jwk = jwks.keys.find((key) => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) throw new Error("Access signing key was not found.");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, decodePart(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!valid || typeof claims.email !== "string" || !claims.email.includes("@")) throw new Error("Access token signature or identity is invalid.");
  return { email: claims.email.toLowerCase() };
}

async function requireMember(request, env) {
  const token = request.headers.get(ACCESS_HEADER);
  if (!token) return { response: problem(401, "Unauthenticated", "Sign in through your organization's Cloudflare Access policy.") };
  let identity;
  try { identity = await verifyAccessJwt(token, env); }
  catch { return { response: problem(401, "Unauthenticated", "Your Access session is invalid or expired. Sign in again.") }; }
  const member = await env.DB.prepare(
    "SELECT u.id AS user_id, u.email, u.display_name, o.id AS organization_id, o.name AS organization_name, m.role FROM users u JOIN memberships m ON m.user_id = u.id AND m.status = 'active' JOIN organizations o ON o.id = m.organization_id WHERE u.email = ? COLLATE NOCASE ORDER BY m.created_at ASC LIMIT 1"
  ).bind(identity.email).first();
  if (!member) return { response: problem(403, "Workspace access required", "Your identity is authenticated but has no active Odysseus workspace membership.") };
  return { member };
}

function secure(response) {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "strict-origin-when-cross-origin");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  headers.set("content-security-policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function api(request, env, member) {
  const url = new URL(request.url);
  if (url.pathname === "/api/v1/session" && request.method === "GET") {
    return json({ user: { id: member.user_id, email: member.email, display_name: member.display_name }, organization: { id: member.organization_id, name: member.organization_name }, role: member.role });
  }
  if (url.pathname === "/api/v1/tickets" && request.method === "GET") {
    const parsed = Number(url.searchParams.get("limit") || 25);
    const limit = Number.isInteger(parsed) ? Math.min(Math.max(parsed, 1), 50) : 25;
    const status = url.searchParams.get("status");
    if (status && !VALID_STATUSES.has(status)) return problem(400, "Invalid status", "The requested ticket status is not supported.");
    const statement = status
      ? env.DB.prepare("SELECT id, ticket_number, title, status, priority, created_at, updated_at FROM tickets WHERE organization_id = ? AND status = ? ORDER BY updated_at DESC, id DESC LIMIT ?").bind(member.organization_id, status, limit)
      : env.DB.prepare("SELECT id, ticket_number, title, status, priority, created_at, updated_at FROM tickets WHERE organization_id = ? ORDER BY updated_at DESC, id DESC LIMIT ?").bind(member.organization_id, limit);
    const result = await statement.all();
    return json({ data: result.results || [] });
  }
  if (url.pathname === "/api/v1/tickets" && request.method === "POST") {
    if (!isSameOrigin(request)) return problem(403, "Cross-origin request blocked", "Requests must originate from this Odysseus workspace.");
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return problem(415, "Unsupported media type", "Send ticket data as application/json.");
    const length = Number(request.headers.get("content-length") || 0);
    if (length > MAX_BODY_BYTES) return problem(413, "Payload too large", "Ticket payloads are limited to 16 KB.");
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return problem(413, "Payload too large", "Ticket payloads are limited to 16 KB.");
    let payload;
    try { payload = JSON.parse(raw); } catch { return problem(400, "Invalid JSON", "The request body must contain valid JSON."); }
    const validated = validateTicketPayload(payload);
    if (validated.error) return problem(400, "Invalid ticket", validated.error);
    if (member.role === "viewer") return problem(403, "Insufficient permissions", "Workspace viewers cannot create tickets.");
    const id = crypto.randomUUID(); const eventId = crypto.randomUUID(); const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO tickets (id, organization_id, ticket_number, title, description, priority, created_by, created_at, updated_at) VALUES (?, ?, (SELECT COALESCE(MAX(ticket_number), 0) + 1 FROM tickets WHERE organization_id = ?), ?, ?, ?, ?, ?, ?)").bind(id, member.organization_id, member.organization_id, validated.value.title, validated.value.description, validated.value.priority, member.user_id, now, now),
      env.DB.prepare("INSERT INTO ticket_events (id, organization_id, ticket_id, actor_user_id, event_type, event_data, created_at) VALUES (?, ?, ?, ?, 'ticket.created', ?, ?)").bind(eventId, member.organization_id, id, member.user_id, JSON.stringify({ priority: validated.value.priority }), now)
    ]);
    const created = await env.DB.prepare("SELECT ticket_number FROM tickets WHERE id = ? AND organization_id = ?").bind(id, member.organization_id).first();
    return json({ id, ticket_number: created.ticket_number }, 201);
  }
  return problem(404, "Not found", "The requested API route does not exist.");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/healthz") return secure(json({ status: "ok", service: "odysseus" }));
    if (url.pathname !== "/" && !url.pathname.startsWith("/api/")) return secure(problem(404, "Not found", "The requested resource does not exist."));
    try {
      const auth = await requireMember(request, env);
      if (auth.response) return secure(auth.response);
      let response;
      if (url.pathname.startsWith("/api/")) response = await api(request, env, auth.member);
      else if (request.method === "GET") response = new Response(APP_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
      else response = problem(405, "Method not allowed", "Use GET to load the workspace.");
      return secure(response);
    } catch {
      return secure(problem(500, "Service unavailable", "Odysseus could not complete the request. Retry shortly."));
    }
  }
};
