/**
 * iPhone-viewport voice check for Blocks for Samaya.
 *
 * The first clip's audio.play() runs inside the tap, and that promise fulfills.
 * Nothing speaks or plays before the tap. Web Speech stays unused when the
 * clips load. Kannada words, the tower, and Together still work.
 *
 *   node tests/audio-iphone.mjs
 */
import { createServer } from 'node:http';
import { readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit, devices } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
};

const mp3Requests = [];
const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  if (extname(url.pathname) === '.mp3') mp3Requests.push(url.pathname);
  const path = normalize(join(root, decodeURIComponent(url.pathname)));
  if (!path.startsWith(root)) {
    res.writeHead(403);
    res.end();
    return;
  }
  try {
    const body = await readFile(path);
    res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream' });
    res.end(body);
  } catch (err) {
    res.writeHead(err && err.code === 'ENOENT' ? 404 : 500);
    res.end();
  }
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port + '/index.html';
const iphone = devices['iPhone 13'];

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

async function arm(page) {
  await page.addInitScript(() => {
    window.__speaks = [];
    window.__plays = [];
    window.__utterances = [];
    window.__audioContexts = 0;
    window.__intervals = [];
    window.__resumes = 0;
    const origInterval = window.setInterval.bind(window);
    window.setInterval = function (fn, ms) {
      window.__intervals.push(ms);
      return origInterval(fn, ms);
    };
    window.__maxAudible = 0;
    window.__audiblePairs = [];
    origInterval(function () {
      var live = [];
      document.querySelectorAll('audio').forEach(function (el) {
        if (!el.paused && el.volume > 0 && !el.muted) live.push(el.getAttribute('data-line') || '');
      });
      if (live.length > window.__maxAudible) window.__maxAudible = live.length;
      if (live.length > 1 && window.__audiblePairs.length < 8) window.__audiblePairs.push(live.slice());
    }, 16);
    ['AudioContext', 'webkitAudioContext'].forEach((name) => {
      const Orig = window[name];
      if (typeof Orig !== 'function') return;
      window[name] = function WrappedAudio() {
        window.__audioContexts += 1;
        return new Orig(...arguments);
      };
      window[name].prototype = Orig.prototype;
    });
    const origPlay = HTMLAudioElement.prototype.play;
    HTMLAudioElement.prototype.play = function () {
      const rec = {
        line: this.getAttribute('data-line'),
        muted: this.muted,
        volume: this.volume,
        during: !!(window.event && /^(click|pointerup|pointerdown|touchend|touchstart)$/.test(window.event.type)),
        settled: 'pending',
      };
      window.__plays.push(rec);
      let pendingPlay;
      try {
        pendingPlay = origPlay.apply(this, arguments);
      } catch (err) {
        rec.settled = 'throw ' + (err && err.name);
        throw err;
      }
      if (pendingPlay && pendingPlay.then) {
        pendingPlay.then(function () { rec.settled = 'ok'; }, function (err) {
          rec.settled = 'err ' + (err && err.name);
        });
      } else rec.settled = 'ok';
      return pendingPlay;
    };
    const tapped = new WeakSet();
    function tapSynth() {
      const synth = window.speechSynthesis;
      if (!synth || tapped.has(synth)) return;
      try {
        const orig = synth.speak.bind(synth);
        synth.speak = function (utterance) {
          const text = String(utterance && utterance.text);
          window.__speaks.push(text);
          window.__utterances.push({
            text,
            lang: utterance && utterance.lang,
            rate: utterance && utterance.rate,
            t: performance.now(),
          });
          return orig.apply(this, arguments);
        };
        if (synth.resume) {
          const origResume = synth.resume.bind(synth);
          synth.resume = function () {
            window.__resumes += 1;
            return origResume.apply(this, arguments);
          };
        }
        tapped.add(synth);
      } catch (err) {
        window.__armError = String(err);
      }
    }
    tapSynth();
    window.setInterval(tapSynth, 20);
  });
}

const SCENE_NAMES = ['earth-we-live.mp3', 'day-night-ajji.mp3', 'moon-goes-around.mp3', 'try-flashlight.mp3'];
const SCENE_LINES = ['We live on Earth.', 'Day and night.', 'The Moon goes around.', 'Try a flashlight and a ball.'];

function ignoreScene404(errors) {
  return errors.filter((msg) => {
    if (/earth-we-live|day-night-ajji|moon-goes-around|try-flashlight/.test(msg) && /404/.test(msg)) return false;
    if (/Failed to load resource/i.test(msg) && /404/.test(msg)) return false;
    return true;
  });
}

async function openPhone(browser, beforeGoto) {
  const extra = await browser.newPage({ ...iphone });
  const errors = [];
  extra.on('pageerror', (err) => errors.push(err.message));
  extra.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/Failed to load resource/i.test(text) && /404/.test(text)) return;
    errors.push(text);
  });
  extra.on('response', (res) => {
    if (res.status() < 400) return;
    if (res.status() === 404 && /earth-we-live|day-night-ajji|moon-goes-around|try-flashlight/.test(res.url())) return;
    errors.push(res.status() + ' ' + res.url());
  });
  await arm(extra);
  if (beforeGoto) await beforeGoto(extra);
  await extra.goto(base, { waitUntil: 'load' });
  return { extra, errors };
}

async function reachEight(page) {
  assert(await page.locator('#where-earth').count() === 0, 'scene button before counting');
  assert(await page.locator('#earth-scene').count() === 0, 'scene open before counting');
  for (let n = 0; n < 7; n++) await page.locator('#add-one').click();
  assert((await page.locator('#numeral').textContent()) === '8', 'scene test did not reach 8');
  assert(await page.locator('#where-earth').count() === 1, 'scene button missing at 8');
}

async function checkCancelGap() {
  const browser = await webkit.launch({ headless: true });
  const { extra, errors } = await openPhone(browser);
  try {
    await extra.evaluate(() => {
      document.querySelectorAll('audio').forEach((el) => el.setAttribute('data-broken', '1'));
      const synth = window.speechSynthesis;
      window.__speaking = false;
      window.__speechLog = [];
      Object.defineProperty(synth, 'speaking', {
        configurable: true,
        get() { return window.__speaking; },
      });
      Object.defineProperty(synth, 'pending', {
        configurable: true,
        get() { return false; },
      });
      synth.cancel = () => {
        window.__speechLog.push({ type: 'cancel', t: performance.now() });
        window.__speaking = false;
      };
      synth.speak = (utterance) => {
        window.__speechLog.push({
          type: 'speak',
          t: performance.now(),
          text: String(utterance.text),
          lang: utterance.lang,
        });
        window.__speaking = true;
      };
    });
    await extra.locator('#blocks .cube').click();
    await extra.waitForFunction(() => window.__speechLog.some((item) => item.type === 'speak' && item.text === 'Mercury, one'));
    const quiet = await extra.evaluate(() => window.__speechLog.slice());
    assert(quiet.some((item) => item.type === 'speak' && item.text === 'Mercury, one'), 'fallback did not speak Mercury, one');
    assert(!quiet.some((item) => item.type === 'cancel'), 'cancel ran while nothing was speaking');

    await extra.evaluate(() => {
      window.__speaking = true;
      window.__speechLog = [];
    });
    await extra.locator('#add-one').click();
    await extra.waitForFunction(() => window.__speechLog.some((item) => item.type === 'speak'));
    const gap = await extra.evaluate(() => {
      const log = window.__speechLog;
      const cancel = log.find((item) => item.type === 'cancel');
      const speak = log.find((item) => item.type === 'speak');
      return {
        text: speak && speak.text,
        dt: cancel && speak ? speak.t - cancel.t : -1,
        first: log[0] && log[0].type,
      };
    });
    assert(gap.first === 'cancel', 'busy speech was not cancelled before the next line');
    assert(gap.text === '1 and 1 make 2', 'gap spoke ' + gap.text);
    assert(gap.dt >= 60, 'cancel and speak ran in the same turn (' + gap.dt + 'ms)');
    assert(errors.length === 0, 'gap errors ' + errors.join('\n'));
  } finally {
    await extra.close();
    await browser.close();
  }
}

async function checkKannadaFallback() {
  const browser = await webkit.launch({ headless: true });
  const { extra, errors } = await openPhone(browser);
  try {
    await extra.evaluate(() => {
      document.querySelector('audio[data-line="ಒಂದು"]').setAttribute('data-broken', '1');
    });
    await extra.locator('#blocks .cube').click();
    await extra.waitForFunction(() => window.__utterances.some((item) => item.text === 'ಒಂದು'));
    const heard = await extra.evaluate(() => ({
      speaks: window.__speaks.slice(),
      kn: window.__utterances.find((item) => item.text === 'ಒಂದು'),
      resumes: window.__resumes,
      intervals: window.__intervals.slice(),
    }));
    assert(heard.speaks.indexOf('one') === -1, 'english clip fell back to speech');
    assert(heard.kn.lang === 'kn-IN', 'kannada lang ' + heard.kn.lang);
    assert(Math.abs(heard.kn.rate - 0.85) < 0.02, 'kannada rate ' + heard.kn.rate);
    assert(heard.resumes >= 1, 'speech keepalive resume did not run');
    assert(heard.intervals.indexOf(8000) !== -1, 'speech keepalive interval missing');
    assert(errors.length === 0, 'kannada errors ' + errors.join('\n'));
  } finally {
    await extra.close();
    await browser.close();
  }
}

async function checkRapidPlanets() {
  const browser = await webkit.launch({ headless: true });
  const { extra, errors } = await openPhone(browser);
  try {
    await extra.locator('#add-one').click();
    await extra.waitForFunction(() => window.__plays.some((item) => item.line === '1 and 1 make 2' && item.settled === 'ok'));
    await extra.evaluate(() => {
      document.querySelectorAll('audio').forEach((el) => {
        try { el.pause(); } catch (err) {}
        el.muted = true;
        el.volume = 0;
      });
      window.__maxAudible = 0;
      window.__audiblePairs = [];
    });
    await extra.locator('[data-planet="mercury"]').click();
    await extra.locator('[data-planet="venus"]').click();
    await extra.waitForFunction(() => {
      const venus = document.querySelector('audio[data-line="Venus, two"]');
      const kn2 = document.querySelector('audio[data-line="ಎರಡು"]');
      const mercury = document.querySelector('audio[data-line="Mercury, one"]');
      const kn1 = document.querySelector('audio[data-line="ಒಂದು"]');
      if (!venus || !kn2) return false;
      const audible = (el) => !!(el && !el.paused && el.volume > 0 && !el.muted);
      if (audible(mercury) || audible(kn1)) return false;
      const held = !venus.paused && venus.volume > 0 && !kn2.paused && kn2.volume === 0 && !kn2.muted;
      const followed = venus.paused && audible(kn2);
      return held || followed;
    });
    const after = await extra.evaluate(() => {
      const venus = document.querySelector('audio[data-line="Venus, two"]');
      const audible = (el) => !!(el && !el.paused && el.volume > 0 && !el.muted);
      if (venus && !venus.paused) {
        venus.pause();
        venus.dispatchEvent(new Event('ended'));
      }
      const live = [...document.querySelectorAll('audio')].filter(audible).map((el) => el.getAttribute('data-line'));
      return {
        live,
        said: document.getElementById('said').textContent,
        kn: document.getElementById('kannada').textContent,
        numeral: document.getElementById('numeral').textContent,
        max: window.__maxAudible,
        pairs: window.__audiblePairs.slice(),
        venusDuring: window.__plays.some((item) => item.line === 'Venus, two' && !item.muted && item.during && item.settled === 'ok'),
        kn2Played: window.__plays.some((item) => item.line === 'ಎರಡು' && !item.muted),
      };
    });
    assert(after.venusDuring, 'venus did not play inside the tap');
    assert(after.kn2Played, 'kannada two did not start');
    assert(after.said === 'Venus, two', 'said ' + after.said);
    assert(after.kn === 'ಎರಡು', 'kannada showed ' + after.kn);
    assert(after.numeral === '2', 'rapid taps changed the tower');
    assert(after.live.length === 1 && after.live[0] === 'ಎರಡು', 'after venus, heard ' + after.live.join(', '));
    assert(after.max <= 1, 'mercury and venus overlapped ' + JSON.stringify(after.pairs));
    assert(errors.length === 0, 'rapid planet errors ' + errors.join('\n'));
  } finally {
    await extra.close();
    await browser.close();
  }
}

async function checkToddlerStress() {
  const browser = await webkit.launch({ headless: true });
  const { extra, errors } = await openPhone(browser);
  try {
    await extra.locator('#blocks .cube').click();
    await extra.locator('#add-one').click();
    await extra.locator('[data-planet="mercury"]').click();
    await extra.locator('[data-planet="venus"]').click();
    await extra.locator('#back').click();
    const leaked = await extra.evaluate(() => {
      const venus = document.querySelector('audio[data-line="Venus, two"]');
      const kn2 = document.querySelector('audio[data-line="ಎರಡು"]');
      const kn1 = document.querySelector('audio[data-line="ಒಂದು"]');
      if (venus) {
        try { venus.pause(); } catch (err) {}
        venus.dispatchEvent(new Event('ended'));
      }
      if (kn1) kn1.dispatchEvent(new Event('ended'));
      const audible = (el) => !!(el && !el.paused && el.volume > 0 && !el.muted);
      const live = [...document.querySelectorAll('audio')].filter(audible).map((el) => el.getAttribute('data-line'));
      return {
        live,
        numeral: document.getElementById('numeral').textContent,
        kn2hold: !!(kn2 && kn2._hold),
      };
    });
    assert(leaked.numeral === '1', 'back during a clip left ' + leaked.numeral);
    assert(leaked.live.length === 0, 'held kannada leaked after back ' + leaked.live.join(', '));
    assert(!leaked.kn2hold, 'kannada two kept its silent hold');

    await extra.locator('#next').click();
    assert((await extra.locator('#numeral').textContent()) === 'Together', 'together after the mash');
    await extra.locator('#fact-4 .join').click();
    await extra.waitForFunction(() => window.__plays.some((item) => item.line === '2 and 2 make 4' && !item.muted && item.during && item.settled === 'ok'));
    await extra.locator('#back').click();
    const left = await extra.evaluate(() => {
      const join = document.querySelector('audio[data-line="2 and 2 make 4"]');
      if (join) {
        try { join.pause(); } catch (err) {}
        join.dispatchEvent(new Event('ended'));
      }
      const audible = (el) => !!(el && !el.paused && el.volume > 0 && !el.muted);
      return {
        live: [...document.querySelectorAll('audio')].filter(audible).map((el) => el.getAttribute('data-line')),
        numeral: document.getElementById('numeral').textContent,
      };
    });
    assert(left.numeral === '1', 'back from together left ' + left.numeral);
    assert(left.live.length === 0, 'together clip leaked after back ' + left.live.join(', '));

    await extra.locator('#next').click();
    await extra.locator('#fact-5 .join').click();
    await extra.waitForFunction(() => window.__plays.some((item) => item.line === '3 and 2 make 5' && !item.muted && item.during && item.settled === 'ok'));
    const end = await extra.evaluate(() => ({
      max: window.__maxAudible,
      pairs: window.__audiblePairs.slice(),
    }));
    assert(end.max <= 1, 'stress overlap ' + JSON.stringify(end.pairs));
    assert(errors.length === 0, 'stress errors ' + errors.join('\n'));
  } finally {
    await extra.close();
    await browser.close();
  }
}

async function checkSceneMissing() {
  const browser = await webkit.launch({ headless: true });
  const { extra, errors } = await openPhone(browser, async (page) => {
    for (const name of SCENE_NAMES) {
      await page.route('**/voice/' + name, (route) => route.fulfill({ status: 404, body: '' }));
    }
  });
  try {
    await reachEight(extra);
    const before = await extra.evaluate(() => window.__speaks.slice());
    await extra.locator('#where-earth').click();
    await extra.waitForFunction(() => window.__audioContexts >= 1 && document.getElementById('earth-scene'));
    assert(await extra.locator('#earth-scene [data-scene-earth]').count() === 1, 'missing clip hid the earth');
    assert(await extra.locator('[data-sun]').count() === 1, 'missing clip hid the sun');
    assert(await extra.locator('[data-place="seattle"]').count() === 1, 'missing clip hid Seattle');
    assert((await extra.locator('#said').textContent()) === '', 'missing clip wrote on the sky');
    await extra.locator('[data-earth-hit]').click();
    await extra.locator('[data-moon]').click();
    await extra.waitForFunction(() => {
      const card = document.getElementById('final-card');
      return card && getComputedStyle(card).display !== 'none';
    });
    const after = await extra.evaluate(() => ({
      speaks: window.__speaks.slice(),
      said: document.getElementById('said').textContent,
      step: document.getElementById('earth-scene').getAttribute('data-step'),
      chimes: window.__audioContexts,
    }));
    assert(after.speaks.length === before.length, 'missing scene clip used a robot voice: ' + after.speaks.join(' | '));
    assert(!after.speaks.some((text) => SCENE_LINES.indexOf(text) !== -1), 'scene line was spoken: ' + after.speaks.join(' | '));
    assert(after.said === '', 'said "' + after.said + '"');
    assert(after.chimes >= 1, 'missing clip did not chime');
    assert(after.step === '4', 'card step ' + after.step);
    assert(await extra.locator('#final-card [data-flashlight]').count() === 1, 'flashlight hid when the clip was missing');
    assert(await extra.locator('#final-card [data-ball]').count() === 1, 'ball hid when the clip was missing');
    assert(ignoreScene404(errors).length === 0, 'missing errors ' + errors.join('\n'));
    console.log('missing scene clip: picture stays, soft chime, no robot voice');
  } finally {
    await extra.close();
    await browser.close();
  }
}

async function checkSceneRapid() {
  const browser = await webkit.launch({ headless: true });
  const seed = await readFile(join(root, 'voice/and-7-1-8.mp3'));
  const longPath = '/tmp/scene-long-test.mp3';
  await writeFile(longPath, Buffer.concat(Array.from({ length: 8 }, () => seed)));
  const { extra, errors } = await openPhone(browser, async (page) => {
    for (const name of SCENE_NAMES) {
      await page.route('**/voice/' + name, (route) => route.fulfill({
        path: longPath,
        contentType: 'audio/mpeg',
      }));
    }
  });
  try {
    await reachEight(extra);
    await extra.evaluate(() => {
      window.__maxAudible = 0;
      window.__audiblePairs = [];
    });
    await extra.locator('#where-earth').click({ force: true });
    await extra.evaluate(() => {
      document.querySelector('[data-earth-hit]').click();
      document.querySelector('[data-earth-hit]').click();
      document.querySelector('[data-moon]').click();
    });
    await extra.waitForFunction(() => window.__plays.some((item) => item.line === 'Try a flashlight and a ball.' && item.settled !== 'pending'));
    await extra.waitForTimeout(120);
    const heard = await extra.evaluate((lines) => ({
      max: window.__maxAudible,
      pairs: window.__audiblePairs.slice(),
      speaks: window.__speaks.slice(),
      plays: window.__plays.filter((item) => lines.indexOf(item.line) !== -1 && !item.muted),
    }), SCENE_LINES);
    assert(heard.plays.length >= 3, 'rapid scene taps did not start clips ' + JSON.stringify(heard.plays));
    assert(heard.plays.some((item) => item.during && item.settled === 'ok'), 'no scene clip played inside a tap');
    assert(heard.max <= 1, 'scene clips overlapped ' + JSON.stringify(heard.pairs));
    assert(!heard.speaks.some((text) => SCENE_LINES.indexOf(text) !== -1), 'rapid scene used speech ' + heard.speaks.join(' | '));
    assert(ignoreScene404(errors).length === 0, 'rapid scene errors ' + errors.join('\n'));
    console.log('scene rapid taps: max audible ' + heard.max + ', clips ' + heard.plays.length);
  } finally {
    await unlink(longPath).catch(() => {});
    await extra.close();
    await browser.close();
  }
}

const TEXT_EXT = new Set(['.html', '.md', '.mjs', '.js', '.css', '.json', '.txt', '.svg']);
async function walkFiles(dir, out) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) await walkFiles(full, out);
    else out.push(full);
  }
}

const pageErrors = [];
const consoleErrors = [];

const browser = await webkit.launch({ headless: true });
const page = await browser.newPage({ ...iphone });
page.on('pageerror', (err) => pageErrors.push(err.message));
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('response', (res) => {
  if (res.status() >= 400) pageErrors.push(res.status() + ' ' + res.url());
});

try {
  const repoFiles = [];
  await walkFiles(root, repoFiles);
  const banned = String.fromCharCode(115, 112, 111, 111, 110);
  const bannedHits = [];
  for (const file of repoFiles) {
    if (file.toLowerCase().includes(banned)) bannedHits.push(file);
    if (!TEXT_EXT.has(extname(file))) continue;
    const text = (await readFile(file, 'utf8')).toLowerCase();
    if (text.includes(banned)) bannedHits.push(file);
  }
  assert(bannedHits.length === 0, 'banned word found: ' + bannedHits.join(', '));
  const voiceNames = (await readdir(join(root, 'voice'))).filter((name) => name.endsWith('.mp3'));
  assert(voiceNames.length === 33, 'voice files on disk: ' + voiceNames.length);
  for (let n = 1; n <= 8; n++) assert(voiceNames.indexOf('kn-' + n + '.mp3') !== -1, 'missing kn-' + n + '.mp3');
  const indexHtml = await readFile(join(root, 'index.html'), 'utf8');
  const readme = await readFile(join(root, 'README.md'), 'utf8');
  assert(indexHtml.includes('--navy:#0c1730'), 'navy palette missing');
  assert(indexHtml.includes('--gold:#e4c56a'), 'gold palette missing');
  assert(!/beige|purple/i.test(indexHtml), 'beige or purple slipped into the page');
  for (let n = 1; n <= 8; n++) assert(indexHtml.includes('voice/kn-' + n + '.mp3'), 'kannada clip ' + n + ' dropped');
  assert(/1–8|1-8/.test(readme), 'README does not say 1–8');
  assert(readme.includes('Neptune'), 'README does not name Neptune');
  assert(readme.includes('recorded clips'), 'README does not say recorded clips');
  assert(!/1–5|1-5/.test(readme), 'README still says 1–5');
  assert(!/own voice/.test(readme), 'README still says the phone voice');
  console.log('banned-word matches: 0');
  console.log('voice files: ' + voiceNames.length + ' (kn-1 … kn-8 present)');
  console.log('design locks: navy/gold space palette, no beige or purple, README 1–8 recorded clips');

  await arm(page);
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const before = await page.evaluate(() => ({
    speaks: window.__speaks.slice(),
    plays: window.__plays.length,
    audioContexts: window.__audioContexts,
  }));
  assert(before.speaks.length === 0, 'spoke before the tap: ' + before.speaks.join(' | '));
  assert(before.plays === 0, 'audio.play before the tap');
  assert(before.audioContexts === 0, 'AudioContext before the tap');
  assert((await page.locator('#kannada').textContent()) === 'ಒಂದು', 'kannada one');
  assert(await page.locator('#blocks .cube').count() === 1, 'tower is not one');
  const allowedCold = new Set(['mercury-one.mp3', 'kn-1.mp3', 'and-1-1-2.mp3']);
  const coldMp3s = [...new Set(mp3Requests)];
  const armed = await page.evaluate(() => [...document.querySelectorAll('audio')].filter((el) => el.getAttribute('src')).map((el) => el.getAttribute('src')));
  console.log('cold mp3 requests (' + coldMp3s.length + '): ' + (coldMp3s.join(', ') || '(none)'));
  console.log('cold armed src (' + armed.length + '): ' + (armed.join(', ') || '(none)'));
  assert(coldMp3s.length < 33, 'cold load fetched ' + coldMp3s.length + ' of 33 mp3s');
  coldMp3s.forEach((path) => {
    assert(allowedCold.has(path.split('/').pop()), 'cold load fetched ' + path);
  });
  assert(armed.length <= allowedCold.size, 'cold load armed ' + armed.length + ' clips: ' + armed.join(', '));
  armed.forEach((src) => {
    assert(allowedCold.has(src.split('/').pop()), 'armed unexpected clip ' + src);
  });
  const firstResources = await page.evaluate(() => performance.getEntriesByType('resource').map((entry) => entry.name));
  SCENE_NAMES.forEach((name) => {
    assert(!coldMp3s.some((path) => path.endsWith(name)), 'first page load fetched ' + name);
    assert(!armed.some((src) => src.endsWith(name)), 'first page load armed ' + name);
    assert(!firstResources.some((url) => url.indexOf(name) !== -1), 'first page load resource ' + name);
    assert(indexHtml.includes('voice/' + name), 'scene clip path missing from the page: ' + name);
  });
  assert(await page.locator('audio[data-scene-asset]').count() === 0, 'scene audio was created on first load');
  assert(await page.locator('audio[data-line]').count() === 33, 'clip elements missing before the tap');

  await page.locator('#blocks .cube').click();
  await page.waitForFunction(() => {
    const plays = window.__plays;
    if (!plays.length || plays.some((item) => item.settled === 'pending')) return false;
    const one = plays.find((item) => item.line === 'Mercury, one' && !item.muted);
    const kn = plays.find((item) => item.line === 'ಒಂದು' && !item.muted);
    return one && one.during && one.settled === 'ok' && kn && kn.settled === 'ok';
  });
  const first = await page.evaluate(() => ({
    speaks: window.__speaks.slice(),
    rejected: window.__plays.filter((item) => item.settled.indexOf('err') === 0 || item.settled.indexOf('throw') === 0),
    one: window.__plays.find((item) => item.line === 'Mercury, one' && !item.muted),
    audioContexts: window.__audioContexts,
  }));
  assert(first.one && first.one.during && first.one.settled === 'ok', 'mercury play ' + JSON.stringify(first.one));
  assert(first.audioContexts === 0, 'AudioContext during the first tap');
  assert(first.rejected.length === 0, 'play rejected ' + JSON.stringify(first.rejected));
  assert(first.speaks.length === 0, 'fell back to speech ' + first.speaks.join(' | '));
  const firstSrc = await page.evaluate(() => window.__plays.filter((item) => !item.muted).map((item) => {
    const el = [...document.querySelectorAll('audio')].find((node) => node.getAttribute('data-line') === item.line);
    return { line: item.line, src: (el && el.getAttribute('src')) || '', during: item.during, settled: item.settled };
  }));
  console.log('first tap plays: ' + JSON.stringify(firstSrc));
  assert(firstSrc[0] && firstSrc[0].line === 'Mercury, one' && firstSrc[0].src.indexOf('mercury-one.mp3') !== -1, 'first clip ' + JSON.stringify(firstSrc[0]));
  assert(firstSrc[1] && firstSrc[1].line === 'ಒಂದು' && firstSrc[1].src.indexOf('kn-1.mp3') !== -1, 'kannada follow ' + JSON.stringify(firstSrc[1]));

  await page.locator('#add-one').click();
  await page.waitForFunction(() => window.__plays.some((item) => item.line === '1 and 1 make 2' && !item.muted && item.during && item.settled === 'ok'));
  assert((await page.locator('#numeral').textContent()) === '2', 'did not grow the tower');
  assert((await page.locator('#kannada').textContent()) === 'ಎರಡು', 'kannada two');
  assert(await page.locator('#blocks .cube').count() === 2, 'tower is not two');

  await page.locator('#next').click();
  assert((await page.locator('#numeral').textContent()) === 'Together', 'together title');
  assert((await page.locator('#world-text').textContent()) === 'Tap one to count.', 'together hint');
  await page.locator('#fact-4 .token').first().click();
  await page.waitForFunction(() => window.__plays.some((item) => item.line === 'one' && !item.muted && item.during && item.settled === 'ok'));
  assert(await page.locator('#fact-4').getAttribute('data-joined') === 'false', 'counting a star joined the group');
  await page.locator('#fact-5 .ship').nth(2).click();
  await page.waitForFunction(() => window.__plays.some((item) => item.line === 'three' && !item.muted && item.during && item.settled === 'ok'));
  await page.locator('#fact-4 .join').click();
  await page.waitForFunction(() => window.__plays.some((item) => item.line === '2 and 2 make 4' && !item.muted && item.during && item.settled === 'ok'));

  const after = await page.evaluate(() => ({
    speaks: window.__speaks.slice(),
    rejected: window.__plays.filter((item) => item.settled.indexOf('err') === 0 || item.settled.indexOf('throw') === 0),
    pending: window.__plays.filter((item) => item.settled === 'pending').length,
  }));
  assert(after.rejected.length === 0, 'later play rejected ' + JSON.stringify(after.rejected));
  assert(after.pending === 0, 'plays still pending');
  assert(after.speaks.length === 0, 'later speech fallback ' + after.speaks.join(' | '));
  assert(await page.locator('audio[data-line]').count() === 33, 'voice clips were dropped');
  assert(pageErrors.length === 0, 'page errors ' + pageErrors.join('\n'));
  assert(consoleErrors.length === 0, 'console errors ' + consoleErrors.join('\n'));

  await page.locator('#back').click();
  assert((await page.locator('#numeral').textContent()) === '2', 'together did not return to two');
  const added = ['2 and 1 make 3', '3 and 1 make 4', '4 and 1 make 5', '5 and 1 make 6', '6 and 1 make 7', '7 and 1 make 8'];
  for (const phrase of added) {
    await page.locator('#add-one').click();
    await page.waitForFunction((expected) => window.__plays.some((item) => item.line === expected && !item.muted && item.during && item.settled === 'ok'), phrase);
  }
  assert((await page.locator('#numeral').textContent()) === '8', 'tower did not reach eight');
  assert((await page.locator('#kannada').textContent()) === 'ಎಂಟು', 'kannada eight');
  await page.locator('[data-planet="uranus"]').click();
  await page.waitForFunction(() => window.__plays.some((item) => item.line === 'Uranus, seven' && !item.muted && item.during && item.settled === 'ok'));
  await page.locator('[data-planet="neptune"]').click();
  await page.waitForFunction(() => window.__plays.some((item) => item.line === 'Neptune, eight' && !item.muted && item.during && item.settled === 'ok'));
  const planetSpeech = await page.evaluate(() => ({
    speaks: window.__speaks.slice(),
    audioContexts: window.__audioContexts,
  }));
  assert(planetSpeech.speaks.length === 0, 'planet names fell back to speech ' + planetSpeech.speaks.join(' | '));
  assert(planetSpeech.audioContexts === 0, 'AudioContext after planet taps');
  assert(pageErrors.length === 0, 'page errors after planets ' + pageErrors.join('\n'));
  assert(consoleErrors.length === 0, 'console errors after planets ' + consoleErrors.join('\n'));

  const overlap = await page.evaluate(() => ({ max: window.__maxAudible, pairs: window.__audiblePairs.slice() }));
  assert(overlap.max <= 1, 'two clips audible ' + JSON.stringify(overlap.pairs));
  console.log('max audible clips: ' + overlap.max);
  await page.evaluate(() => {
    document.querySelectorAll('audio').forEach((el) => {
      try { el.pause(); } catch (err) {}
    });
  });
  SCENE_NAMES.forEach((name) => {
    assert(!mp3Requests.some((path) => path.endsWith(name)), 'scene asset fetched before the scene: ' + name);
  });
  assert(await page.locator('#earth-scene').count() === 0, 'earth scene opened during counting');
  await checkCancelGap();
  await checkKannadaFallback();
  await checkRapidPlanets();
  await checkToddlerStress();
  await checkSceneMissing();
  await checkSceneRapid();
  console.log('audio iphone passed');
} catch (err) {
  console.error('audio iphone failed');
  console.error(err);
  const dump = await page.evaluate(() => ({
    speaks: window.__speaks,
    plays: window.__plays,
  })).catch(() => null);
  console.error(JSON.stringify(dump, null, 2));
  console.error('page', pageErrors);
  console.error('console', consoleErrors);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
