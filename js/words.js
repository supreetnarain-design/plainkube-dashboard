/* Every explanation in one place, so wording can be tested and changed without touching the logic. */
const STATE = {
  Pending: ['Waiting for a place', 'wait'], ContainerCreating: ['Getting ready', 'wait'], Running: ['Working', 'good'],
  ErrImagePull: ['Can’t download', 'bad'], ImagePullBackOff: ['Can’t download', 'bad'], Error: ['Stopped', 'bad'], OOMKilled: ['Out of memory', 'bad'], CrashLoopBackOff: ['Keeps stopping', 'bad']
};
const TERMS = [
  ['App', 'Deployment', 'Your request: which program, how many copies. Kubernetes keeps working until reality matches it.'],
  ['Copy', 'Pod', 'One running instance of your app. Copies are replaceable: if one stops, another takes its place.'],
  ['Machine', 'Node', 'A computer that copies run on.'], ['Door', 'Service', 'One fixed address that sends visitors to any working copy.'],
  ['Package', 'Container image', 'Your program and everything it needs, with a version tag.'], ['Setting', 'Environment variable', 'A value the app reads when it starts.'],
  ['Space', 'Namespace', 'A separate area of the cluster, with its own apps and permissions.']
];
/* parts: pieces of the real error, each explained */
const CAUSE = {
  image: { tag: 'ImagePullBackOff', title: a => 'The package can’t be found', why: a => `Kubernetes looked for ${a.spec.image}:${a.spec.tag} and there is no package with that exact name and version. The usual reason is a typing mistake in the version.`,
    parts: a => [['Failed to pull image', 'could not download'], [`"${a.spec.image}:${a.spec.tag}"`, 'the name and version you asked for'], ['not found', 'nothing has that name']],
    look: a => `kubectl describe pods -l app=${a.name}`, field: 'tag', ask: 'Which version should it use?', hint: a => IMAGES[a.spec.image] ? `Versions that exist: ${IMAGES[a.spec.image].tags.join(', ')}` : `No package is called ${a.spec.image}. Packages here: ${Object.keys(IMAGES).join(', ')}. Change it under Settings.` },
  setting: { tag: 'CrashLoopBackOff', title: a => 'The app stops because a setting is missing', why: a => `The app starts, looks for ${IMAGES[a.spec.image].needs}, finds nothing and quits. Kubernetes starts it again, so it goes round in a loop. Restarting will not help.`,
    parts: a => [['Error:', 'the app itself wrote this'], [IMAGES[a.spec.image].needs, 'the setting it needs'], ['is not set', 'it has no value']],
    look: a => `kubectl logs deployment/${a.name} --previous`, field: 'env', ask: 'What is the database address?', hint: () => 'For practice, any address works, such as postgres://db:5432/shop' },
  memory: { tag: 'OOMKilled', title: a => 'The app ran out of memory', why: a => `You allowed ${a.spec.mem} MB for each copy. The app went over that limit, so it was stopped straight away. It had no time to write an error, which is why its messages just end.`,
    parts: a => [['Last State: Terminated', 'it was stopped'], ['Reason: OOMKilled', 'OOM means out of memory'], ['Exit Code: 137', 'stopped from outside, not by the app']],
    look: a => `kubectl describe pods -l app=${a.name}`, field: 'mem', ask: 'How much memory should each copy get?', hint: a => `It needs about ${IMAGES[a.spec.image].mem} MB. Leave some spare room.` },
  room: { tag: 'Pending', title: a => 'No machine has room for it', why: a => `Each copy asks for ${a.spec.cpu / 1000} processor cores. Each machine has ${NODES[0].cpu / 1000} in total, and other copies are using some. The copy waits until something fits.`,
    parts: a => [['0/2 nodes are available', 'neither of the 2 machines can take it'], ['Insufficient cpu', 'not enough free processor']],
    look: a => `kubectl describe pods -l app=${a.name}`, field: 'cpu', ask: 'How much processor should each copy ask for?', hint: () => 'Small web apps are fine with 100 to 250 thousandths of a core.' },
  port: { tag: 'Wrong targetPort', title: a => 'Visitors are knocking on the wrong door number', why: a => `All copies work, but the door sends visitors to port ${a.spec.target} while the app listens on ${IMAGES[a.spec.image].port}. Kubernetes shows no error for this, so it is easy to miss.`,
    parts: a => [['connect to port', 'where visitors were sent'], [String(a.spec.target), 'the number on the door'], ['Connection refused', 'nobody is listening there']],
    look: a => `kubectl describe service ${a.name}`, field: 'target', ask: 'Which port does the app listen on?', hint: () => 'The app says so in its messages: “Listening on port …”' }
};
const LESSONS = {
  image: ['The missing package', 'A new version was released, but nothing starts.', { name: 'greeter', image: 'hello-web', tag: '1.O', copies: 2, cpu: 100, mem: 64, open: true, target: 8080, env: {} }],
  setting: ['The app that won’t stay up', 'It starts, stops and starts again.', { name: 'shop', image: 'shop-api', tag: '2.1', copies: 2, cpu: 200, mem: 160, open: true, target: 3000, env: {} }],
  memory: ['The silent stop', 'It stops, and its messages don’t say why.', { name: 'photos', image: 'photo-resizer', tag: '1.4', copies: 1, cpu: 250, mem: 128, open: true, target: 5000, env: {} }],
  room: ['The endless wait', 'One copy never starts, with no crash.', { name: 'greedy', image: 'hello-web', tag: '1.1', copies: 1, cpu: 3000, mem: 64, open: true, target: 8080, env: {} }],
  port: ['Working, but nobody can visit', 'Every copy is fine. The page still won’t open.', { name: 'lobby', image: 'hello-web', tag: '1.1', copies: 2, cpu: 100, mem: 64, open: true, target: 80, env: {} }]
};
