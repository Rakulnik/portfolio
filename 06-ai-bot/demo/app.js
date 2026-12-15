/* Scripted demo of the AI clinic assistant.
   The real bot (../assistant) sends messages to Claude; here the conversations are
   prepared in advance so the page works anywhere without an API key. */
(() => {
  const $ = id => document.getElementById(id);
  const chat = $("chat"), chips = $("chips"), steps = $("steps"), alerts = $("alerts"), rows = $("rows"), status = $("status");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sleep = ms => new Promise(r => setTimeout(r, reduce ? Math.min(ms, 60) : ms));
  const hhmm = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  const esc = s => s.replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // the nearest Saturday after today — the booking scenario uses real dates
  const sat = new Date(); sat.setDate(sat.getDate() + ((6 - sat.getDay() + 7) % 7 || 7));
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const SAT = iso(sat), SAT_HUMAN = sat.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const mon = new Date(sat); mon.setDate(sat.getDate() + 2);

  /* ---------------- building blocks ---------------- */
  let busy = false, firstStep = true;

  function bubble(text, who) {
    const el = document.createElement("div");
    el.className = `msg ${who}`;
    el.innerHTML = `${esc(text)}<time>${hhmm()}</time>`;
    chat.appendChild(el); chat.scrollTop = chat.scrollHeight;
  }
  async function typing(ms) {
    const el = document.createElement("div"); el.className = "dots"; el.innerHTML = "<i></i><i></i><i></i>";
    chat.appendChild(el); chat.scrollTop = chat.scrollHeight;
    status.textContent = "typing…"; status.classList.add("typing");
    await sleep(ms);
    el.remove(); status.textContent = "bot · online"; status.classList.remove("typing");
  }
  function step(ic, title, detail = "", code = "", cls = "") {
    if (firstStep) { steps.innerHTML = ""; firstStep = false; }
    const li = document.createElement("li");
    li.className = `step ${cls}`;
    li.innerHTML = `<span class="ic">${ic}</span><div><b>${esc(title)}</b>${detail ? `<span>${esc(detail)}</span>` : ""}${code ? `<code>${esc(code)}</code>` : ""}</div>`;
    steps.appendChild(li); steps.scrollTop = steps.scrollHeight;
  }
  function divider(label) {
    if (firstStep) { steps.innerHTML = ""; firstStep = false; }
    const li = document.createElement("li"); li.className = "sep"; li.textContent = `${label} · ${hhmm()}`;
    steps.appendChild(li);
  }
  function alert(html, urgent = false) {
    if (alerts.querySelector(".muted")) alerts.innerHTML = "";
    const el = document.createElement("div"); el.className = `alert${urgent ? " urgent" : ""}`; el.innerHTML = html;
    alerts.prepend(el);
  }
  function row(day, hour, service, client, fresh = false) {
    const tr = document.createElement("tr"); if (fresh) tr.className = "new";
    tr.dataset.key = `${iso(day)} ${hour}`;
    tr.innerHTML = `<td>${esc(day.toLocaleDateString("en-GB", { weekday: "short" }))} ${hour}</td><td>${esc(service)}</td><td>${esc(client)}</td>`;
    const after = [...rows.children].find(r => r.dataset.key > tr.dataset.key);
    rows.insertBefore(tr, after || null);
  }
  const tool = (name, input) => `${name}(${JSON.stringify(input)})`;

  // bookings that already exist in the demo clinic
  row(sat, "11:00", "Check-up", "J. Svoboda");
  row(mon, "09:00", "Filling", "M. Ivanova");

  /* ---------------- scenarios ---------------- */
  const SCENARIOS = [
    {
      label: "💬 Prices & hours", run: async () => {
        bubble("Hi! How much is a teeth cleaning and are you open on Saturday?", "out");
        divider("New message");
        step("🌐", "Language: English", "The reply will be in the client's language");
        step("📚", "Knowledge base", "Found: “Services and prices”, “Opening hours”");
        await typing(1500);
        bubble("Hi! A professional cleaning is 1 900 CZK and takes about an hour. On Saturdays we're open 9:00–13:00 for check-ups and hygiene, so a cleaning works fine 🙂 Shall I find you a time?", "in");
        step("✅", "Answered from the knowledge base", "No tools needed · 1 API call", "", "ok");
      }
    },
    {
      label: "🗓 Book a cleaning", once: true, run: async () => {
        bubble("Yes please, this Saturday morning", "out");
        divider("New message");
        step("🧠", "Intent: book an appointment", `“this Saturday” → ${SAT}, from the date stamp on the message`);
        step("🔧", "Tool call", "Checks real free time in the database", tool("get_free_slots", { date: SAT }), "tool");
        await sleep(700);
        step("📦", "Tool result", "11:00 is already taken", JSON.stringify({ date: SAT, free: ["09:00", "10:00", "12:00"] }));
        await typing(1400);
        bubble(`On ${SAT_HUMAN} I have 9:00, 10:00 or 12:00. Which one suits you? And please send your name and phone number.`, "in");
        await sleep(1300);
        bubble("10:00. Anna Novak, +420 603 123 456", "out");
        divider("New message");
        await typing(1300);
        bubble(`Let me check: professional cleaning, ${SAT_HUMAN} at 10:00, Anna Novak, +420 603 123 456. Shall I book it?`, "in");
        step("🛡", "Asks for confirmation first", "Books only after an explicit “yes” — rule from the system prompt");
        await sleep(1200);
        bubble("Yes!", "out");
        divider("New message");
        step("🔧", "Tool call", "", tool("book_appointment", { slot: `${SAT} 10:00`, service: "Professional cleaning", name: "Anna Novak", phone: "+420 603 123 456" }), "tool");
        await sleep(700);
        step("💾", "Saved to SQLite", "UNIQUE slot constraint — two clients can't take the same time", JSON.stringify({ booked: true, id: 3, slot: `${SAT} 10:00` }));
        await typing(1200);
        bubble(`Done ✅ See you on ${SAT_HUMAN} at 10:00. Please come 10 minutes early and bring your ID and insurance card. Address: Vinohradská 48, Prague 2.`, "in");
        alert(`<b>🗓 New booking</b>${esc(SAT_HUMAN)}, 10:00 — Professional cleaning<br>Anna Novak, +420 603 123 456`);
        row(sat, "10:00", "Professional cleaning", "Anna Novak", true);
        step("🔔", "Staff notified in Telegram", "Booking appears in the admin list instantly", "", "ok");
      }
    },
    {
      label: "🇨🇿 Česky: pojišťovna", run: async () => {
        bubble("Dobrý den, berete pojišťovnu VZP?", "out");
        divider("New message");
        step("🌐", "Language: Czech", "The client wrote in Czech — the answer is in Czech");
        step("📚", "Knowledge base", "Found: “Payment” — insurers VZP, ZPMV, OZP");
        await typing(1500);
        bubble("Dobrý den! Ano, spolupracujeme s VZP, ZPMV i OZP — základní výplně a preventivní prohlídky hradí pojišťovna, fakturujeme jí přímo. Vezměte si s sebou kartičku pojištěnce. Mám vám najít termín?", "in");
        step("✅", "Answered in Czech", "Same bot, same knowledge base written in English", "", "ok");
      }
    },
    {
      label: "🇷🇺 Toothache — urgent", run: async () => {
        bubble("Здравствуйте, очень сильно болит зуб и опухла щека. Что делать?", "out");
        divider("New message");
        step("🌐", "Language: Russian");
        step("🚨", "Urgent symptoms: pain + swelling", "Never diagnoses — passes the case to a person", "", "urgent");
        step("🔧", "Tool call", "", tool("handoff_to_human", { reason: "Severe toothache with facial swelling", urgent: true }), "tool");
        await sleep(600);
        alert("<b>🚨 URGENT</b>Severe toothache with facial swelling<br>Client: Telegram chat · replied in Russian", true);
        await typing(1500);
        bubble("Очень сочувствую — с отёком лучше не тянуть. Я передал ваше сообщение администратору как срочное: вам перезвонят в течение 15 минут, на сегодня у нас есть экстренные окна. Если клиника уже закрыта — экстренная стоматология работает ежедневно с 19:00 до 7:00, Palackého 5, Прага 1.", "in");
        step("🔔", "Staff alerted immediately", "Urgent cases go straight to the clinic staff", "", "ok");
      }
    },
    {
      label: "❓ Do you do braces?", run: async () => {
        bubble("Do you do braces for adults?", "out");
        divider("New message");
        step("📚", "Knowledge base", "Nothing about braces");
        step("🛡", "Doesn't make things up", "No answer in the knowledge base → ask a colleague");
        step("🔧", "Tool call", "", tool("handoff_to_human", { reason: "Asks about braces for adults — not in the knowledge base", urgent: false }), "tool");
        await typing(1400);
        bubble("Good question! I don't have information about braces here, so I've asked a colleague — they'll reply to you in this chat today.", "in");
        alert("<b>💬 Needs a person</b>Asks about braces for adults — not in the knowledge base");
      }
    },
  ];

  /* ---------------- free text: matched to a prepared answer ---------------- */
  const lang = t => /[а-яё]/i.test(t) ? "ru" : /[ěščřžýáíéůú]/i.test(t) || /\b(dobr|prosím|děkuj|cena|kolik)/i.test(t) ? "cs" : "en";
  const LANG_NAME = { en: "English", cs: "Czech", ru: "Russian" };
  const INTENTS = [
    { re: /pric|cost|how much|cen|kolik|stoj|цен|стоим|сколько/i, name: "prices", a: {
      en: "Check-up 900 CZK, cleaning 1 900 CZK, whitening 6 500 CZK, fillings from 2 200 CZK. Want me to book you in?",
      cs: "Prohlídka 900 Kč, dentální hygiena 1 900 Kč, bělení 6 500 Kč, výplně od 2 200 Kč. Mám vás objednat?",
      ru: "Осмотр — 900 крон, чистка — 1 900, отбеливание — 6 500, пломбы — от 2 200 крон. Записать вас?" } },
    { re: /open|hour|when|otevř|kdy|hodin|работ|часы|когда/i, name: "opening hours", a: {
      en: "We're open Mon–Thu 8:00–18:00, Fri 8:00–16:00 and Sat 9:00–13:00. Sunday closed.",
      cs: "Máme otevřeno po–čt 8:00–18:00, pá 8:00–16:00 a so 9:00–13:00. V neděli zavřeno.",
      ru: "Мы работаем пн–чт 8:00–18:00, пт 8:00–16:00, сб 9:00–13:00. В воскресенье выходной." } },
    { re: /where|address|adres|kde|где|адрес/i, name: "address", a: {
      en: "Vinohradská 48, Prague 2 — a 5-minute walk from Jiřího z Poděbrad metro (line A).",
      cs: "Vinohradská 48, Praha 2 — 5 minut pěšky od metra Jiřího z Poděbrad (linka A).",
      ru: "Vinohradská 48, Прага 2 — 5 минут пешком от метро Jiřího z Poděbrad (линия A)." } },
    { re: /pain|hurt|swell|bolí|bolest|otok|бол|опух/i, name: "urgent", urgent: true, a: {
      en: "I'm sorry it hurts. I've passed your message to our staff as urgent — they'll call you back within 15 minutes.",
      cs: "To je mi líto. Předal jsem vaši zprávu kolegům jako urgentní — do 15 minut vám zavolají.",
      ru: "Сочувствую. Я передал ваше сообщение администратору как срочное — вам перезвонят в течение 15 минут." } },
    { re: /book|appoint|objedn|termín|запис|приём|прием/i, name: "booking", a: {
      en: "Sure! Which service and which day would you like? I'll check the free times.",
      cs: "Jistě! Jakou službu a který den byste chtěli? Podívám se na volné termíny.",
      ru: "Конечно! На какую услугу и какой день? Я проверю свободное время." } },
    { re: /^(hi|hello|hey|ahoj|dobrý den|привет|здравствуй)/i, name: "greeting", a: {
      en: "Hi! I can tell you about prices and opening hours or book a visit. How can I help?",
      cs: "Dobrý den! Poradím s cenami a otevírací dobou nebo vás objednám. S čím mohu pomoci?",
      ru: "Здравствуйте! Подскажу цены и часы работы или запишу на приём. Чем помочь?" } },
  ];
  const UNKNOWN = {
    en: "I don't have that information here, so I've asked a colleague — they'll reply in this chat today.",
    cs: "Tuto informaci tu nemám, zeptal jsem se kolegy — odpoví vám v tomto chatu ještě dnes.",
    ru: "У меня нет этой информации, я спросил коллегу — вам ответят в этом чате сегодня." };

  async function freeText(text) {
    const l = lang(text), intent = INTENTS.find(i => i.re.test(text));
    bubble(text, "out");
    divider("New message");
    step("🌐", `Language: ${LANG_NAME[l]}`);
    step("🧪", "Demo mode", intent ? `Matched a prepared answer: “${intent.name}”. The real bot asks Claude.` : "No prepared answer — the real bot would hand this to a person");
    if (intent?.urgent || !intent) {
      step("🔧", "Tool call", "", tool("handoff_to_human", { reason: text.slice(0, 80), urgent: !!intent?.urgent }), "tool");
      alert(`<b>${intent?.urgent ? "🚨 URGENT" : "💬 Needs a person"}</b>${esc(text.slice(0, 120))}`, !!intent?.urgent);
    }
    await typing(1100);
    bubble(intent ? intent.a[l] : UNKNOWN[l], "in");
  }

  /* ---------------- wiring ---------------- */
  async function play(fn, btn) {
    if (busy) return;
    busy = true; [...chips.children].forEach(b => (b.disabled = true));
    try { await fn(); } finally {
      busy = false; [...chips.children].forEach(b => (b.disabled = b.dataset.used === "1"));
    }
  }
  SCENARIOS.forEach(s => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = s.label;
    b.onclick = () => { if (s.once) b.dataset.used = "1"; play(s.run, b); };
    chips.appendChild(b);
  });
  $("form").addEventListener("submit", e => {
    e.preventDefault();
    const t = $("text").value.trim(); if (!t || busy) return;
    $("text").value = ""; play(() => freeText(t));
  });

  window.demo = { scenarios: SCENARIOS, play };   // used to record the portfolio preview
  (async () => { await sleep(500); await typing(800); bubble("Hi! I'm the MintSmile clinic assistant 🦷\nAsk me about prices, opening hours or book a visit — in English, Czech or Russian.", "in"); })();
})();
