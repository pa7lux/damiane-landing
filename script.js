(() => {
  const root = document.documentElement;
  root.classList.add("js");

  // Workshop: Saturday, December 12, 2026, 21:00 Tbilisi (UTC+4) = 17:00 UTC
  const START = new Date("2026-12-12T17:00:00Z");
  const END = new Date(START.getTime() + 75 * 60 * 1000);
  const TITLE = "Georgian folk singing workshop with Damiane Gordeladze";

  /* ---------- Hero image reveal ---------- */
  const heroImg = document.querySelector(".hero__photo img");
  const markLoaded = () => requestAnimationFrame(() => document.body.classList.add("is-loaded"));
  if (heroImg.complete) markLoaded(); else heroImg.addEventListener("load", markLoaded, { once: true });

  /* ---------- Reveal on scroll, short stagger per group ---------- */
  const reveals = [...document.querySelectorAll(".reveal")];
  const groups = new Map();
  reveals.forEach((el) => {
    const key = el.parentElement;
    const i = groups.get(key) || 0;
    el.style.setProperty("--d", `${Math.min(i, 6) * 60}ms`);
    groups.set(key, i + 1);
  });
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px" });
    reveals.forEach((el) => io.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add("is-in"));
  }

  /* ---------- Nav: sliding pill + active section ---------- */
  const nav = document.querySelector("[data-nav]");
  const list = nav.querySelector(".nav__links");
  const links = [...nav.querySelectorAll("[data-link]")];
  const pill = document.createElement("span");
  pill.className = "nav__pill";
  pill.setAttribute("aria-hidden", "true");
  list.prepend(pill);

  const setActive = (id) => {
    let active = null;
    links.forEach((a) => {
      const on = a.getAttribute("href") === `#${id}`;
      a.classList.toggle("is-active", on);
      if (on) { a.setAttribute("aria-current", "true"); active = a; } else a.removeAttribute("aria-current");
    });
    if (active) {
      pill.style.width = `${active.offsetWidth}px`;
      pill.style.transform = `translateX(${active.offsetLeft}px)`;
      pill.style.opacity = "1";
    } else {
      pill.style.opacity = "0";
    }
  };

  const sections = links.map((a) => document.querySelector(a.getAttribute("href")));
  const onScroll = () => {
    nav.classList.toggle("is-scrolled", window.scrollY > 8);
    const probe = window.innerHeight * 0.35;
    let current = sections[0].id;
    sections.forEach((s) => { if (s.getBoundingClientRect().top <= probe) current = s.id; });
    if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) current = sections.at(-1).id;
    setActive(current);
  };
  let ticking = false;
  window.addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => { onScroll(); ticking = false; });
  }, { passive: true });
  window.addEventListener("resize", onScroll);
  document.fonts?.ready.then(onScroll);
  onScroll();

  /* ---------- Copy buttons + toast ---------- */
  const toast = document.querySelector("[data-toast]");
  let toastTimer;
  const showToast = (msg) => {
    toast.textContent = msg;
    toast.classList.add("is-on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("is-on"), 1800);
  };

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const ta = Object.assign(document.createElement("textarea"), { value: text });
      ta.style.cssText = "position:fixed;opacity:0";
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    }
  };

  document.querySelectorAll("[data-copy]").forEach((btn) => {
    const label = btn.textContent;
    btn.addEventListener("click", async () => {
      const ok = await copyText(btn.dataset.copy);
      if (!ok) return showToast("Could not copy, please select the text");
      btn.textContent = "Copied";
      btn.classList.add("is-done");
      showToast(`Copied: ${btn.dataset.copy}`);
      setTimeout(() => { btn.textContent = label; btn.classList.remove("is-done"); }, 1600);
    });
  });

  /* ---------- Countdown in the hero caption ---------- */
  const countdown = document.querySelector("[data-countdown]");
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const tick = () => {
    const now = new Date();
    if (now >= END) { countdown.textContent = "Thank you for singing with us"; return; }
    if (now >= START) { countdown.textContent = "Live now on Zoom · link in Instagram bio"; return; }
    const ms = START - now;
    const d = Math.floor(ms / 864e5);
    const h = Math.floor((ms % 864e5) / 36e5);
    const m = Math.floor((ms % 36e5) / 6e4);
    const parts = d > 0 ? [plural(d, "day"), plural(h, "hour")] : [plural(h, "hour"), plural(m, "min")];
    countdown.textContent = `Starts in ${parts.join(" ")} · Dec 12, 9:00 PM Tbilisi`;
  };
  tick();
  setInterval(tick, 30000);

  /* ---------- Visitor's local time ---------- */
  const localEl = document.querySelector("[data-localtime]");
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && tz !== "Asia/Tbilisi") {
      const fmt = new Intl.DateTimeFormat(undefined, {
        weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
      });
      localEl.textContent = `Your time: ${fmt.format(START)}`;
      localEl.hidden = false;
    }
  } catch { /* keep Tbilisi time only */ }

  /* ---------- Add to calendar (.ics) ---------- */
  const icsDate = (d) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  document.querySelector("[data-ics]").addEventListener("click", () => {
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//damigorde//workshop//EN", "CALSCALE:GREGORIAN",
      "BEGIN:VEVENT",
      "UID:georgian-folk-workshop-20261212@damigorde",
      `DTSTAMP:${icsDate(new Date())}`,
      `DTSTART:${icsDate(START)}`,
      `DTEND:${icsDate(END)}`,
      `SUMMARY:${TITLE}`,
      "DESCRIPTION:A traditional Adjarian folk song\\, Georgian polyphonic singing and simple dance steps. The Zoom link will be in the Instagram bio: https://www.instagram.com/damigorde/",
      "LOCATION:Online via Zoom",
      "URL:https://www.instagram.com/damigorde/",
      "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", "DESCRIPTION:Workshop starts in 30 minutes", "END:VALARM",
      "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "georgian-folk-workshop.ics" });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("Calendar file downloaded");
  });
})();
