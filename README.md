<div align="center">

<img src="favicon.svg" width="88" alt="">

# My Travel Timeline

**Turn your Google Maps Timeline into a vertical video of every trip you made in a year.**

[![Open the app](https://img.shields.io/badge/open_the_app-ffd23f?style=for-the-badge)](https://www.miguelbrandao.me/my-travel-timeline/)
[![Vibe coded](https://img.shields.io/badge/vibe_coded-%E2%9C%A8-a04dff?style=for-the-badge)](https://en.wikipedia.org/wiki/Vibe_coding)
[![MIT license](https://img.shields.io/badge/license-MIT-3ddc5a?style=for-the-badge)](LICENSE)

<img src="docs/preview.gif" width="320" alt="Animated preview with made-up trips: coloured routes appear over a dark satellite map while a kilometre counter climbs to 13,654 km and a bar grows for each month">

<sub>Sample data, sped up 2.5×</sub>

</div>

## Features

- 🗺️ **Every trip on a satellite map**, each in its own colour, with a camera that follows you
- 🔢 **Running kilometre counter**, plus totals by means of transport
- 📊 **Your year in twelve bars**: one per month, growing with the kilometres you travel
- 🎬 **MP4 export** at 1080×1920, ready for Reels, Stories or TikTok
- 🔒 **Private**: your file is read in your browser and never uploaded
- 🌍 **Portuguese and English**, following your browser's language, with a switch to change it

## How to use it

1. **Export your Timeline** on your phone:

   | Phone | Where |
   |---|---|
   | Android | Settings › Location › Location services › Timeline › Export Timeline data |
   | iPhone | Google Maps › profile picture › Settings › Location and privacy › Export Timeline data |

2. **Open [the app](https://www.miguelbrandao.me/my-travel-timeline/)** in Chrome or Edge and drag in the JSON file.
3. **Adjust** the year, length and title, then click **Export MP4 video**.

No file yet? Click **Try it with sample data**.

> [!NOTE]
> Satellite images come from NASA and EOX, who can see your IP address and which map areas were requested, down to a few kilometres. The video itself can show where you live, so think before you post it.

<details>
<summary>Supported files and offline copy</summary>

- Android export (`semanticSegments`)
- iPhone export (`location-history.json`)
- Old Google Takeout (Semantic Location History; you can pick several months at once)

The app also works without a server: download the repository and double-click `index.html`. You still need internet for the satellite images.

</details>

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
