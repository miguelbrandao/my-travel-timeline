(function () {
  'use strict';
  const $ = id => document.getElementById(id), { W, H, group } = Renderer;
  const canvas = $('view'), rend = Renderer.create(canvas);
  const MODES = { IN_PASSENGER_VEHICLE: 'car', IN_VEHICLE: 'car', FLYING: 'plane', WALKING: 'walk', HIKING: 'walk', RUNNING: 'run', CYCLING: 'bike', IN_BUS: 'bus', IN_TRAIN: 'train', IN_RAIL: 'train',
    IN_SUBWAY: 'subway', IN_TRAM: 'tram', IN_FERRY: 'ferry', IN_TAXI: 'taxi', MOTORCYCLING: 'moto', BOATING: 'boat', SAILING: 'boat', SKIING: 'ski' };
  const FPS = 30;
  let all = null, scene = null, now = 0, playing = false, job = 0, exporting = null, titleEdited = false, ready = false, loads = 0, reading = false, raf = 0;

  // Messages are kept as functions so they can be shown again in the other language.
  const none = () => '';
  let errorText = none, statusText = none;
  const fail = f => { errorText = f; $('error').textContent = f(); $('error').hidden = f === none; };
  const status = f => { statusText = f; $('status').textContent = f(); };
  const tick = () => new Promise(r => setTimeout(r, 30));

  /* ---------- file ---------- */

  async function open(files) {
    if (!files.length || exporting) return;
    const mine = ++loads;
    reading = true; buttons(); fail(none); dropText();
    await tick();
    try {
      const jsons = [];
      for (const f of files) {
        try { jsons.push(JSON.parse(await f.text())); } catch (e) { throw new Error('JSON'); }
      }
      if (mine !== loads) return;
      reading = false;
      show(jsons, () => files.length === 1 ? files[0].name : T.files(files.length), false);
    } catch (e) {
      if (mine !== loads) return;
      reading = false; buttons();
      dropText();
      fail(() => T.errors[e.message] || T.readError + e.message);
      $('help').hidden = false;
    }
  }

  function show(jsons, name, demo) {
    const data = Core.parse(jsons);
    if (!data.trips.length) throw new Error('EMPTY');
    all = { ...data, demo, name };
    const count = new Map();
    for (const t of data.trips) count.set(t.date.y, (count.get(t.date.y) || 0) + 1);
    const years = [...count.keys()].sort((a, b) => b - a);
    $('year').replaceChildren(...years.map(y => new Option(y, y)));
    $('year').value = count.has(2026) ? 2026 : years[0];
    dropText();
    $('drop').classList.add('small');
    $('demoNote').hidden = !demo; $('help').hidden = !demo; $('demo').hidden = demo;
    $('controls').hidden = $('player').hidden = false; $('empty').hidden = true;
    titleEdited = false;
    build();
  }

  function dropText() {
    $('dropTitle').textContent = !all ? T.choose : all.demo ? T.chooseMine : all.name();
    $('dropHint').textContent = reading ? T.reading : !all || all.demo ? T.drag : T.chooseOther;
  }

  function switchLanguage(lang) {
    setLanguage(lang);
    try { localStorage.setItem('lang', lang); } catch (e) { /* storage blocked: lasts until reload */ }
    dropText(); fail(errorText); status(statusText); playLabel();
    if (!scene) return;
    if (!titleEdited) { $('title').value = defaultTitle(); setTitle(); }
    summary(scene.trips, scene.plan);
    if (ready && !playing) paint();
  }

  /* ---------- preparation ---------- */

  const setTitle = () => { scene.title = $('title').value; rend.setTitle(scene.title); };
  const defaultTitle = () => T.videoTitle($('year').value);

  async function build() {
    const mine = ++job, year = +$('year').value;
    setPlaying(false); setReady(false);
    if (!titleEdited) $('title').value = defaultTitle();
    const trips = Core.project(all.trips.filter(t => t.date.y === year));
    const plan = Core.schedule(trips, +$('duration').value), cam = Core.camera(trips, plan, W, H, FPS);
    scene = { trips, plan, cam, year, title: $('title').value };
    rend.setScene(scene);
    summary(trips, plan);
    status(none); now = 0; $('seek').max = plan.duration;
    $('loading').hidden = false; $('bar').value = 0;
    await Promise.all(['900 20px Lato', '700 20px Lato'].map(f => document.fonts.load(f))).catch(() => {});
    if (mine !== job) return;
    const bad = await Renderer.preload(cam, plan.duration, p => { if (mine === job) $('bar').value = p; }, () => mine !== job);
    if (bad === null || mine !== job) return;
    $('loading').hidden = true; setReady(true);
    if (bad) status(() => T.missing(bad));
    paint(); setPlaying(true);
  }
  function setReady(v) { ready = v; buttons(); }
  function buttons() {
    $('export').disabled = !ready || reading;
    for (const id of ['png', 'play', 'seek']) $(id).disabled = !ready || !!exporting;
    for (const id of ['year', 'duration', 'title', 'file', 'demo']) $(id).disabled = !!exporting;
    for (const b of document.querySelectorAll('[data-lang]')) b.disabled = !!exporting;
  }

  function summary(trips, plan) {
    $('summary').textContent = T.summary(group(plan.total), T.trips(trips.length, group(trips.length)));
    const by = new Map();
    for (const t of trips) {
      const n = T.modes[t.flight ? 'plane' : MODES[String(t.type).toUpperCase().replace(/[ -]/g, '_')] || 'other'];
      const e = by.get(n) || by.set(n, [0, 0]).get(n); e[0]++; e[1] += t.km;
    }
    $('modes').tBodies[0].replaceChildren(...[...by].sort((a, b) => b[1][1] - a[1][1]).slice(0, 6).map(([n, [c, d]]) => {
      const tr = document.createElement('tr');
      for (const s of [n, `${group(c)}×`, `${group(d)} km`]) tr.insertCell().textContent = s;
      return tr;
    }));
  }

  /* ---------- playback ---------- */

  function paint() {
    rend.draw(now);
    $('seek').value = now;
    const s = Math.floor(now); $('clock').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }
  let prev = 0;
  function frame(ts) {
    if (!playing) return;
    now = Math.min(scene.plan.duration, now + Math.max(0, Math.min(0.1, (ts - prev) / 1000))); prev = ts;
    paint();
    if (now >= scene.plan.duration) setPlaying(false); else raf = requestAnimationFrame(frame);
  }
  function setPlaying(v) {
    if (v && !playing) { if (now >= scene.plan.duration) now = 0; prev = performance.now(); raf = requestAnimationFrame(frame); }
    if (!v) cancelAnimationFrame(raf);
    playing = v;
    playLabel();
  }
  function playLabel() { $('play').textContent = playing ? '❚❚' : '▶'; $('play').setAttribute('aria-label', playing ? T.pause : T.play); }

  /* ---------- export ---------- */

  const fileName = ext => [T.file, scene.year, ...(all.demo ? [T.sample] : [])].join('-') + ext;
  function save(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  async function encode(onProgress, cancelled) {
    if (!('VideoEncoder' in window)) throw new Error('noMp4');
    let config = null;
    for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
      const c = { codec, width: W, height: H, bitrate: 10e6, framerate: FPS };
      if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; break; }
    }
    if (!config) throw new Error('noH264');
    const muxer = new Mp4Muxer.Muxer({ target: new Mp4Muxer.ArrayBufferTarget(), video: { codec: 'avc', width: W, height: H, frameRate: FPS }, fastStart: 'in-memory' });
    let error = null;
    const enc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: e => { error = e; } });
    enc.configure(config);
    const n = Math.round(scene.plan.duration * FPS);
    try {
      for (let i = 0; i < n; i++) {
        if (cancelled()) return null;
        rend.draw(i / FPS);
        const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
        enc.encode(f, { keyFrame: i % 60 === 0 }); f.close();
        while (enc.encodeQueueSize > 6 && !error) await new Promise(r => setTimeout(r, 4));
        if (error) throw error;
        if (i % 5 === 0) { onProgress(i / n); await new Promise(r => setTimeout(r)); }
      }
      await enc.flush();
      if (error) throw error;
    } finally { if (enc.state !== 'closed') enc.close(); }
    muxer.finalize();
    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  }

  async function exportVideo() {
    if (exporting) { exporting.cancel = true; return; }
    const me = exporting = { cancel: false }, back = now;
    setPlaying(false);
    buttons();
    $('export').textContent = T.cancel;
    try {
      const blob = await encode(p => status(() => T.creating(Math.round(p * 100))), () => me.cancel);
      if (blob) { save(blob, fileName('.mp4')); status(() => T.saved((blob.size / 1e6).toFixed(0))); window.lastExport = blob; }
      else status(() => T.cancelled);
    } catch (e) { status(() => T.failed + (T[e.message] || e.message)); }
    exporting = null;
    buttons();
    $('export').textContent = T.export;
    now = back; paint();
  }

  /* ---------- events ---------- */

  $('file').addEventListener('change', e => { open([...e.target.files]); e.target.value = ''; });
  for (const ev of ['dragenter', 'dragover']) addEventListener(ev, e => { e.preventDefault(); $('drop').classList.add('over'); });
  for (const ev of ['dragleave', 'drop']) addEventListener(ev, e => { e.preventDefault(); $('drop').classList.remove('over'); });
  addEventListener('drop', e => open([...e.dataTransfer.files]));
  $('demo').addEventListener('click', () => { loads++; reading = false; fail(none); show([demoTimeline()], none, true); });
  $('year').addEventListener('change', build);
  $('duration').addEventListener('change', build);
  $('title').addEventListener('input', () => {
    titleEdited = $('title').value !== defaultTitle();
    setTitle();
    if (ready && !playing) paint();
  });
  for (const b of document.querySelectorAll('[data-lang]')) b.addEventListener('click', () => switchLanguage(b.dataset.lang));
  $('play').addEventListener('click', () => setPlaying(!playing));
  $('seek').addEventListener('input', () => { setPlaying(false); now = +$('seek').value; paint(); });
  $('export').addEventListener('click', exportVideo);
  $('png').addEventListener('click', () => {
    setPlaying(false); now = scene.plan.duration; paint();
    canvas.toBlob(b => save(b, fileName('.png')), 'image/png');
  });
})();
