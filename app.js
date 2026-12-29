(function () {
  'use strict';
  const $ = id => document.getElementById(id), { W, H, group } = Renderer;
  const canvas = $('view'), rend = Renderer.create(canvas);
  const MODES = { IN_PASSENGER_VEHICLE: 'Carro', IN_VEHICLE: 'Carro', FLYING: 'Avião', WALKING: 'A pé', RUNNING: 'A correr', CYCLING: 'Bicicleta', IN_BUS: 'Autocarro', IN_TRAIN: 'Comboio',
    IN_SUBWAY: 'Metro', IN_TRAM: 'Elétrico', IN_FERRY: 'Ferry', IN_TAXI: 'Táxi', MOTORCYCLING: 'Mota', IN_RAIL: 'Comboio', BOATING: 'Barco', SAILING: 'Barco', SKIING: 'Esqui', HIKING: 'A pé' };
  const FPS = 30;
  let all = null, scene = null, now = 0, playing = false, job = 0, exporting = null, titleEdited = false, ready = false, loads = 0, reading = false, raf = 0;

  const fail = msg => { $('error').textContent = msg; $('error').hidden = !msg; };
  const status = msg => { $('status').textContent = msg; };
  const tick = () => new Promise(r => setTimeout(r, 30));

  /* ---------- ficheiro ---------- */

  async function open(files) {
    if (!files.length || exporting) return;
    const mine = ++loads;
    reading = true; buttons(); fail('');
    $('dropHint').textContent = 'A ler…';
    await tick();
    try {
      const jsons = [];
      for (const f of files) {
        try { jsons.push(JSON.parse(await f.text())); } catch (e) { throw new Error('JSON'); }
      }
      if (mine !== loads) return;
      reading = false;
      show(jsons, files.length === 1 ? files[0].name : `${files.length} ficheiros`, false);
    } catch (e) {
      if (mine !== loads) return;
      reading = false; buttons();
      $('dropHint').textContent = 'ou arrastá-lo para aqui';
      fail({
        JSON: 'Não foi possível ler este ficheiro como JSON. Se for um .zip, extrai-o primeiro; se vier incompleto, exporta-o de novo.',
        FORMAT: 'Este JSON não parece ser da Linha cronológica do Google Maps. Vê em baixo onde o exportar.',
        RECORDS: 'Este é o ficheiro Records.json, que só traz pontos soltos. Usa a exportação da Linha cronológica feita no telemóvel.',
        EMPTY: 'O ficheiro foi lido, mas não tem deslocações registadas.'
      }[e.message] || 'Ocorreu um erro ao ler o ficheiro: ' + e.message);
      if (!all) $('help').hidden = false;
    }
  }

  function show(jsons, name, demo) {
    const data = Core.parse(jsons);
    if (!data.trips.length) throw new Error('EMPTY');
    all = data;
    const count = new Map();
    for (const t of data.trips) count.set(t.date.y, (count.get(t.date.y) || 0) + 1);
    const years = [...count.keys()].sort((a, b) => b - a);
    $('year').replaceChildren(...years.map(y => new Option(y, y)));
    $('year').value = count.has(2026) ? 2026 : years[0];
    $('dropTitle').textContent = demo ? 'Escolher o meu ficheiro JSON' : name;
    $('dropHint').textContent = demo ? 'ou arrastá-lo para aqui' : 'Escolher outro ficheiro';
    $('drop').classList.add('small');
    $('demoNote').hidden = !demo; $('help').hidden = !demo; $('demo').hidden = demo;
    $('controls').hidden = $('player').hidden = false; $('empty').hidden = true;
    titleEdited = false;
    build();
  }

  /* ---------- preparação ---------- */

  const defaultTitle = () => `As minhas viagens em ${$('year').value}`;

  async function build() {
    const mine = ++job, year = +$('year').value;
    setPlaying(false); setReady(false);
    if (!titleEdited) $('title').value = defaultTitle();
    const trips = Core.project(all.trips.filter(t => t.date.y === year));
    const plan = Core.schedule(trips, +$('duration').value), cam = Core.camera(trips, plan, W, H, FPS);
    scene = { trips, plan, cam, year, title: $('title').value };
    rend.setScene(scene);
    summary(trips, plan);
    status(''); now = 0; $('seek').max = plan.duration;
    $('loading').hidden = false; $('bar').value = 0;
    await Promise.all(['900 20px Lato', '700 20px Lato'].map(f => document.fonts.load(f))).catch(() => {});
    if (mine !== job) return;
    const bad = await Renderer.preload(cam, plan.duration, p => { if (mine === job) $('bar').value = p; }, () => mine !== job);
    if (bad === null || mine !== job) return;
    $('loading').hidden = true; setReady(true);
    if (bad) status(`Faltam ${bad} imagens de satélite (sem ligação ou servidor ocupado). Muda a duração para tentar de novo.`);
    paint(); setPlaying(true);
  }
  function setReady(v) { ready = v; buttons(); }
  function buttons() {
    $('export').disabled = !ready || reading;
    for (const id of ['png', 'play', 'seek']) $(id).disabled = !ready || !!exporting;
    for (const id of ['year', 'duration', 'title', 'file', 'demo']) $(id).disabled = !!exporting;
  }

  function summary(trips, plan) {
    $('summary').textContent = `${group(plan.total)} km em ${group(trips.length)} ${trips.length === 1 ? 'deslocação' : 'deslocações'}`;
    const by = new Map();
    for (const t of trips) {
      const n = t.flight ? 'Avião' : MODES[String(t.type).toUpperCase().replace(/[ -]/g, '_')] || 'Outros';
      const e = by.get(n) || by.set(n, [0, 0]).get(n); e[0]++; e[1] += t.km;
    }
    $('modes').tBodies[0].replaceChildren(...[...by].sort((a, b) => b[1][1] - a[1][1]).slice(0, 6).map(([n, [c, d]]) => {
      const tr = document.createElement('tr');
      for (const s of [n, `${group(c)}×`, `${group(d)} km`]) tr.insertCell().textContent = s;
      return tr;
    }));
  }

  /* ---------- reprodução ---------- */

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
    $('play').textContent = v ? '❚❚' : '▶'; $('play').setAttribute('aria-label', v ? 'Pausar' : 'Reproduzir');
  }

  /* ---------- exportação ---------- */

  function save(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }

  async function encode(onProgress, cancelled) {
    if (!('VideoEncoder' in window)) throw new Error('Este browser não consegue criar MP4. Abre a página no Chrome ou no Edge.');
    let config = null;
    for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
      const c = { codec, width: W, height: H, bitrate: 10e6, framerate: FPS };
      if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; break; }
    }
    if (!config) throw new Error('Este browser não suporta vídeo H.264. Abre a página no Chrome ou no Edge.');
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
    $('export').textContent = 'Cancelar';
    try {
      const blob = await encode(p => status(`A criar o vídeo: ${Math.round(p * 100)}%`), () => me.cancel);
      if (blob) { save(blob, `viagens-${scene.year}.mp4`); status(`Vídeo guardado nas transferências (${(blob.size / 1e6).toFixed(0)} MB).`); window.lastExport = blob; }
      else status('Exportação cancelada.');
    } catch (e) { status('Não foi possível criar o vídeo. ' + e.message); }
    exporting = null;
    buttons();
    $('export').textContent = 'Exportar vídeo MP4';
    now = back; paint();
  }

  /* ---------- eventos ---------- */

  $('file').addEventListener('change', e => { open([...e.target.files]); e.target.value = ''; });
  for (const ev of ['dragenter', 'dragover']) addEventListener(ev, e => { e.preventDefault(); $('drop').classList.add('over'); });
  for (const ev of ['dragleave', 'drop']) addEventListener(ev, e => { e.preventDefault(); $('drop').classList.remove('over'); });
  addEventListener('drop', e => open([...e.dataTransfer.files]));
  $('demo').addEventListener('click', () => { loads++; reading = false; fail(''); show([demoTimeline()], '', true); });
  $('year').addEventListener('change', build);
  $('duration').addEventListener('change', build);
  $('title').addEventListener('input', () => {
    titleEdited = $('title').value !== defaultTitle();
    scene.title = $('title').value; rend.setTitle(scene.title);
    if (ready && !playing) paint();
  });
  $('play').addEventListener('click', () => setPlaying(!playing));
  $('seek').addEventListener('input', () => { setPlaying(false); now = +$('seek').value; paint(); });
  $('export').addEventListener('click', exportVideo);
  $('png').addEventListener('click', () => {
    setPlaying(false); now = scene.plan.duration; paint();
    canvas.toBlob(b => save(b, `viagens-${scene.year}.png`), 'image/png');
  });
})();
