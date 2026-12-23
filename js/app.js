/* PlainKube screens. Parts that change with the cluster live in slots and are redrawn only when their text changes,
   so typing and keyboard focus are never lost. */
{
const $ = s => document.querySelector(s), main = $('#main'), dlg = $('#dlg'), C = new Cluster();
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const term = t => ` <span class="term">${t}</span>`, cmd = t => `<code class="cmd">${esc(t)}</code>`;
let space = 'practice', slots = {}, tab = 'copies', fixed = {}, test = null, pending = null, rows = [], loading = true;
const say = t => { $('#live').textContent = t; };
const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } } };
rows = store.get('pk-tests', []);
const slot = (id, f, tag = 'div', attr = '') => { slots[id] = { f, h: f() }; return `<${tag} data-slot="${id}" ${attr}>${slots[id].h}</${tag}>`; };
function redraw() { for (const id in slots) { const s = slots[id], h = s.f(), e = main.querySelector(`[data-slot="${id}"]`); if (!e || h === s.h) continue; const a = document.activeElement, k = e.contains(a) && a.id; s.h = h; e.innerHTML = h; if (k) document.getElementById(k)?.focus(); } check(); }

/* ---------- status in words ---------- */
function sum(a) {
  const h = C.health(a), n = h.n;
  if (h.cause) return { k: 'bad', w: 'Needs help', t: CAUSE[h.cause].title(a) + (h.ready && h.cause !== 'port' ? '. Older copies are still working' : '') };
  if (h.busy) return { k: 'wait', w: 'Getting ready', t: `You asked for ${n}. ${h.ready} working so far` };
  return { k: 'good', w: 'Working', t: `You asked for ${n} ${n === 1 ? 'copy' : 'copies'}. ${n === 1 ? 'It is' : 'All ' + n + ' are'} working` };
}
const podBtn = (a, p, named) => { const [w, k] = STATE[p.state]; return `<button class="pod ${k === 'good' && !p.ready ? 'wait' : k}" id="p-${p.id}" data-open="${a.name}"><b>${named ? esc(a.name) : 'Copy ' + (a.pods.indexOf(p) + 1)}</b><span>${k === 'good' && !p.ready ? 'Starting' : w}</span><br>${term(p.state)}</button>`; };
function machines(apps, named) {
  const wait = apps.flatMap(a => a.pods.filter(p => !p.node).map(p => podBtn(a, p, named)));
  return `<div class="machines">${NODES.map(n => `<div class="machine"><span>${n.name.replace('-', ' ')}${term('Node')}<span class="mute">${Math.round(C.used(n.name) / n.cpu * 100)}% reserved</span></span><div class="pods">${apps.flatMap(a => a.pods.filter(p => p.node === n.name).map(p => podBtn(a, p, named))).join('') || '<span class="mute">Empty</span>'}</div></div>`).join('')}${wait.length ? `<div><b>Waiting for a machine</b><div class="pods">${wait.join('')}</div></div>` : ''}</div>`;
}

/* ---------- screens ---------- */
const views = {
  apps() {
    if (loading) return `<h1>Asking the cluster what is running</h1><div class="meter" role="progressbar" aria-label="Loading"><i></i></div><p>This usually takes a second or two.</p>`;
    const L = () => C.list(space);
    if (!L().length) return `<h1>Nothing is running yet</h1><p>An app is a program you ask Kubernetes to keep running. Put one online and you will see it placed on a machine here.</p><div class="row"><a href="#deploy"><button class="main" tabindex="-1">Put your first app online</button></a></div>${terms()}`;
    return slot('h', () => { const b = L().filter(a => sum(a).k === 'bad'); return `<h1>${b.length ? `${b.length === 1 ? esc(b[0].name) + ' needs' : b.length + ' apps need'} your help` : 'Everything is working'}</h1>`; }) +
      `<div class="two"><div class="stack"><h2>What runs where</h2>${slot('yard', () => machines(L(), true))}</div><div class="stack"><h2>Your apps</h2>${slot('list', () => `<div class="apps">${L().map(a => { const s = sum(a); return `<div class="app"><h3><a id="a-${a.name}" href="#app-${a.name}">${esc(a.name)}</a>${term('Deployment')}</h3><p>${s.t}.</p><span class="tag ${s.k}">${s.w}</span></div>`; }).join('')}</div>`)}${cmd(`kubectl get deployments,pods -n ${space} -o wide`)}</div></div>${terms()}`;
  },
  app(name) {
    const a = C.get(space, name); if (!a) return `<h1>There is no app called ${esc(name)} here</h1><p>It may have been removed, or it may be in the other space.</p><p><a href="#apps">Back to my apps</a></p>`;
    return `<div class="stack"><a href="#apps">Back to my apps</a><div class="row split">${slot('ah', () => { const s = sum(a); return `<h1>${esc(a.name)}${term('Deployment')}</h1><p><span class="tag ${s.k}">${s.w}</span> ${s.t}.</p>`; })}<div class="row"><button id="less" data-copies="-1">One copy fewer</button><button id="more" data-copies="1">One copy more</button><button id="del" data-act="ask-remove">Remove app</button></div></div></div>
    <div class="two"><div class="stack"><h2>How visitors reach it</h2>${slot('pipe', () => { const h = C.health(a), o = a.spec.open; return `<div class="pipe"><div class="gate ${!o ? 'shut' : h.cause === 'port' ? 'broke' : ''}">${o ? 'Door' : 'No door'}${term('Service')}<small>${o ? `sends to port ${a.spec.target}` : 'only reachable inside'}</small></div><div class="wire ${h.serving ? '' : 'off'}" role="img" aria-label="${h.serving ? 'Connected' : 'Not connected'}"></div>${machines([a])}</div><p style="margin-top:12px">${h.serving ? 'Visitors can open it.' : o ? 'Visitors can’t open it right now.' : 'It has no door, so visitors can’t open it.'}</p>`; })}</div>${slot('fix', () => repair(a))}</div>
    <div class="stack"><div class="tabs" role="tablist">${[['copies', 'Copies'], ['events', 'What happened'], ['logs', 'App messages'], ['settings', 'Settings'], ['file', 'The file']].map(([k, w]) => `<button role="tab" id="t-${k}" data-tab="${k}" aria-selected="${tab === k}">${w}</button>`).join('')}</div>${tab === 'settings' ? settings(a) : slot('tab', () => tabs[tab](a))}</div>`;
  },
  deploy() {
    return `<h1>Put an app online</h1><form id="new" class="two" novalidate><div class="stack">
      <fieldset><legend>What should run?</legend><div class="pick">${Object.entries(IMAGES).map(([k, i], n) => `<label><span class="row"><input type="radio" name="image" value="${k}" ${n ? '' : 'checked'}> ${k}</span><small>${i.about}</small></label>`).join('')}</div>
      <label>Version${term('image tag')}<select name="tag" id="f-tag"></select></label><label id="envbox">Database address${term('DATABASE_URL')}<input name="env" id="f-env" autocomplete="off" placeholder="postgres://db:5432/shop"></label>
      <label>Name your app<input name="name" id="f-name" value="my-site" autocomplete="off"><small>Small letters, numbers and dashes</small></label></fieldset>
      <fieldset><legend>How much of it?</legend><label>Copies${term('replicas')}<input type="number" name="copies" id="f-copies" min="1" max="8" value="2"><small>With two or more, one can stop and visitors won’t notice</small></label><label>Memory for each copy, in MB<input type="number" name="mem" id="f-mem" min="16" max="1024" value="64"></label></fieldset>
      <fieldset><legend>Who can reach it?</legend><label class="check"><input type="checkbox" name="open" id="f-open" checked> Let visitors in${term('Service')}</label><label id="portbox">Port the app listens on${term('targetPort')}<input type="number" name="target" id="f-target" min="1" max="65535"></label></fieldset>
      <div class="row"><button class="main">Put it online</button></div><p id="f-err" class="err" role="alert"></p></div>
      <div class="stack"><h2>Before you press the button</h2><div id="pre"></div><h3>The file Kubernetes gets${term('manifest')}</h3><p class="mute">You never have to write this by hand here, but it changes as you fill in the form.</p><pre id="yaml"></pre></div></form>`;
  },
  practice() {
    return `<h1>Practice repairs</h1><p>Each one starts an app that is broken in a way every beginner meets. Read the clue, fix the cause and watch it recover. Nothing here can do any damage.</p>${slot('les', () => `<div class="lessons">${Object.entries(LESSONS).map(([k, l]) => { const a = C.get('practice', l[2].name); return `<div><div><h2>${l[0]}</h2><p>${l[1]}</p></div>${fixed[k] ? '<span class="tag good">Repaired</span>' : '<span></span>'}<button id="l-${k}" class="${fixed[k] ? '' : 'main'}" data-lesson="${k}">${a ? 'Open it' : fixed[k] ? 'Break it again' : 'Break it'}</button></div>`; }).join('')}</div>`)}`;
  },
  commands() {
    return `<h1>What you did, as commands</h1><p>Every button you press has a kubectl command behind it. When you are ready for the terminal, you will have seen them all.</p>${slot('trail', () => C.trail.length ? `<ul class="ev">${C.trail.map(t => `<li><b>${esc(t.why)}</b><pre>${esc(t.text)}</pre></li>`).join('')}</ul>` : '<p>Nothing yet. Add a copy to an app and its command will show up here.</p>')}`;
  },
  study() {
    return `<h1>Test kit</h1><p>For the person running the usability test. Read the task aloud, press Start and stay quiet. The timer stops when the task is done.</p><div class="two"><div class="stack"><label>Participant code<input id="k-u" value="P1" autocomplete="off"></label><label>Experience<select id="k-x"><option>Never used Kubernetes</option><option>Used Docker</option><option>Used Kubernetes</option></select></label><label>Task<select id="k-t">${TASKS.map((t, i) => `<option value="${i}">${i + 1}. ${t[0]}</option>`).join('')}</select></label><p id="k-r"></p><div class="row"><button class="main" data-act="start">Start</button></div>
      ${pending ? `<div class="fine stack"><h3>${esc(pending.t)}: ${pending.ok ? 'done' : 'not done'}, ${pending.s} s, ${pending.c} clicks</h3><label>How easy was it? 1 is very hard, 5 is very easy<select id="k-e"><option>1</option><option>2</option><option selected>3</option><option>4</option><option>5</option></select></label><label>Issues you observed<input id="k-n" autocomplete="off"></label><div class="row"><button class="main" data-act="save">Save result</button></div></div>` : ''}</div>
      <div class="stack"><h2>Show a special state</h2><div class="row"><button data-act="s-load">Loading</button><button data-act="s-empty">Empty</button><button data-act="s-error">Error in a form</button><button data-act="s-net">${C.online ? 'Connection lost' : 'Reconnect'}</button><button data-act="s-deny">Not allowed</button><button data-act="s-reset">Start over</button></div></div></div>
      <div class="stack"><h2>Results</h2><div class="scroll"><table><thead><tr><th>User<th>Task<th>Success<th>Time<th>Clicks<th>Ease<th>Issues observed</thead><tbody>${rows.length ? rows.map(r => `<tr>${[r.u + ', ' + r.x, r.t, r.ok ? 'Y' : 'N', r.s + ' s', r.c, r.e, r.n || 'None noted'].map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('') : '<tr><td colspan="7">No tests run yet.</td></tr>'}</tbody></table></div><div class="row"><button data-act="copy">Copy results</button><button data-act="clear">Clear results</button></div><p class="mute" id="k-m" role="status">Results stay in this browser.</p></div>`;
  }
};
const terms = () => `<details><summary><b>Seven words worth knowing</b></summary><div class="scroll"><table><thead><tr><th>Here<th>In Kubernetes<th>What it means</thead><tbody>${TERMS.map(t => `<tr><td><b>${t[0]}</b><td>${t[1]}<td>${t[2]}`).join('')}</tbody></table></div></details>`;
function repair(a) {
  const h = C.health(a); if (!h.cause) return h.ok ? `<div class="fine stack"><h2>Nothing to repair</h2><p>What you asked for and what is running are the same. If a copy stops, Kubernetes replaces it without you.</p></div>` : `<div class="stack"><h2>Give it a moment</h2><p>Copies are being placed and started.</p></div>`;
  const c = CAUSE[h.cause], v = c.field === 'env' ? '' : a.spec[c.field], num = ['mem', 'cpu', 'target'].includes(c.field), g = a.good, undo = g && h.cause !== 'port';
  return `<div class="repair"><header><h2>${c.title(a)}</h2>${term(c.tag).replace('class="term"', 'class="term" style="color:#fff"')}</header>
    <section><h3>Why</h3><p>${esc(c.why(a))}</p></section><section><h3>The clue, piece by piece</h3><div class="raw">${c.parts(a).map(p => `<span><code>${esc(p[0])}</code><small>${esc(p[1])}</small></span>`).join('')}</div>${cmd(c.look(a))}</section>
    <section><form id="fixform" data-field="${c.field}" novalidate><label>${c.ask}<input id="fixin" ${num ? 'type="number" min="1"' : ''} value="${esc(v)}" autocomplete="off"><small>${esc(c.hint(a))}</small></label><p class="err" id="fixerr" role="alert"></p><div class="row"><button class="main">Save and try again</button>${undo ? '<button type="button" data-act="undo">Go back to the last working version</button>' : ''}</div></form></section></div>`;
}
const tabs = {
  copies: a => `<div class="scroll"><table><thead><tr><th>Copy${term('Pod')}<th>State<th>Machine<th>Restarts</thead><tbody>${a.pods.map((p, i) => `<tr><td>Copy ${i + 1} ${term(p.id)}<td>${p.state === 'Running' && !p.ready ? 'Starting' : STATE[p.state][0]}${term(p.state)}<td>${p.node ? p.node.replace('-', ' ') : 'Not placed yet'}<td>${p.restarts}`).join('')}</tbody></table></div>${cmd(`kubectl get pods -l app=${a.name} -o wide`)}`,
  events: a => `<ul class="ev">${a.events.map(e => `<li>${e.bad ? '<span class="tag bad">Problem</span> ' : ''}${esc(e.text)}${e.n > 1 ? ` <span class="mute">${e.n} times</span>` : ''}<code class="cmd">${esc(e.raw)}</code></li>`).join('')}</ul>${cmd('kubectl get events --sort-by=.lastTimestamp')}`,
  logs: a => { const p = [...a.pods].reverse().find(p => C.logs(p)); if (!p) return '<p>No messages yet. An app can only write messages after it has started, and no copy has got that far.</p>'; return `<div class="log">${C.logs(p).map(l => `<div>${/^Error/.test(l) ? `<span class="e">${esc(l)}</span>` : esc(l)}</div>`).join('')}</div>${C.fault(p.spec) === 'memory' ? '<p style="margin-top:10px">The messages just end. That often means the app was stopped from outside.</p>' : ''}${cmd(`kubectl logs deployment/${a.name}`)}`; },
  file: a => `<pre>${esc(yaml(a.spec))}</pre>`
};
const settings = a => `<form id="set" class="stack" novalidate style="max-width:520px"><label>Version${term('image tag')}<input name="tag" id="s-tag" value="${esc(a.spec.tag)}" autocomplete="off"></label>${IMAGES[a.spec.image]?.needs ? `<label>Database address${term('DATABASE_URL')}<input name="env" id="s-env" value="${esc(a.spec.env.DATABASE_URL || '')}" autocomplete="off"></label>` : ''}<label>Memory for each copy, in MB<input name="mem" id="s-mem" type="number" value="${a.spec.mem}"></label><label>Processor for each copy, in thousandths of a core${term('millicores')}<input name="cpu" id="s-cpu" type="number" value="${a.spec.cpu}"></label>${a.spec.open ? `<label>Port the door sends to${term('targetPort')}<input name="target" id="s-target" type="number" value="${a.spec.target}"></label>` : ''}<p class="err" id="s-err" role="alert"></p><div class="row"><button class="main">Save changes</button></div></form>`;

/* ---------- moving around ---------- */
const route = () => location.hash.slice(1) || 'apps', current = () => { const r = route(); return r.startsWith('app-') ? C.get(space, r.slice(4)) : null; };
function show(focus = true) {
  const r = route(); slots = {}; main.innerHTML = r.startsWith('app-') ? views.app(r.slice(4)) : (views[r] || views.apps)();
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + (r.startsWith('app-') ? 'apps' : r) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (r === 'deploy') pickImage(); if (r === 'study') { $('#k-r').textContent = TASKS[+$('#k-t').value][1]; } if (focus) { main.focus({ preventScroll: true }); scrollTo(0, 0); } check();
}
addEventListener('hashchange', () => { tab = 'copies'; show(); });
const card = (h, body) => { dlg.innerHTML = `<div class="stack"><h2 id="dlgt">${h}</h2>${body}</div>`; dlg.showModal(); };
function may(verb, a) {
  if (!C.online) { card('Not connected', `<p>Nothing was changed. The dashboard can’t reach the cluster, so wait until it reconnects and try again.</p><div class="row"><button class="main" data-act="close">Close</button></div>`); return false; }
  if (space === 'practice') return true;
  card('You can look here, but not change things', `<p>The live space serves real visitors. Your account is allowed to view it only. This is a permission rule, not a fault.</p>${cmd(`Error from server (Forbidden): deployments.apps "${a?.name || 'website'}" is forbidden: User "learner" cannot ${verb} resource "deployments" in API group "apps" in the namespace "live"`)}<p>Try it in the practice space, or ask whoever runs the cluster.</p><div class="row"><button class="main" data-act="to-practice">Go to practice</button><button data-act="close">Stay here</button></div>`); return false;
}

/* ---------- forms ---------- */
const formSpec = f => { const d = new FormData(f), im = d.get('image'); return { name: d.get('name').trim(), image: im, tag: d.get('tag'), copies: +d.get('copies'), mem: +d.get('mem'), cpu: 100, open: !!d.get('open'), target: +d.get('target'), env: IMAGES[im].needs ? { DATABASE_URL: d.get('env').trim() } : {} }; };
function pickImage() { const f = $('#new'), im = IMAGES[new FormData(f).get('image')]; $('#f-tag').innerHTML = [...im.tags].reverse().map(t => `<option>${t}</option>`).join(''); $('#envbox').hidden = !im.needs; $('#f-target').value = im.port; preview(); }
function preview() {
  const f = $('#new'), s = formSpec(f), im = IMAGES[s.image], w = []; $('#portbox').hidden = !s.open; $('#yaml').textContent = yaml(s);
  if (im.needs && !s.env.DATABASE_URL) w.push('This app needs a database address. Without one it will start and stop again.'); if (s.mem < im.mem) w.push(`${s.mem} MB is probably too little. It needs about ${im.mem} MB.`); if (s.copies === 1) w.push('With one copy, visitors see an error whenever it restarts.'); if (s.open && s.target !== im.port) w.push(`This app usually listens on port ${im.port}.`);
  $('#pre').innerHTML = w.length ? `<ul class="ev">${w.map(x => `<li><span class="tag wait">Check</span> ${x}</li>`).join('')}</ul><p class="mute">You can go ahead anyway and see what happens.</p>` : '<p><span class="tag good">Looks right</span> Nothing stands out as a problem.</p>';
}
const range = (v, a, b, w) => Number.isInteger(v) && v >= a && v <= b ? '' : `${w} must be a whole number from ${a} to ${b}.`;
function bad(p) { if ('tag' in p && !p.tag) return 'Type a version.'; if (p.env && 'DATABASE_URL' in p.env && !p.env.DATABASE_URL) return 'Type a database address. The app stops without it.'; return ('mem' in p && range(p.mem, 16, 2048, 'Memory')) || ('cpu' in p && range(p.cpu, 10, 4000, 'Processor')) || ('target' in p && range(p.target, 1, 65535, 'Port')) || ''; }
function apply(a, p, why) {
  const s = a.spec, n = a.name; const ch = k => k in p && p[k] !== s[k];
  if (ch('tag')) C.cmd(`kubectl set image deployment/${n} ${n}=${s.image}:${p.tag}`, `Changed ${n} to version ${p.tag}`);
  if (p.env && p.env.DATABASE_URL !== s.env.DATABASE_URL) C.cmd(`kubectl set env deployment/${n} DATABASE_URL='${p.env.DATABASE_URL}'`, `Gave ${n} a database address`);
  if (ch('mem')) C.cmd(`kubectl set resources deployment/${n} --requests=memory=${p.mem}Mi --limits=memory=${p.mem}Mi`, `Gave each copy of ${n} ${p.mem} MB`);
  if (ch('cpu')) C.cmd(`kubectl set resources deployment/${n} --requests=cpu=${p.cpu}m`, `Changed how much processor ${n} asks for`);
  if (ch('target')) C.cmd(`kubectl patch service ${n} -p '{"spec":{"ports":[{"port":80,"targetPort":${p.target}}]}}'`, `Pointed the door of ${n} at port ${p.target}`);
  C.change(a, p); say(why || 'Saved. Trying again'); redraw();
}
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target, a = current();
  if (f.id === 'new') { const s = formSpec(f), err = !/^[a-z]([a-z0-9-]*[a-z0-9])?$/.test(s.name) || s.name.length > 40 ? 'The name can use small letters, numbers and dashes, and must start with a letter.' : C.get(space, s.name) ? `You already have an app called ${s.name}. Pick another name.` : range(s.copies, 1, 8, 'Copies') || bad({ mem: s.mem, ...(s.open ? { target: s.target } : {}) }); $('#f-err').textContent = err; if (err) return; if (!may('create', { name: s.name })) return; C.create(space, s); C.cmd(`kubectl apply -f ${s.name}.yaml`, `Put ${s.name} online`); location.hash = 'app-' + s.name; }
  if (f.id === 'fixform') { const k = f.dataset.field, v = $('#fixin').value.trim(), p = k === 'env' ? { env: { ...a.spec.env, DATABASE_URL: v } } : { [k]: k === 'tag' ? v : +v }, err = bad(p) || (k !== 'env' && p[k] === a.spec[k] ? 'That is the value it already has, so nothing would change.' : ''); $('#fixerr').textContent = err; if (!err && may('patch', a)) apply(a, p); }
  if (f.id === 'set') { const d = new FormData(f), p = {}; for (const [k, v] of d) if (k === 'env') p.env = { ...a.spec.env, DATABASE_URL: v.trim() }; else p[k] = k === 'tag' ? v.trim() : +v; const err = bad(p); $('#s-err').textContent = err; if (!err && may('patch', a)) apply(a, p); }
});
document.addEventListener('input', e => { if (e.target.closest('#new')) e.target.name === 'image' ? pickImage() : preview(); if (e.target.id === 'k-t') $('#k-r').textContent = TASKS[+e.target.value][1]; });
$('#space').onchange = e => { space = e.target.value; if (route() === 'apps') show(); else location.hash = 'apps'; };

/* ---------- buttons ---------- */
const acts = {
  close: () => dlg.close(), 'to-practice': () => { dlg.close(); space = $('#space').value = 'practice'; location.hash = 'apps'; show(); },
  'ask-remove': () => { const a = current(); if (may('delete', a)) card(`Remove ${esc(a.name)}?`, `<p>All ${a.spec.copies} ${a.spec.copies === 1 ? 'copy' : 'copies'} and the door will go. Visitors will no longer reach it.</p>${cmd(`kubectl delete deployment,service ${a.name}`)}<div class="row"><button class="main" data-act="remove">Remove it</button><button data-act="close">Keep it</button></div>`); },
  remove: () => { const a = current(); dlg.close(); C.remove(a); C.cmd(`kubectl delete deployment,service ${a.name}`, `Removed ${a.name}`); location.hash = 'apps'; },
  undo: () => { const a = current(); if (!may('patch', a)) return; C.cmd(`kubectl rollout undo deployment/${a.name}`, `Took ${a.name} back to the last working version`); const { tag, mem, cpu, env } = a.good; C.change(a, { tag, mem, cpu, env }); redraw(); },
  's-load': () => { loading = true; location.hash = 'apps'; show(); setTimeout(() => { loading = false; if (route() === 'apps') show(false); }, 1700); },
  's-empty': () => { C.apps = C.apps.filter(a => a.space !== 'practice'); space = $('#space').value = 'practice'; location.hash = 'apps'; }, 's-error': () => { location.hash = 'deploy'; setTimeout(() => { $('#f-name').value = 'My Site!'; $('#new').requestSubmit(); $('#f-err').scrollIntoView({ block: 'center' }); }, 60); },
  's-net': () => { net(!C.online); show(false); }, 's-deny': () => { space = $('#space').value = 'live'; location.hash = 'app-website'; setTimeout(() => may('patch', current()), 60); }, 's-reset': () => { seed(); net(true); location.hash = 'apps'; },
  start: () => { const i = +$('#k-t').value; const u = $('#k-u').value.trim() || 'P?', x = $('#k-x').value; seed(TASKS[i][3]); net(true); pending = null; test = { i, u, x, t0: Date.now(), c: 0 }; bar(); location.hash = TASKS[i][3] ? 'app-' + LESSONS[TASKS[i][3]][2].name : 'apps'; },
  giveup: () => stop(false), save: () => { rows.push({ ...pending, e: $('#k-e').value, n: $('#k-n').value.trim() }); store.set('pk-tests', rows); pending = null; show(); },
  clear: () => { if (!rows.length) return; card('Clear all results?', '<p>This can’t be undone.</p><div class="row"><button class="main" data-act="clear-yes">Clear them</button><button data-act="close">Keep them</button></div>'); }, 'clear-yes': () => { rows = []; store.set('pk-tests', rows); dlg.close(); show(); },
  copy: async () => { const t = ['User\tExperience\tTask\tSuccess (Y/N)\tTime (s)\tClicks\tEase (1-5)\tIssues observed', ...rows.map(r => [r.u, r.x, r.t, r.ok ? 'Y' : 'N', r.s, r.c, r.e, r.n].join('\t'))].join('\n'); try { await navigator.clipboard.writeText(t); $('#k-m').textContent = 'Copied. Paste into Word, Docs or Excel.'; } catch { $('#k-m').textContent = 'The browser blocked copying. Select the table instead.'; } }
};
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (test && e.target.closest('button,a,input,select')) test.c++; if (!b) return; const d = b.dataset;
  if (d.act) acts[d.act](); else if (d.open) { if (route() !== 'app-' + d.open) location.hash = 'app-' + d.open; } else if (d.tab) { tab = d.tab; show(false); $('#t-' + tab).focus(); }
  else if (d.copies) { const a = current(), n = a.spec.copies + +d.copies; if (n < 1 || n > 8) return say('Copies can go from 1 to 8'); if (!may('patch', a)) return; C.change(a, { copies: n }); C.cmd(`kubectl scale deployment/${a.name} --replicas=${n}`, `Asked for ${n} ${n === 1 ? 'copy' : 'copies'} of ${a.name}`); redraw(); }
  else if (d.lesson) { const s = LESSONS[d.lesson][2]; space = $('#space').value = 'practice'; if (!C.get('practice', s.name)) { fixed[d.lesson] = 0; C.create('practice', s); C.cmd(`kubectl apply -f ${s.name}.yaml`, `Started the practice app ${s.name}`); } location.hash = 'app-' + s.name; }
  else if (d.depth) depth(d.depth);
});
document.addEventListener('keydown', e => { if (e.target.getAttribute?.('role') !== 'tab') return; const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!k) return; const t = [...main.querySelectorAll('[role=tab]')]; t[(t.indexOf(e.target) + k + t.length) % t.length].click(); });
function depth(d) { document.body.dataset.depth = d; document.querySelectorAll('#depth button').forEach(b => b.setAttribute('aria-pressed', b.dataset.depth === d)); store.set('pk-depth', d); }
let lost = 0; function net(on) { C.online = on; lost = Date.now(); $('#net').hidden = on; $('#net').textContent = on ? '' : 'Connection to the cluster is lost. You are seeing the last known picture. Your apps may still be running, but changes are off until it reconnects.'; }
addEventListener('offline', () => net(false)); addEventListener('online', () => net(true));

/* ---------- test kit ---------- */
const up = (n, f = () => true) => { const a = C.get('practice', n); return a && C.health(a).ok && f(a); };
const TASKS = [
  ['Put an app online', 'Put the hello-web app online with three copies, so visitors can open it.', () => C.list('practice').some(a => a.name !== 'welcome' && a.spec.image === 'hello-web' && a.spec.copies === 3 && a.spec.open && C.health(a).ok)],
  ['Add a copy', 'The app called welcome is getting busy. Run one more copy of it.', () => up('welcome', a => a.spec.copies === 3)],
  ['Read app messages', 'Find what the welcome app wrote when it started.', () => route() === 'app-welcome' && tab === 'logs'],
  ['Repair a missing package', 'This app does not start. Find out why and repair it.', () => up('greeter'), 'image'],
  ['Repair a crash loop', 'This app keeps stopping. Find out why and repair it.', () => up('shop'), 'setting']
];
function bar() { let b = $('#testbar'); if (!test) return b?.remove(); if (!b) { b = document.createElement('div'); b.id = 'testbar'; b.className = 'row split'; b.style.cssText = 'padding:10px max(20px,4vw);background:var(--ink);color:#fff'; $('#bar').before(b); } b.innerHTML = `<b>Task: ${TASKS[test.i][1]}</b><button data-act="giveup" style="color:var(--ink)">Give up</button>`; }
function stop(ok) { pending = { u: test.u, x: test.x, t: TASKS[test.i][0], ok, s: ((Date.now() - test.t0) / 1000).toFixed(1), c: test.c }; test = null; bar(); say(ok ? 'Task done' : 'Task stopped'); location.hash = 'study'; }
function check() { if (test && TASKS[test.i][2]()) stop(true); }

/* ---------- start ---------- */
function seed(lesson) {
  C.apps = []; C.trail = []; const w = { image: 'hello-web', tag: '1.1', cpu: 100, mem: 64, open: true, target: 8080, env: {} };
  C.create('live', { ...w, name: 'website', copies: 3 }); C.create('practice', { ...w, name: 'welcome', copies: 2 }); C.create('practice', LESSONS[lesson || 'setting'][2]);
  const on = C.online; C.online = true; for (let i = 0; i < 14; i++) C.tick(); C.online = on; space = $('#space').value = 'practice';
}
window.PK = { C, tick: () => { C.tick(); after(); } };
function after() { for (const k in LESSONS) { const a = C.get('practice', LESSONS[k][2].name); if (a && C.health(a).ok && !fixed[k]) { fixed[k] = 1; say(a.name + ' is working'); } } redraw(); }
seed(); depth(String(store.get('pk-depth', '1'))); show(false);
setTimeout(() => { loading = false; if (route() === 'apps') show(false); }, 900);
setInterval(() => { if (!document.hidden && !loading) window.PK.tick(); }, 1000);
}
