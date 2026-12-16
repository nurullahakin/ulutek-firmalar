import { delegate } from "https://esm.sh/tippy.js@6.3.7";

/**
 * @typedef {{ slug: string, name: string, logo: string | null, phone?: string, website?: string,
 *   address?: string, email?: string, founded?: string, contactPerson?: string, contactTitle?: string,
 *   about: string | null, url: string, types: string[], siteDescription?: string, frame?: "ok" | "blocked" | "insecure" | "error" | "unreachable",
 *   sectors: string[] }} Company
 */

const TYPE_KEY = "firmalar.type";
const GAP_KEY = "firmalar.gaps";
const SECTOR_KEY = "firmalar.sectors";

/** Sector keys used in data/sectors.json, in menu order. Firms not in that file are "diger". */
const SECTORS = {
    yazilim: "Yazılım",
    ai: "Yapay zeka",
    siber: "Siber güvenlik",
    oyun: "Oyun",
    elektronik: "Elektronik",
    makine: "Makine / Otomasyon",
    otomotiv: "Otomotiv",
    savunma: "Savunma / Havacılık",
    saglik: "Sağlık / Medikal",
    kimya: "Kimya / Malzeme",
    enerji: "Enerji / Çevre",
    gida: "Gıda / Tarım",
    tekstil: "Tekstil",
    egitim: "Eğitim / Danışmanlık",
    diger: "Diğer",
};

/** Data checks, for finding companies with incomplete info. @type {Record<string, [string, (c: Company) => boolean]>} */
const GAPS = {
    noLogo: ["Logosuz", (c) => !c.logo],
    siteLogo: ["Logo siteden", (c) => Boolean(c.logoFromSite)],
    hasWebsite: ["Web sitesi var", (c) => Boolean(c.website)],
    noWebsite: ["Web sitesi yok", (c) => !c.website],
    siteDown: ["Site erişilemiyor", (c) => c.frame === "unreachable" || c.frame === "error"],
    noAbout: ["Açıklama yok", (c) => !c.about],
    noPhone: ["Telefon yok", (c) => !c.phone],
};
const TYPES = ["Tümü", "Ar-Ge", "Kuluçka"];

const ICONS = {
    search: '<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
    phone: '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
    mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
    pin: '<svg viewBox="0 0 24 24"><path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12"/><circle cx="12" cy="9" r="2.5"/></svg>',
    user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
    calendar: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5"/></svg>',
    external: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
};

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const q = /** @type {HTMLInputElement} */ ($("q"));
const grid = $("grid");
const dlg = /** @type {HTMLDialogElement} */ ($("dlg"));

/** @param {string} s */
function esc(s) {
    return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Lowercase, Turkish-aware, diacritics-insensitive. @param {string} s */
function norm(s) {
    return s.toLocaleLowerCase("tr")
        .replace(/ı/g, "i").replace(/ş/g, "s").replace(/ğ/g, "g")
        .replace(/ü/g, "u").replace(/ö/g, "o").replace(/ç/g, "c")
        .normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** @param {string} url */
function domain(url) {
    try {
        return new URL(url).hostname.replace(/^www\./, "");
    } catch {
        return url;
    }
}

/** 8502429690 -> 0850 242 96 90 @param {string} p */
function formatPhone(p) {
    const d = p.replace(/\D/g, "").replace(/^(90|0)(?=\d{10}$)/, "");
    return d.length === 10 ? `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}` : p;
}

/** Initials + a stable hue for companies without a logo. @param {string} name */
function monogram(name) {
    const words = name.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter(Boolean);
    const letters = (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2)).toLocaleUpperCase("tr");
    let h = 0;
    for (const ch of name) {
        h = (h * 31 + ch.charCodeAt(0)) % 360;
    }
    return `<span class="mono" style="--h:${h}">${esc(letters)}</span>`;
}

/** @param {Company} c */
function logoHtml(c) {
    if (!c.logo) {
        return monogram(c.name);
    }
    const light = lightLogos.get(c.logo) ? ' class="light"' : "";
    return `<img src="${esc(c.logo)}"${light} alt="" loading="lazy" data-name="${esc(c.name)}">`;
}

/** @param {string[]} types */
function badges(types) {
    return types.map((t) => `<span class="badge ${t === "Ar-Ge" ? "arge" : "kulucka"}">${esc(t)}</span>`).join("");
}

/** @param {string[]} sectors */
function sectorBadges(sectors) {
    return sectors.map((k) => `<span class="badge sector">${esc(SECTORS[k])}</span>`).join("");
}

/** Logo src -> is it mostly white on transparent? Only same-origin logos can be read. @type {Map<string, boolean>} */
const lightLogos = new Map();
const probe = document.createElement("canvas").getContext("2d", { willReadFrequently: true });

/** @param {HTMLImageElement} img */
function isLightLogo(img) {
    const size = 48;
    probe.canvas.width = probe.canvas.height = size;
    probe.clearRect(0, 0, size, size);
    probe.drawImage(img, 0, 0, size, size);
    const px = probe.getImageData(0, 0, size, size).data;
    let opaque = 0;
    let light = 0;
    for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] > 128) {
            opaque++;
            if (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2] > 200) {
                light++;
            }
        }
    }
    const transparent = size * size - opaque;
    return transparent > size * size * 0.05 && opaque > 0 && light / opaque > 0.4;
}

// White logos -> dark box
document.addEventListener("load", (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.dataset.name) {
        return;
    }
    const src = img.getAttribute("src") ?? "";
    if (!lightLogos.has(src)) {
        let light = false;
        if (!/^https?:/.test(src)) {
            try {
                light = isLightLogo(img);
            } catch {
                // unreadable image
            }
        }
        lightLogos.set(src, light);
    }
    img.classList.toggle("light", lightLogos.get(src));
}, true);

// Broken logo -> monogram
document.addEventListener("error", (e) => {
    const img = e.target;
    if (img instanceof HTMLImageElement && img.dataset.name) {
        img.outerHTML = monogram(img.dataset.name);
    }
}, true);

/** @type {Company[]} */
let companies = [];
/** @type {string[]} */
let haystack = [];
let type = localStorage.getItem(TYPE_KEY) ?? "Tümü";
if (!TYPES.includes(type)) {
    type = "Tümü";
}

/**
 * Checkbox dropdown: a button that shows the choice and a panel of options with counts.
 * Remembers the checked keys.
 * @param {string} id  root element, with .gap-btn, .gap-label and .gap-panel inside
 * @param {string} storageKey
 * @param {Record<string, string>} labels  key -> option label, in menu order
 * @param {string} title  button text when nothing is checked
 * @param {(n: number) => string} many  button text when several are checked
 */
function checkDropdown(id, storageKey, labels, title, many) {
    const root = $(id);
    const btn = /** @type {HTMLElement} */ (root.querySelector(".gap-btn"));
    const panel = /** @type {HTMLElement} */ (root.querySelector(".gap-panel"));
    /** @type {string[]} */
    let checked = [];
    try {
        checked = JSON.parse(localStorage.getItem(storageKey) ?? "[]").filter((/** @type {string} */ k) => k in labels);
    } catch {
        checked = [];
    }

    function updateButton() {
        btn.classList.toggle("on", checked.length > 0);
        /** @type {HTMLElement} */ (root.querySelector(".gap-label")).textContent =
            checked.length === 0 ? title : checked.length === 1 ? labels[checked[0]] : many(checked.length);
    }

    /** @param {boolean} open */
    function toggle(open) {
        panel.hidden = !open;
        btn.setAttribute("aria-expanded", String(open));
    }

    btn.addEventListener("click", () => toggle(panel.hidden));
    panel.addEventListener("change", () => {
        checked = [...panel.querySelectorAll("input:checked")].map((el) => /** @type {HTMLInputElement} */ (el).value);
        localStorage.setItem(storageKey, JSON.stringify(checked));
        updateButton();
        render();
    });
    document.addEventListener("click", (e) => {
        if (!panel.hidden && !root.contains(/** @type {Node} */ (e.target))) {
            toggle(false);
        }
    });
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && !panel.hidden) {
            toggle(false);
            btn.focus();
        }
    });

    return {
        get checked() {
            return checked;
        },
        set checked(keys) {
            checked = keys;
        },
        /** @param {(key: string) => number} count */
        render(count) {
            panel.innerHTML = Object.entries(labels).map(([key, label]) => `
                <label><input type="checkbox" value="${key}"${checked.includes(key) ? " checked" : ""}>
                <span>${esc(label)}</span><span class="n">${count(key)}</span></label>`).join("");
            updateButton();
        },
    };
}

/** Data checks; a company must pass all checked ones. */
const gaps = checkDropdown("gaps", GAP_KEY, Object.fromEntries(Object.entries(GAPS).map(([k, [label]]) => [k, label])),
    "Filtreler", (n) => `${n} filtre`);
const old = localStorage.getItem("firmalar.gap"); // single-choice version
if (old) {
    if (old in GAPS && !gaps.checked.length) {
        gaps.checked = [old];
        localStorage.setItem(GAP_KEY, JSON.stringify([old]));
    }
    localStorage.removeItem("firmalar.gap");
}
/** Sectors; a company must be in one of the checked ones. */
const sectors = checkDropdown("sectors", SECTOR_KEY, SECTORS, "Sektör", (n) => `${n} sektör`);

function renderTypes() {
    $("types").innerHTML = TYPES.map((t) => {
        const n = t === "Tümü" ? companies.length : companies.filter((c) => c.types.includes(t)).length;
        return `<button role="radio" aria-checked="${t === type}" data-type="${t}">${t}<span>${n}</span></button>`;
    }).join("");
}

function render() {
    const terms = norm(q.value).split(/\s+/).filter(Boolean);
    const list = companies.filter((c, i) =>
        (type === "Tümü" || c.types.includes(type))
        && gaps.checked.every((k) => GAPS[k][1](c))
        && (sectors.checked.length === 0 || c.sectors.some((k) => sectors.checked.includes(k)))
        && terms.every((t) => haystack[i].includes(t)));

    grid.innerHTML = list.map((c) => `
        <li>
            <a class="card" href="#${esc(c.slug)}">
                <div class="logo">${logoHtml(c)}</div>
                <div class="body">
                    <h2>${esc(c.name)}</h2>
                    <div class="sub">
                        ${badges(c.types)}${sectorBadges(c.sectors.slice(0, 1))}
                        ${c.website ? `<span class="site">${esc(domain(c.website))}</span>` : ""}
                    </div>
                </div>
            </a>
        </li>`).join("");

    $("count").textContent = list.length === companies.length ? `${list.length} firma` : `${list.length} / ${companies.length} firma`;
    $("empty").hidden = list.length > 0;
}

/** @param {Company} c */
function renderDetail(c) {
    /** @type {[string, string][]} */
    const rows = [];
    if (c.website) {
        rows.push(["globe", `<a href="${esc(c.website)}" target="_blank" rel="noopener">${esc(domain(c.website))}</a>`]);
    }
    if (c.phone) {
        rows.push(["phone", `<a href="tel:${esc(c.phone.replace(/[^\d+]/g, ""))}">${esc(formatPhone(c.phone))}</a>`]);
    }
    if (c.email) {
        rows.push(["mail", `<a href="mailto:${esc(c.email)}">${esc(c.email)}</a>`]);
    }
    if (c.address) {
        rows.push(["pin", esc(c.address)]);
    }
    if (c.contactPerson) {
        rows.push(["user", esc(c.contactPerson) + (c.contactTitle ? ` <span class="muted">· ${esc(c.contactTitle)}</span>` : "")]);
    }
    if (c.founded) {
        rows.push(["calendar", `Kuruluş ${esc(c.founded)}`]);
    }

    $("detail").innerHTML = `
        <div class="d-head">
            <div class="logo">${logoHtml(c)}</div>
            <div>
                <h2>${esc(c.name)} <a class="icon-btn web-search" href="https://www.google.com/search?q=${encodeURIComponent(c.name)}" target="_blank" rel="noopener" aria-label="Google'da ara">${ICONS.search}</a></h2>
                <div class="sub">${badges(c.types)}${sectorBadges(c.sectors)}<a class="source" href="${esc(c.url)}" target="_blank" rel="noopener">Ulutek Partnerim profili ${ICONS.external}</a></div>
            </div>
        </div>
        ${rows.length ? `<ul class="facts">${rows.map(([icon, html]) => `<li>${ICONS[icon]}<span>${html}</span></li>`).join("")}</ul>` : ""}
        ${c.about ? `<div class="about">${esc(c.about)}</div>` : ""}`;
}

function syncHash() {
    const slug = decodeURIComponent(location.hash.slice(1));
    const c = companies.find((x) => x.slug === slug);
    if (c) {
        renderDetail(c);
        updateNav();
        if (!dlg.open) {
            dlg.showModal();
        }
    } else if (dlg.open) {
        dlg.close();
    }
}

// Previous / next company in the current (filtered) list: ‹ › buttons and ← / → keys
function neighbours() {
    const slugs = [...grid.querySelectorAll(".card")].map((a) => (a.getAttribute("href") ?? "").slice(1));
    const i = slugs.indexOf(decodeURIComponent(location.hash.slice(1)));
    return i < 0 ? [undefined, undefined] : [slugs[i - 1], slugs[i + 1]];
}

/** @param {-1 | 1} dir */
function step(dir) {
    const next = neighbours()[dir < 0 ? 0 : 1];
    if (next) {
        history.replaceState(null, "", `#${next}`); // no history entry per company
        syncHash();
    }
}

function updateNav() {
    const [prev, next] = neighbours();
    /** @type {HTMLButtonElement} */ ($("prev")).disabled = !prev;
    /** @type {HTMLButtonElement} */ ($("next")).disabled = !next;
}

$("prev").addEventListener("click", () => step(-1));
$("next").addEventListener("click", () => step(1));
dlg.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        step(e.key === "ArrowRight" ? 1 : -1);
    }
});

dlg.addEventListener("close", () => {
    if (location.hash) {
        history.replaceState(null, "", location.pathname + location.search);
    }
});
dlg.addEventListener("click", (e) => {
    if (e.target === dlg) {
        dlg.close();
    }
});
// Tooltips for icon-only links and buttons: their label, or data-tip when it says more.
// Inside the dialog they attach to it so they show above it.
delegate(document.body, {
    target: "a[aria-label], button[aria-label]",
    content: (el) => /** @type {HTMLElement} */ (el).dataset.tip ?? el.getAttribute("aria-label") ?? "",
    appendTo: (el) => el.closest("dialog") ?? document.body,
    delay: [600, 0], // only when the cursor rests on it, not when passing over
    theme: "app",
    touch: false,
});

$("close").addEventListener("click", () => dlg.close());
window.addEventListener("hashchange", syncHash);

q.addEventListener("input", render);
q.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && q.value) {
        q.value = "";
        render();
    }
});

// Website preview on hover (only sites that allow being framed)
const PREVIEW_WAIT = 250; // then a countdown bar on the card
const PREVIEW_COUNTDOWN = 500;
const PREVIEW_W = 480;
const PREVIEW_H = 320;
const PREVIEW_SCALE = PREVIEW_W / 1280;
const preview = $("preview");
const PREVIEW_CLOSE_DELAY = 350;
/** Why a site isn't shown in the preview, from the scraper's check. @type {Record<string, string>} */
const FRAME_PROBLEMS = {
    blocked: "Bu site, başka sayfaların içinde gösterilmeye izin vermiyor.",
    insecure: "Bu site güvenli bağlantı (https) kullanmadığı için burada gösterilemiyor.",
    error: "Bu site son taramada hata döndürdü.",
    unreachable: "Bu site son taramada yanıt vermedi.",
};
/** Card whose preview is open. @type {Element | null} */
let previewCard = null;
let openTimer = 0;
let countdownTimer = 0;
let closeTimer = 0;
/** Card counting down to its preview. @type {Element | null} */
let pendingCard = null;

function cancelOpen() {
    clearTimeout(openTimer);
    clearTimeout(countdownTimer);
    pendingCard?.classList.remove("counting");
    pendingCard = null;
}

/** @param {Element} card @param {Company} c */
function startOpen(card, c) {
    cancelOpen();
    pendingCard = card;
    /** @type {HTMLElement} */ (card).style.setProperty("--countdown", `${PREVIEW_COUNTDOWN}ms`);
    countdownTimer = setTimeout(() => card.classList.add("counting"), PREVIEW_WAIT);
    openTimer = setTimeout(() => showPreview(card, c), PREVIEW_WAIT + PREVIEW_COUNTDOWN);
}

/** Closes the open preview; a countdown on another card carries on. */
function closePreview() {
    clearTimeout(closeTimer);
    previewCard = null;
    preview.hidden = true;
    preview.querySelector(".preview-body")?.replaceChildren();
}

/** Closes the preview and cancels any countdown (click, Esc, leaving the window). */
function hidePreview() {
    cancelOpen();
    closePreview();
}

function scheduleClose() {
    clearTimeout(closeTimer);
    closeTimer = setTimeout(closePreview, PREVIEW_CLOSE_DELAY);
}

/** @param {Element} card @param {Company} c */
function showPreview(card, c) {
    hidePreview();
    previewCard = card;
    const url = c.website ?? "";
    const link = /** @type {HTMLAnchorElement} */ ($("preview-link"));
    link.href = url;
    link.innerHTML = `${esc(domain(url))} ${ICONS.external}`;
    preview.classList.remove("loaded");

    const body = /** @type {HTMLElement} */ (preview.querySelector(".preview-body"));
    const problem = FRAME_PROBLEMS[c.frame ?? "ok"];
    if (problem) {
        body.innerHTML = `<div class="preview-msg"><p>${problem}</p>
            <a class="btn" href="${esc(url)}" target="_blank" rel="noopener">Yeni sekmede aç ${ICONS.external}</a></div>`;
    } else {
        const frame = document.createElement("iframe");
        frame.src = url;
        frame.sandbox.add("allow-scripts", "allow-same-origin", "allow-forms", "allow-popups", "allow-popups-to-escape-sandbox");
        frame.style.width = `${PREVIEW_W / PREVIEW_SCALE}px`;
        frame.style.height = `${PREVIEW_H / PREVIEW_SCALE}px`;
        frame.style.transform = `scale(${PREVIEW_SCALE})`;
        frame.addEventListener("load", () => preview.classList.add("loaded"));
        body.replaceChildren(frame);
    }
    const desc = $("preview-desc");
    desc.textContent = c.siteDescription ?? "";
    desc.hidden = !desc.textContent;

    preview.hidden = false;
    placePreview();
}

/** Beside its card, inside the window. */
function placePreview() {
    if (!previewCard) {
        return;
    }
    const r = previewCard.getBoundingClientRect();
    const gap = 12;
    const edge = 16;
    let left = r.right + gap;
    if (left + PREVIEW_W > innerWidth - edge) {
        left = r.left - gap - PREVIEW_W;
    }
    left = Math.max(edge, left);
    const top = Math.min(Math.max(edge, r.top), innerHeight - preview.offsetHeight - edge);
    preview.style.left = `${left}px`;
    preview.style.top = `${top}px`;
}

grid.addEventListener("pointerover", (e) => {
    const card = /** @type {Element} */ (e.target).closest(".card");
    if (e.pointerType !== "mouse" || !card) {
        return;
    }
    if (card === previewCard) {
        clearTimeout(closeTimer);
        return;
    }
    // An open preview stays while the mouse crosses other cards on its way to it
    cancelOpen();
    const c = companies.find((x) => `#${x.slug}` === card.getAttribute("href"));
    if (c?.website && innerWidth >= 900) {
        startOpen(card, c);
    }
});
grid.addEventListener("pointerout", (e) => {
    const card = /** @type {Element} */ (e.target).closest(".card");
    if (card && !card.contains(/** @type {Node} */ (e.relatedTarget))) {
        cancelOpen();
        if (card === previewCard) {
            scheduleClose();
        }
    }
});
preview.addEventListener("pointerenter", () => {
    clearTimeout(closeTimer);
    cancelOpen();
});
preview.addEventListener("pointerleave", (e) => {
    if (!previewCard?.contains(/** @type {Node} */ (e.relatedTarget))) {
        scheduleClose();
    }
});
grid.addEventListener("click", hidePreview);
// Follow the card when the page scrolls; leaving the card is handled by pointerout
window.addEventListener("scroll", placePreview, { passive: true });
window.addEventListener("resize", placePreview);
window.addEventListener("blur", () => {
    // Clicking into the preview moves focus to its iframe; keep it open then
    if (!preview.contains(document.activeElement)) {
        hidePreview();
    }
});
document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
        hidePreview();
    }
});

// Theme: follows the system until toggled, then remembered
const THEME_KEY = "firmalar.theme";
const systemDark = matchMedia("(prefers-color-scheme: dark)");
const themeBtn = $("theme");

function isDark() {
    const forced = document.documentElement.style.colorScheme;
    return forced ? forced === "dark" : systemDark.matches;
}

function renderThemeButton() {
    themeBtn.innerHTML = isDark() ? ICONS.sun : ICONS.moon;
    themeBtn.setAttribute("aria-label", isDark() ? "Açık tema" : "Koyu tema");
    /** @type {any} */ (themeBtn)._tippy?.setContent(themeBtn.getAttribute("aria-label"));
}

themeBtn.addEventListener("click", () => {
    const theme = isDark() ? "light" : "dark";
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem(THEME_KEY, theme);
    renderThemeButton();
});
systemDark.addEventListener("change", renderThemeButton);
renderThemeButton();

$("types").addEventListener("click", (e) => {
    const btn = /** @type {HTMLElement} */ (e.target).closest("button");
    if (btn?.dataset.type) {
        type = btn.dataset.type;
        localStorage.setItem(TYPE_KEY, type);
        renderTypes();
        render();
    }
});

try {
    const [data, sectorMap] = await Promise.all(["data/firmalar.json", "data/sectors.json"].map(async (url) => {
        const res = await fetch(url, { cache: "no-cache" });
        return res.json();
    }));
    companies = data.companies;
    for (const c of companies) {
        c.sectors = (sectorMap[c.slug] ?? []).filter((/** @type {string} */ k) => k in SECTORS);
        if (!c.sectors.length) {
            c.sectors = ["diger"];
        }
    }
    haystack = companies.map((c) => norm([c.name, c.website ?? "", c.about ?? "", c.contactPerson ?? "",
        ...c.sectors.map((k) => SECTORS[k])].join(" ")));
    const date = new Date(data.scrapedAt).toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" });
    $("meta").innerHTML = `Kaynak: <a href="${esc(data.source)}" target="_blank" rel="noopener">ulutekpartnerim.com</a> · Güncelleme: ${date}`;
    renderTypes();
    gaps.render((k) => companies.filter(GAPS[k][1]).length);
    sectors.render((k) => companies.filter((c) => c.sectors.includes(k)).length);
    render();
    syncHash();
} catch (err) {
    $("count").textContent = "Veri yüklenemedi.";
    console.error(err);
}
