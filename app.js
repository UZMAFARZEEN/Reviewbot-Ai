// ── Samples ───────────────────────────────────────────────────────
const SAMPLES = {
  security: {
    lang: 'JavaScript', desc: 'User login endpoint',
    code: `app.post('/login', async (req, res) => {
  const { username, password } = req.body;
  const query = "SELECT * FROM users WHERE username = '" + username + "' AND password = '" + password + "'";
  const user = await db.query(query);
  if (user.rows.length > 0) {
    const token = jwt.sign({ id: user.rows[0].id }, 'mysecretkey123');
    res.json({ token, user: user.rows[0] });
  } else {
    res.status(401).json({ error: 'Invalid credentials' });
  }
});`
  },
  performance: {
    lang: 'JavaScript', desc: 'Load user dashboard',
    code: `async function loadDashboard(userIds) {
  const results = [];
  for (const id of userIds) {
    const user    = await fetch('/api/users/' + id).then(r => r.json());
    const posts   = await fetch('/api/users/' + id + '/posts').then(r => r.json());
    const profile = await fetch('/api/profiles/' + id).then(r => r.json());
    results.push({ user, posts, profile });
  }
  results.forEach(({ user, posts }) => {
    document.getElementById('container').innerHTML += \`<div>\${user.name}: \${posts.map(p => p.title).join(', ')}</div>\`;
  });
}`
  },
  sql: {
    lang: 'SQL', desc: 'Monthly revenue report',
    code: `SELECT u.name, u.email,
  (SELECT SUM(o.total)      FROM orders o WHERE o.user_id = u.id) AS total_spent,
  (SELECT COUNT(*)          FROM orders o WHERE o.user_id = u.id) AS order_count,
  (SELECT MAX(o.created_at) FROM orders o WHERE o.user_id = u.id) AS last_order
FROM users u
WHERE u.created_at > '2024-01-01'
ORDER BY total_spent DESC;`
  },
  python: {
    lang: 'Python', desc: 'File upload handler',
    code: `import os

def save_upload(filename, content):
    path = "/uploads/" + filename
    with open(path, 'wb') as f:
        f.write(content)
    return {"saved": True, "path": path}

def read_file(filename):
    path = "/uploads/" + filename
    with open(path, 'r') as f:
        return f.read()`
  }
};

// ── State ─────────────────────────────────────────────────────────
let currentPRData  = null;
let reviewHistory  = [];
let allComments    = [];
let activeFilter   = 'all';

// ── History ───────────────────────────────────────────────────────
function saveToHistory(lang, desc, score, critical, warnings) {
  reviewHistory.unshift({ lang, desc, score, critical, warnings });
  if (reviewHistory.length > 3) reviewHistory.pop();
  renderHistory();
}

function renderHistory() {
  const box  = document.getElementById('history-box');
  const list = document.getElementById('history-list');
  if (!reviewHistory.length) { box.style.display = 'none'; return; }
  box.style.display = 'block';
  list.innerHTML = reviewHistory.map(r => `
    <div class="history-item">
      <div class="history-left">
        <span class="history-lang">${r.lang}</span>
        <span class="history-desc">${r.desc || 'Code review'}</span>
      </div>
      <div class="history-right">
        <span class="history-score" style="color:${r.score>=80?'#68d391':r.score>=60?'#f6ad55':'#fc8181'}">${r.score}/100</span>
        <span class="history-meta">${r.critical} critical · ${r.warnings} warnings</span>
      </div>
    </div>`).join('');
}

// ── Mode switch ───────────────────────────────────────────────────
function switchMode(mode) {
  ['pr','file','paste'].forEach(m => {
    document.getElementById('mode-'+m).style.display = m===mode ? 'block' : 'none';
    document.getElementById('tab-'+m).classList.toggle('active', m===mode);
  });
  document.getElementById('diff-viewer').style.display = 'none';
  if (mode !== 'pr') currentPRData = null;
}

// ── Fetch single file ─────────────────────────────────────────────
async function fetchFromGithub() {
  const input  = document.getElementById('github-url').value.trim();
  const status = document.getElementById('fetch-status');
  if (!input) { alert('Please paste a GitHub URL first!'); return; }
  status.innerHTML = '<div class="fetch-status-ok"><div class="spinner" style="width:14px;height:14px;border-width:2px"></div> Fetching file...</div>';
  try {
    const resp = await fetch('http://localhost:8000/fetch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: input })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Fetch failed');
    document.getElementById('code').value = data.content;
    document.getElementById('lang-pill').textContent = data.lang || 'Code';
    status.innerHTML = `<div class="fetch-status-ok"><i class="ti ti-check"></i> Fetched ${data.lines} lines!</div>`;
  } catch(e) {
    status.innerHTML = `<div class="fetch-status-err"><i class="ti ti-x"></i> ${e.message}</div>`;
  }
}

// ── Fetch PR ──────────────────────────────────────────────────────
async function fetchPR() {
  const url    = document.getElementById('pr-url').value.trim();
  const status = document.getElementById('pr-status');
  const info   = document.getElementById('pr-info');
  if (!url) { alert('Please paste a GitHub PR URL!'); return; }
  status.innerHTML = '<div class="fetch-status-ok"><div class="spinner" style="width:14px;height:14px;border-width:2px"></div> Fetching PR...</div>';
  info.style.display = 'none';
  try {
    const resp = await fetch('http://localhost:8000/fetch-pr', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'PR fetch failed');
    currentPRData = data;
    info.style.display = 'block';
    info.innerHTML = `
      <div class="pr-card">
        <div class="pr-card-header">
          <i class="ti ti-git-pull-request" style="color:#63b3ed"></i>
          <span class="pr-title">${data.title}</span>
        </div>
        <div class="pr-meta-row">
          <span class="pr-chip"><i class="ti ti-user"></i> ${data.author}</span>
          <span class="pr-chip"><i class="ti ti-git-branch"></i> ${data.head} → ${data.base}</span>
          <span class="pr-chip"><i class="ti ti-files"></i> ${data.total_files} files changed</span>
        </div>
        <div class="pr-files">
          ${data.files.map(f => `
            <div class="pr-file">
              <span class="pr-file-status status-${f.status}">${f.status}</span>
              <span class="pr-file-name">${f.filename}</span>
              <span class="pr-file-lang">${f.lang}</span>
              <span class="pr-file-stats">
                <span style="color:#68d391">+${f.additions}</span>
                <span style="color:#fc8181">-${f.deletions}</span>
              </span>
            </div>`).join('')}
        </div>
      </div>`;
    const combinedDiff = data.files.map(f =>
      `=== FILE: ${f.filename} (${f.status}) ===\n${f.diff}`
    ).join('\n\n');
    document.getElementById('code').value = combinedDiff;
    document.getElementById('lang-pill').textContent = `${data.files.length} files`;
    renderDiff(data.files);
    status.innerHTML = `<div class="fetch-status-ok"><i class="ti ti-check"></i> PR fetched — ${data.files.length} files ready!</div>`;
  } catch(e) {
    status.innerHTML = `<div class="fetch-status-err"><i class="ti ti-x"></i> ${e.message}</div>`;
  }
}

// ── Diff viewer ───────────────────────────────────────────────────
function renderDiff(files) {
  const viewer  = document.getElementById('diff-viewer');
  const content = document.getElementById('diff-content');
  viewer.style.display = 'block';
  content.innerHTML = files.map((f, fi) => `
    <div class="diff-file">
      <div class="diff-file-header" onclick="toggleDiff(${fi})">
        <span class="pr-file-status status-${f.status}">${f.status}</span>
        <span class="diff-filename">${f.filename}</span>
        <span style="color:#68d391;font-size:12px">+${f.additions}</span>
        <span style="color:#fc8181;font-size:12px">-${f.deletions}</span>
        <i class="ti ti-chevron-down chevron" id="diff-chev-${fi}" style="margin-left:auto"></i>
      </div>
      <div class="diff-body" id="diff-body-${fi}">
        <div class="diff-lines">${renderDiffLines(f.diff)}</div>
      </div>
    </div>`).join('');
}

function renderDiffLines(patch) {
  if (!patch || patch === 'Binary file or no diff available')
    return '<div class="diff-line diff-ctx">No diff available</div>';
  return patch.split('\n').map(line => {
    if (line.startsWith('+') && !line.startsWith('+++')) return `<div class="diff-line diff-add">${esc(line)}</div>`;
    if (line.startsWith('-') && !line.startsWith('---')) return `<div class="diff-line diff-del">${esc(line)}</div>`;
    if (line.startsWith('@@')) return `<div class="diff-line diff-hunk">${esc(line)}</div>`;
    return `<div class="diff-line diff-ctx">${esc(line)}</div>`;
  }).join('');
}

function toggleDiff(i) {
  document.getElementById('diff-body-'+i)?.classList.toggle('open');
  document.getElementById('diff-chev-'+i)?.classList.toggle('open');
}

// ── Toggle checks ─────────────────────────────────────────────────
function toggle(el) { el.classList.toggle('on'); }

// ── Load sample ───────────────────────────────────────────────────
function loadSample(key) {
  const s = SAMPLES[key];
  switchMode('paste');
  document.getElementById('lang').value    = s.lang;
  document.getElementById('pr-desc').value = s.desc;
  document.getElementById('code').value    = s.code;
  document.getElementById('lang-pill').textContent = s.lang;
}

document.getElementById('lang').addEventListener('change', function() {
  document.getElementById('lang-pill').textContent = this.value;
});

// ── Agent steps ───────────────────────────────────────────────────
function setStep(n, state, desc) {
  const icon  = document.getElementById(`step${n}-icon`);
  const row   = document.getElementById(`step${n}-row`);
  const descEl = document.getElementById(`step${n}-desc`);
  icon.className = `step-icon ${state}`;
  row.className  = `step-row ${state}`;
  if (desc) descEl.textContent = desc;
}

// ── Call AI ───────────────────────────────────────────────────────
async function callAI(system, userMsg) {
  const resp = await fetch('http://localhost:8000', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ system, messages: [{ role: 'user', content: userMsg }] })
  });
  if (!resp.ok) { const e = await resp.json(); throw new Error(e.error?.message || 'API failed'); }
  const data = await resp.json();
  return data.content.map(b => b.text || '').join('').trim();
}

function parseJSON(raw) {
  return JSON.parse(raw.replace(/^```json\s*/,'').replace(/```\s*$/,'').trim());
}

// ── Main 3-step agent review ──────────────────────────────────────
async function runReview() {
  const code = document.getElementById('code').value.trim();
  if (!code) { alert('Please paste code or fetch from GitHub first!'); return; }

  const lang     = document.getElementById('lang').value;
  const desc     = document.getElementById('pr-desc')?.value || '';
  const checks   = [...document.querySelectorAll('.check.on')].map(el => el.dataset.key);
  const area     = document.getElementById('result-area');
  const btn      = document.getElementById('run-btn');
  const progress = document.getElementById('agent-progress');
  const isPR     = currentPRData !== null;

  btn.disabled = true;
  btn.innerHTML = '<div class="spinner" style="width:16px;height:16px;border-width:2px;margin:0"></div> Agent running…';
  area.innerHTML = '';
  progress.style.display = 'block';
  activeFilter = 'all';

  setStep(1, 'pending', 'Agent is reading and understanding the code...');
  setStep(2, 'pending', 'Waiting for Step 1...');
  setStep(3, 'pending', 'Waiting for Step 2...');

  try {
    // ── STEP 1 ────────────────────────────────────────────────────
    setStep(1, 'active', isPR
      ? `Reading ${currentPRData.files.length} changed files from: ${currentPRData.title}`
      : 'Reading and understanding code structure...');

    const step1Raw = await callAI(
      `You are a senior software engineer. Understand the code before reviewing.
${isPR ? `This is a GitHub PR titled: "${currentPRData?.title}" by ${currentPRData?.author}` : ''}
Return ONLY valid JSON:
{
  "language": "<detected language>",
  "purpose": "<what this code does in 1-2 sentences>",
  "structure": "<key functions or components>",
  "complexity": "low" | "medium" | "high",
  "focus_areas": ["<area1>", "<area2>"]
}`,
      `Code:\n\`\`\`\n${code.slice(0,3000)}\n\`\`\``
    );

    let step1Json;
    try { step1Json = parseJSON(step1Raw); }
    catch(e) { step1Json = { purpose: 'Code analysis', focus_areas: checks }; }

    setStep(1, 'done', `Understood: ${step1Json.purpose}`);

    // ── STEP 2 ────────────────────────────────────────────────────
    setStep(2, 'active', `Deep scanning for ${checks.join(', ')}...`);

    const step2Raw = await callAI(
      `You are a security and performance expert.
Context: ${JSON.stringify(step1Json)}
Analyze for: ${checks.join(', ')}.
${isPR ? 'Focus on changed lines (starting with + or -)' : ''}
Return ONLY valid JSON:
{
  "critical_count": <number>,
  "warning_count": <number>,
  "raw_issues": [
    {
      "severity": "critical"|"warning"|"info",
      "type": "<Security|Bug|Performance|Style|Maintainability|Code Smell>",
      "line_hint": "<line or function>",
      "title": "<short title>",
      "what": "<what is wrong>",
      "why": "<why dangerous>",
      "bad_code": "<exact snippet>",
      "fix_code": "<corrected version>"
    }
  ]
}`,
      `Code:\n\`\`\`\n${code.slice(0,3000)}\n\`\`\``
    );

    let step2Json;
    try { step2Json = parseJSON(step2Raw); }
    catch(e) { throw new Error('Step 2 analysis failed'); }

    setStep(2, 'done', `Found ${step2Json.critical_count} critical, ${step2Json.warning_count} warnings`);

    // ── STEP 3 ────────────────────────────────────────────────────
    setStep(3, 'active', 'Writing actionable review comments...');

    const step3Raw = await callAI(
      `You are a senior engineer writing final PR review comments.
Issues found: ${JSON.stringify(step2Json.raw_issues)}
Code purpose: ${step1Json.purpose}
${isPR ? 'This is a real GitHub PR. Write comments as if posting on GitHub.' : ''}
Return ONLY valid JSON:
{
  "overall_score": <number 0-100>,
  "overall_summary": "<3 sentence summary>",
  "verdict": "approve"|"request_changes"|"needs_major_work",
  "stats": { "critical": <n>, "warnings": <n>, "good_practices": <n> },
  "type_counts": { "Security": <n>, "Bug": <n>, "Performance": <n>, "Style": <n>, "Maintainability": <n>, "Code Smell": <n> },
  "comments": [
    {
      "severity": "critical"|"warning"|"info"|"good",
      "type": "<Security|Bug|Performance|Style|Maintainability|Code Smell>",
      "line_hint": "<line or function>",
      "title": "<short title>",
      "description": "<explanation a junior dev can understand>",
      "bad_code": "<problematic snippet>",
      "fix_code": "<fixed version>",
      "fix_explanation": "<why this fix works>"
    }
  ]
}`,
      `Code:\n\`\`\`\n${code.slice(0,2000)}\n\`\`\``
    );

    let finalJson;
    try { finalJson = parseJSON(step3Raw); }
    catch(e) { throw new Error('Step 3 failed to parse'); }

    setStep(3, 'done', 'Review comments ready!');

    allComments = finalJson.comments || [];
    saveToHistory(
      isPR ? `${currentPRData.files.length} files` : lang,
      isPR ? `PR: ${currentPRData.title}` : (desc || step1Json.purpose),
      finalJson.overall_score,
      finalJson.stats.critical,
      finalJson.stats.warnings
    );
    renderResults(finalJson, isPR);

  } catch(e) {
    progress.style.display = 'none';
    area.innerHTML = `<div class="error-box"><b>Error:</b> ${e.message}</div>`;
  }

  btn.disabled = false;
  btn.innerHTML = '<i class="ti ti-player-play"></i> Run Agent Review';
}

// ── Score meter ───────────────────────────────────────────────────
function animateScore(score) {
  const color = score >= 80 ? '#68d391' : score >= 60 ? '#f6ad55' : '#fc8181';
  const circle = document.getElementById('score-circle');
  const label  = document.getElementById('score-label');
  const c = 2 * Math.PI * 36;
  circle.style.stroke = color;
  circle.style.strokeDasharray = c;
  circle.style.strokeDashoffset = c;
  label.textContent = '0';
  label.style.color = color;
  let cur = 0;
  const t = setInterval(() => {
    cur = Math.min(cur + score/40, score);
    circle.style.strokeDashoffset = c - (cur/100)*c;
    label.textContent = Math.round(cur);
    if (cur >= score) clearInterval(t);
  }, 20);
}

// ── Verdict badge ─────────────────────────────────────────────────
function verdictBadge(verdict) {
  const map = {
    approve:          { color:'#68d391', bg:'#152d1e', border:'#20773f', icon:'ti-check',          label:'Approve' },
    request_changes:  { color:'#f6ad55', bg:'#2d2415', border:'#7f5a20', icon:'ti-edit',           label:'Request Changes' },
    needs_major_work: { color:'#fc8181', bg:'#2d1515', border:'#7f2020', icon:'ti-alert-triangle',  label:'Needs Major Work' }
  };
  const v = map[verdict] || map['request_changes'];
  return `<span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;
    padding:5px 14px;border-radius:20px;background:${v.bg};color:${v.color};border:1px solid ${v.border}">
    <i class="ti ${v.icon}"></i>${v.label}
  </span>`;
}

// ── Stats chart ───────────────────────────────────────────────────
function renderChart(typeCounts) {
  const colors = {
    Security:       '#fc8181',
    Bug:            '#f6ad55',
    Performance:    '#63b3ed',
    Style:          '#b794f4',
    Maintainability:'#68d391',
    'Code Smell':   '#f687b3'
  };
  const max = Math.max(...Object.values(typeCounts), 1);
  const bars = Object.entries(typeCounts)
    .filter(([,v]) => v > 0)
    .map(([k, v]) => `
      <div class="chart-row">
        <div class="chart-label">${k}</div>
        <div class="chart-bar-wrap">
          <div class="chart-bar" style="width:${(v/max)*100}%;background:${colors[k]||'#718096'}">${v}</div>
        </div>
        <div class="chart-count">${v}</div>
      </div>`).join('');

  return bars ? `
    <div class="chart-box">
      <div class="chart-title">Issues by category</div>
      <div class="chart-bars">${bars}</div>
    </div>` : '';
}

// ── Severity filter ───────────────────────────────────────────────
function setFilter(severity) {
  activeFilter = severity;
  document.querySelectorAll('.filter-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.filter === severity);
  });
  const filtered = severity === 'all'
    ? allComments
    : allComments.filter(c => c.severity === severity);
  document.getElementById('comments').innerHTML = renderComments(filtered);
  if (filtered.length) openComment(0);
}

// ── Export markdown ───────────────────────────────────────────────
function exportMarkdown(json, isPR) {
  const verdict = {
    approve:          '✅ Approve',
    request_changes:  '⚠️ Request Changes',
    needs_major_work: '❌ Needs Major Work'
  }[json.verdict] || '⚠️ Request Changes';

  const sevIcon = { critical:'🔴', warning:'🟡', info:'🔵', good:'🟢' };

  let md = `# ReviewBot AI — Code Review Report\n\n`;
  md += `> Generated by ReviewBot AI — Agentic AI Hackathon 2025\n\n---\n\n`;
  md += `## Verdict: ${verdict}\n\n`;
  md += `**Overall Score: ${json.overall_score}/100**\n\n`;
  md += `${json.overall_summary}\n\n---\n\n`;
  md += `## Stats\n\n`;
  md += `| Critical | Warnings | Good Practices |\n|----------|----------|----------------|\n`;
  md += `| ${json.stats.critical} | ${json.stats.warnings} | ${json.stats.good_practices} |\n\n---\n\n`;
  md += `## Review Comments\n\n`;

  (json.comments || []).forEach((c, i) => {
    md += `### ${sevIcon[c.severity]||'🔵'} ${i+1}. ${c.title}\n\n`;
    md += `**Severity:** ${c.severity} | **Type:** ${c.type}`;
    if (c.line_hint) md += ` | **Location:** \`${c.line_hint}\``;
    md += `\n\n${c.description}\n\n`;
    if (c.bad_code) md += `**Problem:**\n\`\`\`\n${c.bad_code}\n\`\`\`\n\n`;
    if (c.fix_code) md += `**Fix:**\n\`\`\`\n${c.fix_code}\n\`\`\`\n\n`;
    if (c.fix_explanation) md += `> ${c.fix_explanation}\n\n`;
    md += `---\n\n`;
  });

  md += `*Review by ReviewBot AI — Powered by Groq AI*\n`;

  const blob = new Blob([md], { type: 'text/markdown' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = 'code-review.md'; a.click();
  URL.revokeObjectURL(url);
}

// ── Render comments list ──────────────────────────────────────────
function renderComments(comments) {
  return (comments || []).map((c, i) => {
    const sevClass = {
      critical:'sev-critical', warning:'sev-warning',
      info:'sev-info', good:'sev-good'
    }[c.severity] || 'sev-info';
    return `
      <div class="comment-card">
        <div class="comment-head" onclick="openComment(${i})">
          <span class="sev ${sevClass}">${c.severity}</span>
          <span class="comment-title">${c.title}</span>
          ${c.line_hint ? `<span class="comment-line">${c.line_hint}</span>` : ''}
          <span class="comment-type">${c.type}</span>
          <i class="ti ti-chevron-down chevron" id="chev-${i}"></i>
        </div>
        <div class="comment-body" id="body-${i}">
          <div class="comment-desc">${c.description}</div>
          ${c.bad_code ? `<div class="code-label red-label">Problem</div>
            <div class="code-block bad">${esc(c.bad_code)}</div>` : ''}
          ${c.fix_code ? `
            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:10px;">
              <div class="code-label green-label">Fix</div>
              <button class="copy-btn" onclick="copyFix(this,${i})">
                <i class="ti ti-copy"></i> Copy fix
              </button>
            </div>
            <div class="code-block good" id="fix-${i}">${esc(c.fix_code)}</div>` : ''}
          ${c.fix_explanation ? `<div class="fix-note">${c.fix_explanation}</div>` : ''}
        </div>
      </div>`;
  }).join('');
}

// ── Render results ────────────────────────────────────────────────
function renderResults(json, isPR) {
  window._lastReview = { json, isPR };
  const area = document.getElementById('result-area');

  const typeCounts = json.type_counts || {};

  let html = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:1rem;flex-wrap:wrap;gap:10px;">
      <div class="section-label" style="margin:0">Review complete</div>
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
        <button class="export-btn" onclick="exportMarkdown(window._lastReview.json, window._lastReview.isPR)">
          <i class="ti ti-download"></i> Export as Markdown
        </button>
        ${isPR ? `<button class="export-btn" id="post-review-btn" onclick="postReview()">
          <i class="ti ti-brand-github"></i> Post review to GitHub
        </button>` : ''}
      </div>
    </div>

    <div class="summary-grid">
      <div class="stat-card meter-card">
        <svg width="88" height="88" viewBox="0 0 88 88">
          <circle cx="44" cy="44" r="36" fill="none" stroke="#2d3748" stroke-width="7"/>
          <circle id="score-circle" cx="44" cy="44" r="36"
            fill="none" stroke="#68d391" stroke-width="7"
            stroke-linecap="round" transform="rotate(-90 44 44)"
            style="transition:stroke-dashoffset 0.05s linear;"/>
        </svg>
        <div class="meter-label">
          <div class="stat-val" id="score-label">0</div>
          <div class="stat-label">Overall score</div>
        </div>
      </div>
      <div class="stat-card"><div class="stat-val red">${json.stats.critical}</div><div class="stat-label">Critical</div></div>
      <div class="stat-card"><div class="stat-val amber">${json.stats.warnings}</div><div class="stat-label">Warnings</div></div>
      <div class="stat-card"><div class="stat-val green">${json.stats.good_practices}</div><div class="stat-label">Good practices</div></div>
    </div>

    <div class="summary-box">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
        <div class="section-label" style="margin:0">${isPR ? 'PR Review Summary' : 'AI Summary'}</div>
        ${verdictBadge(json.verdict)}
      </div>
      <p>${json.overall_summary}</p>
    </div>

    ${renderChart(typeCounts)}

    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
      <div class="section-label" style="margin:0">Review comments</div>
      <div class="filter-row" style="margin:0">
        <button class="filter-btn active" data-filter="all"      onclick="setFilter('all')">All</button>
        <button class="filter-btn"        data-filter="critical" onclick="setFilter('critical')">Critical</button>
        <button class="filter-btn"        data-filter="warning"  onclick="setFilter('warning')">Warnings</button>
        <button class="filter-btn"        data-filter="good"     onclick="setFilter('good')">Good</button>
      </div>
    </div>

    <div id="comments">${renderComments(allComments)}</div>`;

  area.innerHTML = html;
  if (allComments.length) openComment(0);
  animateScore(json.overall_score);
}

// ── Helpers ───────────────────────────────────────────────────────
function openComment(i) {
  document.getElementById('body-'+i)?.classList.toggle('open');
  document.getElementById('chev-'+i)?.classList.toggle('open');
}

function copyFix(btn, i) {
  const text = document.getElementById('fix-'+i)?.innerText;
  if (!text) return;
  navigator.clipboard.writeText(text).then(() => {
    btn.innerHTML = '<i class="ti ti-check"></i> Copied!';
    btn.style.color = '#68d391'; btn.style.borderColor = '#68d391';
    setTimeout(() => {
      btn.innerHTML = '<i class="ti ti-copy"></i> Copy fix';
      btn.style.color = ''; btn.style.borderColor = '';
    }, 2000);
  });
}

async function postReview() {
  if (!window._lastReview?.isPR) {
    alert('Please fetch a GitHub PR and run the review first.');
    return;
  }
  const btn = document.getElementById('post-review-btn');
  if (!btn) return;
  btn.disabled = true;
  btn.innerHTML = '<div class="spinner" style="width:14px;height:14px;border-width:2px;margin:0"></div> Posting...';

  try {
    const resp = await fetch('http://localhost:8000/post-review', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: document.getElementById('pr-url').value.trim(),
        review: window._lastReview.json
      })
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Failed to post review');
    document.getElementById('result-area').insertAdjacentHTML('afterbegin',
      `<div class="fetch-status-ok">✅ Review posted to GitHub PR. <a href="${data.comment_url}" target="_blank" style="color:#e2e8f0; text-decoration:underline;">View comment</a></div>`
    );
    btn.innerHTML = '<i class="ti ti-check"></i> Posted';
  } catch(e) {
    document.getElementById('result-area').insertAdjacentHTML('afterbegin',
      `<div class="fetch-status-err">⚠️ ${esc(e.message || e)}</div>`
    );
    btn.innerHTML = '<i class="ti ti-brand-github"></i> Post review to GitHub';
  }
  btn.disabled = false;
}

function esc(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}