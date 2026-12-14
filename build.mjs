// Builds dist/ from src/ + content/*.json. No dependencies, plain Node.
// If the content is broken, the build stops with a readable message, and
// Netlify keeps the last good version of the site online.
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync, openSync, readSync, closeSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIST = join(ROOT, "dist");
const TBILISI_OFFSET_HOURS = 4; // Georgia is UTC+4 all year, no daylight saving

const problems = [];
const fail = (msg) => problems.push(msg);

const load = (name) => {
  try {
    return JSON.parse(readFileSync(join(ROOT, "content", `${name}.json`), "utf8"));
  } catch (e) {
    console.error(`content/${name}.json could not be read: ${e.message}`);
    process.exit(1);
  }
};

const page = load("page");
const workshop = load("workshop");
const payment = load("payment");
const videos = load("videos");

/* ---------- Date and time ---------- */
const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(workshop.starts_at || ""));
let start;
if (!m) {
  fail(`Workshop → Date and time: "${workshop.starts_at}" is not a date and time.`);
  start = new Date();
} else {
  const [, y, mo, d, h, mi] = m.map(Number);
  start = new Date(Date.UTC(y, mo - 1, d, h - TBILISI_OFFSET_HOURS, mi));
}
const lengthMinutes = Math.max(...(String(workshop.duration).match(/\d+/g) || ["90"]).map(Number));
const end = new Date(start.getTime() + lengthMinutes * 60000);

const fmt = (opts) => new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tbilisi", ...opts }).format(start);
const when = {
  date: fmt({ weekday: "long", month: "long", day: "numeric" }), // Saturday, December 19
  day: fmt({ month: "long", day: "numeric" }),                   // December 19
  short: fmt({ month: "short", day: "numeric" }),                // Dec 19
  year: fmt({ year: "numeric" }),                                // 2026
  time: fmt({ hour: "numeric", minute: "2-digit" }),             // 9:00 PM
};

const amountNumber = Number(payment.minimum_donation);
if (!Number.isFinite(amountNumber) || amountNumber <= 0) fail(`Payment → Minimum donation must be a number above 0.`);
const amount = `${payment.currency_symbol || ""}${amountNumber}`;

/* ---------- {date} {day} {time} {year} {amount} in texts ---------- */
const TOKENS = { date: when.date, day: when.day, time: when.time, year: when.year, amount };
const fill = (value, where) =>
  String(value).replace(/\{([a-z_]+)\}/gi, (whole, key) => {
    if (key in TOKENS) return TOKENS[key];
    fail(`${where}: unknown label ${whole}. Use one of {date} {day} {time} {year} {amount}.`);
    return whole;
  });
const fillAll = (obj, where) => {
  if (Array.isArray(obj)) return obj.map((v, i) => fillAll(v, `${where} #${i + 1}`));
  if (obj && typeof obj === "object")
    return Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, fillAll(v, `${where} → ${k}`)]));
  return typeof obj === "string" ? fill(obj, where) : obj;
};

const P = fillAll(page, "Page");
const W = fillAll(workshop, "Workshop");
const $ = fillAll(payment, "Payment");
const V = fillAll(videos, "Videos");

/* ---------- Checks ---------- */
const required = (obj, keys, where) =>
  keys.forEach((k) => { if (!String(obj[k] ?? "").trim()) fail(`${where} → ${k} is empty.`); });
required(P, ["first_name", "last_name", "instagram", "email", "photo", "seo_title"], "Page");
required(W, ["starts_at", "duration", "title", "location"], "Workshop");
required($, ["reference", "paypal_email"], "Payment");

const fileInRepo = (publicPath) => join(ROOT, String(publicPath).replace(/^\/+/, ""));
const mustExist = (publicPath, where) => {
  if (!publicPath) return fail(`${where} is empty.`);
  if (/^https?:\/\//.test(publicPath)) return;
  if (!existsSync(fileInRepo(publicPath))) fail(`${where}: file ${publicPath} is not in the repository.`);
};
mustExist(P.photo, "Page → Photo");

const learn = (W.learn || []).filter((s) => String(s).trim());
if (!learn.length) fail("Workshop → What you will learn needs at least one line.");

const banks = $.banks || [];
banks.forEach((b, i) => required(b, ["name", "beneficiary", "iban", "swift", "currency"], `Payment → Bank #${i + 1}`));

const clips = (V.videos || []).filter((v) => v && v.video);
clips.forEach((v, i) => {
  mustExist(v.video, `Videos → Video #${i + 1}`);
  if (v.poster) mustExist(v.poster, `Videos → Cover #${i + 1}`);
});

if (problems.length) {
  console.error("\nThe site was NOT updated. Please fix this in the admin:\n");
  problems.forEach((p) => console.error(`  • ${p}`));
  console.error("");
  process.exit(1);
}

/* ---------- Helpers ---------- */
const esc = (s) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const rel = (p) => (/^https?:\/\//.test(p) ? p : String(p).replace(/^\/+/, ""));

// Width and height of a JPEG/PNG/WebP, so the photo keeps its space while loading
const imageSize = (file) => {
  try {
    const fd = openSync(file, "r");
    const buf = Buffer.alloc(256 * 1024);
    const n = readSync(fd, buf, 0, buf.length, 0);
    closeSync(fd);
    if (buf.readUInt32BE(0) === 0x89504e47) return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
    if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 12, 16) === "VP8X")
      return [1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3)];
    let o = 2;
    while (o < n - 9) {
      if (buf[o] !== 0xff) { o++; continue; }
      const marker = buf[o + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return [buf.readUInt16BE(o + 7), buf.readUInt16BE(o + 5)];
      o += 2 + buf.readUInt16BE(o + 2);
    }
  } catch {}
  return [1600, 1200];
};

/* ---------- Blocks ---------- */
const PLAY_ICON = `<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16"><path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l12-7.2a1 1 0 0 0 0-1.72l-12-7.2A1 1 0 0 0 7 4.8Z" fill="currentColor"/></svg>`;

const videoType = (p) => (/\.mov$/i.test(p) ? "video/quicktime" : /\.webm$/i.test(p) ? "video/webm" : "video/mp4");
const videosBlock = clips
  .map((v, i) => {
    const poster = v.poster ? ` poster="${esc(rel(v.poster))}"` : "";
    const src = v.poster ? rel(v.video) : `${rel(v.video)}#t=0.5`;
    return `        <figure class="clip reveal" data-clip>
          <div class="clip__frame">
            <video playsinline muted loop preload="none"${poster} width="720" height="1280">
              <source src="${esc(src)}" type="${videoType(v.video)}">
            </video>
            <button class="clip__play" type="button" aria-label="${esc(`${V.play_button}: video ${i + 1} of ${clips.length}`)}">
              ${PLAY_ICON}
              <span>${esc(V.play_button)}</span>
            </button>
            <span class="clip__sound" aria-hidden="true">
              <i></i><i></i><i></i><i></i>
            </span>
            <span class="clip__progress" aria-hidden="true"><span></span></span>
          </div>
        </figure>`;
  })
  .join("\n");

const learnBlock = learn.map((s) => `            <li class="reveal">${esc(s)}</li>`).join("\n");

const copyBtn = (value, label) =>
  `<button class="copy" type="button" data-copy="${esc(value)}" aria-label="${esc(`Copy ${label}`)}">${esc($.copy_button)}</button>`;
const banksBlock = banks
  .map((b, i) => `
        <article class="card reveal">
          <header class="card__head">
            <span class="card__num">${i + 2}</span>
            <h3>${esc(b.name)}</h3>
          </header>
          <dl class="rows">
            <div class="row"><dt>${esc($.beneficiary_label)}</dt><dd>${esc(b.beneficiary)}</dd>${copyBtn(b.beneficiary, $.beneficiary_label)}</div>
            <div class="row"><dt>${esc($.iban_label)}</dt><dd class="mono">${esc(b.iban)}</dd>${copyBtn(b.iban, `${b.name} ${$.iban_label}`)}</div>
            <div class="row"><dt>${esc($.swift_label)}</dt><dd class="mono">${esc(b.swift)}</dd>${copyBtn(b.swift, `${b.name} ${$.swift_label}`)}</div>
            <div class="row"><dt>${esc($.currency_label)}</dt><dd>${esc(b.currency)}</dd></div>
          </dl>
        </article>`)
  .join("\n");

/* ---------- Data for script.js ---------- */
const instagramUrl = `https://www.instagram.com/${String(P.instagram).replace(/^@/, "").trim()}/`;
const siteData = {
  start: start.toISOString(),
  end: end.toISOString(),
  when: `${when.short}, ${when.time} Tbilisi`,
  uid: `georgian-folk-workshop-${start.toISOString().slice(0, 10).replace(/-/g, "")}@${String(P.instagram).replace(/^@/, "")}`,
  instagramUrl,
  texts: {
    before: P.countdown_before,
    live: P.countdown_live,
    after: P.countdown_after,
    copied: P.copied_message,
    copiedButton: $.copied_button,
    yourTime: W.your_time_label,
    calendarTitle: P.calendar_title,
    calendarDescription: `${P.calendar_description} ${instagramUrl}`,
    calendarLocation: W.location,
    calendarMessage: P.calendar_message,
  },
};

const siteUrl = (process.env.URL || "").replace(/\/+$/, "");
const [photoW, photoH] = imageSize(fileInRepo(P.photo));
const initials = `${String(P.first_name).trim()[0] || ""}${String(P.last_name).trim()[0] || ""}`.toUpperCase();

const context = {
  page: {
    ...P,
    initials,
    instagram: String(P.instagram).replace(/^@/, ""),
    instagram_url: instagramUrl,
    photo_rel: rel(P.photo),
    photo_og: siteUrl ? `${siteUrl}/${rel(P.photo)}` : rel(P.photo),
    photo_width: photoW,
    photo_height: photoH,
  },
  workshop: W,
  payment: $,
  videos: V,
  when,
  blocks: { videos: videosBlock, learn: learnBlock, banks: banksBlock },
  build: {
    version: Date.now().toString(36),
    json: JSON.stringify(siteData).replace(/</g, "\\u003c"),
  },
};

/* ---------- Render ---------- */
const get = (path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), context);
let html = readFileSync(join(ROOT, "src", "index.html"), "utf8");
html = html.replace(/\{\{\{\s*([\w.]+)\s*\}\}\}/g, (_, k) => {
  const v = get(k);
  if (v === undefined) throw new Error(`Template uses unknown block ${k}`);
  return String(v);
});
html = html.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, k) => {
  const v = get(k);
  if (v === undefined) throw new Error(`Template uses unknown field ${k}`);
  return esc(v);
});

rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST, { recursive: true });
for (const f of ["styles.css", "script.js"]) cpSync(join(ROOT, "src", f), join(DIST, f));
for (const dir of ["img", "video"]) if (existsSync(join(ROOT, dir))) cpSync(join(ROOT, dir), join(DIST, dir), { recursive: true });
writeFileSync(join(DIST, "index.html"), html);

console.log(`Built dist/ · workshop ${when.date}, ${when.year}, ${when.time} Tbilisi · ${clips.length} videos · ${banks.length} banks`);
