/**
 * Every counting screen and every together state, on phone viewports.
 *
 *   node tests/screens.mjs
 */
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright';

const root = fileURLToPath(new URL('..', import.meta.url));
const shots = '/opt/cursor/artifacts';
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.mp3': 'audio/mpeg',
  '.svg': 'image/svg+xml',
};

const COUNTS = [
  { n: 1, kn: 'ಒಂದು', en: 'one' },
  { n: 2, kn: 'ಎರಡು', en: 'two' },
  { n: 3, kn: 'ಮೂರು', en: 'three' },
  { n: 4, kn: 'ನಾಲ್ಕು', en: 'four' },
  { n: 5, kn: 'ಐದು', en: 'five' },
  { n: 6, kn: 'ಆರು', en: 'six' },
  { n: 7, kn: 'ಏಳು', en: 'seven' },
  { n: 8, kn: 'ಎಂಟು', en: 'eight' },
];
const PLANETS = [
  { id: 'mercury', name: 'Mercury', mark: 'crater', min: 4 },
  { id: 'venus', name: 'Venus', mark: 'swirl', min: 3 },
  { id: 'earth', name: 'Earth', mark: 'continent', min: 2 },
  { id: 'mars', name: 'Mars', mark: 'polar', min: 1 },
  { id: 'jupiter', name: 'Jupiter', mark: 'spot', min: 1 },
  { id: 'saturn', name: 'Saturn', mark: 'ring', min: 2 },
  { id: 'uranus', name: 'Uranus', mark: 'ring', min: 2 },
  { id: 'neptune', name: 'Neptune', mark: 'band', min: 3 },
];
const FILLS = {
  gold: '#e4c56a',
  ice: '#8fb4d4',
  coral: '#e07a5f',
  mint: '#5eaea0',
};
const SPLIT = {
  4: { kind: 'star', count: 4, piles: [2, 2], tones: ['gold', 'gold', 'ice', 'ice'], line: '2 and 2' },
  5: { kind: 'rocket', count: 5, piles: [3, 2], tones: ['coral', 'coral', 'coral', 'mint', 'mint'], line: '3 and 2' },
};

const viewports = [
  { name: '390x844', width: 390, height: 844, shot: true },
  { name: '375x667', width: 375, height: 667 },
  { name: '320x700', width: 320, height: 700 },
  { name: '844x390', width: 844, height: 390 },
  { name: '667x375', width: 667, height: 375 },
  { name: '700x320', width: 700, height: 320 },
];

function assert(cond, message) {
  if (!cond) throw new Error(message);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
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

async function audit(page, label) {
  const problems = await page.evaluate(() => {
    function shown(el) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0.5 && rect.height > 0.5;
    }
    function clipped(el) {
      const rect = el.getBoundingClientRect();
      let left = rect.left;
      let top = rect.top;
      let right = rect.right;
      let bottom = rect.bottom;
      let node = el.parentElement;
      while (node) {
        const style = getComputedStyle(node);
        const clips = (value) => value === 'hidden' || value === 'auto' || value === 'scroll' || value === 'clip';
        const box = node.getBoundingClientRect();
        if (clips(style.overflowX)) {
          left = Math.max(left, box.left);
          right = Math.min(right, box.right);
        }
        if (clips(style.overflowY)) {
          top = Math.max(top, box.top);
          bottom = Math.min(bottom, box.bottom);
        }
        node = node.parentElement;
      }
      left = Math.max(0, left);
      top = Math.max(0, top);
      right = Math.min(window.innerWidth, right);
      bottom = Math.min(window.innerHeight, bottom);
      return right - left < rect.width - 1 || bottom - top < rect.height - 1;
    }
    const problems = [];
    const nodes = [];
    const selectors = ['#numeral', '#kannada', '#en', '#said', '#back', '#next', '#world-text', '.planet-art', '.planet-name', '#add-one', '.rocket', '.token', '.join', '.fact-num', '.fact-line', '.and', '#where-earth', '.done-word'];
    selectors.forEach((sel) => {
      document.querySelectorAll(sel).forEach((el, index) => {
        if (!shown(el)) return;
        const text = (el.textContent || '').trim();
        if ((sel === '#kannada' || sel === '#en' || sel === '#said') && !text) return;
        nodes.push({ el, sel, name: text || sel + ' ' + index });
      });
    });
    nodes.forEach((item) => {
      if (clipped(item.el)) problems.push(item.sel + ' "' + item.name + '" is clipped');
      const size = parseFloat(getComputedStyle(item.el).fontSize);
      const text = (item.el.textContent || '').trim();
      if (text && size < 16) problems.push(item.sel + ' "' + item.name + '" is ' + size + 'px');
    });
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i];
        const b = nodes[j];
        if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
        const ra = a.el.getBoundingClientRect();
        const rb = b.el.getBoundingClientRect();
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (w > 1 && h > 1) problems.push(a.sel + ' "' + a.name + '" overlaps ' + b.sel + ' "' + b.name + '"');
      }
    }
    return problems;
  });
  assert(problems.length === 0, label + '\n' + problems.join('\n'));
}

async function assertTypeLock(page, label) {
  const info = await page.evaluate(() => {
    function shown(el) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0.5 && rect.height > 0.5;
    }
    const selectors = ['#numeral', '#kannada', '#en', '#said', '#back', '#next', '#world-text', '.planet-name', '#add-one', '.join', '.fact-num', '.fact-line', '.and', '#where-earth', '.done-word'];
    const sizes = new Set();
    const small = [];
    selectors.forEach((sel) => {
      document.querySelectorAll(sel).forEach((el) => {
        if (!shown(el)) return;
        const text = (el.textContent || '').trim();
        if (!text) return;
        const size = Math.round(parseFloat(getComputedStyle(el).fontSize) * 10) / 10;
        sizes.add(size);
        if (size < 16) small.push(sel + ' "' + text + '" ' + size + 'px');
      });
    });
    return {
      sizes: [...sizes].sort((a, b) => a - b),
      small,
      land: document.documentElement.classList.contains('land'),
      tight: document.documentElement.classList.contains('is-tight'),
    };
  });
  const where = label + (info.land ? ' landscape' : ' portrait') + (info.tight ? ' tight' : '');
  assert(info.small.length === 0, where + ' text under 16px: ' + info.small.join(', '));
  assert(info.sizes.length <= 3 && info.sizes.length > 0, where + ' has ' + info.sizes.length + ' text sizes (' + info.sizes.join(', ') + 'px)');
}

async function assertLand(page) {
  const ok = await page.evaluate(() => {
    const land = window.innerHeight < 520 && window.innerWidth > window.innerHeight;
    return document.documentElement.classList.contains('land') === land;
  });
  assert(ok, 'landscape class does not match the viewport');
}

async function assertCounting(page, n) {
  const info = COUNTS[n - 1];
  assert((await page.locator('#numeral').textContent()) === String(n), 'numeral ' + n);
  assert((await page.locator('#kannada').textContent()) === info.kn, 'kannada for ' + n);
  assert((await page.locator('#en').textContent()) === info.en, 'english for ' + n);
  assert(await page.locator('#screen-number').getAttribute('data-n') === String(n), 'screen ' + n);
  assert(await page.locator('#blocks .cube').count() === n, 'planet count ' + n);
  assert((await page.locator('#next').textContent()) === 'Together', 'counting screen still has a next arrow');
  assert(await page.locator('#next').getAttribute('aria-label') === 'Together', 'together label');
  assert(await page.locator('[aria-label="Next"]').count() === 0, 'a Next control is still on the page');
  assert(await page.locator('button', { hasText: /^›$/ }).count() === 0, 'the next arrow is still a control');
  if (n < 8) {
    assert(await page.locator('#add-one').getAttribute('aria-label') === 'Add one', 'add control on ' + n);
    assert((await page.locator('#add-one').textContent()) === '+', 'add control is not + on ' + n);
    assert(await page.locator('button', { hasText: /^\+$/ }).count() === 1, 'more than one add control');
    assert(await page.locator('#where-earth').count() === 0, 'Where is Earth is reachable before 8, on ' + n);
    assert(await page.locator('#earth-scene').count() === 0, 'earth scene is open before 8, on ' + n);
  } else {
    assert(await page.locator('#add-one').count() === 0, 'screen 8 still offers another planet');
    assert(await page.locator('button', { hasText: /^\+$/ }).count() === 0, 'a plus control is still on screen 8');
    assert((await page.locator('#where-earth').textContent()) === 'Where is Earth?', 'count 8 does not offer Where is Earth');
    assert(await page.locator('#earth-scene').count() === 0, 'earth scene opened before it was chosen');
  }
  const seen = await page.locator('#blocks .cube').evaluateAll((els) => els.map((el) => ({
    id: el.getAttribute('data-planet'),
    name: el.querySelector('.planet-name').textContent,
    marks: {
      crater: el.querySelectorAll('[data-crater]').length,
      swirl: el.querySelectorAll('[data-swirl]').length,
      continent: el.querySelectorAll('[data-continent]').length,
      polar: el.querySelectorAll('[data-polar]').length,
      spot: el.querySelectorAll('[data-spot]').length,
      band: el.querySelectorAll('[data-band]').length,
      ring: el.querySelectorAll('[data-ring]').length,
      tilt: el.querySelectorAll('[data-tilt]').length,
    },
    svg: el.querySelector('svg').outerHTML,
    nameSize: parseFloat(getComputedStyle(el.querySelector('.planet-name')).fontSize),
  })));
  assert(new Set(seen.map((item) => item.svg)).size === seen.length, 'planets share one drawing');
  seen.forEach((item, index) => {
    const planet = PLANETS[index];
    assert(item.id === planet.id, 'order got ' + item.id + ' at ' + index);
    assert(item.name === planet.name, 'label ' + item.name);
    assert(item.marks[planet.mark] >= planet.min, planet.name + ' is missing its ' + planet.mark);
    if (planet.id === 'jupiter') assert(item.marks.band >= 4, 'Jupiter has no bands');
    if (planet.id !== 'saturn' && planet.id !== 'uranus') assert(item.marks.ring === 0, planet.name + ' is wearing rings');
    if (planet.id === 'uranus') {
      assert(item.marks.tilt >= 1, 'Uranus ring is not tilted');
      assert(item.svg.includes('rotate(-26'), 'Uranus ring is level');
      assert(item.svg.includes('#73d0e2'), 'Uranus is not ice blue');
      assert(item.marks.continent === 0, 'Uranus has continents');
    }
    if (planet.id === 'neptune') {
      assert(item.marks.continent === 0, 'Neptune has continents');
      assert(item.svg.includes('#2a4ec0'), 'Neptune is not royal blue');
      assert(item.svg.includes('#0c1c6e'), 'Neptune is missing its deep blue');
    }
    if (planet.id === 'saturn') {
      assert(item.marks.tilt === 0, 'Saturn ring is tilted');
      assert(item.svg.includes('#e6d2a2'), 'Saturn lost its gold ring');
    }
    if (planet.id === 'earth') assert(item.marks.continent >= 2, 'Earth lost its land');
    assert(item.nameSize >= 16, planet.name + ' label is ' + item.nameSize + 'px');
  });
  await assertLand(page);
  await audit(page, 'count ' + n);
  await assertTypeLock(page, 'count ' + n);
}

async function assertFact(page, total, expected) {
  const fact = page.locator('#fact-' + total);
  assert(await fact.getAttribute('data-kind') === expected.kind, total + ' kind');
  assert(await fact.locator('.token').count() === expected.count, total + ' shows ' + await fact.locator('.token').count());
  if (expected.kind === 'star') {
    assert(await fact.locator('.star').count() === expected.count, total + ' stars');
    assert(await fact.locator('.ship').count() === 0, 'rockets leaked into the star fact');
  } else {
    assert(await fact.locator('.ship').count() === expected.count, total + ' rockets');
    assert(await fact.locator('.star').count() === 0, 'stars leaked into the rocket fact');
  }
  const piles = await fact.locator('.pile').evaluateAll((els) => els.map((el) => el.querySelectorAll('.token').length));
  assert(JSON.stringify(piles) === JSON.stringify(expected.piles), total + ' groups ' + JSON.stringify(piles));
  const tones = await fact.locator('.token').evaluateAll((els) => els.map((el) => el.getAttribute('data-tone')));
  assert(JSON.stringify(tones) === JSON.stringify(expected.tones), total + ' tones ' + JSON.stringify(tones));
  const fills = await fact.locator('.token').evaluateAll((els) => els.map((el) => {
    const body = el.querySelector('[data-body]');
    const path = body || el.querySelector('path');
    return (path.getAttribute('fill') || '').toLowerCase();
  }));
  const expectFills = expected.tones.map((tone) => FILLS[tone]);
  assert(JSON.stringify(fills) === JSON.stringify(expectFills), total + ' fills ' + JSON.stringify(fills));
  assert(new Set(fills).size === 2, total + ' does not keep two colors');
  assert((await fact.locator('.fact-line').textContent()) === expected.line, total + ' line');
  assert((await fact.locator('.join').textContent()) === (expected.piles.length === 1 ? 'Split' : 'Join'), total + ' join label');
  const problems = await fact.evaluate((el) => {
    const problems = [];
    const pileCenters = [];
    [...el.querySelectorAll('.pile')].forEach((pile, index) => {
      const vertical = getComputedStyle(pile).flexDirection.indexOf('column') === 0;
      const stars = [...pile.querySelectorAll('.token')].map((star) => star.getBoundingClientRect());
      const ordered = stars.slice().sort((a, b) => (vertical ? a.top - b.top : a.left - b.left));
      const gaps = [];
      for (let i = 1; i < ordered.length; i++) {
        const gap = vertical
          ? ordered[i].top - ordered[i - 1].bottom
          : ordered[i].left - ordered[i - 1].right;
        if (gap <= 0.5) problems.push('group ' + index + ' stars overlap');
        gaps.push(gap);
      }
      gaps.forEach((gap) => {
        if (Math.abs(gap - gaps[0]) > 2) problems.push('group ' + index + ' gaps are uneven');
      });
      ordered.forEach((rect) => {
        if (Math.abs(rect.width - ordered[0].width) > 1.5 || Math.abs(rect.height - ordered[0].height) > 1.5) {
          problems.push('group ' + index + ' star sizes differ');
        }
        if (vertical) {
          const mid = (rect.left + rect.right) / 2;
          const mid0 = (ordered[0].left + ordered[0].right) / 2;
          if (Math.abs(mid - mid0) > 2) problems.push('group ' + index + ' stars are not centered');
        } else if (Math.abs(rect.top - ordered[0].top) > 2) {
          problems.push('group ' + index + ' stars are not level');
        }
      });
      const box = pile.getBoundingClientRect();
      pileCenters.push((box.top + box.bottom) / 2);
    });
    pileCenters.forEach((y) => {
      if (Math.abs(y - pileCenters[0]) > 3) problems.push('groups in this fact are not aligned');
    });
    return problems;
  });
  assert(problems.length === 0, 'fact ' + total + ': ' + problems.join('; '));
}

async function assertTogether(page, facts) {
  assert((await page.locator('#numeral').textContent()) === 'Together', 'together title');
  assert(await page.locator('#where-earth').count() === 0, 'Where is Earth is reachable from together');
  assert(await page.locator('#earth-scene').count() === 0, 'earth scene is open on together');
  assert(await page.locator('#blocks').count() === 0, 'planets leaked onto together');
  assert(await page.locator('#next').getAttribute('aria-label') === 'Again', 'reset control');
  assert(await page.locator('#add-one').count() === 0, 'add control is on the addition screen');
  await assertFact(page, 4, facts[4]);
  await assertFact(page, 5, facts[5]);
  const sameSize = await page.evaluate(() => {
    const widths = [...document.querySelectorAll('.token')].map((el) => el.getBoundingClientRect().width);
    return widths.every((width) => Math.abs(width - widths[0]) <= 1.5);
  });
  assert(sameSize, 'stars and rockets are different sizes on one screen');
  await assertLand(page);
  await audit(page, 'together ' + facts[4].line + ' / ' + facts[5].line);
  await assertTypeLock(page, 'together ' + facts[4].line + ' / ' + facts[5].line);
}

const SCENE_FILE = /\/voice\/(earth-we-live|day-night-ajji|moon-goes-around|try-flashlight)\.mp3/;

function sceneUrls(reqs) {
  return reqs.filter((url) => SCENE_FILE.test(url));
}

async function earthGeometry(page) {
  return page.evaluate(() => {
    function rotation(el) {
      const t = getComputedStyle(el).transform;
      if (!t || t === 'none') return 0;
      const matched = t.match(/matrix3d\(([^)]+)\)/) || t.match(/matrix\(([^)]+)\)/);
      const raw = matched[1].split(',').map(Number);
      let deg = Math.atan2(raw[1], raw[0]) * 180 / Math.PI;
      if (deg < 0) deg += 360;
      return deg;
    }
    function translateX(el) {
      const t = getComputedStyle(el).transform;
      if (!t || t === 'none') return 0;
      const matched = t.match(/matrix3d\(([^)]+)\)/) || t.match(/matrix\(([^)]+)\)/);
      const raw = matched[1].split(',').map(Number);
      return matched[0].indexOf('matrix3d') === 0 ? raw[12] : raw[4];
    }
    function midX(selector) {
      const els = document.querySelectorAll(selector);
      let best = null;
      let bestOverlap = -Infinity;
      els.forEach((el) => {
        const rect = el.getBoundingClientRect();
        const overlap = Math.min(rect.right, disk.right) - Math.max(rect.left, disk.left);
        if (overlap > bestOverlap) {
          bestOverlap = overlap;
          best = rect;
        }
      });
      return (best.left + best.right) / 2;
    }
    const turn = document.querySelector('.earth-turn');
    const disk = document.querySelector('.earth-disk').getBoundingClientRect();
    const shade = document.querySelector('[data-shade]').getBoundingClientRect();
    const moon = document.querySelector('[data-moon]').getBoundingClientRect();
    const polar = document.querySelector('[data-polar]').getBoundingClientRect();
    const mid = (disk.left + disk.right) / 2;
    const midY = (disk.top + disk.bottom) / 2;
    return {
      step: document.getElementById('earth-scene').getAttribute('data-step'),
      deg: rotation(turn),
      tx: translateX(turn),
      diskW: disk.width,
      dur: getComputedStyle(turn).transitionDuration.split(',')[0].trim(),
      prop: getComputedStyle(turn).transitionProperty,
      seaX: midX('[data-place="seattle"]'),
      indiaX: midX('[data-place="india"]'),
      polarY: (polar.top + polar.bottom) / 2,
      diskMidY: midY,
      houseRot: rotation(document.querySelector('.house-up')),
      mid,
      shadeLeft: shade.left,
      shadeRight: shade.right,
      shadeMid: (shade.left + shade.right) / 2,
      moonAngle: Math.atan2((moon.top + moon.bottom) / 2 - midY, (moon.left + moon.right) / 2 - mid) * 180 / Math.PI,
      armDeg: rotation(document.querySelector('[data-moon-arm]')),
      faceDeg: rotation(document.querySelector('[data-moon-face]')),
      glow: getComputedStyle(document.querySelector('.earth-disk')).boxShadow !== 'none',
    };
  });
}

async function assertSceneType(page, label) {
  const info = await page.evaluate(() => {
    function shown(el) {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0.5 && rect.height > 0.5;
    }
    const bad = [];
    const fonts = new Set();
    document.querySelectorAll('body *').forEach((el) => {
      if (el.children.length) return;
      if (!shown(el)) return;
      const text = (el.textContent || '').trim();
      if (!text) return;
      const size = Math.round(parseFloat(getComputedStyle(el).fontSize));
      fonts.add(getComputedStyle(el).fontFamily);
      if (size !== 16 && size !== 20 && size !== 32) bad.push('"' + text.slice(0, 48) + '" ' + size + 'px');
    });
    return { bad, fonts: [...fonts] };
  });
  assert(info.bad.length === 0, label + ' text sizes: ' + info.bad.join(', '));
  assert(info.fonts.length <= 2, label + ' fonts: ' + info.fonts.join(' | '));
}

async function assertFullyShown(page, selector, label) {
  const problem = await page.locator(selector).evaluate((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return 'too small';
    let left = rect.left;
    let top = rect.top;
    let right = rect.right;
    let bottom = rect.bottom;
    let node = el.parentElement;
    const clips = (value) => value === 'hidden' || value === 'auto' || value === 'scroll' || value === 'clip';
    while (node) {
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      if (clips(style.overflowX)) {
        left = Math.max(left, box.left);
        right = Math.min(right, box.right);
      }
      if (clips(style.overflowY)) {
        top = Math.max(top, box.top);
        bottom = Math.min(bottom, box.bottom);
      }
      node = node.parentElement;
    }
    left = Math.max(0, left);
    top = Math.max(0, top);
    right = Math.min(window.innerWidth, right);
    bottom = Math.min(window.innerHeight, bottom);
    if (right - left < rect.width - 1 || bottom - top < rect.height - 1) return 'clipped';
    return '';
  });
  assert(!problem, label + ' is ' + problem);
}

function angDist(a, b) {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d;
}

async function assertNoSkyWords(page, label) {
  const skyText = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').trim());
  assert(!/[A-Za-z\u0C80-\u0CFF]/.test(skyText), label + ' has words on the sky: ' + skyText);
  assert((await page.locator('#said').textContent()) === '', label + ' said line is not empty');
  assert(await page.locator('#where-earth').count() === 0, label + ' still shows the scene button');
}

async function assertLightsInside(page, label) {
  const bad = await page.evaluate(() => {
    const problems = [];
    document.querySelectorAll('[data-place]').forEach((house) => {
      const box = house.getBoundingClientRect();
      house.querySelectorAll('[data-lamp]').forEach((lamp) => {
        const rect = lamp.getBoundingClientRect();
        const cx = (rect.left + rect.right) / 2;
        const cy = (rect.top + rect.bottom) / 2;
        if (cx < box.left - 1 || cx > box.right + 1 || cy < box.top - 1 || cy > box.bottom + 1) {
          problems.push(house.getAttribute('data-place'));
        }
      });
    });
    return problems;
  });
  assert(bad.length === 0, label + ' window lights are outside the house: ' + bad.join(', '));
}

async function lampGlow(page) {
  return page.evaluate(() => ({
    sea: parseFloat(getComputedStyle(document.querySelector('[data-lamp="seattle"]')).opacity),
    india: parseFloat(getComputedStyle(document.querySelector('[data-lamp="india"]')).opacity),
  }));
}

async function assertEarthScene(page, viewport, reqs) {
  assert(sceneUrls(reqs).length === 0, 'scene assets fetched before the scene: ' + sceneUrls(reqs).join(', '));
  assert(await page.locator('#where-earth').count() === 0, 'Where is Earth is showing before count 8');
  for (let n = 0; n < 5; n++) await page.locator('#add-one').click();
  await assertCounting(page, 8);
  assert(sceneUrls(reqs).length === 0, 'counting fetched a scene asset');
  await page.locator('#where-earth').click();
  await page.waitForFunction(() => document.getElementById('earth-scene') && document.getElementById('earth-scene').getAttribute('data-step') === '1');
  assert(await page.locator('#blocks').count() === 0, 'counting tower stayed on the earth scene');
  assert(sceneUrls(reqs).length > 0, 'opening the scene did not load its voice');
  const earthPath = await page.locator('#earth-scene [data-continent]').first().getAttribute('d');
  assert(earthPath && earthPath.indexOf('M30 30') === 0, 'scene earth does not match the counting earth');
  assert(await page.locator('#earth-scene [data-ocean]').count() === 1, 'scene earth lost its ocean');
  assert(await page.locator('#earth-scene [data-face]').count() === 0, 'a face is on the earth scene');
  assert(await page.locator('[data-sun]').count() === 1, 'sun missing');
  assert(await page.locator('[data-moon] [data-lit="left"]').count() === 1, 'moon lit half missing');
  await assertNoSkyWords(page, 'day');
  const start = await earthGeometry(page);
  assert(start.glow, 'earth does not glow');
  assert(start.seaX < start.mid - 2, 'seattle did not start on the day side');
  assert(start.indiaX > start.mid + 2, 'india did not start opposite seattle');
  assert(start.polarY > start.diskMidY + 2, 'polar cap is not on the bottom');
  assert(start.houseRot < 8, 'houses are not upright, ' + start.houseRot);
  await assertLightsInside(page, 'day');
  assert(start.moonAngle < -15 && start.moonAngle > -55, 'moon did not start on the upper arc, angle ' + start.moonAngle);
  assert(angDist(start.armDeg, 326) < 16, 'moon arm ' + start.armDeg);
  assert(parseFloat(start.dur) === 0, 'reduced motion still spins (' + start.dur + ')');
  const dayLamps = await lampGlow(page);
  assert(dayLamps.india > 0.8 && dayLamps.sea < 0.4, 'night windows on the wrong house ' + JSON.stringify(dayLamps));
  if (viewport.height > viewport.width) {
    const ratio = await page.evaluate(() => document.querySelector('.earth-disk').getBoundingClientRect().width / window.innerWidth);
    assert(ratio > 0.6 && ratio < 0.7, 'earth is ' + Math.round(ratio * 100) + '% of the phone');
  }
  await assertFullyShown(page, '[data-sun]', 'sun');
  await assertFullyShown(page, '.earth-disk', 'earth');
  await assertFullyShown(page, '[data-place="seattle"]', 'seattle house');
  await assertFullyShown(page, '[data-place="india"]:not([data-wrap])', 'india house');
  await assertFullyShown(page, '[data-moon]', 'moon');
  await audit(page, 'earth step 1');
  await assertSceneType(page, 'earth step 1');
  if (viewport.width === 390) await page.screenshot({ path: join(shots, 'where-earth-day-390.png') });
  if (viewport.width === 320) await page.screenshot({ path: join(shots, 'where-earth-day-320.png') });

  await page.locator('[data-earth-hit]').click();
  const turned = await earthGeometry(page);
  assert(turned.step === '2', 'turn step ' + turned.step);
  assert(turned.deg < 8 || turned.deg > 352, 'earth flipped over, deg ' + turned.deg);
  assert(turned.tx > turned.diskW * 0.4, 'earth did not slide on its axis, tx ' + turned.tx);
  assert(parseFloat(turned.dur) === 0, 'reduced motion spin duration ' + turned.dur);
  assert(turned.seaX > turned.mid + 2, 'seattle ' + turned.seaX + ' is not in the shaded half past ' + turned.mid);
  assert(turned.seaX >= turned.shadeLeft - 1 && turned.seaX <= turned.shadeRight + 1, 'seattle is outside the shade box');
  assert(turned.shadeMid > turned.mid, 'shade is not the right half');
  assert(turned.indiaX < turned.mid - 2, 'india did not move into the light');
  assert(turned.polarY > turned.diskMidY + 2, 'polar cap left the bottom');
  assert(Math.abs(turned.polarY - start.polarY) < 6, 'polar cap moved');
  assert(turned.houseRot < 8, 'houses flipped, ' + turned.houseRot);
  await assertLightsInside(page, 'night');
  const nightLamps = await lampGlow(page);
  assert(nightLamps.sea > 0.8 && nightLamps.india < 0.4, 'seattle windows stayed dark ' + JSON.stringify(nightLamps));
  await assertNoSkyWords(page, 'night');
  await audit(page, 'earth step 2');
  await assertSceneType(page, 'earth step 2');
  if (viewport.width === 390) await page.screenshot({ path: join(shots, 'where-earth-night-390.png') });
  if (viewport.width === 320) await page.screenshot({ path: join(shots, 'where-earth-night-320.png') });

  await page.locator('[data-moon]').click();
  const moved = await earthGeometry(page);
  assert(moved.step === '3', 'moon step ' + moved.step);
  assert(moved.moonAngle < -85 && moved.moonAngle > -130, 'moon angle ' + moved.moonAngle);
  assert(angDist(moved.armDeg, 252) < 16, 'moon arm ' + moved.armDeg);
  const face = moved.faceDeg > 180 ? moved.faceDeg - 360 : moved.faceDeg;
  assert(Math.abs(face - 108) < 16, 'moon face ' + moved.faceDeg);
  await page.waitForFunction(() => document.getElementById('earth-scene').getAttribute('data-step') === '4');
  assert(await page.locator('#final-card [data-flashlight]').count() === 1, 'flashlight missing');
  assert(await page.locator('#final-card [data-ball]').count() === 1, 'ball missing');
  await assertNoSkyWords(page, 'flashlight');
  await audit(page, 'earth card');
  await assertSceneType(page, 'earth card');
  if (viewport.width === 390) await page.screenshot({ path: join(shots, 'where-earth-flashlight-390.png') });
  if (viewport.width === 320) await page.screenshot({ path: join(shots, 'where-earth-flashlight-320.png') });
  await page.evaluate(() => {
    document.querySelectorAll('audio').forEach((el) => el.dispatchEvent(new Event('ended')));
  });
  await page.waitForTimeout(350);
  assert(await page.locator('#earth-scene').getAttribute('data-step') === '4', 'the card advanced when the clip ended');
  assert(await page.locator('#next').isDisabled(), 'a next level is still available');
  await page.locator('#back').click();
  await assertCounting(page, 8);
  assert((await page.locator('#kannada').textContent()) === 'ಎಂಟು', 'kannada eight changed');
  assert(await page.locator('#earth-scene').count() === 0, 'the scene stayed after back');
  if (viewport.width === 390) console.log('where-earth: gated until 8, direct touch, no sky text, seattle in shade');
}

async function assertSpinPlays(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (/Failed to load resource/i.test(text) && /404/.test(text)) return;
    errors.push(text);
  });
  page.on('response', (res) => {
    if (res.status() < 400) return;
    if (res.status() === 404 && SCENE_FILE.test(res.url())) return;
    errors.push(res.status() + ' ' + res.url());
  });
  try {
    await page.goto(base, { waitUntil: 'load' });
    for (let n = 0; n < 7; n++) await page.locator('#add-one').click();
    await page.locator('#where-earth').click();
    const before = await earthGeometry(page);
    const seconds = before.dur.endsWith('ms') ? parseFloat(before.dur) / 1000 : parseFloat(before.dur);
    assert(Math.abs(seconds - 3) < 0.05, 'spin duration ' + before.dur);
    assert(before.prop.indexOf('transform') !== -1, 'spin is not a transform (' + before.prop + ')');
    await page.locator('[data-earth-hit]').click();
    await page.waitForFunction(() => {
      const turn = document.querySelector('.earth-turn');
      const t = getComputedStyle(turn).transform;
      const matched = t.match(/matrix3d\(([^)]+)\)/) || t.match(/matrix\(([^)]+)\)/);
      if (!matched) return false;
      const raw = matched[1].split(',').map(Number);
      const tx = matched[0].indexOf('matrix3d') === 0 ? raw[12] : raw[4];
      const width = document.querySelector('.earth-disk').getBoundingClientRect().width;
      const deg = Math.atan2(raw[1], raw[0]) * 180 / Math.PI;
      return Math.abs(deg) < 8 && tx > width * 0.04 && tx < width * 0.48;
    }, null, { timeout: 2000 });
    await page.waitForFunction(() => {
      const t = getComputedStyle(document.querySelector('.earth-turn')).transform;
      const matched = t.match(/matrix3d\(([^)]+)\)/) || t.match(/matrix\(([^)]+)\)/);
      const raw = matched[1].split(',').map(Number);
      const tx = matched[0].indexOf('matrix3d') === 0 ? raw[12] : raw[4];
      const disk = document.querySelector('.earth-disk').getBoundingClientRect();
      const sea = document.querySelector('[data-place="seattle"]').getBoundingClientRect();
      const polar = document.querySelector('[data-polar]').getBoundingClientRect();
      const mid = (disk.left + disk.right) / 2;
      const seaX = (sea.left + sea.right) / 2;
      const polarY = (polar.top + polar.bottom) / 2;
      const midY = (disk.top + disk.bottom) / 2;
      return tx > disk.width * 0.45 && seaX > mid + 2 && polarY > midY + 2;
    }, null, { timeout: 5000 });
    assert(errors.length === 0, 'spin errors\n' + errors.join('\n'));
    console.log('earth spin: 3s sideways transform, polar cap stays down, seattle in the shade');
  } finally {
    await page.close();
  }
}

async function walk(page, viewport, reqs) {
  const takeShots = viewport.shot;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(base, { waitUntil: 'load' });
  const coldScene = sceneUrls(reqs);
  assert(coldScene.length === 0, 'first page load fetched scene assets: ' + coldScene.join(', '));
  await page.evaluate(() => document.fonts.ready);
  const fontReady = await page.evaluate(() => document.fonts.check('32px "Blocks Kannada"'));
  assert(fontReady, 'Kannada font did not load');

  await assertCounting(page, 1);
  assert(await page.locator('#back').isDisabled(), 'back is active on one');
  await page.locator('[data-planet="mercury"]').click();
  await assertCounting(page, 1);
  assert((await page.locator('#said').textContent()) === 'Mercury, one', 'mercury speech line');
  assert(await page.locator('[data-planet="mercury"]').evaluate((el) => el.classList.contains('counted')), 'mercury did not glow');

  await page.locator('#next').click();
  await assertTogether(page, SPLIT);
  if (takeShots) await page.screenshot({ path: join(shots, 'together-split.png') });

  await page.locator('#fact-4 .token').nth(1).click();
  await assertTogether(page, SPLIT);
  assert(await page.locator('#fact-4 .token.is-lit').count() === 1, 'star tap did not light');
  assert((await page.locator('#said').textContent()) === 'two', 'second star did not count two');
  await page.locator('#fact-5 .token').nth(3).click();
  await assertTogether(page, SPLIT);
  assert((await page.locator('#said').textContent()) === 'one', 'first rocket of the second group did not count one');
  assert(await page.locator('#fact-5 .ship.is-lit').count() === 1, 'rocket tap did not light');

  await page.locator('#back').click();
  await assertCounting(page, 1);

  for (let n = 2; n <= 8; n++) {
    await page.locator('#add-one').click();
    await assertCounting(page, n);
    if (takeShots && n === 8) await page.screenshot({ path: join(shots, 'counting-eight.png') });
  }

  await page.locator('[data-planet="uranus"]').click();
  assert((await page.locator('#said').textContent()) === 'Uranus, seven', 'uranus speech line');
  await page.locator('[data-planet="neptune"]').click();
  assert((await page.locator('#said').textContent()) === 'Neptune, eight', 'neptune speech line');
  await assertCounting(page, 8);

  await page.locator('#next').click();
  await assertTogether(page, SPLIT);

  await page.locator('#fact-4 .join').click();
  const joinedFour = {
    4: { kind: 'star', count: 4, piles: [4], tones: ['gold', 'gold', 'ice', 'ice'], line: '2 and 2 make 4' },
    5: SPLIT[5],
  };
  await assertTogether(page, joinedFour);

  await page.locator('#fact-4 .join').click();
  await assertTogether(page, {
    4: { kind: 'star', count: 4, piles: [2, 2], tones: ['gold', 'gold', 'ice', 'ice'], line: '4 is 2 and 2' },
    5: SPLIT[5],
  });

  await page.locator('#fact-5 .join').click();
  await assertTogether(page, {
    4: { kind: 'star', count: 4, piles: [2, 2], tones: ['gold', 'gold', 'ice', 'ice'], line: '4 is 2 and 2' },
    5: { kind: 'rocket', count: 5, piles: [5], tones: ['coral', 'coral', 'coral', 'mint', 'mint'], line: '3 and 2 make 5' },
  });

  await page.locator('#fact-4 .join').click();
  const both = {
    4: { kind: 'star', count: 4, piles: [4], tones: ['gold', 'gold', 'ice', 'ice'], line: '2 and 2 make 4' },
    5: { kind: 'rocket', count: 5, piles: [5], tones: ['coral', 'coral', 'coral', 'mint', 'mint'], line: '3 and 2 make 5' },
  };
  await assertTogether(page, both);
  if (takeShots) await page.screenshot({ path: join(shots, 'together-joined.png') });

  await page.locator('#fact-5 .ship').nth(4).click();
  assert((await page.locator('#said').textContent()) === 'five', 'joined rockets did not count to five');
  await page.locator('#fact-4 .star').nth(3).click();
  assert((await page.locator('#said').textContent()) === 'four', 'joined stars did not count to four');
  await assertTogether(page, both);

  await page.locator('#back').click();
  await assertCounting(page, 8);
  await page.locator('#next').click();
  await page.locator('#next').click();
  await assertCounting(page, 1);

  await page.locator('#add-one').click();
  await page.locator('#add-one').click();
  await page.locator('#add-one').click();
  await assertCounting(page, 4);
  await page.locator('#next').click();
  await page.locator('#back').click();
  await assertCounting(page, 4);
  await page.locator('#back').click();
  await assertCounting(page, 3);
  await assertEarthScene(page, viewport, reqs);
}

await mkdir(shots, { recursive: true });
const browser = await webkit.launch({ headless: true });
const failures = [];

try {
  for (const viewport of viewports) {
    const page = await browser.newPage({
      viewport: { width: viewport.width, height: viewport.height },
    });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() !== 'error') return;
      const text = msg.text();
      if (/Failed to load resource/i.test(text) && /404/.test(text)) return;
      errors.push(text);
    });
    page.on('response', (res) => {
      if (res.status() < 400) return;
      if (res.status() === 404 && SCENE_FILE.test(res.url())) return;
      errors.push(res.status() + ' ' + res.url());
    });
    const reqs = [];
    page.on('request', (req) => reqs.push(req.url()));
    try {
      await walk(page, viewport, reqs);
      assert(errors.length === 0, 'errors\n' + errors.join('\n'));
      console.log('screens ' + viewport.name + ' passed');
    } catch (err) {
      const file = join(shots, 'fail-' + viewport.name + '.png');
      await page.screenshot({ path: file }).catch(() => {});
      failures.push(viewport.name + ': ' + err.message + '\n(screenshot ' + file + ')');
    } finally {
      await page.close();
    }
  }
  try {
    await assertSpinPlays(browser);
  } catch (err) {
    failures.push('spin: ' + err.message);
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error(failures.join('\n\n'));
  process.exitCode = 1;
} else {
  console.log('all screens passed');
}
