// Finds logos on company websites for companies without one on ulutekpartnerim.com.
// Saves them to data/logos/<slug>.<ext>. Existing files are reused; delete one to look again.
// logo-overrides.json: { "<slug>": "<image url>" } to force a logo, or null to skip a company.
// Usage: node logos.mjs   (updates data/firmalar.json in place; scrape.mjs also runs this)

import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const DIR = new URL("./data/logos/", import.meta.url);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg", "image/gif": "gif", "image/x-icon": "ico", "image/vnd.microsoft.icon": "ico", "image/avif": "avif" };

/** @param {string} url @param {number} [ms] */
async function fetchWithTimeout(url, ms = 15000) {
    return fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "tr,en" }, signal: AbortSignal.timeout(ms), redirect: "follow" });
}

/** @param {string} tag @param {string} name */
function attr(tag, name) {
    const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
    return m ? (m[2] ?? m[3] ?? m[4] ?? "").replace(/&amp;/g, "&").trim() : "";
}

/**
 * Logo candidates on a page, best first.
 * @param {string} html @param {string} base @param {string} name
 * @returns {{ url?: string, svg?: string, score: number }[]}
 */
export function candidates(html, base, name) {
    /** @type {{ url?: string, svg?: string, score: number }[]} */
    const out = [];
    const abs = (/** @type {string} */ u) => {
        try {
            return new URL(u, base).href;
        } catch {
            return "";
        }
    };
    const nameWord = name.toLowerCase().split(/\s+/)[0].replace(/[^a-z0-9]/g, "");
    const footerAt = html.search(/<footer/i);

    // JSON-LD "logo"
    for (const m of html.matchAll(/"logo"\s*:\s*(?:\{[^}]*?"url"\s*:\s*)?"([^"]+)"/g)) {
        const url = abs(m[1].replace(/\\\//g, "/"));
        out.push({ url, score: /logo|brand/i.test(url) ? 90 : 30 });
    }

    // <img> tags
    for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
        const tag = m[0];
        const src = attr(tag, "data-src") || attr(tag, "data-lazy-src") || attr(tag, "src") || (attr(tag, "srcset").split(/\s/)[0] ?? "");
        if (!src || src.startsWith("data:")) {
            continue;
        }
        const before = html.slice(Math.max(0, m.index - 300), m.index).toLowerCase();
        const text = `${src} ${attr(tag, "alt")} ${attr(tag, "class")} ${attr(tag, "id")}`.toLowerCase();
        let score = 0;
        if (/logo/.test(text)) {
            score += 50;
        } else if (/logo|brand|navbar-brand/.test(before.slice(-150))) {
            score += 35;
        }
        if (nameWord.length > 2 && text.includes(nameWord)) {
            score += 15;
        }
        if (/<header|navbar|nav\b/.test(before)) {
            score += 10;
        }
        if (footerAt >= 0 && m.index > footerAt) {
            score -= 25;
        }
        if (/partner|client|referans|reference|sponsor|tubitak|kosgeb|teknopark|ulutek|payment|iyzico|visa|master|flag|icon-|whatsapp|footer|white|beyaz|light/.test(text)) {
            score -= 30;
        }
        score -= m.index / html.length * 10; // earlier is better
        if (score > 20) {
            out.push({ url: abs(src), score });
        }
    }

    // inline <svg> inside something called logo
    for (const m of html.matchAll(/<svg\b[\s\S]*?<\/svg>/gi)) {
        const before = html.slice(Math.max(0, m.index - 200), m.index).toLowerCase();
        if (/logo|brand/.test(before) || /logo/.test(m[0].slice(0, 200).toLowerCase())) {
            if (m[0].length > 400) {
                out.push({ svg: m[0], score: 40 - m.index / html.length * 10 });
            }
        }
    }

    // site icons as a last resort
    for (const m of html.matchAll(/<link\b[^>]*rel=["']?(apple-touch-icon|icon|shortcut icon)["']?[^>]*>/gi)) {
        const href = attr(m[0], "href");
        if (!href) {
            continue;
        }
        const size = parseInt(attr(m[0], "sizes")) || 0;
        out.push({ url: abs(href), score: (m[1] === "apple-touch-icon" ? 12 : 5) + Math.min(size, 512) / 64 });
    }
    for (const m of html.matchAll(/<meta\b[^>]*property=["']og:image["'][^>]*>/gi)) {
        const c = attr(m[0], "content");
        if (/logo/i.test(c)) {
            out.push({ url: abs(c), score: 45 });
        }
    }

    const seen = new Set();
    return out.filter((c) => c.score > 0 && (c.svg || (c.url && !seen.has(c.url) && seen.add(c.url))))
        .sort((a, b) => b.score - a.score);
}

/** SVG -> PNG, longest side 600px. @param {Buffer} svg */
function svgToPng(svg) {
    const probe = new Resvg(svg);
    const mode = probe.width >= probe.height ? "width" : "height";
    return new Resvg(svg, { fitTo: { mode, value: 600 }, font: { loadSystemFonts: true } }).render().asPng();
}

/** Saves a logo, converting SVG to PNG. Returns the file name. @param {string} slug @param {{ ext: string, data: Buffer }} logo */
async function save(slug, logo) {
    if (logo.ext === "svg") {
        try {
            logo = { ext: "png", data: svgToPng(logo.data) };
        } catch (err) {
            console.warn(`  ${slug}: could not convert SVG (${err.message}), keeping it`);
        }
    }
    const file = `${slug}.${logo.ext}`;
    await writeFile(new URL(file, DIR), logo.data);
    return file;
}

/** @param {string} url @returns {Promise<{ ext: string, data: Buffer } | null>} */
async function download(url) {
    try {
        const res = await fetchWithTimeout(url);
        if (!res.ok) {
            return null;
        }
        const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
        let ext = EXT[type] ?? url.match(/\.(png|jpe?g|webp|svg|gif|ico|avif)(\?|$)/i)?.[1]?.toLowerCase();
        if (!ext || (type && !type.startsWith("image/") && type !== "application/octet-stream")) {
            return null;
        }
        const data = Buffer.from(await res.arrayBuffer());
        return data.length > 150 ? { ext: ext === "jpeg" ? "jpg" : ext, data } : null;
    } catch {
        return null;
    }
}

/** @param {{ slug: string, name: string, website?: string }} c @param {string | null | undefined} override */
async function findLogo(c, override) {
    if (override) {
        return download(override);
    }
    let res;
    try {
        res = await fetchWithTimeout(c.website);
    } catch {
        return null;
    }
    if (!res.ok) {
        return null;
    }
    const html = await res.text();
    for (const cand of candidates(html, res.url, c.name).slice(0, 4)) {
        if (cand.svg) {
            let svg = cand.svg;
            // Sprite sheet: use the <symbol> named logo as a standalone SVG
            const symbol = svg.match(/<symbol\b([^>]*\bid=["'][^"']*logo[^"']*["'][^>]*)>([\s\S]*?)<\/symbol>/i);
            if (symbol) {
                svg = `<svg viewBox="${attr(symbol[1], "viewBox")}">${symbol[2]}</svg>`;
            }
            if (!svg.includes("xmlns=")) {
                svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
            }
            return { ext: "svg", data: Buffer.from(svg) };
        }
        const file = await download(cand.url);
        if (file) {
            return file;
        }
    }
    return null;
}

/**
 * Fills `logo` for companies without one, from data/logos or their website.
 * @param {{ slug: string, name: string, logo: string | null, website?: string, logoFromSite?: boolean }[]} companies
 */
export async function fillLogos(companies) {
    await mkdir(DIR, { recursive: true });
    const files = new Map((await readdir(DIR)).map((f) => [f.replace(/\.[^.]+$/, ""), f]));
    /** @type {Record<string, string | null>} */
    let overrides = {};
    try {
        overrides = JSON.parse(await readFile(new URL("./logo-overrides.json", import.meta.url), "utf8"));
    } catch {
        // no overrides
    }

    for (const c of companies) {
        if (c.logoFromSite) {
            c.logo = null;
            delete c.logoFromSite;
        }
    }
    // Logos hosted on ulutekpartnerim.com can be dead links
    const remote = companies.filter((c) => c.logo?.startsWith("http"));
    await Promise.all(remote.map(async (c) => {
        try {
            const res = await fetchWithTimeout(c.logo);
            if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) {
                console.log(`  ${c.slug}: logo link is broken, looking on its website`);
                c.logo = null;
            }
            await res.body?.cancel();
        } catch {
            // network trouble: keep the link
        }
    }));

    const todo = companies.filter((c) => !c.logo && (c.website || overrides[c.slug]) && overrides[c.slug] !== null);
    let found = 0;
    let i = 0;
    await Promise.all(Array.from({ length: 6 }, async () => {
        while (i < todo.length) {
            const c = todo[i++];
            let file = files.get(c.slug);
            if (file?.endsWith(".svg")) {
                const svgFile = file;
                file = await save(c.slug, { ext: "svg", data: await readFile(new URL(svgFile, DIR)) });
                if (file !== svgFile) {
                    await unlink(new URL(svgFile, DIR));
                }
            }
            if (!file) {
                const logo = await findLogo(c, overrides[c.slug]);
                if (logo) {
                    file = await save(c.slug, logo);
                }
            }
            if (file) {
                c.logo = `data/logos/${file}`;
                c.logoFromSite = true;
                found++;
            }
        }
    }));
    console.log(`logos: ${found}/${todo.length} found on company websites`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const path = new URL("./data/firmalar.json", import.meta.url);
    const data = JSON.parse(await readFile(path, "utf8"));
    await fillLogos(data.companies);
    await writeFile(path, JSON.stringify(data, null, 2) + "\n");
}
