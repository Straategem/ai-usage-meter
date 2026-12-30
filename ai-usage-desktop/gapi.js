// Gemini API: requests and tokens for each model, from Google Cloud Monitoring.
// This is the one reader that handles a sign-in pass. Google's own tool, gcloud, holds the sign-in and hands over
// an access token that lasts about an hour. It is used for these requests to Google and is never saved or shown.
// Google has no way for other apps to read spend or remaining credit, so there are no amounts of money here.
const body = require('./body');
const DAY = 864e5, HOST = 'https://monitoring.googleapis.com';
const Q = n => `quota/${n}/usage`;
// Each paid or free tier has its own counters, and a project is only ever on one tier at a time.
const COUNTERS = {
  req: ['generate_requests_per_model', 'generate_content_paid_tier_2_requests', 'generate_content_paid_tier_3_requests', 'generate_content_free_tier_requests', 'generate_content_free_plus_tier_request_count',
    'predict_requests_per_model', 'predict_requests_per_model_paid_tier_2', 'predict_requests_per_model_paid_tier_3',
    'predict_long_running_requests_per_model', 'predict_long_running_requests_per_model_paid_tier_2', 'predict_long_running_requests_per_model_paid_tier_3'].map(Q),
  in: ['generate_content_paid_tier_input_token_count', 'generate_content_paid_tier_2_input_token_count', 'generate_content_paid_tier_3_input_token_count', 'generate_content_free_tier_input_token_count', 'generate_content_free_plus_tier_input_token_count'].map(Q),
  out: ['generate_content_usage_output_token_count'],
};
const fail = (code, message, more) => Object.assign(new Error(message), { code }, more);
const PROJECT = /^[a-z0-9][a-z0-9.:-]{3,80}$/;
const dkey = t => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };

// answers: [{ kind: 'req' | 'in' | 'out', series: timeSeries from Google }], one for each counter.
function parseGapi(answers, now = Date.now()) {
  const models = Object.create(null), days = Object.create(null), today = dkey(now);
  for (const { kind, series } of answers) {
    // One counter can be reported once for each limit it counts towards. Those are the same requests, so take the highest.
    const best = new Map();
    for (const s of series || []) for (const p of s.points || []) {
      const from = Date.parse(p.interval?.startTime), to = Date.parse(p.interval?.endTime), n = Number(p.value?.int64Value ?? p.value?.doubleValue);
      if (!(from <= to) || !Number.isFinite(n) || n < 0) throw fail('odd', "The numbers Google sent don't add up");
      const model = String(s.metric?.labels?.model || 'other').replace(/^models\//, '').slice(0, 60), key = model + ' ' + to, had = best.get(key);
      if (!had || n > had.n) best.set(key, { model, n, day: dkey((from + to) / 2) });
    }
    for (const { model, n, day } of best.values()) {
      if (!n) continue;
      const m = models[model] ||= { model, req: 0, in: 0, out: 0, today: 0 }, d = days[day] ||= { req: 0, in: 0, out: 0 };
      m[kind] += n; d[kind] += n;
      if (kind === 'req' && day === today) m.today += n;
    }
  }
  return { plan: '', limits: [], days, models: Object.values(models).sort((a, b) => b.req - a.req || b.out - a.out) };
}

function address(project, type, kind, now) {
  const start = new Date(now); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - 13);
  const q = new URLSearchParams({
    filter: `metric.type="generativelanguage.googleapis.com/${type}"`,
    'interval.startTime': start.toISOString(), 'interval.endTime': new Date(now).toISOString(),
    'aggregation.alignmentPeriod': '3600s', 'aggregation.perSeriesAligner': 'ALIGN_SUM', 'aggregation.crossSeriesReducer': 'REDUCE_SUM', pageSize: '100000',
  });
  q.append('aggregation.groupByFields', 'metric.label.model');
  if (kind !== 'out') q.append('aggregation.groupByFields', 'metric.label.limit_name');
  return `${HOST}/v3/projects/${encodeURIComponent(project)}/timeSeries?${q}`;
}

// run: runs gcloud with fixed arguments and gives { code, out, json, text }.
async function readGapi(run, project, now = Date.now()) {
  if (!project) {
    const { json, text } = await run(['projects', 'list', '--format=json(projectId,name)']);
    if (!Array.isArray(json)) throw /auth login|active account|credential|reauth/i.test(text) ? fail('signedout', 'Not signed in to Google Cloud') : fail('failed', 'Google did not send your projects just now');
    const projects = json.filter(p => PROJECT.test(p.projectId || '')).map(p => ({ id: p.projectId, name: String(p.name || p.projectId).slice(0, 80) }));
    if (!projects.length) throw fail('none', 'This Google account has no projects');
    if (projects.length > 1) throw fail('project', 'Choose a project', { projects });
    project = projects[0].id;
  }
  if (!PROJECT.test(project)) throw fail('failed', 'That is not a project name');
  const { out } = await run(['auth', 'print-access-token']);
  const pass = out.trim().split(/\r?\n/).pop();
  if (!/^\S{20,}$/.test(pass || '')) throw fail('signedout', 'Not signed in to Google Cloud');
  let asProject = false;
  const get = async (type, kind) => {
    const headers = { authorization: 'Bearer ' + pass, ...(asProject && { 'x-goog-user-project': project }) };
    const r = await fetch(address(project, type, kind, now), { headers, redirect: 'error', signal: AbortSignal.timeout(25000) });
    return { status: r.status, body: await body(r).then(JSON.parse).catch(() => ({})) };
  };
  const check = ({ status, body }) => {
    if (status === 200) return body.timeSeries || [];
    if (status === 404) return []; // Google only knows a counter once it has been used
    if (status === 401) throw fail('signedout', 'Your Google Cloud sign-in has ended');
    const said = JSON.stringify(body.error || '');
    if (/SERVICE_DISABLED|has not been used|is disabled/.test(said)) throw fail('off', 'Cloud Monitoring is turned off for this project', { project });
    if (status === 403) throw fail('denied', "This Google account can't see usage for that project", { project });
    throw fail('failed', `Google did not send the counts just now (${status})`);
  };
  // The first request also shows whether Google wants the project named as the one asking.
  let first = await get(COUNTERS.out[0], 'out');
  if (first.status === 403) { asProject = true; const again = await get(COUNTERS.out[0], 'out'); first = again; }
  const answers = [{ kind: 'out', series: check(first) }];
  answers.push(...await Promise.all(['req', 'in'].flatMap(kind => COUNTERS[kind].map(async type => ({ kind, series: check(await get(type, kind)) })))));
  return { ...parseGapi(answers, now), project };
}
module.exports = { readGapi, parseGapi };
