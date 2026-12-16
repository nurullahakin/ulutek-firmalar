# Ulutek Firmaları

A searchable list of the companies on [ulutekpartnerim.com/firmalar](https://ulutekpartnerim.com/firmalar).

## Update the data

```sh
npm install
node scrape.mjs
```

Needs Node 18+. It reads every list page and company profile (~1 min) and writes `data/firmalar.json`.

Companies without a logo get one from their own website, saved in `data/logos/` (SVGs are converted to PNG). Found logos are kept between runs; delete a file to look again, or run only this step with `node logos.mjs`. To fix a wrong pick, add `"slug": "image url"` to `logo-overrides.json`, or `"slug": null` to skip that company.

Sectors are in `data/sectors.json` (`"slug": ["main", "second"]`, keys listed in `app.js`), assigned by hand once. The scraper doesn't touch it; companies missing from it show as "Diğer".

## Run

The page loads the JSON with `fetch`, so it needs a static server:

```sh
python -m http.server
```

Then open http://localhost:8000.

- Search matches names, websites and descriptions, ignoring Turkish letters (`bilisim` finds `Bilişim`).
- Filter by type (Ar-Ge / Kuluçka), by sector, and by missing info (no logo, no website, no description, no phone, logo found on the company site) to check data gaps.
- Hover a card for a moment to preview the company's website. Sites that can't be embedded (blocked, unreachable, erroring) say why; the scraper checks this. The site's own description (its meta description) shows under the preview.
- Light and dark theme follow the system; the moon/sun button at the top switches and remembers it.
- Click a card for the details. `#slug` in the URL opens that company directly.

## Screenshot

![screenshot](screenshot.png)
