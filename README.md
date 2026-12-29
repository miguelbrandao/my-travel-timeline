# As minhas viagens

Transforma a Linha cronológica do Google Maps num vídeo vertical (1080×1920) com as deslocações de um ano.

1. Abre https://miguelbrandao.github.io/as-minhas-viagens/ no Chrome ou no Edge. Também funciona sem servidor: descarrega o repositório e faz duplo clique em `index.html`.
2. Escolhe ou arrasta o JSON exportado do telemóvel.
3. Ajusta ano, duração e título, e carrega em **Exportar vídeo MP4**.

É preciso internet para as imagens de satélite. O JSON nunca sai do computador.

Formatos aceites: exportação do Android (`semanticSegments`), do iPhone (`location-history.json`) e o antigo Google Takeout (Semantic Location History; podes escolher vários meses de uma vez).

## Como são contados os quilómetros

- Cada deslocação registada pelo Google conta uma vez, com a distância que o Google lhe atribuiu.
- Se essa distância faltar ou for menor do que a linha reta, usa-se o comprimento do percurso.
- Saltos de GPS impossíveis (mais de 1.300 km/h) e deslocações com menos de 50 m são ignorados.
- Os voos são desenhados como arco, porque o Google não regista a rota.

## Para programadores

- `core.js`: leitura, sequência e câmara. `renderer.js`: desenho. `app.js`: página e exportação.
- Testes: `node --test tests/`. Dados do mapa: `node tools/build-data.mjs <pasta>`.

Mapas: NASA Blue Marble; Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (contém dados Copernicus Sentinel modificados, 2016 e 2017), CC BY 4.0. Nomes: GeoNames (CC BY 4.0). Fronteiras: Natural Earth. MP4: mp4-muxer (MIT). Letra: Lato (OFL).
