import { handleAuthRequest, resolveSessionMember } from "./auth.js";
import { AUTH_HTML } from "./auth-ui.js";
import { createDatabaseProvider } from "./adapters/database-provider.js";
import { listIntegrationCatalog } from "./integrations/catalog.js";

const ACCESS_HEADER = "cf-access-jwt-assertion";
const MAX_BODY_BYTES = 16 * 1024;
const VALID_PRIORITIES = new Set(["low", "normal", "high", "urgent"]);
const VALID_STATUSES = new Set(["open", "in_progress", "waiting", "resolved", "closed"]);
let cachedJwks;
let cachedJwksAt = 0;

const APP_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#09090a">
<title>Odysseus — OTGR</title>
<style>
:root{color-scheme:dark;--bg:#09090a;--sidebar:#0d0d0f;--surface:#111113;--surface-raised:#17171a;--surface-hover:#1d1d21;--line:#252529;--line-strong:#34343a;--text:#f4f4f5;--muted:#a1a1aa;--subtle:#71717a;--accent:#7779df;--accent-soft:rgba(119,121,223,.13);--green:#45bd8a;--amber:#d9a441;--red:#e16b70;--blue:#6ca6df;--font:Geist,Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;--mono:"Geist Mono","SFMono-Regular",Consolas,monospace;--radius:8px;font:13px/1.5 var(--font);background:var(--bg);color:var(--text);font-synthesis:none;text-rendering:optimizeLegibility;-webkit-font-smoothing:antialiased}
*{box-sizing:border-box}[hidden]{display:none!important}html,body{min-height:100%;margin:0}body{background:var(--bg)}button,input,textarea,select{font:inherit}button{cursor:pointer}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible,a:focus-visible{outline:2px solid #a5a6ff;outline-offset:2px}
.app{min-height:100vh;display:grid;grid-template-columns:232px minmax(0,1fr)}.sidebar{height:100vh;position:sticky;top:0;display:flex;flex-direction:column;padding:18px 12px 14px;background:var(--sidebar);border-right:1px solid var(--line)}
.brand{display:flex;align-items:center;gap:10px;padding:2px 9px 21px;color:var(--text);font-size:14px;font-weight:650;letter-spacing:-.035em}.brand-mark{width:25px;height:25px;border:1px solid #66666f;border-radius:7px;display:grid;place-items:center;font-size:13px;font-weight:700;color:#fff}
.workspace-switch{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 10px;margin:0 1px 22px;border:1px solid var(--line);border-radius:7px;background:#121215;text-align:left;color:var(--text)}.workspace-meta{min-width:0}.workspace-name{display:block;font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.workspace-type{display:block;color:var(--subtle);font-size:10px;margin-top:1px}.chevron{color:var(--subtle);font-size:12px}.workspace-picker{position:relative;margin:0 1px 22px}.workspace-switch{width:100%;margin:0 1px;display:flex;align-items:center;justify-content:space-between;gap:8px}.workspace-menu{position:absolute;z-index:5;top:calc(100% + 5px);left:0;right:0;padding:5px;border:1px solid var(--line-strong);border-radius:7px;background:#151518;box-shadow:0 12px 30px rgba(0,0,0,.35)}.workspace-menu[hidden]{display:none}.workspace-option{display:block;width:100%;padding:8px 9px;border:0;border-radius:5px;background:transparent;color:#c9c9d0;text-align:left;font-size:11px}.workspace-option:hover,.workspace-option[aria-current=true]{background:#25252b;color:#fff}.workspace-option small{display:block;margin-top:2px;color:var(--subtle);font-size:9px}.signout{min-height:28px;padding:0 7px;font-size:10px;white-space:nowrap}
.nav-label{padding:0 10px 7px;color:var(--subtle);font-size:10px;font-weight:600;letter-spacing:.09em;text-transform:uppercase}.nav{display:grid;gap:2px}.nav-link{width:100%;display:flex;align-items:center;gap:10px;padding:7px 10px;border:0;border-radius:6px;background:transparent;color:#a1a1aa;text-align:left;text-decoration:none;font-size:12px}.nav-link:hover{background:var(--surface-hover);color:var(--text)}.nav-link.active{background:#1b1b20;color:#f4f4f5}.nav-glyph{width:15px;color:#85858e;text-align:center;font-size:13px}.nav-link.active .nav-glyph{color:#c5c5ff}.nav-count{margin-left:auto;color:var(--subtle);font:11px var(--mono)}
.sidebar-bottom{margin-top:auto;padding:13px 10px 2px;border-top:1px solid var(--line);color:var(--subtle);font-size:10px;line-height:1.7}.sidebar-bottom strong{display:block;color:#b5b5bd;font-size:10px;letter-spacing:.06em}
.main{min-width:0}.topbar{height:54px;display:flex;align-items:center;justify-content:space-between;gap:18px;padding:0 30px;border-bottom:1px solid var(--line);background:rgba(9,9,10,.92)}.crumb{color:var(--subtle);font-size:11px}.crumb strong{color:#c4c4cc;font-weight:500}.top-actions{display:flex;align-items:center;gap:14px}.search-global{display:flex;align-items:center;gap:8px;width:220px;padding:6px 9px;border:1px solid var(--line);border-radius:6px;background:#101012;color:var(--subtle)}.search-global input{width:100%;min-width:0;border:0;outline:0;background:transparent;color:var(--text);font-size:11px}.search-global input::placeholder{color:#707078}.kbd{padding:1px 5px;border:1px solid #34343a;border-radius:4px;color:#777780;font:10px var(--mono);white-space:nowrap}.avatar{width:26px;height:26px;display:grid;place-items:center;border:1px solid #41414a;border-radius:50%;background:#202026;color:#e7e7ed;font-size:9px;font-weight:650}
.content{width:min(1160px,100%);margin:0 auto;padding:34px 30px 54px}.page-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:18px;margin-bottom:27px}.eyebrow{margin-bottom:5px;color:var(--subtle);font-size:10px;font-weight:600;letter-spacing:.1em;text-transform:uppercase}.page-heading h1{margin:0;font-size:24px;line-height:1.2;font-weight:620;letter-spacing:-.045em}.page-description{margin:7px 0 0;color:var(--muted);font-size:12px}.button{display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:32px;padding:0 12px;border:1px solid var(--line-strong);border-radius:6px;background:var(--surface-raised);color:var(--text);font-size:11px;font-weight:550;transition:background .15s,border-color .15s,transform .1s}.button:hover{background:#222226;border-color:#4a4a52}.button:active{transform:scale(.98)}.button-primary{border-color:#dedee4;background:#ededf0;color:#101014}.button-primary:hover{border-color:#fff;background:#fff}.button-quiet{background:transparent;border-color:transparent;color:var(--muted)}.button-quiet:hover{background:var(--surface-hover);border-color:var(--line)}
.metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:27px;border:1px solid var(--line);border-radius:8px;background:var(--surface)}.metric{position:relative;padding:14px 17px}.metric+.metric{border-left:1px solid var(--line)}.metric-label{display:flex;align-items:center;gap:7px;color:var(--muted);font-size:11px}.metric-value{display:block;margin-top:6px;font:500 23px/1.1 var(--mono);letter-spacing:-.06em;color:#f4f4f5}.metric-note{margin-top:5px;color:var(--subtle);font-size:10px}
.section-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:10px}.section-head h2{margin:0;font-size:13px;font-weight:600;letter-spacing:-.015em}.section-meta{color:var(--subtle);font-size:10px}
.ticket-panel{overflow:hidden;border:1px solid var(--line);border-radius:8px;background:var(--surface)}.ticket-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:11px 13px;border-bottom:1px solid var(--line)}.filters{display:flex;align-items:center;gap:3px;min-width:0;overflow-x:auto}.filter{flex-shrink:0;padding:5px 8px;border:0;border-radius:5px;background:transparent;color:var(--subtle);font-size:10px}.filter:hover{background:var(--surface-hover);color:var(--text)}.filter.active{background:#24242a;color:#f4f4f5}.filter-count{margin-left:4px;color:#777780;font:9px var(--mono)}.list-search{width:180px;flex-shrink:0;padding:6px 8px;border:1px solid var(--line);border-radius:5px;background:#0d0d0f;color:var(--text);font-size:10px}.list-search::placeholder{color:#66666f}.table-scroll{overflow-x:auto}.tickets{width:100%;border-collapse:collapse;text-align:left}.tickets th{height:32px;padding:0 13px;border-bottom:1px solid var(--line);color:var(--subtle);font-size:9px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;white-space:nowrap}.tickets td{height:53px;padding:8px 13px;border-bottom:1px solid #202024;color:#d9d9df;font-size:11px;vertical-align:middle}.tickets tbody tr:last-child td{border-bottom:0}.tickets tbody tr{transition:background .12s}.tickets tbody tr:hover{background:#17171b}.ticket-title{display:block;max-width:460px;overflow:hidden;color:#e8e8ec;font-size:11px;font-weight:550;text-overflow:ellipsis;white-space:nowrap}.ticket-number{display:block;margin-top:2px;color:var(--subtle);font:10px var(--mono)}.status{display:inline-flex;align-items:center;gap:6px;color:#c5c5cc;font-size:10px;text-transform:capitalize;white-space:nowrap}.status-dot{width:6px;height:6px;border-radius:50%;background:#85858e}.status-open .status-dot{background:var(--blue)}.status-in_progress .status-dot{background:var(--accent)}.status-waiting .status-dot{background:var(--amber)}.status-resolved .status-dot,.status-closed .status-dot{background:var(--green)}.priority{font-size:10px;text-transform:capitalize;color:#a1a1aa}.priority-urgent,.priority-high{color:#e18b8e}.priority-normal{color:#c7ad78}.priority-low{color:#8aab9b}.date-cell{color:var(--subtle)!important;font:10px var(--mono)!important;white-space:nowrap}
.empty{padding:48px 20px!important;text-align:center;color:var(--muted)!important}.empty strong{display:block;margin-bottom:4px;color:var(--text);font-size:12px;font-weight:550}.empty p{margin:0;color:var(--subtle);font-size:11px}
.notice{min-height:18px;margin:9px 1px 0;color:var(--amber);font-size:10px}.mobile-nav{display:none}.mobile-workspace{display:none}
.backdrop{position:fixed;inset:0;z-index:10;display:none;align-items:center;justify-content:center;padding:18px;background:rgba(0,0,0,.76);backdrop-filter:blur(3px)}.modal{width:min(480px,100%);padding:20px;border:1px solid #37373e;border-radius:10px;background:#141417;box-shadow:0 20px 70px rgba(0,0,0,.55);animation:modal-in .16s ease-out}.modal h2{margin:0;font-size:16px;font-weight:600;letter-spacing:-.025em}.modal-intro{margin:5px 0 18px;color:var(--muted);font-size:11px}.field{display:grid;gap:6px;margin:13px 0}.field label{color:#c4c4cc;font-size:11px;font-weight:500}.field input,.field textarea,.field select{width:100%;min-height:35px;padding:8px 10px;border:1px solid #37373e;border-radius:6px;background:#0c0c0e;color:var(--text);font-size:11px}.field textarea{min-height:96px;resize:vertical}.field input:focus,.field textarea:focus,.field select:focus{border-color:#8586e5;outline:1px solid rgba(119,121,223,.22)}.form-error{min-height:16px;color:#e58a8e;font-size:10px}.actions{display:flex;justify-content:flex-end;gap:8px;margin-top:15px;padding-top:14px;border-top:1px solid var(--line)}
@keyframes modal-in{from{opacity:0;transform:translateY(5px) scale(.99)}to{opacity:1;transform:translateY(0) scale(1)}}
@media(max-width:900px){.app{grid-template-columns:190px minmax(0,1fr)}.content{padding:28px 20px}.topbar{padding:0 20px}.search-global{width:180px}}
@media(max-width:700px){.grid{grid-template-columns:1fr!important}.app{display:block}.sidebar{display:none}.topbar{height:50px;padding:0 15px}.top-actions{gap:7px}.signout{padding:0 5px;font-size:9px}.search-global{width:min(43vw,220px)}.content{padding:25px 15px 40px}.mobile-nav{display:flex;align-items:center;gap:5px;padding:8px 14px;border-bottom:1px solid var(--line);overflow-x:auto;background:var(--sidebar)}.mobile-nav .nav-link{width:auto;white-space:nowrap}.mobile-workspace{display:block;min-height:30px;max-width:130px;padding:4px 7px;border:1px solid var(--line-strong);border-radius:5px;background:#151518;color:#d5d5dc;font-size:10px}.page-heading{align-items:flex-start}.page-heading h1{font-size:22px}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.metric:nth-child(3){border-left:0;border-top:1px solid var(--line)}.metric:nth-child(4){border-top:1px solid var(--line)}.ticket-toolbar{align-items:flex-start;flex-direction:column}.list-search{width:100%}.tickets th:nth-child(4),.tickets td:nth-child(4){display:none}}
@media(max-width:420px){.topbar{gap:8px}.crumb{font-size:10px}.search-global{width:42vw}.page-heading{gap:10px}.page-heading .button{padding:0 9px}.metrics{margin-bottom:22px}.metric{padding:12px}.metric-value{font-size:20px}.tickets th,.tickets td{padding-left:9px;padding-right:9px}.tickets th:nth-child(3),.tickets td:nth-child(3){display:none}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{scroll-behavior:auto!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
.ticket-detail-modal{width:min(760px,100%);max-height:90vh;overflow:auto}.ticket-detail-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}.ticket-detail-heading h2{margin:3px 0 0}.ticket-detail-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.ticket-detail-actions{display:flex;align-items:center;gap:12px;margin:12px 0 20px}.ticket-conversation,.ticket-activity{border-top:1px solid var(--border,#252529);padding-top:14px;margin-top:16px}.ticket-comment{padding:12px 0;border-bottom:1px solid var(--border,#252529);white-space:pre-wrap;overflow-wrap:anywhere}.ticket-comment-meta{display:flex;gap:10px;align-items:center;color:var(--muted,#a1a1aa);font-size:12px;margin-bottom:6px}.ticket-event{padding:8px 0;color:var(--muted,#a1a1aa);font-size:12px}.internal-comment{display:flex;align-items:center;gap:8px;color:var(--muted,#a1a1aa);font-size:12px}.tickets tbody tr{cursor:pointer}.tickets tbody tr:focus-visible{outline:2px solid var(--accent,#7779df);outline-offset:-2px}@media(max-width:640px){.ticket-detail-fields{grid-template-columns:1fr}.ticket-detail-actions{align-items:flex-start;flex-direction:column}}</style>
</head>
<body>
<div class="app">
<aside class="sidebar">
  <div class="brand"><span class="brand-mark">O</span><span>odysseus</span></div>
  <div class="workspace-picker">
    <button class="workspace-switch" id="workspace-switch" type="button" aria-label="Switch workspace" aria-controls="workspace-menu" aria-expanded="false">
      <span class="workspace-meta"><span class="workspace-name" id="workspace">Your workspace</span><span class="workspace-type">Service operations</span></span><span class="chevron">⌄</span>
    </button>
    <div class="workspace-menu" id="workspace-menu" role="group" aria-label="Your workspaces" hidden></div>
  </div>
  <div class="nav-label">Workspace</div>
  <nav class="nav" aria-label="Main navigation">
    <a class="nav-link active" href="#overview" data-view-link="overview" aria-current="page"><span class="nav-glyph">◫</span>Overview</a>
    <a class="nav-link" href="#ticket-list" data-view-link="overview"><span class="nav-glyph">≡</span>Tickets<span class="nav-count" id="nav-total">—</span></a>
    <a class="nav-link" href="#customers" data-view-link="customers"><span class="nav-glyph">◎</span>Customers</a>
    <a class="nav-link" href="#reports" data-view-link="reports"><span class="nav-glyph">▥</span>Reports</a>
    <a class="nav-link" id="invitations-nav" href="#invitations" data-view-link="invitations"><span class="nav-glyph">✉</span>Invitations</a>
  </nav>
  <div class="sidebar-bottom"><strong>OFF THE GROUND RUNNING</strong>ODYSSEUS · SERVICE WORKSPACE</div>
</aside>
<main class="main">
  <header class="topbar">
    <div class="crumb">Workspace <span aria-hidden="true">/</span> <strong>Overview</strong></div>
    <div class="top-actions">
      <label class="search-global"><span aria-hidden="true">⌕</span><input id="global-search" type="search" placeholder="Search tickets…" aria-label="Search tickets"><kbd class="kbd">/</kbd></label>
      <span class="avatar" id="avatar" aria-label="Signed-in user">OT</span><button class="button button-quiet signout" id="signout" type="button">Sign out</button>
    </div>
  </header>
  <nav class="mobile-nav" aria-label="Mobile navigation">
    <select class="mobile-workspace" id="mobile-workspace" aria-label="Switch workspace"><option value="">Workspace</option></select>
    <a class="nav-link active" href="#overview" data-view-link="overview" aria-current="page"><span class="nav-glyph">◫</span>Overview</a>
    <a class="nav-link" href="#ticket-list" data-view-link="overview"><span class="nav-glyph">≡</span>Tickets</a>
    <a class="nav-link" href="#customers" data-view-link="customers">Customers</a>
    <a class="nav-link" href="#reports" data-view-link="reports">Reports</a>
    <a class="nav-link" id="invitations-nav-mobile" href="#invitations" data-view-link="invitations">Invitations</a>
  </nav>
  <section class="content" id="view-overview">
    <div class="page-heading">
      <div><div class="eyebrow">Service workspace</div><h1>Overview</h1><p class="page-description" id="welcome">A live view of your team's service workload.</p></div>
      <button class="button button-primary" id="create" type="button"><span aria-hidden="true">＋</span> New ticket</button>
    </div>
    <section class="metrics" aria-label="Ticket summary">
      <div class="metric"><span class="metric-label">Open</span><strong class="metric-value" id="open">—</strong><div class="metric-note">Awaiting action</div></div>
      <div class="metric"><span class="metric-label">In progress</span><strong class="metric-value" id="progress">—</strong><div class="metric-note">Being worked on</div></div>
      <div class="metric"><span class="metric-label">Waiting</span><strong class="metric-value" id="waiting">—</strong><div class="metric-note">Pending a response</div></div>
      <div class="metric"><span class="metric-label">Resolved</span><strong class="metric-value" id="resolved">—</strong><div class="metric-note">Completed work</div></div>
    </section>
    <div class="section-head"><h2>Tickets</h2><span class="section-meta" id="result-count">Recent activity</span></div>
    <section class="ticket-panel" id="ticket-list" aria-label="Ticket list">
      <div class="ticket-toolbar">
        <div class="filters" role="group" aria-label="Filter tickets">
          <button class="filter active" type="button" data-filter="all" aria-pressed="true">All<span class="filter-count" id="count-all">—</span></button>
          <button class="filter" type="button" data-filter="open" aria-pressed="false">Open<span class="filter-count" id="count-open"></span></button>
          <button class="filter" type="button" data-filter="in_progress" aria-pressed="false">In progress<span class="filter-count" id="count-progress"></span></button>
          <button class="filter" type="button" data-filter="waiting" aria-pressed="false">Waiting<span class="filter-count" id="count-waiting"></span></button>
          <button class="filter" type="button" data-filter="resolved" aria-pressed="false">Resolved<span class="filter-count" id="count-resolved"></span></button>
        </div>
        <input class="list-search" id="ticket-search" type="search" placeholder="Filter by title or ticket number…" aria-label="Filter tickets by title or ticket number">
      </div>
      <div class="table-scroll">
        <table class="tickets">
          <thead><tr><th scope="col">Ticket</th><th scope="col">Status</th><th scope="col">Priority</th><th scope="col">Last updated</th></tr></thead>
          <tbody id="tickets"><tr><td colspan="4" class="empty"><strong>Loading tickets</strong><p>Connecting to your workspace…</p></td></tr></tbody>
        </table>
      </div>
    </section>
    <p class="notice" id="notice" role="status" aria-live="polite"></p>
  </section>
  <section class="content" id="view-customers" hidden>
    <div class="page-heading"><div><div class="eyebrow">Service workspace</div><h1>Customers</h1><p class="page-description">Manage the people and organizations linked to service requests.</p></div><button class="button button-primary" id="customer-toggle" type="button">＋ New customer</button></div>
    <div class="ticket-panel">
      <div class="ticket-toolbar"><strong>Customer directory</strong><input class="list-search" id="customer-search" type="search" placeholder="Search customers…" aria-label="Search customers"></div>
      <div class="table-scroll"><table class="tickets"><thead><tr><th>Name</th><th>Email</th><th>Reference</th><th>Tickets</th></tr></thead><tbody id="customers"><tr><td colspan="4" class="empty">Loading customers…</td></tr></tbody></table></div>
    </div>
    <form id="customer-form" class="ticket-panel" style="margin-top:14px;padding:15px" hidden>
      <div class="section-head"><h2>Add customer</h2><span class="section-meta">Customer details</span></div>
      <div class="field"><label for="customer-name">Name</label><input id="customer-name" maxlength="160" required></div>
      <div class="field"><label for="customer-email">Email address</label><input id="customer-email" type="email" maxlength="254"></div>
      <div class="field"><label for="customer-reference">External reference</label><input id="customer-reference" maxlength="160"></div>
      <p class="form-error" id="customer-error" role="alert"></p>
      <div class="actions"><button class="button" id="customer-cancel" type="button">Cancel</button><button class="button button-primary" type="submit">Save customer</button></div>
    </form>
    <p class="notice" id="customers-notice" role="status" aria-live="polite"></p>
  </section>
  <section class="content" id="view-reports" hidden>
    <div class="page-heading"><div><div class="eyebrow">Service workspace</div><h1>Reports</h1><p class="page-description">Live workload totals across every ticket in this workspace.</p></div><button class="button" id="reports-refresh" type="button">Refresh data</button></div>
    <section class="metrics" aria-label="Workspace ticket totals">
      <div class="metric"><span class="metric-label">Total tickets</span><strong class="metric-value" id="report-total">—</strong><div class="metric-note">All recorded tickets</div></div>
      <div class="metric"><span class="metric-label">Open workload</span><strong class="metric-value" id="report-open">—</strong><div class="metric-note">Open, in progress and waiting</div></div>
      <div class="metric"><span class="metric-label">Resolved</span><strong class="metric-value" id="report-resolved">—</strong><div class="metric-note">Resolved and closed</div></div>
      <div class="metric"><span class="metric-label">Urgent</span><strong class="metric-value" id="report-urgent">—</strong><div class="metric-note">Urgent priority tickets</div></div>
    </section>
    <div class="grid" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px">
      <section class="ticket-panel"><div class="ticket-toolbar"><strong>By status</strong></div><table class="tickets"><thead><tr><th>Status</th><th>Tickets</th></tr></thead><tbody id="report-status"></tbody></table></section>
      <section class="ticket-panel"><div class="ticket-toolbar"><strong>By priority</strong></div><table class="tickets"><thead><tr><th>Priority</th><th>Tickets</th></tr></thead><tbody id="report-priority"></tbody></table></section>
    </div>
    <p class="notice" id="reports-notice" role="status" aria-live="polite"></p>
  </section>
  <section class="content" id="view-invitations" hidden>
    <div class="page-heading"><div><div class="eyebrow">Workspace administration</div><h1>Invitations</h1><p class="page-description">Invite people into this workspace and manage outstanding invitations.</p></div></div>
    <form id="invitation-create-form" class="ticket-panel" style="padding:15px;margin-bottom:14px">
      <div class="section-head"><h2>Invite a person</h2><span class="section-meta">Invitation expires after 7 days</span></div>
      <div class="field"><label for="invite-email">Email address</label><input id="invite-email" type="email" maxlength="254" required autocomplete="email"></div>
      <div class="field"><label for="invite-role">Workspace role</label><select id="invite-role"><option value="agent">Agent</option><option value="viewer">Viewer</option><option value="admin">Administrator</option></select></div>
      <p class="form-error" id="invite-error" role="alert"></p>
      <div class="actions"><button class="button button-primary" type="submit">Send invitation</button></div>
    </form>
    <section class="ticket-panel">
      <div class="ticket-toolbar"><strong>Workspace invitations</strong><button class="button" id="invitations-refresh" type="button">Refresh</button></div>
      <div class="table-scroll"><table class="tickets"><thead><tr><th>Email</th><th>Role</th><th>Created</th><th>Expires</th><th>Status</th><th></th></tr></thead><tbody id="invitation-rows"><tr><td colspan="6" class="empty">Loading invitations…</td></tr></tbody></table></div>
    </section>
    <p class="notice" id="invitations-notice" role="status" aria-live="polite"></p>
  </section>
</main>
</div>
<div class="backdrop" id="backdrop">
  <section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-intro">
    <h2 id="modal-title">Create ticket</h2><p class="modal-intro" id="modal-intro">Add a request to your service workspace.</p>
    <form id="form">
      <div class="field"><label for="title">Title</label><input id="title" maxlength="160" required autocomplete="off" placeholder="What needs attention?"></div>
      <div class="field"><label for="description">Description <span style="color:#777780;font-weight:400">(optional)</span></label><textarea id="description" maxlength="10000" placeholder="Add useful context for the team…"></textarea></div>
      <div class="field"><label for="priority">Priority</label><select id="priority"><option value="normal">Normal</option><option value="low">Low</option><option value="high">High</option><option value="urgent">Urgent</option></select></div>
      <p class="form-error" id="form-error" role="alert"></p>
      <div class="actions"><button type="button" class="button" id="cancel">Cancel</button><button class="button button-primary" type="submit">Create ticket</button></div>
    </form>
  </section>
</div>
<div class="backdrop" id="ticket-backdrop">
  <section class="modal ticket-detail-modal" role="dialog" aria-modal="true" aria-labelledby="ticket-detail-heading">
    <div class="ticket-detail-heading"><div><div class="eyebrow" id="ticket-detail-number">Ticket</div><h2 id="ticket-detail-heading">Ticket details</h2></div><button class="button button-quiet" id="ticket-detail-close" type="button">Close</button></div>
    <p class="modal-intro" id="ticket-detail-description"></p>
    <p class="notice" id="ticket-detail-loading" role="status">Loading ticket…</p>
    <div id="ticket-detail-content" hidden>
      <div class="ticket-detail-fields">
        <div class="field"><label for="ticket-detail-status">Status</label><select id="ticket-detail-status"><option value="open">Open</option><option value="in_progress">In progress</option><option value="waiting">Waiting</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></div>
        <div class="field"><label for="ticket-detail-priority">Priority</label><select id="ticket-detail-priority"><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></div>
        <div class="field"><label for="ticket-detail-assignee">Assignee</label><select id="ticket-detail-assignee"><option value="">Unassigned</option></select></div>
      </div>
      <div class="ticket-detail-actions"><button class="button button-primary" id="ticket-detail-save" type="button">Save changes</button><span class="notice" id="ticket-detail-notice" role="status"></span></div>
      <section class="ticket-conversation"><div class="section-head"><h3>Conversation</h3><span class="section-meta" id="ticket-comment-count"></span></div><div id="ticket-comments"></div>
        <form id="ticket-comment-form"><div class="field"><label for="ticket-comment-body">Add a comment</label><textarea id="ticket-comment-body" maxlength="10000" required placeholder="Write an update…"></textarea></div><label class="internal-comment"><input id="ticket-comment-internal" type="checkbox"> Internal note (visible to workspace agents only)</label><p class="form-error" id="ticket-comment-error" role="alert"></p><div class="actions"><button class="button button-primary" type="submit">Add comment</button></div></form>
      </section>
      <section class="ticket-activity"><div class="section-head"><h3>Activity</h3></div><div id="ticket-events"></div></section>
    </div>
  </section>
</div>
<script>
const el=(id)=>document.getElementById(id);
const backdrop=el("backdrop");
let allTickets=[];
let currentFilter="all";
let currentQuery="";
let opener=null;
function message(value){el("notice").textContent=value}
async function api(path,options={}){const response=await fetch(path,{...options,headers:{"content-type":"application/json",...(options.headers||{})},credentials:"same-origin"});const data=await response.json().catch(()=>({detail:"Unexpected response"}));if(!response.ok)throw new Error(data.detail||"Request failed");return data}
let currentTicket=null;
async function openTicket(ticketId){currentTicket=null;el("ticket-backdrop").style.display="flex";el("ticket-detail-loading").hidden=false;el("ticket-detail-content").hidden=true;el("ticket-detail-loading").textContent="Loading ticket…";el("ticket-detail-notice").textContent="";try{const canEdit=currentSession&&currentSession.role!=="viewer";const pair=canEdit?await Promise.all([api("/api/v1/tickets/"+encodeURIComponent(ticketId)),api("/api/v1/assignees")]):[await api("/api/v1/tickets/"+encodeURIComponent(ticketId)),{data:[]}];currentTicket=pair[0].data;const ticket=currentTicket;el("ticket-detail-number").textContent="#"+ticket.ticket_number;el("ticket-detail-heading").textContent=ticket.title;el("ticket-detail-description").textContent=ticket.description||"No description provided.";el("ticket-detail-status").value=ticket.status;el("ticket-detail-priority").value=ticket.priority;const assignee=el("ticket-detail-assignee");assignee.replaceChildren();const unassigned=document.createElement("option");unassigned.value="";unassigned.textContent="Unassigned";assignee.append(unassigned);for(const user of pair[1].data){const option=document.createElement("option");option.value=user.id;option.textContent=user.display_name||user.email;assignee.append(option)}assignee.value=ticket.assigned_to||"";el("ticket-detail-status").disabled=!canEdit;el("ticket-detail-priority").disabled=!canEdit;assignee.disabled=!canEdit;el("ticket-detail-save").hidden=!canEdit;el("ticket-comment-form").hidden=!canEdit;renderTicketComments(ticket.comments||[]);renderTicketEvents(ticket.events||[]);el("ticket-detail-loading").hidden=true;el("ticket-detail-content").hidden=false}catch(error){el("ticket-detail-loading").textContent=error.message}}
function renderTicketComments(comments){const list=el("ticket-comments");list.replaceChildren();el("ticket-comment-count").textContent=comments.length+" comments";if(!comments.length){const empty=document.createElement("p");empty.className="empty";empty.textContent="No comments yet.";list.append(empty);return}for(const comment of comments){const item=document.createElement("article");item.className="ticket-comment";const meta=document.createElement("div");meta.className="ticket-comment-meta";const author=document.createElement("strong");author.textContent=comment.author_name||"Workspace member";meta.append(author);const date=document.createElement("span");date.textContent=formatDate(comment.created_at);meta.append(date);if(comment.is_internal){const label=document.createElement("span");label.textContent="Internal note";meta.append(label)}const body=document.createElement("div");body.textContent=comment.body;item.append(meta,body);list.append(item)}}
function renderTicketEvents(events){const list=el("ticket-events");list.replaceChildren();for(const event of events.slice(-30).reverse()){const item=document.createElement("div");item.className="ticket-event";let detail={};try{detail=JSON.parse(event.event_data||"{}")}catch{}item.textContent=event.event_type.replaceAll("."," ").replaceAll("_"," ")+(Object.keys(detail).length?" · "+Object.keys(detail).join(", "):"")+" · "+formatDate(event.created_at);list.append(item)}}
function closeTicketDetail(){el("ticket-backdrop").style.display="none";currentTicket=null;el("ticket-comment-form").reset();el("ticket-comment-error").textContent=""}
el("ticket-detail-close").addEventListener("click",closeTicketDetail);
el("ticket-detail-save").addEventListener("click",async()=>{if(!currentTicket)return;const changes={};if(el("ticket-detail-status").value!==currentTicket.status)changes.status=el("ticket-detail-status").value;if(el("ticket-detail-priority").value!==currentTicket.priority)changes.priority=el("ticket-detail-priority").value;if((el("ticket-detail-assignee").value||null)!==(currentTicket.assigned_to||null))changes.assigned_to=el("ticket-detail-assignee").value||null;if(!Object.keys(changes).length){el("ticket-detail-notice").textContent="No changes to save.";return}const button=el("ticket-detail-save");button.disabled=true;try{await api("/api/v1/tickets/"+encodeURIComponent(currentTicket.id),{method:"PATCH",body:JSON.stringify(changes)});el("ticket-detail-notice").textContent="Ticket updated.";await openTicket(currentTicket.id);await load()}catch(error){el("ticket-detail-notice").textContent=error.message}finally{button.disabled=false}});
el("ticket-comment-form").addEventListener("submit",async event=>{event.preventDefault();if(!currentTicket)return;const button=el("ticket-comment-form").querySelector('button[type="submit"]');button.disabled=true;el("ticket-comment-error").textContent="";try{await api("/api/v1/tickets/"+encodeURIComponent(currentTicket.id)+"/comments",{method:"POST",body:JSON.stringify({body:el("ticket-comment-body").value,is_internal:el("ticket-comment-internal").checked})});await openTicket(currentTicket.id);await load()}catch(error){el("ticket-comment-error").textContent=error.message}finally{button.disabled=false}});
function openModal(){opener=document.activeElement;backdrop.style.display="flex";el("title").focus()}
function closeModal(){backdrop.style.display="none";el("form").reset();el("form-error").textContent="";if(opener&&typeof opener.focus==="function")opener.focus()}
el("create").addEventListener("click",openModal);
el("cancel").addEventListener("click",closeModal);
el("signout").addEventListener("click",async()=>{try{await api("/api/v1/auth/logout",{method:"POST"});location.assign("/")}catch(error){message(error.message)}});
el("mobile-workspace").addEventListener("change",async(event)=>{
  const organizationId=event.target.value;
  if(!organizationId)return;
  try{await api("/api/v1/workspaces/active",{method:"POST",body:JSON.stringify({organization_id:organizationId})});location.reload()}
  catch(error){message(error.message)}
});
el("workspace-switch").addEventListener("click",async()=>{
  const menu=el("workspace-menu");
  if(!menu.hidden){menu.hidden=true;el("workspace-switch").setAttribute("aria-expanded","false");return}
  try{
    const result=await api("/api/v1/workspaces");
    menu.replaceChildren();
    result.data.forEach(workspace=>{
      const option=document.createElement("button");
      option.type="button";option.className="workspace-option";
      option.setAttribute("aria-current",String(workspace.id===result.active_organization_id));
      option.disabled=workspace.id!==result.active_organization_id&&!result.can_switch_workspaces;
      option.append(document.createTextNode(workspace.name));
      const detail=document.createElement("small");detail.textContent=workspace.role;option.append(detail);
      option.addEventListener("click",async()=>{
        if(workspace.id===result.active_organization_id){menu.hidden=true;el("workspace-switch").setAttribute("aria-expanded","false");return}
        try{await api("/api/v1/workspaces/active",{method:"POST",body:JSON.stringify({organization_id:workspace.id})});location.reload()}
        catch(error){message(error.message);menu.hidden=true}
      });
      menu.append(option);
    });
    menu.hidden=false;el("workspace-switch").setAttribute("aria-expanded","true");
  }catch(error){message(error.message)}
});
document.addEventListener("click",event=>{if(!event.target.closest(".workspace-picker")){el("workspace-menu").hidden=true;el("workspace-switch").setAttribute("aria-expanded","false")}});

backdrop.addEventListener("click",(event)=>{if(event.target===backdrop)closeModal()});
document.addEventListener("keydown",(event)=>{if(event.key==="Escape"&&backdrop.style.display==="flex")closeModal();if(event.key==="/"&&!["INPUT","TEXTAREA","SELECT"].includes(document.activeElement.tagName)&&backdrop.style.display!=="flex"){event.preventDefault();el("global-search").focus()}});
function formatDate(value){const date=new Date(value);if(Number.isNaN(date.getTime()))return "—";return new Intl.DateTimeFormat(undefined,{day:"numeric",month:"short"}).format(date)}
function updateMetrics(rows){const counts={open:0,in_progress:0,waiting:0,resolved:0,closed:0};rows.forEach(ticket=>{if(Object.hasOwn(counts,ticket.status))counts[ticket.status]++});el("open").textContent=counts.open;el("progress").textContent=counts.in_progress;el("waiting").textContent=counts.waiting;el("resolved").textContent=counts.resolved+counts.closed;el("nav-total").textContent=rows.length;el("count-all").textContent=rows.length;el("count-open").textContent=counts.open;el("count-progress").textContent=counts.in_progress;el("count-waiting").textContent=counts.waiting;el("count-resolved").textContent=counts.resolved+counts.closed}
function renderRows(){const body=el("tickets");body.replaceChildren();const query=currentQuery.trim().toLowerCase();const rows=allTickets.filter(ticket=>{const statusMatch=currentFilter==="all"||(currentFilter==="resolved"?(ticket.status==="resolved"||ticket.status==="closed"):ticket.status===currentFilter);const queryMatch=!query||(ticket.title+" "+ticket.ticket_number).toLowerCase().includes(query);return statusMatch&&queryMatch});el("result-count").textContent=rows.length+" of "+allTickets.length+" tickets";if(!rows.length){const row=document.createElement("tr");const cell=document.createElement("td");cell.colSpan=4;cell.className="empty";const strong=document.createElement("strong");strong.textContent=allTickets.length?"No matching tickets":"No tickets yet";const detail=document.createElement("p");detail.textContent=allTickets.length?"Try another filter or search term.":"Create your first ticket to start tracking service work.";cell.append(strong,detail);row.append(cell);body.append(row);return}
rows.forEach(ticket=>{const row=document.createElement("tr");const title=document.createElement("td");const strong=document.createElement("span");strong.className="ticket-title";strong.textContent=ticket.title;const number=document.createElement("span");number.className="ticket-number";number.textContent="#"+ticket.ticket_number;title.append(strong,number);const statusCell=document.createElement("td");const status=document.createElement("span");status.className="status status-"+ticket.status;const dot=document.createElement("span");dot.className="status-dot";dot.setAttribute("aria-hidden","true");status.append(dot,document.createTextNode(ticket.status.replaceAll("_"," ")));statusCell.append(status);const priority=document.createElement("td");priority.className="priority priority-"+ticket.priority;priority.textContent=ticket.priority;const updated=document.createElement("td");updated.className="date-cell";updated.textContent=formatDate(ticket.updated_at);row.append(title,statusCell,priority,updated);row.tabIndex=0;row.setAttribute("aria-label","Open ticket #"+ticket.ticket_number);row.addEventListener("click",()=>openTicket(ticket.id));row.addEventListener("keydown",event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();openTicket(ticket.id)}});body.append(row)})}
function setFilter(value){currentFilter=value;document.querySelectorAll("[data-filter]").forEach(button=>{const active=button.dataset.filter===value;button.classList.toggle("active",active);button.setAttribute("aria-pressed",String(active))});renderRows()}
document.querySelectorAll("[data-filter]").forEach(button=>button.addEventListener("click",()=>setFilter(button.dataset.filter)));
el("ticket-search").addEventListener("input",event=>{currentQuery=event.target.value;el("global-search").value=currentQuery;renderRows()});
el("global-search").addEventListener("input",event=>{currentQuery=event.target.value;el("ticket-search").value=currentQuery;renderRows()});
let currentSession=null;
async function load(){try{const pair=await Promise.all([api("/api/v1/session"),api("/api/v1/tickets?limit=50"),api("/api/v1/workspaces")]);const session=pair[0];currentSession=session;const canManageInvitations=["owner","admin"].includes(session.role);el("invitations-nav").hidden=!canManageInvitations;el("invitations-nav-mobile").hidden=!canManageInvitations;el("workspace").textContent=session.organization.name;const workspaceSelect=el("mobile-workspace");workspaceSelect.replaceChildren();pair[2].data.forEach(workspace=>{const option=document.createElement("option");option.value=workspace.id;option.textContent=workspace.name;workspaceSelect.append(option)});workspaceSelect.value=session.organization.id;workspaceSelect.disabled=!session.can_switch_workspaces;el("signout").hidden=!session.can_switch_workspaces;const display=session.user.display_name||session.user.email;el("avatar").textContent=display.slice(0,2).toUpperCase();el("avatar").title=display;el("welcome").textContent="Signed in as "+display+" · Your team's service workload at a glance.";allTickets=pair[1].data;updateMetrics(allTickets);renderRows()}catch(error){message(error.message);const body=el("tickets");body.replaceChildren();const row=document.createElement("tr");const cell=document.createElement("td");cell.colSpan=4;cell.className="empty";const strong=document.createElement("strong");strong.textContent="Unable to load tickets";const detail=document.createElement("p");detail.textContent="Refresh the page to retry. "+error.message;cell.append(strong,detail);row.append(cell);body.append(row)}}
el("form").addEventListener("submit",async event=>{event.preventDefault();const button=el("form").querySelector('button[type="submit"]');button.disabled=true;button.textContent="Creating…";el("form-error").textContent="";try{await api("/api/v1/tickets",{method:"POST",body:JSON.stringify({title:el("title").value,description:el("description").value,priority:el("priority").value})});closeModal();message("Ticket created.");await load()}catch(error){el("form-error").textContent=error.message}finally{button.disabled=false;button.textContent="Create ticket"}});
async function loadCustomers(){const body=el("customers");body.replaceChildren();try{const result=await api("/api/v1/customers");window.customerRows=result.data;renderCustomers()}catch(error){el("customers-notice").textContent=error.message}}
function renderCustomers(){const body=el("customers");body.replaceChildren();const q=el("customer-search").value.trim().toLowerCase();const rows=(window.customerRows||[]).filter(c=>(c.name+" "+(c.email||"")+" "+(c.external_reference||"")).toLowerCase().includes(q));if(!rows.length){const row=document.createElement("tr");const cell=document.createElement("td");cell.colSpan=4;cell.className="empty";cell.textContent=q?"No matching customers.":"No customers yet. Add a customer to link them to tickets.";row.append(cell);body.append(row);return}for(const customer of rows){const row=document.createElement("tr");for(const value of [customer.name,customer.email||"—",customer.external_reference||"—",String(customer.ticket_count)]){const cell=document.createElement("td");cell.textContent=value;row.append(cell)}body.append(row)}}
async function loadReports(){el("reports-notice").textContent="";try{const result=await api("/api/v1/reports/summary");const d=result.data;el("report-total").textContent=d.total;el("report-open").textContent=d.open;el("report-resolved").textContent=d.resolved;el("report-urgent").textContent=d.urgent;for(const [target,rows,key] of [["report-status",d.by_status,"status"],["report-priority",d.by_priority,"priority"]]){const body=el(target);body.replaceChildren();for(const item of rows){const row=document.createElement("tr");const label=document.createElement("td");label.textContent=item[key].replaceAll("_"," ");const count=document.createElement("td");count.textContent=item.count;row.append(label,count);body.append(row)}}}catch(error){el("reports-notice").textContent=error.message}}
async function loadInvitations(){const body=el("invitation-rows");body.replaceChildren();el("invitations-notice").textContent="";try{const result=await api("/api/v1/auth/invitations",{method:"GET"});window.invitationRows=result.data||[];renderInvitations()}catch(error){el("invitations-notice").textContent=error.message;const row=document.createElement("tr");const cell=document.createElement("td");cell.colSpan=6;cell.className="empty";cell.textContent=error.message;row.append(cell);body.append(row)}}
function renderInvitations(){const body=el("invitation-rows");body.replaceChildren();const rows=window.invitationRows||[];if(!rows.length){const row=document.createElement("tr");const cell=document.createElement("td");cell.colSpan=6;cell.className="empty";cell.textContent="No invitations have been sent.";row.append(cell);body.append(row);return}for(const invitation of rows){const row=document.createElement("tr");for(const value of [invitation.email,invitation.role,formatDate(invitation.created_at),formatDate(invitation.expires_at)]){const cell=document.createElement("td");cell.textContent=value;row.append(cell)}const status=document.createElement("td");const expired=Date.parse(invitation.expires_at)<=Date.now();status.textContent=invitation.accepted_at?"Accepted":invitation.revoked_at?"Revoked":expired?"Expired":"Pending";row.append(status);const action=document.createElement("td");if(!invitation.accepted_at&&!invitation.revoked_at&&!expired){const button=document.createElement("button");button.type="button";button.className="button button-quiet";button.textContent="Revoke";button.addEventListener("click",async()=>{button.disabled=true;try{await api("/api/v1/auth/invitations/revoke",{method:"POST",body:JSON.stringify({invitation_id:invitation.id})});await loadInvitations()}catch(error){el("invitations-notice").textContent=error.message;button.disabled=false}});action.append(button)}row.append(action);body.append(row)}}
function showView(view){const selected=["customers","reports","invitations"].includes(view)?view:"overview";for(const name of ["overview","customers","reports","invitations"])el("view-"+name).hidden=name!==selected;document.querySelectorAll("[data-view-link]").forEach(link=>{const active=link.dataset.viewLink===selected;link.classList.toggle("active",active);if(active)link.setAttribute("aria-current","page");else link.removeAttribute("aria-current")});el("global-search").hidden=selected!=="overview";el("create").hidden=selected!=="overview";const label=selected==="overview"?"Overview":selected[0].toUpperCase()+selected.slice(1);document.querySelector(".crumb strong").textContent=label;if(selected==="customers")loadCustomers();if(selected==="reports")loadReports();if(selected==="invitations")loadInvitations()}
window.addEventListener("hashchange",()=>showView(location.hash.slice(1)==="ticket-list"?"overview":location.hash.slice(1)));
document.querySelectorAll("[data-view-link]").forEach(link=>link.addEventListener("click",()=>showView(link.dataset.viewLink)));
el("customer-toggle").addEventListener("click",()=>{el("customer-form").hidden=!el("customer-form").hidden;if(!el("customer-form").hidden)el("customer-name").focus()});
el("customer-cancel").addEventListener("click",()=>{el("customer-form").reset();el("customer-form").hidden=true;el("customer-error").textContent=""});
el("customer-search").addEventListener("input",renderCustomers);
el("customer-form").addEventListener("submit",async event=>{event.preventDefault();const button=el("customer-form").querySelector('button[type="submit"]');button.disabled=true;el("customer-error").textContent="";try{await api("/api/v1/customers",{method:"POST",body:JSON.stringify({name:el("customer-name").value,email:el("customer-email").value,external_reference:el("customer-reference").value})});el("customer-form").reset();el("customer-form").hidden=true;await loadCustomers();el("customers-notice").textContent="Customer created."}catch(error){el("customer-error").textContent=error.message}finally{button.disabled=false}});
el("reports-refresh").addEventListener("click",loadReports);
el("invitations-refresh").addEventListener("click",loadInvitations);
el("invitation-create-form").addEventListener("submit",async event=>{event.preventDefault();const button=el("invitation-create-form").querySelector('button[type="submit"]');button.disabled=true;el("invite-error").textContent="";try{await api("/api/v1/auth/invitations",{method:"POST",body:JSON.stringify({email:el("invite-email").value,role:el("invite-role").value})});el("invitation-create-form").reset();el("invitations-notice").textContent="Invitation sent.";await loadInvitations()}catch(error){el("invite-error").textContent=error.message}finally{button.disabled=false}});

showView(location.hash.slice(1));load();
</script>
</body>
</html>`;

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

export function validateCustomerPayload(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return { error: "A JSON object is required." };
  const name = typeof value.name === "string" ? value.name.trim() : "";
  const email = value.email === undefined || value.email === "" ? null : typeof value.email === "string" ? value.email.trim().toLowerCase() : "";
  const externalReference = value.external_reference === undefined || value.external_reference === "" ? null : typeof value.external_reference === "string" ? value.external_reference.trim() : "";
  if (!name || name.length > 160) return { error: "Name is required and must be 160 characters or fewer." };
  if (email !== null && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) return { error: "Enter a valid email address of 254 characters or fewer." };
  if (externalReference !== null && externalReference.length > 160) return { error: "External reference must be 160 characters or fewer." };
  return { value: { name, email, external_reference: externalReference } };
}

export function isSameOrigin(request) {
  const origin = request.headers.get("Origin");
  return origin === new URL(request.url).origin;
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
  const sessionMember = await resolveSessionMember(request, env);
  if (sessionMember) return { member: sessionMember };
  const token = request.headers.get(ACCESS_HEADER);
  if (!token) return { response: problem(401, "Unauthenticated", "Sign in through your organization's Cloudflare Access policy.") };
  let identity;
  try { identity = await verifyAccessJwt(token, env); }
  catch { return { response: problem(401, "Unauthenticated", "Your Access session is invalid or expired. Sign in again.") }; }
  const member = await env.DB.prepare(
    "SELECT u.id AS user_id, u.email, u.display_name, o.id AS organization_id, o.name AS organization_name, m.role FROM users u JOIN memberships m ON m.user_id = u.id AND m.status = 'active' JOIN organizations o ON o.id = m.organization_id WHERE lower(u.email) = lower(?) ORDER BY m.created_at ASC LIMIT 1"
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
  if (url.pathname === "/api/v1/integrations/catalog" && request.method === "GET") {
    return json({ data: listIntegrationCatalog() });
  }
  if (url.pathname === "/api/v1/session" && request.method === "GET") {
    return json({ user: { id: member.user_id, email: member.email, display_name: member.display_name }, organization: { id: member.organization_id, name: member.organization_name }, role: member.role, can_switch_workspaces: Boolean(member.session_id) });
  }
  if (url.pathname === "/api/v1/workspaces" && request.method === "GET") {
    const result = await env.DB.prepare(
      "SELECT o.id, o.name, o.slug, m.role FROM memberships m JOIN organizations o ON o.id = m.organization_id WHERE m.user_id = ? AND m.status = 'active' ORDER BY lower(o.name) ASC"
    ).bind(member.user_id).all();
    return json({ data: result.results || [], active_organization_id: member.organization_id, can_switch_workspaces: Boolean(member.session_id) });
  }
  if (url.pathname === "/api/v1/workspaces/active" && request.method === "POST") {
    if (!isSameOrigin(request)) return problem(403, "Cross-origin request blocked", "Requests must originate from this Odysseus workspace.");
    if (!member.session_id) return problem(400, "Session required", "Workspace switching requires an Odysseus session. Sign in again.");
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return problem(415, "Unsupported media type", "Send workspace selection as application/json.");
    const length = Number(request.headers.get("content-length") || 0);
    if (length > MAX_BODY_BYTES) return problem(413, "Payload too large", "Workspace selection is too large.");
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return problem(413, "Payload too large", "Workspace selection is too large.");
    let payload;
    try { payload = JSON.parse(raw); } catch { return problem(400, "Invalid JSON", "The request body must contain valid JSON."); }
    const organizationId = typeof payload?.organization_id === "string" ? payload.organization_id : "";
    if (!organizationId || organizationId.length > 64) return problem(400, "Invalid workspace", "Choose a valid workspace.");
    const membership = await env.DB.prepare(
      "SELECT o.id, o.name FROM memberships m JOIN organizations o ON o.id = m.organization_id WHERE m.user_id = ? AND m.organization_id = ? AND m.status = 'active' LIMIT 1"
    ).bind(member.user_id, organizationId).first();
    if (!membership) return problem(404, "Workspace not found", "You do not have access to that workspace.");
    const now = new Date().toISOString();
    const results = await env.DB.batch([
      env.DB.prepare("UPDATE auth_sessions SET active_organization_id = ?, last_seen_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL AND expires_at > ?")
        .bind(organizationId, now, member.session_id, member.user_id, now),
      env.DB.prepare("INSERT INTO workspace_switch_events (id, session_id, user_id, from_organization_id, to_organization_id, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM auth_sessions WHERE id = ? AND user_id = ? AND active_organization_id = ? AND revoked_at IS NULL)")
        .bind(crypto.randomUUID(), member.session_id, member.user_id, member.organization_id, organizationId, now, member.session_id, member.user_id, organizationId)
    ]);
    if (!results?.[0]?.meta?.changes) return problem(401, "Session expired", "Sign in again before changing workspaces.");
    return json({ active_organization_id: membership.id, organization: membership });
  }
  if (url.pathname === "/api/v1/customers" && request.method === "GET") {
    const result = await env.DB.prepare(
      "SELECT c.id, c.name, c.email, c.external_reference, c.created_at, COUNT(t.id) AS ticket_count " +
      "FROM customers c LEFT JOIN tickets t ON t.customer_id = c.id AND t.organization_id = c.organization_id " +
      "WHERE c.organization_id = ? GROUP BY c.id ORDER BY lower(c.name) ASC LIMIT 500"
    ).bind(member.organization_id).all();
    return json({ data: result.results || [] });
  }
  if (url.pathname === "/api/v1/customers" && request.method === "POST") {
    if (!isSameOrigin(request)) return problem(403, "Cross-origin request blocked", "Requests must originate from this Odysseus workspace.");
    if (member.role === "viewer") return problem(403, "Insufficient permissions", "Workspace viewers cannot create customers.");
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return problem(415, "Unsupported media type", "Send customer data as application/json.");
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return problem(413, "Payload too large", "Customer payloads are limited to 16 KB.");
    let payload; try { payload = JSON.parse(raw); } catch { return problem(400, "Invalid JSON", "The request body must contain valid JSON."); }
    const validated = validateCustomerPayload(payload);
    if (validated.error) return problem(400, "Invalid customer", validated.error);
    const id = crypto.randomUUID();
    try {
      await env.DB.prepare("INSERT INTO customers (id, organization_id, name, email, external_reference) VALUES (?, ?, ?, ?, ?)")
        .bind(id, member.organization_id, validated.value.name, validated.value.email, validated.value.external_reference).run();
    } catch (error) {
      if (String(error?.message || "").includes("UNIQUE")) return problem(409, "Customer already exists", "A customer with this identity already exists in the workspace.");
      throw error;
    }
    return json({ id, ...validated.value }, 201);
  }
  if (url.pathname === "/api/v1/reports/summary" && request.method === "GET") {
    const [totals, statuses, priorities] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN status IN ('open','in_progress','waiting') THEN 1 ELSE 0 END) AS open, SUM(CASE WHEN status IN ('resolved','closed') THEN 1 ELSE 0 END) AS resolved, SUM(CASE WHEN priority = 'urgent' THEN 1 ELSE 0 END) AS urgent FROM tickets WHERE organization_id = ?").bind(member.organization_id).first(),
      env.DB.prepare("SELECT status, COUNT(*) AS count FROM tickets WHERE organization_id = ? GROUP BY status ORDER BY status").bind(member.organization_id).all(),
      env.DB.prepare("SELECT priority, COUNT(*) AS count FROM tickets WHERE organization_id = ? GROUP BY priority ORDER BY CASE priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END").bind(member.organization_id).all()
    ]);
    return json({ data: { total: totals?.total || 0, open: totals?.open || 0, resolved: totals?.resolved || 0, urgent: totals?.urgent || 0, by_status: statuses.results || [], by_priority: priorities.results || [] } });
  }

  if (url.pathname === "/api/v1/assignees" && request.method === "GET") {
    if (member.role === "viewer") return problem(403, "Insufficient permissions", "Workspace viewers cannot access assignment details.");
    const result = await env.DB.prepare(
      "SELECT u.id, u.display_name, u.email, m.role FROM memberships m " +
      "JOIN users u ON u.id = m.user_id WHERE m.organization_id = ? AND m.status = 'active' " +
      "ORDER BY lower(u.display_name) ASC LIMIT 200"
    ).bind(member.organization_id).all();
    return json({ data: result.results || [] });
  }

  const ticketDetailMatch = url.pathname.match(/^\/api\/v1\/tickets\/([A-Za-z0-9-]{1,64})$/);
  const ticketCommentMatch = url.pathname.match(/^\/api\/v1\/tickets\/([A-Za-z0-9-]{1,64})\/comments$/);

  if (ticketDetailMatch && request.method === "GET") {
    const ticketId = ticketDetailMatch[1];
    const ticket = await env.DB.prepare(
      "SELECT t.id, t.ticket_number, t.title, t.description, t.status, t.priority, t.customer_id, " +
      "CASE WHEN assignee.id IS NOT NULL THEN t.assigned_to ELSE NULL END AS assigned_to, " +
      "CASE WHEN creator.id IS NOT NULL THEN t.created_by ELSE NULL END AS created_by, t.created_at, t.updated_at, c.name AS customer_name, " +
      "assignee.display_name AS assignee_name, creator.display_name AS creator_name " +
      "FROM tickets t LEFT JOIN customers c ON c.id = t.customer_id AND c.organization_id = t.organization_id " +
      "LEFT JOIN users assignee ON assignee.id = t.assigned_to AND EXISTS (SELECT 1 FROM memberships am WHERE am.user_id = assignee.id AND am.organization_id = t.organization_id) " +
      "LEFT JOIN users creator ON creator.id = t.created_by AND EXISTS (SELECT 1 FROM memberships cm WHERE cm.user_id = creator.id AND cm.organization_id = t.organization_id) " +
      "WHERE t.id = ? AND t.organization_id = ? LIMIT 1"
    ).bind(ticketId, member.organization_id).first();
    if (!ticket) return problem(404, "Ticket not found", "This ticket does not exist in the active workspace.");
    const canSeeInternal = member.role !== "viewer";
    const [events, comments] = await Promise.all([
      env.DB.prepare(
        "SELECT id, actor_user_id, event_type, event_data, created_at FROM ticket_events " +
        "WHERE ticket_id = ? AND organization_id = ? ORDER BY created_at ASC LIMIT 200"
      ).bind(ticketId, member.organization_id).all(),
      env.DB.prepare(
        "SELECT c.id, c.body, c.is_internal, c.created_at, u.display_name AS author_name " +
        "FROM ticket_comments c JOIN users u ON u.id = c.author_user_id " +
        "JOIN memberships author_membership ON author_membership.user_id = u.id AND author_membership.organization_id = c.organization_id " +
        "WHERE c.ticket_id = ? AND c.organization_id = ? AND (? = TRUE OR c.is_internal = FALSE) " +
        "ORDER BY c.created_at ASC LIMIT 200"
      ).bind(ticketId, member.organization_id, canSeeInternal).all()
    ]);
    return json({ data: { ...ticket, events: events.results || [], comments: comments.results || [] } });
  }

  if (ticketDetailMatch && request.method === "PATCH") {
    if (!isSameOrigin(request)) return problem(403, "Cross-origin request blocked", "Requests must originate from this Odysseus workspace.");
    if (member.role === "viewer") return problem(403, "Insufficient permissions", "Workspace viewers cannot update tickets.");
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return problem(415, "Unsupported media type", "Send ticket changes as application/json.");
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return problem(413, "Payload too large", "Ticket changes are limited to 16 KB.");
    let payload;
    try { payload = JSON.parse(raw); } catch { return problem(400, "Invalid JSON", "The request body must contain valid JSON."); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return problem(400, "Invalid update", "A JSON object is required.");
    const allowed = new Set(["status", "priority", "assigned_to", "customer_id"]);
    if (Object.keys(payload).some((key) => !allowed.has(key))) return problem(400, "Invalid update", "Only status, priority, assignee and customer can be changed.");
    const changes = {};
    if (Object.prototype.hasOwnProperty.call(payload, "status")) {
      if (!VALID_STATUSES.has(payload.status)) return problem(400, "Invalid status", "The requested ticket status is not supported.");
      changes.status = payload.status;
    }
    if (Object.prototype.hasOwnProperty.call(payload, "priority")) {
      if (!VALID_PRIORITIES.has(payload.priority)) return problem(400, "Invalid priority", "The requested ticket priority is not supported.");
      changes.priority = payload.priority;
    }
    if (Object.prototype.hasOwnProperty.call(payload, "assigned_to")) {
      if (payload.assigned_to !== null && (typeof payload.assigned_to !== "string" || payload.assigned_to.length > 64)) {
        return problem(400, "Invalid assignee", "Choose a valid workspace member.");
      }
      if (payload.assigned_to) {
        const assignee = await env.DB.prepare(
          "SELECT id FROM memberships WHERE organization_id = ? AND user_id = ? AND status = 'active' LIMIT 1"
        ).bind(member.organization_id, payload.assigned_to).first();
        if (!assignee) return problem(400, "Invalid assignee", "The assignee must be an active member of this workspace.");
      }
      changes.assigned_to = payload.assigned_to;
    }
    if (Object.prototype.hasOwnProperty.call(payload, "customer_id")) {
      if (payload.customer_id !== null && (typeof payload.customer_id !== "string" || payload.customer_id.length > 64)) {
        return problem(400, "Invalid customer", "Choose a valid workspace customer.");
      }
      if (payload.customer_id) {
        const customer = await env.DB.prepare(
          "SELECT id FROM customers WHERE id = ? AND organization_id = ? LIMIT 1"
        ).bind(payload.customer_id, member.organization_id).first();
        if (!customer) return problem(400, "Invalid customer", "The customer must belong to this workspace.");
      }
      changes.customer_id = payload.customer_id;
    }
    if (!Object.keys(changes).length) return problem(400, "Empty update", "Provide at least one supported ticket field to update.");
    const existing = await env.DB.prepare(
      "SELECT id FROM tickets WHERE id = ? AND organization_id = ? LIMIT 1"
    ).bind(ticketDetailMatch[1], member.organization_id).first();
    if (!existing) return problem(404, "Ticket not found", "This ticket does not exist in the active workspace.");
    const now = new Date().toISOString();
    const fields = Object.keys(changes);
    const assignments = fields.map((field) => field + " = ?");
    assignments.push("updated_at = ?");
    const values = fields.map((field) => changes[field]);
    values.push(now, ticketDetailMatch[1], member.organization_id);
    const update = env.DB.prepare(
      "UPDATE tickets SET " + assignments.join(", ") + " WHERE id = ? AND organization_id = ?"
    ).bind(...values);
    const event = env.DB.prepare(
      "INSERT INTO ticket_events (id, organization_id, ticket_id, actor_user_id, event_type, event_data, created_at) VALUES (?, ?, ?, ?, 'ticket.updated', ?, ?)"
    ).bind(crypto.randomUUID(), member.organization_id, ticketDetailMatch[1], member.user_id, JSON.stringify(changes), now);
    const results = await env.DB.batch([update, event]);
    if (!results?.[0]?.meta?.changes) return problem(404, "Ticket not found", "This ticket no longer exists in the active workspace.");
    return json({ updated: true, changes });
  }

  if (ticketCommentMatch && request.method === "POST") {
    if (!isSameOrigin(request)) return problem(403, "Cross-origin request blocked", "Requests must originate from this Odysseus workspace.");
    if (member.role === "viewer") return problem(403, "Insufficient permissions", "Workspace viewers cannot comment on tickets.");
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return problem(415, "Unsupported media type", "Send comment data as application/json.");
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return problem(413, "Payload too large", "Ticket comments are limited to 16 KB.");
    let payload;
    try { payload = JSON.parse(raw); } catch { return problem(400, "Invalid JSON", "The request body must contain valid JSON."); }
    const body = typeof payload?.body === "string" ? payload.body.trim() : "";
    const isInternal = payload?.is_internal === true;
    if (!body || body.length > 10000) return problem(400, "Invalid comment", "Comment text is required and must be 10,000 characters or fewer.");
    if (payload?.is_internal !== undefined && typeof payload.is_internal !== "boolean") return problem(400, "Invalid comment", "Internal comment must be true or false.");
    const ticketId = ticketCommentMatch[1];
    const existing = await env.DB.prepare(
      "SELECT id FROM tickets WHERE id = ? AND organization_id = ? LIMIT 1"
    ).bind(ticketId, member.organization_id).first();
    if (!existing) return problem(404, "Ticket not found", "This ticket does not exist in the active workspace.");
    const commentId = crypto.randomUUID();
    const eventId = crypto.randomUUID();
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("UPDATE tickets SET updated_at = ? WHERE id = ? AND organization_id = ?")
        .bind(now, ticketId, member.organization_id),
      env.DB.prepare("INSERT INTO ticket_comments (id, organization_id, ticket_id, author_user_id, body, is_internal, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
        .bind(commentId, member.organization_id, ticketId, member.user_id, body, isInternal, now),
      env.DB.prepare("INSERT INTO ticket_events (id, organization_id, ticket_id, actor_user_id, event_type, event_data, created_at) VALUES (?, ?, ?, ?, 'ticket.comment_added', ?, ?)")
        .bind(eventId, member.organization_id, ticketId, member.user_id, JSON.stringify({ comment_id: commentId, is_internal: isInternal }), now)
    ]);
    return json({ id: commentId, body, is_internal: isInternal, created_at: now }, 201);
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
      env.DB.prepare("INSERT INTO ticket_number_counters (organization_id, next_number) VALUES (?, 2) ON CONFLICT (organization_id) DO UPDATE SET next_number = ticket_number_counters.next_number + 1")
        .bind(member.organization_id),
      env.DB.prepare("INSERT INTO tickets (id, organization_id, ticket_number, title, description, priority, created_by, created_at, updated_at) VALUES (?, ?, (SELECT next_number - 1 FROM ticket_number_counters WHERE organization_id = ?), ?, ?, ?, ?, ?, ?)")
        .bind(id, member.organization_id, member.organization_id, validated.value.title, validated.value.description, validated.value.priority, member.user_id, now, now),
      env.DB.prepare("INSERT INTO ticket_events (id, organization_id, ticket_id, actor_user_id, event_type, event_data, created_at) VALUES (?, ?, ?, ?, 'ticket.created', ?, ?)")
        .bind(eventId, member.organization_id, id, member.user_id, JSON.stringify({ priority: validated.value.priority }), now)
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
    if (!env.DATABASE_PROVIDER) {
      env = { ...env, DB: createDatabaseProvider({ provider: "d1", binding: env.DB }) };
    }
    try {
      const authResponse = await handleAuthRequest(request, env);
      if (authResponse) return secure(authResponse);
      const auth = await requireMember(request, env);
      if (auth.response) {
        if (url.pathname === "/" && request.method === "GET" && auth.response.status === 401) {
          return secure(new Response(AUTH_HTML, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } }));
        }
        return secure(auth.response);
      }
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
