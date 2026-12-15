/* Общий скрипт портфолио: главная и страницы кейсов. */
(function () {
  "use strict";
  const PROFILE = window.PROFILE || {};
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(pointer: fine)").matches;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  /* ---------- контакты из config.js ---------- */
  const ext = (a, url) => { a.href = url; a.target = "_blank"; a.rel = "noopener"; };
  $$("[data-telegram]").forEach(a => ext(a, PROFILE.telegram));
  // нет почты в config.js — прячем кнопку «Почта»
  $$("[data-email]").forEach(a => { if (PROFILE.email) a.href = "mailto:" + PROFILE.email; else a.hidden = true; });
  $$("[data-github]").forEach(a => ext(a, PROFILE.github));
  // нет ссылки на Fiverr в config.js — прячем кнопку
  $$("[data-fiverr]").forEach(a => { if (PROFILE.fiverr) ext(a, PROFILE.fiverr); else a.hidden = true; });
  $$("[data-code]").forEach(a => ext(a, `${PROFILE.github}/tree/main/${a.dataset.code}`));
  $$("[data-name]").forEach(el => (el.textContent = PROFILE.name));

  /* ---------- переход между страницами: шторка ---------- */
  const curtain = document.createElement("div");
  curtain.className = "curtain";
  curtain.innerHTML = '<span class="curtain-text"></span>';
  document.body.appendChild(curtain);
  const ctext = curtain.firstChild;

  function reveal() {
    // пришли со шторкой — убираем её вверх
    if (document.documentElement.classList.contains("arrive")) {
      ctext.textContent = sessionStorage.getItem("curtainText") || "";
      curtain.classList.add("show");
      document.documentElement.classList.remove("arrive");
      requestAnimationFrame(() => requestAnimationFrame(() => curtain.classList.add("leave")));
      setTimeout(() => curtain.classList.remove("show", "leave"), 1000);
    }
  }
  sessionStorage.removeItem("curtain");

  if (!reduce) document.addEventListener("click", e => {
    const a = e.target.closest("a");
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (a.target === "_blank" || a.hasAttribute("download")) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || !/\.html?$|\/$/.test(url.pathname)) return;
    if (url.pathname === location.pathname) return; // якорь на той же странице
    if (!url.pathname.includes("/work/") && !/\/(index\.html)?$/.test(url.pathname)) return; // демо открываем как обычно
    e.preventDefault();
    const text = a.dataset.curtain || "";
    ctext.textContent = text;
    sessionStorage.setItem("curtain", "1");
    sessionStorage.setItem("curtainText", text);
    curtain.classList.add("show", "enter");
    setTimeout(() => (location.href = url.href), 650);
  });
  // «Назад» в браузере из кэша — шторку убираем
  addEventListener("pageshow", ev => { if (ev.persisted) curtain.classList.remove("show", "enter", "leave"); });

  /* ---------- прелоадер «Привет» (только на главной, раз за сессию) ---------- */
  function startPage() { document.body.classList.add("ready"); typeHi(); }
  const pre = $(".preloader");
  const arrived = document.documentElement.classList.contains("arrive");
  if (!pre) { reveal(); startPage(); }
  else if (reduce || arrived || sessionStorage.getItem("seen")) { pre.remove(); reveal(); startPage(); }
  else {
    const words = document.documentElement.lang === "en"
      ? ["Hello", "Ahoj", "Hola", "Bonjour", "Ciao", "Hello"]
      : ["Привет", "Hello", "Ahoj", "Bonjour", "Ciao", "Привет"];
    let i = 0; const el = $("#hello");
    const t = setInterval(() => {
      el.textContent = words[++i];
      if (i === words.length - 1) {
        clearInterval(t);
        setTimeout(() => {
          pre.classList.add("done"); sessionStorage.setItem("seen", 1);
          setTimeout(startPage, 350); setTimeout(() => pre.remove(), 1200);
        }, 380);
      }
    }, 170);
  }

  function typeHi() {
    const el = $("#typed"); if (!el) return;
    const text = el.dataset.text || "> привет, я";
    if (reduce) { el.textContent = text; return; }
    let i = 0;
    const t = setInterval(() => {
      el.innerHTML = text.slice(0, ++i) + '<span class="caret"></span>';
      if (i >= text.length) clearInterval(t);
    }, 55);
  }

  /* ---------- параллакс 3D-сцены ---------- */
  const hero = $(".hero");
  const perFrame = fn => { let raf = 0, ev; return e => { ev = e; if (!raf) raf = requestAnimationFrame(() => { raf = 0; fn(ev); }); }; };
  if (hero && fine && !reduce) hero.addEventListener("mousemove", perFrame(e => {
    const r = hero.getBoundingClientRect();
    hero.style.setProperty("--mx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
    hero.style.setProperty("--my", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
  }));

  /* ---------- магнитные кнопки ---------- */
  if (fine && !reduce) $$(".magnetic").forEach(el => {
    el.addEventListener("mousemove", e => {
      const r = el.getBoundingClientRect();
      el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.25}px, ${(e.clientY - r.top - r.height / 2) * 0.35}px)`;
    });
    el.addEventListener("mouseleave", () => (el.style.transform = ""));
  });

  /* ---------- 3D-наклон и блик ---------- */
  if (fine && !reduce) $$(".tilt").forEach(el => {
    el.addEventListener("mousemove", perFrame(e => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      el.style.transform = `perspective(900px) rotateX(${(0.5 - y) * 6}deg) rotateY(${(x - 0.5) * 8}deg)`;
      el.style.setProperty("--gx", x * 100 + "%"); el.style.setProperty("--gy", y * 100 + "%");
    }));
    el.addEventListener("mouseleave", () => (el.style.transform = ""));
  });

  /* ---------- видео-превью: постер → анимация ---------- */
  function play(img) { if (img.dataset.anim && img.getAttribute("src") !== img.dataset.anim) img.src = img.dataset.anim; }
  function stop(img) { if (img.dataset.poster) img.src = img.dataset.poster; }
  const animImgs = $$("img[data-anim]");
  animImgs.forEach(img => (img.dataset.poster = img.getAttribute("src")));
  if (!reduce) {
    if (fine) {
      $$(".work").forEach(w => {
        const img = $("img[data-anim]", w); if (!img) return;
        w.addEventListener("mouseenter", () => play(img));
        w.addEventListener("mouseleave", () => stop(img));
        w.addEventListener("focus", () => play(img));
        w.addEventListener("blur", () => stop(img));
      });
      // большие обложки на страницах кейсов играют всегда, когда видны
      const io = new IntersectionObserver(es => es.forEach(e => (e.isIntersecting ? play(e.target) : stop(e.target))), { threshold: 0.3 });
      $$(".case-cover img[data-anim]").forEach(i => io.observe(i));
    } else {
      // на телефоне играет та карточка, которая сейчас на экране
      const io = new IntersectionObserver(es => es.forEach(e => (e.isIntersecting ? play(e.target) : stop(e.target))), { threshold: 0.6 });
      animImgs.forEach(i => io.observe(i));
    }
  }

  /* ---------- 3D-ленты: едут навстречу, ускоряются и разворачиваются при прокрутке ----------
     Движение — анимация браузера (Web Animations API): её крутит видеокарта, скрипт в каждом кадре не работает. */
  const tracks = $$(".ribbon .track");
  const ribbons = $(".ribbons");
  if (tracks.length && !reduce) {
    tracks.forEach(t => (t.innerHTML = t.innerHTML.repeat(4)));
    let anims = [], flip = 1, boost = 0, lastY = scrollY, raf = 0, visible = true;
    const BASE = 0.7 * 60;                      // px в секунду без прокрутки
    const build = () => {
      const keep = anims.map(a => a.currentTime);
      anims.forEach(a => a.cancel());
      anims = tracks.map((t, i) => {
        const q = t.scrollWidth / 4, dir = +t.dataset.dir || -1;
        const kf = dir < 0 ? [{ transform: "translate3d(0,0,0)" }, { transform: `translate3d(${-q}px,0,0)` }]
                           : [{ transform: `translate3d(${-q}px,0,0)` }, { transform: "translate3d(0,0,0)" }];
        const a = t.animate(kf, { duration: (q / BASE) * 1000, iterations: Infinity });
        a.currentTime = keep[i] || 1e8;          // далеко от нуля — можно крутить и назад
        if (!visible) a.pause();
        return a;
      });
    };
    const rate = () => anims.forEach(a => (a.playbackRate = flip * (1 + boost / 0.7)));
    const decay = () => {
      boost *= 0.94; rate();
      raf = boost > 0.02 ? requestAnimationFrame(decay) : 0;
      if (!raf) { boost = 0; rate(); }
    };
    addEventListener("scroll", () => {
      const d = scrollY - lastY; lastY = scrollY;
      if (d) flip = d > 0 ? 1 : -1;
      boost = Math.min(boost + Math.abs(d) * 0.04, 6);
      if (visible && !raf) raf = requestAnimationFrame(decay);
    }, { passive: true });
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      anims.forEach(a => (visible ? a.play() : a.pause()));
    }).observe(ribbons);
    build();
    document.fonts && document.fonts.ready.then(build);   // ширина лент меняется, когда догружается шрифт
    let rt; addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(build, 200); });
  }

  /* ---------- 3D-сцена в первом экране замирает, когда её не видно ---------- */
  if (hero) new IntersectionObserver(([e]) => hero.classList.toggle("off", !e.isIntersecting)).observe(hero);

  /* ---------- шапка и мобильное меню ---------- */
  const header = $("#header"), burger = $("#burger"), menu = $("#menu");
  let prev = 0;
  addEventListener("scroll", () => {
    const y = scrollY;
    header.classList.toggle("solid", y > 40);
    header.classList.toggle("hide", y > prev && y > 400 && !menu.classList.contains("is-open"));
    prev = y;
  }, { passive: true });
  function setMenu(open) {
    menu.classList.toggle("is-open", open);
    burger.setAttribute("aria-expanded", open);
    burger.textContent = open ? "✕" : "☰";
    document.body.style.overflow = open ? "hidden" : "";
  }
  burger.addEventListener("click", () => setMenu(!menu.classList.contains("is-open")));
  $$("a", menu).forEach(a => a.addEventListener("click", () => setMenu(false)));
  addEventListener("keydown", e => { if (e.key === "Escape" && menu.classList.contains("is-open")) setMenu(false); });

  /* ---------- FAQ: плавное раскрытие ---------- */
  $$(".faq details").forEach(d => {
    const sum = $("summary", d), body = $(".faq-a", d);
    sum.addEventListener("click", e => {
      if (reduce) return;
      e.preventDefault();
      if (d.open) {
        body.style.height = body.scrollHeight + "px";
        requestAnimationFrame(() => (body.style.height = "0px"));
        body.addEventListener("transitionend", () => { d.open = false; body.style.height = ""; }, { once: true });
      } else {
        d.open = true;
        const h = body.scrollHeight; body.style.height = "0px";
        requestAnimationFrame(() => (body.style.height = h + "px"));
        body.addEventListener("transitionend", () => (body.style.height = ""), { once: true });
      }
    });
  });

  /* ---------- появление при прокрутке ---------- */
  const rio = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add("on"); rio.unobserve(e.target); }
  }), { threshold: 0.12 });
  $$(".reveal").forEach(el => rio.observe(el));

  /* ---------- местное время ---------- */
  const clock = $("#clock");
  if (clock) {
    const tz = PROFILE.timezone || "Europe/Prague";
    const loc = document.documentElement.lang === "en" ? "en-GB" : "ru-RU";
    const label = clock.dataset.tzLabel || PROFILE.timezoneLabel || "";
    const tick = () => (clock.textContent = new Date().toLocaleTimeString(loc, { hour: "2-digit", minute: "2-digit", timeZone: tz }) + " " + label);
    tick(); setInterval(tick, 30000);
  }
})();
