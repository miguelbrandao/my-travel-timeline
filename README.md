# My Travel Timeline

Turns your Google Maps Timeline into a vertical video (1080×1920) of every trip you made in a year.

1. Open https://www.miguelbrandao.me/my-travel-timeline/ in Chrome or Edge. It also works without a server: download the repository and double-click `index.html`.
2. Choose or drag in the JSON file exported from your phone.
3. Adjust the year, length and title, then click **Export MP4 video**.

You need an internet connection for the satellite images. Your JSON file never leaves your browser.

The page and the video are in Portuguese or English, following your browser's language (English for any other).

Supported formats: the Android export (`semanticSegments`), the iPhone export (`location-history.json`) and the old Google Takeout (Semantic Location History; you can pick several months at once).

## How kilometres are counted

- Each trip Google recorded counts once, with the distance Google gave it.
- If that distance is missing or shorter than the straight line, the length of the path is used.
- Impossible GPS jumps (over 1,300 km/h) and trips under 50 m are ignored.
- Flights are drawn as an arc, because Google does not record the route.

## Development

- `core.js`: parsing, schedule and camera. `renderer.js`: drawing. `app.js`: page and export. `i18n.js`: text in both languages.
- Tests: `node --test tests/`. Map data: `node tools/build-data.mjs <folder>`.

## License

The code is under the [MIT license](LICENSE). Bundled and online resources keep their own terms:

- Satellite images: NASA Blue Marble; Sentinel-2 cloudless – https://s2maps.eu by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016 & 2017), CC BY 4.0.
- Place names: GeoNames, CC BY 4.0. Portuguese names and borders: Natural Earth, public domain.
- mp4-muxer: MIT. Lato font: SIL Open Font License.
