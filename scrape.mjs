// Scrapes https://ulutekpartnerim.com/firmalar into data/firmalar.json.
// Usage: node scrape.mjs   (Node 18+, no dependencies)

import { mkdir, writeFile } from "node:fs/promises";
import { fillLogos } from "./logos.mjs";

const BASE = "https://ulutekpartnerim.com";
const OUT = new URL("./data/firmalar.json", import.meta.url);
const TYPES = { arge: "Ar-Ge", kulucka: "Kuluçka" };
const NO_LOGO = /no-logo/i;
const CONCURRENCY = 4;

const NAMED = {
    amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ",
    uuml: "ü", Uuml: "Ü", ouml: "ö", Ouml: "Ö", ccedil: "ç", Ccedil: "Ç",
    acirc: "â", Acirc: "Â", icirc: "î", ucirc: "û", eacute: "é", egrave: "è", auml: "ä",
    rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—",
    hellip: "…", bull: "•", middot: "·", laquo: "«", raquo: "»", deg: "°", reg: "®", copy: "©", trade: "™",
};

/** @param {string} s */
function decode(s) {
    // The site sometimes escapes twice and then title-cases: "D&amp;Amp;Ss" is "D&S". Decode until stable.
    for (let i = 0; i < 3; i++) {
        const next = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
            if (e[0] === "#") {
                return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
            }
            return NAMED[e] ?? NAMED[e.toLowerCase()] ?? m;
        });
        if (next === s) {
            break;
        }
        s = next;
    }
    return s;
}

/** HTML fragment -> plain text with paragraphs separated by blank lines. @param {string} html */
function toText(html) {
    const text = html
        .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|h\d|li|tr)>/gi, "\n\n")
        .replace(/<li[^>]*>/gi, "• ")
        .replace(/<[^>]+>/g, "");
    return decode(text)
        .split("\n")
        .map((l) => l.replace(/[ \t ]+/g, " ").trim())
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

/** @param {string} url */
async function get(url) {
    for (let attempt = 1; ; attempt++) {
        try {
            const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (firmalar-scraper)" } });
            if (!res.ok) {
                throw new Error(`HTTP ${res.status}`);
            }
            return await res.text();
        } catch (err) {
            if (attempt >= 3) {
                throw new Error(`${url}: ${err.message}`);
            }
            await new Promise((r) => setTimeout(r, 1000 * attempt));
        }
    }
}

/** Walks every list page; returns slugs in listing order. @param {string} [type] */
async function listSlugs(type) {
    const slugs = [];
    for (let page = 1; page < 100; page++) {
        const qs = new URLSearchParams({ page: String(page) });
        if (type) {
            qs.set("firmaTipi", type);
        }
        const html = await get(`${BASE}/firmalar?${qs}`);
        const found = [...html.matchAll(/class="fs-6 fw-medium firma-unvan"><a href="\/firma\/([^"]+)"/g)].map((m) => m[1]);
        if (!found.length) {
            break;
        }
        slugs.push(...found);
        if (!html.includes(`page=${page + 1}`)) {
            break;
        }
    }
    return slugs;
}

/** @param {string} slug */
async function detail(slug) {
    const html = await get(`${BASE}/firma/${slug}`);
    const name = decode(html.match(/<h3 class="ed_title">([\s\S]*?)<\/h3>/)?.[1] ?? "").trim();
    const logoSrc = html.match(/<img class="pro_img[^"]*"\s+src="([^"]+)"/)?.[1];

    /** @type {Record<string, string>} */
    const contact = {};
    const header = html.match(/<div class="ed_header_caption">([\s\S]*?)<\/ul>/)?.[1] ?? "";
    for (const m of header.matchAll(/<a href="([^"]*)"[^>]*><i class="bi ([\w-]+)"><\/i>([\s\S]*?)<\/a>/g)) {
        const [, href, icon, label] = m;
        const text = decode(label).trim();
        if (icon === "bi-telephone") {
            contact.phone = text;
        } else if (icon === "bi-globe") {
            contact.website = decode(href).trim();
        } else if (icon === "bi-geo-alt") {
            contact.address = text;
        } else if (icon === "bi-envelope") {
            contact.email = href.replace(/^mailto:/, "").trim() || text;
        } else {
            console.warn(`  ${slug}: unknown field ${icon} = ${text}`);
            contact[icon.replace(/^bi-/, "")] = text || href;
        }
    }

    const aboutHtml = html.match(/<h4 class="edu_title">Firma Hakkında<\/h4>([\s\S]*?)<!-- =+ Course Detail/)?.[1] ?? "";
    let about = toText(aboutHtml);

    // Some profiles start with "Kuruluş Yılı : 2001 / Yetkili Kişi : … / Görevi : …"
    /** @type {Record<string, string>} */
    const facts = {};
    for (const [label, key] of [["Kuruluş Yılı", "founded"], ["Yetkili Kişi", "contactPerson"], ["Görevi", "contactTitle"]]) {
        about = about.replace(new RegExp(`^${label}[ \\t]*\\n?[ \\t]*:[ \\t]*\\n?[ \\t]*(.*)$`, "m"), (m, value) => {
            if (value.trim()) {
                facts[key] = value.trim();
            }
            return "";
        });
    }
    about = about.replace(/\n{3,}/g, "\n\n").trim();

    return {
        slug,
        name,
        logo: logoSrc && !NO_LOGO.test(logoSrc) ? new URL(logoSrc, BASE).href : null,
        ...contact,
        ...facts,
        about: about || null,
        url: `${BASE}/firma/${slug}`,
    };
}

/**
 * Visits a company website: can it be shown in an iframe on another (https) site, and what does it say about itself?
 * @param {string} url
 * @returns {Promise<{ frame: "ok" | "blocked" | "insecure" | "error" | "unreachable", description?: string }>}
 */
async function checkSite(url) {
    let res;
    let html = "";
    try {
        res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (firmalar-scraper)" }, signal: AbortSignal.timeout(12000) });
        html = await res.text();
    } catch {
        return { frame: "unreachable" };
    }
    if (!res.ok) {
        return { frame: "error" };
    }

    /** @type {"ok" | "blocked" | "insecure"} */
    let frame = "ok";
    const ancestors = (res.headers.get("content-security-policy") ?? "").match(/frame-ancestors([^;]*)/i);
    if (!res.url.startsWith("https:")) {
        frame = "insecure";
    } else if (res.headers.get("x-frame-options") || (ancestors && !/(^|\s)\*(\s|$)/.test(ancestors[1]))) {
        frame = "blocked";
    }

    // <meta name="description">, falling back to the social-media variants
    const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
    let description = "";
    for (const name of ["description", "og:description", "twitter:description"]) {
        const tag = metas.find((m) => new RegExp(`(name|property)\\s*=\\s*["']${name}["']`, "i").test(m));
        const content = tag?.match(/content\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        description = decode(content?.[1] ?? content?.[2] ?? "").replace(/\s+/g, " ").trim();
        if (description) {
            break;
        }
    }
    if (description.length > 320) {
        description = description.slice(0, 320).replace(/\s+\S*$/, "") + "…";
    }
    // Too short to say anything beyond the name
    return description.length >= 30 ? { frame, description } : { frame };
}

/** @template T, R @param {T[]} items @param {(item: T) => Promise<R>} fn */
async function pool(items, fn) {
    const results = new Array(items.length);
    let next = 0;
    let done = 0;
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
        while (next < items.length) {
            const i = next++;
            results[i] = await fn(items[i]);
            done++;
            if (done % 25 === 0 || done === items.length) {
                console.log(`  ${done}/${items.length}`);
            }
        }
    }));
    return results;
}

console.log("listing…");
const all = await listSlugs();
/** @type {Map<string, string[]>} */
const typesBySlug = new Map(all.map((s) => [s, []]));
for (const [key, label] of Object.entries(TYPES)) {
    for (const slug of await listSlugs(key)) {
        if (!typesBySlug.has(slug)) {
            typesBySlug.set(slug, []);
        }
        typesBySlug.get(slug).push(label);
    }
}
const slugs = [...typesBySlug.keys()];
console.log(`${slugs.length} companies, fetching profiles…`);

const companies = await pool(slugs, async (slug) => ({ ...(await detail(slug)), types: typesBySlug.get(slug) }));
companies.sort((a, b) => a.name.localeCompare(b.name, "tr"));
await fillLogos(companies);

console.log("visiting company websites…");
await pool(companies.filter((c) => c.website), async (c) => {
    const site = await checkSite(c.website);
    c.frame = site.frame;
    if (site.description) {
        c.siteDescription = site.description;
    }
});

await mkdir(new URL("./data/", import.meta.url), { recursive: true });
await writeFile(OUT, JSON.stringify({ scrapedAt: new Date().toISOString(), source: `${BASE}/firmalar`, companies }, null, 2) + "\n");
console.log(`wrote ${companies.length} companies to data/firmalar.json`);
