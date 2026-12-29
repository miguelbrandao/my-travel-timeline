/* Interface and video text. The reader's choice wins, then the browser language, then English. */
(function (root) {
  'use strict';
  const en = {
    title: 'My Travel Timeline', videoTitle: y => `My Travel Timeline ${y}`,
    lead: 'Turn your Google Maps Timeline into a vertical video of every trip you made in a year.',
    choose: 'Choose the JSON file', chooseMine: 'Choose my JSON file', chooseOther: 'Choose another file', drag: 'or drag it here', reading: 'Reading…', files: n => `${n} files`,
    where: 'Where do I export the file?',
    android: 'Settings › Location › Location services › Timeline › Export Timeline data.',
    iphone: 'Google Maps › profile picture › Settings › Location and privacy › Export Timeline data.',
    send: 'Then send the file to this computer.', demo: 'Try it with sample data',
    demoNote: 'You are looking at made-up data. Choose your file to see your own trips.',
    year: 'Year', length: 'Length', videoTitleLabel: 'Title in the video', export: 'Export MP4 video', cancel: 'Cancel', png: 'Save final image',
    privacy: 'Your file is read only in this browser and is never uploaded. Satellite images come from NASA and EOX, who can see your IP address and which map areas were requested.',
    languages: 'Language', canvas: 'Animated map of the trips', empty: 'The video appears here', preparing: 'Preparing the map…', play: 'Play', pause: 'Pause', seek: 'Position in the video',
    errors: {
      JSON: 'This file could not be read as JSON. If it is a .zip, extract it first; if it is incomplete, export it again.',
      FORMAT: 'This JSON does not look like a Google Maps Timeline export. See below where to export it.',
      RECORDS: 'This is Records.json, which only has loose points. Use the Timeline export made on your phone.',
      EMPTY: 'The file was read, but it has no recorded trips.'
    },
    readError: 'Something went wrong while reading the file: ',
    missing: n => `${n} satellite images are missing (offline or server busy). Change the length to try again.`,
    trips: (n, s) => `${s} ${n === 1 ? 'trip' : 'trips'}`, summary: (km, trips) => `${km} km in ${trips}`,
    noMp4: 'This browser cannot create MP4 files. Open the page in Chrome or Edge.', noH264: 'This browser does not support H.264 video. Open the page in Chrome or Edge.',
    creating: p => `Creating the video: ${p}%`, saved: mb => `Video saved to your downloads (${mb} MB).`, cancelled: 'Export cancelled.', failed: 'The video could not be created. ',
    file: 'travels', sample: 'sample-data', thousands: ',', months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    modes: { car: 'Car', plane: 'Plane', walk: 'Walking', run: 'Running', bike: 'Bicycle', bus: 'Bus', train: 'Train', subway: 'Subway', tram: 'Tram', ferry: 'Ferry', taxi: 'Taxi', moto: 'Motorcycle', boat: 'Boat', ski: 'Skiing', other: 'Other' }
  };
  const pt = {
    title: 'As minhas viagens', videoTitle: y => `As minhas viagens em ${y}`,
    lead: 'Transforma a Linha cronológica do Google Maps num vídeo vertical com todas as tuas deslocações de um ano.',
    choose: 'Escolher o ficheiro JSON', chooseMine: 'Escolher o meu ficheiro JSON', chooseOther: 'Escolher outro ficheiro', drag: 'ou arrastá-lo para aqui', reading: 'A ler…', files: n => `${n} ficheiros`,
    where: 'Onde exporto o ficheiro?',
    android: 'Definições › Localização › Serviços de localização › Linha cronológica › Exportar dados da Linha cronológica.',
    iphone: 'Google Maps › fotografia de perfil › Definições › Localização e privacidade › Exportar dados da Linha cronológica.',
    send: 'Depois envia o ficheiro para este computador.', demo: 'Ver com dados de exemplo',
    demoNote: 'Estás a ver dados inventados. Escolhe o teu ficheiro para veres as tuas viagens.',
    year: 'Ano', length: 'Duração', videoTitleLabel: 'Título no vídeo', export: 'Exportar vídeo MP4', cancel: 'Cancelar', png: 'Guardar imagem final',
    privacy: 'O teu ficheiro é lido só neste browser e não é enviado para lado nenhum. As imagens de satélite vêm da NASA e da EOX, que podem ver o teu endereço IP e que zonas do mapa foram pedidas.',
    languages: 'Idioma', canvas: 'Animação das viagens no mapa', empty: 'O vídeo aparece aqui', preparing: 'A preparar o mapa…', play: 'Reproduzir', pause: 'Pausar', seek: 'Posição no vídeo',
    errors: {
      JSON: 'Não foi possível ler este ficheiro como JSON. Se for um .zip, extrai-o primeiro; se vier incompleto, exporta-o de novo.',
      FORMAT: 'Este JSON não parece ser da Linha cronológica do Google Maps. Vê em baixo onde o exportar.',
      RECORDS: 'Este é o ficheiro Records.json, que só traz pontos soltos. Usa a exportação da Linha cronológica feita no telemóvel.',
      EMPTY: 'O ficheiro foi lido, mas não tem deslocações registadas.'
    },
    readError: 'Ocorreu um erro ao ler o ficheiro: ',
    missing: n => `Faltam ${n} imagens de satélite (sem ligação ou servidor ocupado). Muda a duração para tentar de novo.`,
    trips: (n, s) => `${s} ${n === 1 ? 'deslocação' : 'deslocações'}`, summary: (km, trips) => `${km} km em ${trips}`,
    noMp4: 'Este browser não consegue criar MP4. Abre a página no Chrome ou no Edge.', noH264: 'Este browser não suporta vídeo H.264. Abre a página no Chrome ou no Edge.',
    creating: p => `A criar o vídeo: ${p}%`, saved: mb => `Vídeo guardado nas transferências (${mb} MB).`, cancelled: 'Exportação cancelada.', failed: 'Não foi possível criar o vídeo. ',
    file: 'viagens', sample: 'dados-de-exemplo', thousands: '.', months: ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'],
    modes: { car: 'Carro', plane: 'Avião', walk: 'A pé', run: 'A correr', bike: 'Bicicleta', bus: 'Autocarro', train: 'Comboio', subway: 'Metro', tram: 'Elétrico', ferry: 'Ferry', taxi: 'Táxi', moto: 'Mota', boat: 'Barco', ski: 'Esqui', other: 'Outros' }
  };
  const pick = langs => langs.map(l => l.slice(0, 2).toLowerCase()).find(l => l === 'pt' || l === 'en') || 'en';
  if (typeof module !== 'undefined') { module.exports = { en, pt, pick }; return; }

  root.setLanguage = lang => {
    root.LANG = lang;
    root.T = { en, pt }[lang];
    document.documentElement.lang = lang === 'pt' ? 'pt-PT' : 'en';
    document.title = T.title;
    for (const e of document.querySelectorAll('[data-t]')) e.textContent = T[e.dataset.t];
    for (const e of document.querySelectorAll('[data-label]')) e.setAttribute('aria-label', T[e.dataset.label]);
    for (const e of document.querySelectorAll('[data-lang]')) e.setAttribute('aria-pressed', e.dataset.lang === lang);
  };
  let saved = null;
  try { saved = localStorage.getItem('my-travel-timeline:lang'); } catch (e) { /* storage blocked: follow the browser */ }
  setLanguage(pick([saved || '', ...(navigator.languages || [navigator.language])]));
})(typeof window !== 'undefined' ? window : globalThis);
