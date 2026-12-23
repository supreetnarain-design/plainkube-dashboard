/* A small simulated cluster. It copies how Kubernetes behaves for the cases a beginner meets:
   scheduling, image pulls, crash loops, memory limits, service ports and rolling updates. */
const IMAGES = {
  'hello-web':     { tags: ['1.0', '1.1'], port: 8080, mem: 48,  about: 'A page that says hello', boot: ['Reading settings', 'Listening on port 8080'] },
  'shop-api':      { tags: ['2.0', '2.1'], port: 3000, mem: 120, needs: 'DATABASE_URL', about: 'Lists products; needs a database address', boot: ['Reading settings', 'Connected to database', 'Listening on port 3000'] },
  'photo-resizer': { tags: ['1.4'],        port: 5000, mem: 220, about: 'Shrinks photos; needs plenty of memory', boot: ['Loading image library', 'Listening on port 5000'] }
};
const NODES = [{ name: 'machine-1', cpu: 2000 }, { name: 'machine-2', cpu: 2000 }];

class Cluster {
  constructor() { this.apps = []; this.trail = []; this.online = true; this.clock = 0; }
  list(space) { return this.apps.filter(a => a.space === space); }
  get(space, name) { return this.apps.find(a => a.space === space && a.name === name); }
  cmd(text, why) { this.trail.unshift({ text, why, at: new Date() }); this.trail.length = Math.min(60, this.trail.length); }
  hash() { return Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 5).padEnd(5, 'x'); }
  event(a, text, raw, bad) { const e = a.events[0]; if (e && e.raw === raw) { e.n++; e.at = new Date(); return; } a.events.unshift({ text, raw, bad: !!bad, n: 1, at: new Date() }); a.events.length = Math.min(30, a.events.length); }

  create(space, spec) {
    const a = { space, name: spec.name, spec: { ...spec, env: { ...spec.env } }, gen: 1, set: this.hash(), pods: [], events: [], history: [], good: null };
    this.apps.push(a); this.event(a, `You asked for ${spec.copies} ${spec.copies === 1 ? 'copy' : 'copies'}`, `ScalingReplicaSet: Scaled up replica set ${a.name}-${a.set} to ${spec.copies}`);
    for (let i = 0; i < spec.copies; i++) this.addPod(a); return a;
  }
  remove(a) { this.apps = this.apps.filter(x => x !== a); }
  /* image, memory, cpu and settings start a new version; copies and door do not */
  change(a, patch) {
    const next = { ...a.spec, ...patch, env: { ...(patch.env || a.spec.env) } }, roll = ['image', 'tag', 'mem', 'cpu'].some(k => next[k] !== a.spec[k]) || JSON.stringify(next.env) !== JSON.stringify(a.spec.env);
    a.history.push(a.spec); a.spec = next;
    if (roll) { a.gen++; a.set = this.hash(); this.event(a, 'New version started. Old copies stay until new ones work', `ScalingReplicaSet: Scaled up replica set ${a.name}-${a.set} to 1`); }
  }
  used(node) { return this.apps.flatMap(a => a.pods).filter(p => p.node === node).reduce((s, p) => s + p.cpu, 0); }
  addPod(a) { a.pods.push({ id: `${a.name}-${a.set}-${this.hash()}`, gen: a.gen, spec: { ...a.spec }, cpu: a.spec.cpu, node: null, state: 'Pending', t: 0, restarts: 0, ready: false }); }
  fault(s) {
    const im = IMAGES[s.image];
    if (s.cpu > NODES[0].cpu) return 'room'; if (!im || !im.tags.includes(s.tag)) return 'image';
    if (im.needs && !(s.env[im.needs] || '').trim()) return 'setting'; if (s.mem < im.mem) return 'memory'; return null;
  }
  tick() {
    if (!this.online) return; this.clock++;
    for (const a of this.apps) { a.pods.forEach(p => this.step(a, p)); this.reconcile(a); if (this.health(a).ok) a.good = { ...a.spec, env: { ...a.spec.env } }; }
  }
  step(a, p) {
    p.t++; const f = this.fault(p.spec), go = (s, r = false) => { p.state = s; p.t = 0; p.ready = r; };
    if (p.state === 'Pending') {
      const n = NODES.map(n => ({ n: n.name, free: n.cpu - this.used(n.name) })).sort((x, y) => y.free - x.free)[0];
      if (n.free >= p.cpu) { p.node = n.n; go('ContainerCreating'); this.event(a, `A copy was placed on ${n.n}`, `Scheduled: Successfully assigned ${a.space}/${p.id} to ${n.n}`); }
      else this.event(a, 'No machine has enough free processor', `FailedScheduling: 0/${NODES.length} nodes are available: ${NODES.length} Insufficient cpu.`, true);
    } else if (p.state === 'ContainerCreating' && p.t >= 2) {
      if (f === 'image') { go('ErrImagePull'); this.event(a, `Could not download ${p.spec.image}:${p.spec.tag}`, `Failed: Failed to pull image "${p.spec.image}:${p.spec.tag}": not found`, true); }
      else { go('Running', !f); this.event(a, 'A copy started', `Started: Started container ${a.name}`); }
    } else if (p.state === 'ErrImagePull' && p.t >= 2) go('ImagePullBackOff');
    else if (p.state === 'Running' && f && p.t >= 1) { go(f === 'memory' ? 'OOMKilled' : 'Error'); }
    else if ((p.state === 'Error' || p.state === 'OOMKilled') && p.t >= 1) { go('CrashLoopBackOff'); this.event(a, 'A copy keeps stopping, so Kubernetes waits before trying again', `BackOff: Back-off restarting failed container ${a.name} in pod ${p.id}`, true); }
    else if (p.state === 'CrashLoopBackOff' && p.t >= 5 + Math.min(20, p.restarts * 3)) { p.restarts++; go('Running'); }
  }
  reconcile(a) {
    const n = a.spec.copies, now = a.pods.filter(p => p.gen === a.gen), old = a.pods.filter(p => p.gen !== a.gen), drop = p => { a.pods = a.pods.filter(x => x !== p); };
    if (!old.length) { if (now.length < n) this.addPod(a); else if (now.length > n) drop(now.find(p => !p.ready) || now[now.length - 1]); return; }
    const bad = old.find(p => !p.ready); if (bad) return drop(bad);
    if (now.length < n && now.every(p => p.ready) && a.pods.length <= n) this.addPod(a);
    if (a.pods.filter(p => p.ready).length > n || (now.length >= n && now.every(p => p.ready))) drop(old[0]);
  }
  health(a) {
    const im = IMAGES[a.spec.image], ready = a.pods.filter(p => p.ready).length, n = a.spec.copies, now = a.pods.filter(p => p.gen === a.gen);
    let cause = null; const f = this.fault(a.spec);
    if (f && now.some(p => /BackOff|Err|OOM/.test(p.state) || (p.state === 'Pending' && p.t > 1) || p.restarts)) cause = f;
    else if (now.some(p => p.state === 'Pending' && p.t > 2)) cause = 'room';
    else if (!f && im && a.spec.open && a.spec.target !== im.port && ready) cause = 'port';
    const settled = now.length === n && a.pods.length === n && ready === n;
    return { ready, n, cause, ok: settled && !cause, busy: !settled && !cause, serving: a.spec.open && ready > 0 && im && a.spec.target === im.port };
  }
  logs(p) {
    const im = IMAGES[p.spec.image]; if (!p.node || /Creating|Pull|Pending/.test(p.state)) return null; const f = this.fault(p.spec);
    if (f === 'setting') return ['Reading settings', `Error: ${im.needs} is not set`, 'Exiting with code 1'];
    if (f === 'memory') return [im.boot[0], 'Processing first request'];
    return im.boot;
  }
}
const yaml = s => `apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${s.name || 'my-app'}
spec:
  replicas: ${s.copies}
  selector:
    matchLabels: { app: ${s.name || 'my-app'} }
  template:
    metadata:
      labels: { app: ${s.name || 'my-app'} }
    spec:
      containers:
        - name: ${s.name || 'my-app'}
          image: ${s.image}:${s.tag}
          resources:
            requests: { cpu: ${s.cpu}m, memory: ${s.mem}Mi }
            limits: { memory: ${s.mem}Mi }${Object.entries(s.env).filter(e => e[1]).map(([k, v], i) => `${i ? '' : '\n          env:'}\n            - { name: ${k}, value: ${JSON.stringify(v)} }`).join('')}${s.open ? `
---
apiVersion: v1
kind: Service
metadata:
  name: ${s.name || 'my-app'}
spec:
  selector: { app: ${s.name || 'my-app'} }
  ports:
    - { port: 80, targetPort: ${s.target} }` : ''}`;
