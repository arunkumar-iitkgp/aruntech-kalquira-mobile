import { firebaseWebConfig } from './lib/config.js';

export function adminPage() {
  const config = JSON.stringify(firebaseWebConfig());
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>kalquira · Owner access</title>
<style>
  :root{color-scheme:light}
  *{box-sizing:border-box}
  body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;background:#F6F4FB;color:#2B2545}
  header{background:#fff;border-bottom:1px solid #E7E2F2;padding:16px 24px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
  h1{font-size:18px;margin:0}
  .spacer{flex:1}
  .muted{color:#7E7891;font-size:12px}
  main{max-width:1080px;margin:24px auto;padding:0 20px 40px}
  .card{background:#fff;border:1px solid #E7E2F2;border-radius:18px;padding:20px;box-shadow:0 10px 24px rgba(59,47,90,.06)}
  .hidden{display:none}
  label{display:block;font-size:12px;font-weight:700;color:#6C6680;margin:0 0 6px}
  input,select{width:100%;padding:11px 13px;border:1.5px solid #E7E2F2;border-radius:12px;font-size:14px;background:#FBFAFE;color:#2B2545}
  select.mini{width:auto;padding:7px 9px;border-radius:9px;font-size:12px}
  button{border:0;border-radius:12px;padding:11px 16px;font-size:13px;font-weight:700;cursor:pointer;background:#7048E8;color:#fff}
  button.secondary{background:#F1EDFB;color:#4B3F86}
  button.danger{background:#FDECEC;color:#C92A2A}
  button:disabled{opacity:.55;cursor:default}
  .login{max-width:380px;margin:80px auto}
  .login h2{margin:0 0 4px;font-size:20px}
  .login p{margin:0 0 18px}
  .field{margin-bottom:12px}
  .row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
  table{width:100%;border-collapse:collapse;margin-top:14px;font-size:13px}
  th{text-align:left;padding:10px 8px;border-bottom:1px solid #E7E2F2;color:#7E7891;font-size:11px;text-transform:uppercase;letter-spacing:.6px}
  td{padding:11px 8px;border-bottom:1px solid #F1EEF8;vertical-align:middle}
  .pill{display:inline-block;padding:4px 10px;border-radius:999px;font-size:11px;font-weight:700}
  .pill.on{background:#E7F8EE;color:#2B8A3E}
  .pill.wait{background:#FFF4E0;color:#B36A00}
  .pill.off{background:#F1EEF8;color:#6C6680}
  .pill.bad{background:#FDECEC;color:#C92A2A}
  .msg{margin-top:12px;font-size:13px;font-weight:600}
  .err{color:#C92A2A}
  .ok{color:#2B8A3E}
  .stats{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px}
  .stat{background:#fff;border:1px solid #E7E2F2;border-radius:14px;padding:12px 18px;min-width:140px}
  .stat b{display:block;font-size:22px}
  .grow{flex:1;min-width:220px}
</style>
</head>
<body>
<header>
  <h1>🚀 kalquira · Owner access</h1>
  <span class="spacer"></span>
  <span class="muted" id="who"></span>
  <button class="secondary hidden" id="signout">Sign out</button>
</header>

<section class="login card hidden" id="loginView">
  <h2>Owner sign in</h2>
  <p class="muted">Sign in with an owner account to review users and give one class at a time.</p>
  <div class="field">
    <label for="loginEmail">Email</label>
    <input id="loginEmail" type="email" autocomplete="username" placeholder="owner@example.com" />
  </div>
  <div class="field">
    <label for="loginPassword">Password</label>
    <input id="loginPassword" type="password" autocomplete="current-password" placeholder="Password" />
  </div>
  <button id="loginBtn">Sign in</button>
  <div class="msg err" id="loginMsg"></div>
</section>

<main class="hidden" id="dashView">
  <div class="stats">
    <div class="stat"><span class="muted">Accounts</span><b id="statTotal">0</b></div>
    <div class="stat"><span class="muted">With a class</span><b id="statPremium">0</b></div>
    <div class="stat"><span class="muted">Requests waiting</span><b id="statPending">0</b></div>
    <div class="stat"><span class="muted">Free preview</span><b id="statFree">0</b></div>
  </div>

  <div class="card">
    <div class="row">
      <div class="field grow" style="margin:0">
        <label for="grantEmail">Give a class to any email</label>
        <input id="grantEmail" type="email" placeholder="parent@example.com" />
      </div>
      <div class="field" style="margin:0">
        <label for="grantClass">Class</label>
        <select id="grantClass" style="width:160px">
          <option value="full">All classes (₹499 plan)</option>
          <option value="1">Class 1 only</option>
          <option value="2">Class 2 only</option>
          <option value="3">Class 3 only</option>
          <option value="4">Class 4 only</option>
          <option value="5">Class 5 only</option>
        </select>
      </div>
      <div class="field" style="margin:0">
        <label for="grantDays">Days (blank = 365)</label>
        <input id="grantDays" type="number" min="1" placeholder="365" style="width:140px" />
      </div>
      <button id="grantBtn">Grant class</button>
    </div>
    <div class="msg" id="actionMsg"></div>
  </div>

  <div class="card" style="margin-top:18px">
    <div class="row">
      <div class="field grow" style="margin:0;max-width:340px">
        <label for="search">Search accounts</label>
        <input id="search" type="search" placeholder="Filter by email or uid" />
      </div>
      <button class="secondary" id="refreshBtn">Refresh</button>
    </div>
    <table>
      <thead>
        <tr>
          <th>Email</th>
          <th>Classes</th>
          <th>Requested</th>
          <th>Joined</th>
          <th>Last sign-in</th>
          <th></th>
        </tr>
      </thead>
      <tbody id="rows"></tbody>
    </table>
    <div class="msg" id="tableMsg"></div>
  </div>
</main>

<script type="module">
  import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
  import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';

  const config = ${config};
  const auth = getAuth(initializeApp(config));

  let token = '';
  let users = [];

  const $ = (id) => document.getElementById(id);

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDate(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (isNaN(date.getTime())) return '—';
    return date.toLocaleDateString() + ' · ' + date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  function activeClasses(user) {
    return Object.keys(user.classAccess || {})
      .map(Number)
      .sort((a, b) => a - b);
  }

  function daysLeft(until) {
    if (typeof until !== 'number') return null;
    return Math.max(0, Math.ceil((until - Date.now()) / 86400000));
  }

  function daysText(until) {
    const left = daysLeft(until);
    if (left === null) return 'active';
    return left + (left === 1 ? ' day left' : ' days left');
  }

  function hasAccess(user) {
    return Boolean(user.premium) || activeClasses(user).length > 0;
  }

  async function api(path, options) {
    const opts = options || {};
    const response = await fetch(path, {
      method: opts.method || 'GET',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Request failed.');
    return data;
  }

  function render() {
    const query = $('search').value.trim().toLowerCase();
    const visible = users.filter((user) => {
      if (!query) return true;
      return (user.email || '').toLowerCase().includes(query) || user.uid.toLowerCase().includes(query);
    });

    $('rows').innerHTML = visible.map((user) => {
      const access = user.classAccess || {};
      const classes = activeClasses(user);
      const pending = !hasAccess(user) && user.requestStatus === 'pending';
      const denied = !hasAccess(user) && user.requestStatus === 'denied';
      const target = user.email || user.uid;

      const classCell = user.premium
        ? '<span class="pill on">Full access · all classes</span>' +
          '<div class="muted">' + escapeHtml(daysText(user.fullAccessUntil)) + '</div>'
        : classes.length
          ? classes.map((grade) =>
              '<div><span class="pill on">Class ' + grade + '</span> ' +
              '<span class="muted">' + escapeHtml(daysText(access[String(grade)])) +
              ' · until ' + escapeHtml(formatDate(access[String(grade)])) + '</span></div>',
            ).join('')
          : '<span class="pill off">Free preview</span>';

      const requested = pending
        ? '<span class="pill wait">Class ' + escapeHtml(user.requestedGrade || '—') + ' · pending</span>'
        : denied
          ? '<span class="pill bad">Class ' + escapeHtml(user.requestedGrade || '—') + ' · disapproved</span>'
          : hasAccess(user)
            ? '<span class="pill on">Approved</span>'
            : '<span class="muted">Not approved yet</span>';

      const openGrades = [1, 2, 3, 4, 5].filter((grade) => !classes.includes(grade));
      const grantPicker = openGrades.length > 0 && !user.premium
        ? '<select class="mini" data-grade="' + escapeHtml(target) + '">' +
            openGrades.map((grade) => '<option value="' + grade + '">Class ' + grade + '</option>').join('') +
          '</select> ' +
          '<button data-grant="' + escapeHtml(target) + '">Grant</button> '
        : '';

      const reviewButtons = pending
        ? '<button data-approve="' + escapeHtml(target) + '">Approve</button> ' +
          '<button class="danger" data-deny="' + escapeHtml(target) + '">Deny</button> '
        : '';

      const revokeButton = hasAccess(user)
        ? '<button class="danger" data-revoke="' + escapeHtml(target) + '">Revoke all</button>'
        : '';

      return '<tr>' +
        '<td>' + escapeHtml(user.email || '—') + '<div class="muted">' + escapeHtml(user.uid) + '</div></td>' +
        '<td>' + classCell + '</td>' +
        '<td>' + requested + '</td>' +
        '<td>' + escapeHtml(formatDate(user.createdAt)) + '</td>' +
        '<td>' + escapeHtml(formatDate(user.lastSignInAt)) + '</td>' +
        '<td><div class="row">' + grantPicker + reviewButtons + revokeButton + '</div></td>' +
        '</tr>';
    }).join('');

    $('tableMsg').textContent = visible.length ? '' : 'No accounts match that search.';
    $('tableMsg').className = 'msg';
  }

  async function loadUsers() {
    $('tableMsg').textContent = 'Loading accounts…';
    $('tableMsg').className = 'msg';
    try {
      const data = await api('/api/admin/users');
      users = data.users || [];
      const withAccess = users.filter(hasAccess).length;
      const pending = users.filter(
        (user) => !hasAccess(user) && user.requestStatus === 'pending',
      ).length;
      $('statTotal').textContent = users.length;
      $('statPremium').textContent = withAccess;
      $('statPending').textContent = pending;
      $('statFree').textContent = users.length - withAccess;
      render();
    } catch (error) {
      $('tableMsg').textContent = error.message;
      $('tableMsg').className = 'msg err';
    }
  }

  async function grant(email, grade, days) {
    $('actionMsg').textContent = 'Updating ' + email + '…';
    $('actionMsg').className = 'msg';
    try {
      const body = { email: email };
      if (grade !== 'full') body.grade = grade;
      if (days > 0) body.days = days;
      await api('/api/admin/grant', { method: 'POST', body: body });
      $('actionMsg').textContent =
        grade === 'full'
          ? 'Full access (Classes 1–5) granted to ' + email + ' for one year.'
          : 'Class ' + grade + ' granted to ' + email + ' for one year.';
      $('actionMsg').className = 'msg ok';
      await loadUsers();
    } catch (error) {
      $('actionMsg').textContent = error.message;
      $('actionMsg').className = 'msg err';
    }
  }

  async function review(email, action) {
    $('actionMsg').textContent = 'Updating ' + email + '…';
    $('actionMsg').className = 'msg';
    try {
      await api('/api/admin/' + action, { method: 'POST', body: { email: email } });
      $('actionMsg').textContent =
        action === 'approve'
          ? 'Class access granted to ' + email + '.'
          : 'Request from ' + email + ' denied.';
      $('actionMsg').className = 'msg ok';
      await loadUsers();
    } catch (error) {
      $('actionMsg').textContent = error.message;
      $('actionMsg').className = 'msg err';
    }
  }

  async function revoke(email) {
    $('actionMsg').textContent = 'Updating ' + email + '…';
    $('actionMsg').className = 'msg';
    try {
      await api('/api/admin/revoke', { method: 'POST', body: { email: email } });
      $('actionMsg').textContent = 'All class access revoked for ' + email + '.';
      $('actionMsg').className = 'msg ok';
      await loadUsers();
    } catch (error) {
      $('actionMsg').textContent = error.message;
      $('actionMsg').className = 'msg err';
    }
  }

  $('loginBtn').addEventListener('click', async () => {
    $('loginMsg').textContent = '';
    $('loginBtn').disabled = true;
    try {
      await signInWithEmailAndPassword(auth, $('loginEmail').value.trim(), $('loginPassword').value);
    } catch (error) {
      $('loginMsg').textContent = error.message || 'Sign in failed.';
    } finally {
      $('loginBtn').disabled = false;
    }
  });

  $('loginPassword').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') $('loginBtn').click();
  });

  $('signout').addEventListener('click', () => signOut(auth));

  $('refreshBtn').addEventListener('click', async () => {
    if (auth.currentUser) token = await auth.currentUser.getIdToken(true);
    loadUsers();
  });

  $('grantBtn').addEventListener('click', () => {
    const email = $('grantEmail').value.trim();
    if (!email) {
      $('actionMsg').textContent = 'Enter an email to unlock.';
      $('actionMsg').className = 'msg err';
      return;
    }
    const chosen = $('grantClass').value;
    grant(email, chosen === 'full' ? 'full' : Number(chosen) || 1, Number($('grantDays').value) || 0);
  });

  $('search').addEventListener('input', render);

  $('rows').addEventListener('click', (event) => {
    const button = event.target;
    const grantTarget = button.getAttribute('data-grant');
    const revokeTarget = button.getAttribute('data-revoke');
    const approveTarget = button.getAttribute('data-approve');
    const denyTarget = button.getAttribute('data-deny');
    if (grantTarget) {
      const picker = button.parentElement.querySelector('select[data-grade]');
      grant(grantTarget, Number(picker?.value) || 1, 0);
    }
    if (revokeTarget) revoke(revokeTarget);
    if (approveTarget) review(approveTarget, 'approve');
    if (denyTarget) review(denyTarget, 'deny');
  });

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      token = '';
      $('loginView').classList.remove('hidden');
      $('dashView').classList.add('hidden');
      $('signout').classList.add('hidden');
      $('who').textContent = '';
      return;
    }
    token = await user.getIdToken();
    $('who').textContent = user.email || user.uid;
    $('loginView').classList.add('hidden');
    $('dashView').classList.remove('hidden');
    $('signout').classList.remove('hidden');
    loadUsers();
  });
</script>
</body>
</html>`;
}
