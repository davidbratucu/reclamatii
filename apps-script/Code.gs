/**
 * Reclamații Campack (v5, decembrie 2026)
 *
 * Primește reclamațiile din aplicația de pe telefon și le scrie în foaia „Reclamatii”
 * a acestui Google Sheet; pozele merg într-un folder din Google Drive.
 * Servește și aplicația Registru (vezi, filtrezi și modifici reclamațiile).
 *
 * Două coduri (nu contează literele mari sau mici):
 *   CODUL_ECHIPEI   — toți colegii: trimit reclamații și văd răspunsul la cele înregistrate de ei;
 *   CODUL_REGISTRU  — doar cei care rezolvă reclamațiile: văd tot și pot modifica.
 *
 * v4 adaugă coloane la capătul foii: departament, sursă (client / intern / recepție marfă),
 * furnizor și lot cu reclamația la furnizor, adresa și data de livrare cu pașii depozitului,
 * costul, termenul inițial (nu se mai pierde când se mută termenul) și jurnalul modificărilor.
 *
 * v5: fiecare om are un cont (foaia „Conturi”): 100 de locuri pregătite, „Persoana 1” … „Persoana 100”, fiecare cu parola ei.
 * Cine își scrie numele prima dată primește următorul loc liber și parola lui; de pe alt telefon intră cu numele și parola.
 * Codul echipei se cere doar la crearea contului; cine creează contul cu codul registrului primește și acces la Registru
 * (coloana „Registru” = da; o poți scrie sau șterge și de mână). Parola uitată: o citești sau o schimbi în foaia „Conturi”.
 *
 * După ce lipești codul: ▶ Run „pregateste” o dată, apoi
 * Deploy → Manage deployments → ✏️ → Version: New version → Deploy (adresa rămâne aceeași).
 */
const CODUL_ECHIPEI = "schimba-ma-2026";
const CODUL_REGISTRU = "schimba-registru-2026";
const FOAIE = "Reclamatii";
const FOLDER_POZE = "Reclamatii Campack - poze";
const TERMEN_ZILE = 15;

const COLOANE = ["Nr", "Primită în aplicație", "Data primirii", "Termen răspuns", "Stare", "Responsabil",
  "Client", "Contact", "Telefon", "Email", "Comandă / factură", "Produs", "Cantitate", "Tip", "Primită prin",
  "Prioritate", "Ce cere clientul", "Descriere", "Poze", "Înregistrată de", "Soluție / note", "Data închiderii", "ID", "Închisă",
  "Ultima modificare",
  "Departament", "Sursă", "Furnizor", "Lot", "NIR / factură furnizor", "Reclamație furnizor", "NC furnizor nr", "NC furnizor valoare",
  "Adresă livrare", "Data acțiune", "Pași depozit", "Cost (lei)", "Termen inițial", "Jurnal"];
// cheile pe care le primesc aplicațiile, în ordinea coloanelor
const CHEI = ["nr", "primitaApp", "dataPrimire", "termen", "stare", "responsabil", "client", "contact", "telefon", "email",
  "comanda", "produs", "cantitate", "tip", "canal", "prioritate", "solicitare", "descriere", "poze", "inregistrataDe",
  "solutie", "dataInchidere", "id", "inchisa", "modificat",
  "departament", "sursa", "furnizor", "lot", "nir", "reclFurnizor", "ncNr", "ncValoare",
  "adresa", "dataActiune", "pasi", "cost", "termenInitial", "jurnal"];
const STARI = ["Înregistrată", "În analiză", "Soluție propusă", "Rezolvată", "Respinsă"];
const INCHISE = ["Rezolvată", "Respinsă"];
const DEPARTAMENTE = ["Achiziții", "Vânzări", "Depozit / Logistică", "Magazin online", "Producție", "Contabilitate"];
const SURSE = ["Client", "Intern (depozit)", "Recepție marfă"];
const RECL_FURNIZOR = ["", "Nedeschisă", "Trimisă", "NC primită", "Refuzată"];
const PASI = ["Pregătit", "Expediat", "Retur primit"];
const PRIO = { normala: "Normală", ridicata: "Ridicată", scazuta: "Scăzută" };
const C = {};
CHEI.forEach(function (k, i) { C[k] = i + 1; }); // numărul coloanei după cheie

// ce se poate schimba din Registru și cum se verifică
const EDITABILE = {
  stare: { t: "lista", l: STARI }, responsabil: { t: "text", max: 80 }, solutie: { t: "text", max: 5000 },
  termen: { t: "data", obl: true }, departament: { t: "lista", l: [""].concat(DEPARTAMENTE) },
  furnizor: { t: "text", max: 120 }, lot: { t: "text", max: 80 }, nir: { t: "text", max: 80 },
  reclFurnizor: { t: "lista", l: RECL_FURNIZOR }, ncNr: { t: "text", max: 60 }, ncValoare: { t: "numar" },
  adresa: { t: "text", max: 300 }, dataActiune: { t: "data" }, cost: { t: "numar" }
};
const ETICHETE = { stare: "stare", responsabil: "responsabil", solutie: "soluție", termen: "termen", departament: "departament",
  furnizor: "furnizor", lot: "lot", nir: "NIR", reclFurnizor: "reclamație furnizor", ncNr: "NC nr", ncValoare: "NC valoare",
  adresa: "adresă livrare", dataActiune: "data acțiune", cost: "cost" };

function doPost(e) {
  let d;
  try { d = JSON.parse(e.postData.contents); } catch (err) { return raspuns({ ok: false, error: "date invalide" }); }
  if (!d) return raspuns({ ok: false, error: "date invalide" });
  const cod = String(d.code || "").trim().toLowerCase();
  const echipa = cod === CODUL_ECHIPEI.toLowerCase(), registru = cod === CODUL_REGISTRU.toLowerCase();
  try {
    // ---- conturi: intrarea nu cere încă un cont
    if (d.action === "cont") return raspuns(contExista(d.nume));
    if (d.action === "creeaza") return raspuns(creeazaCont(d, echipa, registru));
    if (d.action === "intra") return raspuns(intra(d, registru));
    const cont = d.cont ? contCuToken(d.cont, d.token) : null;
    if (!cont) {
      // o reclamație rămasă în așteptare pe un telefon cu aplicația veche nu se pierde
      if ((echipa || registru) && !d.action && !d.ping) return raspuns(adauga(d));
      return raspuns({ ok: false, error: "cod" });
    }
    d.user = cont.nume; // numele vine din cont, nu din ce scrie telefonul
    if (d.action === "parola") return raspuns(schimbaParola(cont, d));
    // ---- Registru: doar conturile cu acces
    if (d.action === "lista" || d.action === "modifica" || d.action === "poza") {
      if (!cont.registru) return raspuns({ ok: false, error: "cod" });
      if (d.action === "lista") return raspuns(lista());
      if (d.action === "poza") return raspuns(poza(d.url));
      return raspuns(modifica(d));
    }
    // ---- aplicația de trimitere
    if (d.ping) return raspuns({ ok: true });
    if (d.action === "stare") return raspuns(stari(d.ids, d.user));
    if (d.action === "clienti") return raspuns(clienti());
    return raspuns(adauga(d));
  } catch (err) {
    return raspuns({ ok: false, error: "eroare în tabel: " + err.message });
  }
}

function doGet() { return raspuns({ ok: true, app: "Reclamatii Campack", versiune: 5 }); }

/* ---------------------------------------------------------------- conturi */
const FOAIE_CONTURI = "Conturi";
const NR_CONTURI = 100;
const COL_CONTURI = ["Nr", "Persoană", "Nume", "Parolă", "Registru", "Creat la", "Ultima intrare"];
const INCERCARI = 5, BLOCAJ_SEC = 300;

/** Foaia cu conturi: 100 de locuri, fiecare cu parola lui. Se poate rula de câte ori vrei; nu schimbă ce există. */
function foaieConturi() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(FOAIE_CONTURI);
  if (!sh) sh = ss.insertSheet(FOAIE_CONTURI);
  if (sh.getLastRow() < NR_CONTURI + 1) {
    incearcaC(function () { sh.getRange(1, 3, NR_CONTURI + 1, 2).setNumberFormat("@"); });
    sh.getRange(1, 1, 1, COL_CONTURI.length).setValues([COL_CONTURI]);
    const v = sh.getRange(2, 1, NR_CONTURI, 4).getValues();
    for (let i = 0; i < NR_CONTURI; i++) {
      if (!v[i][0]) { v[i][0] = i + 1; v[i][1] = "Persoana " + (i + 1); }
      if (!String(v[i][3]).trim()) v[i][3] = String(1000 + Math.floor(Math.random() * 9000));
    }
    sh.getRange(2, 1, NR_CONTURI, 4).setValues(v);
    incearcaC(function () { sh.getRange(1, 1, 1, COL_CONTURI.length).setFontWeight("bold"); sh.setFrozenRows(1); });
  }
  return sh;
}
function incearcaC(f) { try { f(); } catch (err) { console.log("sărit: " + err.message); } }
function conturi(sh) {
  return sh.getRange(2, 1, NR_CONTURI, 5).getValues().map(function (r, i) {
    return { rand: i + 2, nr: Number(r[0]) || i + 1, persoana: String(r[1] || "Persoana " + (i + 1)), nume: String(r[2] || "").trim(),
      parola: String(r[3] == null ? "" : r[3]).trim(), registru: ["da", "x", "1", "true", "yes"].indexOf(fara(r[4])) >= 0 };
  });
}
function secret() {
  const p = PropertiesService.getScriptProperties();
  let x = p.getProperty("SECRET");
  if (!x) { x = Utilities.getUuid() + Utilities.getUuid(); p.setProperty("SECRET", x); }
  return x;
}
function jeton(c) {
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, secret() + "|" + c.nr + "|" + c.parola, Utilities.Charset.UTF_8);
  return b.map(function (x) { return ((x + 256) % 256).toString(16).padStart(2, "0"); }).join("");
}
function contCuToken(nr, token) {
  const c = conturi(foaieConturi()).filter(function (x) { return String(x.nr) === String(nr) && x.nume; })[0];
  return c && token && jeton(c) === String(token) ? c : null;
}
function contDupaNume(lista, nume) {
  const n = fara(nume);
  return n ? lista.filter(function (x) { return fara(x.nume) === n; })[0] : null;
}
function contExista(nume) {
  const c = contDupaNume(conturi(foaieConturi()), nume);
  return { ok: true, exista: !!c, nume: c ? c.nume : t(nume, 60) };
}
function blocat(c) { return Number(CacheService.getScriptCache().get("gresit" + c.nr) || 0) >= INCERCARI; }
function gresit(c) {
  const k = "gresit" + c.nr, n = Number(CacheService.getScriptCache().get(k) || 0) + 1;
  CacheService.getScriptCache().put(k, String(n), BLOCAJ_SEC);
  return Math.max(0, INCERCARI - n);
}
function raspunsCont(c, extra) {
  const o = { ok: true, nr: c.nr, persoana: c.persoana, nume: c.nume, registru: c.registru, token: jeton(c) };
  if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
  return o;
}
function creeazaCont(d, echipa, registru) {
  const nume = t(d.nume, 60);
  if (nume.length < 2) return { ok: false, error: "nume" };
  if (!(d.vrea === "registru" ? registru : (echipa || registru))) return { ok: false, error: "cod" };
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = foaieConturi(), toate = conturi(sh);
    if (contDupaNume(toate, nume)) return { ok: false, error: "exista" };
    const c = toate.filter(function (x) { return !x.nume; })[0];
    if (!c) return { ok: false, error: "plin" };
    if (!c.parola) c.parola = String(1000 + Math.floor(Math.random() * 9000));
    c.nume = nume; c.registru = !!registru;
    const acum = stampila(Session.getScriptTimeZone());
    sh.getRange(c.rand, 3, 1, 5).setValues([[nume, c.parola, registru ? "da" : "", acum, acum]]);
    return raspunsCont(c, { parola: c.parola });
  } finally { lock.releaseLock(); }
}
function intra(d, registru) {
  const sh = foaieConturi(), c = contDupaNume(conturi(sh), d.nume);
  if (!c) return { ok: false, error: "cont" };
  if (blocat(c)) return { ok: false, error: "blocat" };
  if (!c.parola || String(d.parola == null ? "" : d.parola).trim() !== c.parola) return { ok: false, error: "parola", ramase: gresit(c) };
  if (registru && !c.registru) { c.registru = true; sh.getRange(c.rand, 5).setValue("da"); }
  if (d.vrea === "registru" && !c.registru) return { ok: false, error: "registru" };
  CacheService.getScriptCache().remove("gresit" + c.nr);
  sh.getRange(c.rand, 7).setValue(stampila(Session.getScriptTimeZone()));
  return raspunsCont(c);
}
function schimbaParola(c, d) {
  if (blocat(c)) return { ok: false, error: "blocat" };
  if (String(d.veche == null ? "" : d.veche).trim() !== c.parola) return { ok: false, error: "parola", ramase: gresit(c) };
  const noua = String(d.noua == null ? "" : d.noua).trim();
  if (!/^\d{4,8}$/.test(noua)) return { ok: false, error: "format" };
  foaieConturi().getRange(c.rand, 4).setValue(noua);
  c.parola = noua;
  return raspunsCont(c);
}

/* ---------------------------------------------------------------- trimitere */
function adauga(d) {
  const sursa = SURSE.indexOf(d.sursa) >= 0 ? d.sursa : "Client";
  if (!d.descriere || !d.id) return { ok: false, error: "lipsește descrierea" };
  if (sursa === "Client" && !d.client) return { ok: false, error: "lipsește clientul" };
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = foaie();
    const tz = Session.getScriptTimeZone();
    const gasit = randDupaId(sh, d.id);
    if (gasit) { // același telefon a retrimis după o pierdere de semnal: nu dublăm
      const r = sh.getRange(gasit, 1, 1, C.termen).getValues()[0];
      return { ok: true, nr: String(r[C.nr - 1]), termen: ziRo(r[C.termen - 1]), duplicat: true };
    }
    const acum = new Date();
    let primire = /^\d{4}-\d{2}-\d{2}$/.test(d.dataPrimire || "") ? new Date(d.dataPrimire + "T12:00:00") : acum;
    if (primire.getTime() > acum.getTime() + 86400000) primire = acum; // nu primim date din viitor
    const termen = new Date(primire.getTime() + TERMEN_ZILE * 86400000);
    const nr = numarNou(sh, primire.getFullYear());
    const poze = salveazaPoze(nr, d.poze || []);
    const client = t(d.client) || (sursa === "Recepție marfă" ? "Recepție marfă" + (d.furnizor ? " · " + t(d.furnizor, 120) : "") : "Intern (depozit)");
    const dept = sursa === "Recepție marfă" ? "Achiziții" : (sursa === "Intern (depozit)" ? "Depozit / Logistică" : "");
    const o = { nr: nr, primitaApp: acum, dataPrimire: primire, termen: termen, stare: "Înregistrată", responsabil: "",
      client: client, contact: t(d.contact), telefon: t(d.telefon, 40), email: t(d.email), comanda: t(d.comanda), produs: t(d.produs),
      cantitate: t(d.cantitate), tip: t(d.tip), canal: t(d.canal), prioritate: PRIO[d.prioritate] || "Normală",
      solicitare: t(d.solicitare), descriere: t(d.descriere, 5000), poze: poze.join("\n"), inregistrataDe: t(d.user, 80),
      solutie: "", dataInchidere: "", id: d.id, inchisa: 0, modificat: "",
      departament: dept, sursa: sursa, furnizor: t(d.furnizor, 120), lot: t(d.lot, 80), nir: t(d.nir, 80),
      reclFurnizor: "", ncNr: "", ncValoare: "", adresa: t(d.adresa, 300), dataActiune: "", pasi: "", cost: "",
      termenInitial: termen, jurnal: stampila(tz) + " · " + t(d.user, 60) + ": înregistrată" };
    sh.appendRow(CHEI.map(function (k) { return o[k]; }));
    const row = sh.getLastRow();
    try { sh.getRange(row, C.telefon).setNumberFormat("@").setValue(String(d.telefon || "").trim().slice(0, 40)); } catch (err) { /* coloană cu tip */ }
    ordoneaza(sh);
    return { ok: true, nr: nr, termen: Utilities.formatDate(termen, tz, "dd.MM.yyyy") };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Starea și răspunsul biroului pentru reclamațiile unui coleg: cele trimise de pe telefonul lui (după ID)
 * și cele înregistrate pe numele lui de pe alt telefon. Fără telefonul sau emailul clientului.
 */
function stari(ids, user) {
  const cautate = {};
  (Array.isArray(ids) ? ids : []).slice(0, 300).forEach(function (x) { cautate[String(x)] = true; });
  const nume = fara(user);
  const sh = foaie(), last = sh.getLastRow(), out = {};
  if (last > 1) {
    const v = sh.getRange(2, 1, last - 1, COLOANE.length).getValues();
    let aleLui = 0;
    for (let i = v.length - 1; i >= 0; i--) {
      const r = v[i], id = String(r[C.id - 1]);
      if (!id) continue;
      const alLui = nume && fara(r[C.inregistrataDe - 1]) === nume;
      if (!cautate[id] && !(alLui && aleLui < 150)) continue;
      if (alLui) aleLui++;
      out[id] = { nr: String(r[C.nr - 1]), stare: String(r[C.stare - 1]), termen: zi(r[C.termen - 1]), inchisa: zi(r[C.dataInchidere - 1]),
        solutie: String(r[C.solutie - 1] || ""), responsabil: String(r[C.responsabil - 1] || ""), departament: String(r[C.departament - 1] || ""),
        client: String(r[C.client - 1] || ""), tip: String(r[C.tip - 1] || ""), sursa: String(r[C.sursa - 1] || "Client"),
        dataPrimire: zi(r[C.dataPrimire - 1]), primitaApp: r[C.primitaApp - 1] instanceof Date ? r[C.primitaApp - 1].toISOString() : "",
        descriere: String(r[C.descriere - 1] || "").slice(0, 300), produs: String(r[C.produs - 1] || ""), comanda: String(r[C.comanda - 1] || "") };
    }
  }
  return { ok: true, stari: out };
}

/** Clienții din registru cu câte reclamații au: pentru completarea automată și avertizarea „client care revine”. */
function clienti() {
  const sh = foaie(), last = sh.getLastRow(), m = {}, azi = zi(new Date());
  const lim = zi(new Date(Date.now() - 30 * 86400000));
  if (last > 1) {
    sh.getRange(2, 1, last - 1, COLOANE.length).getValues().forEach(function (r) {
      const nume = String(r[C.client - 1] || "").trim();
      if (!nume || (r[C.sursa - 1] && r[C.sursa - 1] !== "Client")) return;
      const k = fara(nume).replace(/\b(srl|sa|s\.r\.l\.|s\.a\.|pfa|ii)\b/g, "").replace(/[^a-z0-9]+/g, " ").trim();
      if (!k) return;
      const c = m[k] || (m[k] = { client: nume, deschise: 0, depasite: 0, in30: 0, ultima: "" });
      const inchisa = INCHISE.indexOf(r[C.stare - 1]) >= 0, prim = zi(r[C.dataPrimire - 1]);
      const lim0 = zi(r[C.termenInitial - 1]) || zi(r[C.termen - 1]);
      if (!inchisa) { c.deschise++; if (lim0 && lim0 < azi) c.depasite++; }
      if (prim >= lim) c.in30++;
      if (prim > c.ultima) { c.ultima = prim; c.client = nume; }
    });
  }
  const lista = Object.keys(m).map(function (k) { return m[k]; }).sort(function (a, b) { return a.ultima < b.ultima ? 1 : -1; }).slice(0, 600);
  return { ok: true, clienti: lista };
}

/* ---------------------------------------------------------------- registru */
function lista() {
  const sh = foaie(), last = sh.getLastRow(), randuri = [];
  if (last > 1) {
    const v = sh.getRange(2, 1, last - 1, COLOANE.length).getValues();
    v.forEach(function (r) { if (r[C.id - 1] || r[C.nr - 1]) randuri.push(obiect(r)); });
  }
  return { ok: true, randuri: randuri, stari: STARI, departamente: DEPARTAMENTE, acum: new Date().toISOString(), versiune: 4 };
}

/**
 * d = { id, schimbari: {câmp: valoare}, inainte: {aceleași chei, cum le vedea omul}, nota?, pas?, fortat?, user }
 * Dacă între timp altcineva a schimbat unul dintre câmpurile pe care le modifici, nu suprascriem pe tăcute:
 * întoarcem rândul de acum și câmpurile în conflict; aplicația păstrează ce a scris omul și îl lasă să salveze din nou.
 * O reclamație se poate închide (Rezolvată / Respinsă) numai cu responsabil și cu soluție scrisă.
 */
function modifica(d) {
  if (!d.id) return { ok: false, error: "date invalide" };
  const s = d.schimbari || {}, inainte = d.inainte || {};
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = foaie();
    const row = randDupaId(sh, d.id);
    if (!row) return { ok: false, error: "reclamația nu mai există în tabel" };
    const acum = sh.getRange(row, 1, 1, COLOANE.length).getValues()[0];
    const noi = {}, conflicte = [];
    for (const k in s) {
      const def = EDITABILE[k];
      if (!def) return { ok: false, error: "câmp necunoscut: " + k };
      try { noi[k] = curata(def, s[k]); } catch (err) { return { ok: false, error: ETICHETE[k] + ": " + err.message }; }
      if (!d.fortat && k in inainte && norm(def, acum[C[k] - 1]) !== norm(def, inainte[k]) && norm(def, acum[C[k] - 1]) !== norm(def, noi[k])) conflicte.push(k);
    }
    if (conflicte.length) return { ok: false, error: "conflict", campuri: conflicte, rand: obiect(acum) };
    const final = function (k) { return k in noi ? noi[k] : acum[C[k] - 1]; };
    const stareNoua = String(final("stare") || "Înregistrată"), inchis = INCHISE.indexOf(stareNoua) >= 0;
    if (inchis && ("stare" in noi || "solutie" in noi || "responsabil" in noi)) {
      if (!String(final("responsabil") || "").trim() || !String(final("solutie") || "").trim()) {
        return { ok: false, error: "inchidere", mesaj: "Ca să închizi reclamația, scrie responsabilul și soluția." };
      }
    }
    const tz = Session.getScriptTimeZone(), cine = t(d.user, 60) || "cineva", parti = [];
    for (const k in noi) {
      const def = EDITABILE[k];
      if (norm(def, acum[C[k] - 1]) === norm(def, noi[k])) continue;
      sh.getRange(row, C[k]).setValue(noi[k]);
      if (k === "solutie") parti.push("soluție: „" + String(noi[k]).slice(0, 160) + (String(noi[k]).length > 160 ? "…" : "") + "”");
      else parti.push(ETICHETE[k] + ": " + (text(def, acum[C[k] - 1]) || "—") + " → " + (text(def, noi[k]) || "—"));
    }
    if ("stare" in noi) {
      sh.getRange(row, C.inchisa).setValue(inchis ? 1 : 0);
      sh.getRange(row, C.dataInchidere).setValue(inchis ? (acum[C.dataInchidere - 1] || new Date()) : "");
    }
    if (d.pas && PASI.indexOf(d.pas) >= 0) {
      const linie = stampila(tz) + " · " + cine + ": " + d.pas + (d.pasDetaliu ? " (" + t(d.pasDetaliu, 200) + ")" : "");
      sh.getRange(row, C.pasi).setValue(adaugaLinie(acum[C.pasi - 1], linie, 3000));
      parti.push("pas: " + d.pas + (d.pasDetaliu ? " (" + t(d.pasDetaliu, 200) + ")" : ""));
    }
    if (d.nota && String(d.nota).trim()) parti.push("notă: " + t(d.nota, 1000));
    if (parti.length) {
      sh.getRange(row, C.jurnal).setValue(adaugaLinie(acum[C.jurnal - 1], stampila(tz) + " · " + cine + ": " + parti.join("; "), 12000));
      sh.getRange(row, C.modificat).setValue(Utilities.formatDate(new Date(), tz, "dd.MM.yyyy HH:mm") + " · " + cine + " (Registru)");
      SpreadsheetApp.flush();
      ordoneaza(sh);
    }
    const nou = randDupaId(sh, d.id);
    return { ok: true, rand: obiect(sh.getRange(nou, 1, 1, COLOANE.length).getValues()[0]) };
  } finally {
    lock.releaseLock();
  }
}

/** O poză din folderul reclamațiilor, ca imagine, pentru cei care nu au acces la Drive. */
function poza(url) {
  const m = String(url || "").match(/[-\w]{25,}/);
  if (!m) return { ok: false, error: "link invalid" };
  const f = DriveApp.getFileById(m[0]);
  const parinti = f.getParents();
  let inFolder = false;
  while (parinti.hasNext()) { if (parinti.next().getName() === FOLDER_POZE) inFolder = true; }
  if (!inFolder) return { ok: false, error: "poza nu e din folderul reclamațiilor" };
  const b = f.getBlob();
  return { ok: true, tip: b.getContentType(), date: Utilities.base64Encode(b.getBytes()) };
}

/* ---------------------------------------------------------------- foaia */
function foaie() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(FOAIE);
  if (!sh) { sh = ss.insertSheet(FOAIE); formatare(sh); }
  return sh;
}

/** Capul de tabel, formatele, listele, filtrul și culorile. Se poate rula de câte ori vrei; nu șterge nimic. */
function formatare(sh) {
  // Fiecare pas e încercat separat: dacă foaia e „tabel” Google (coloane cu tip), unele formate nu se pot schimba.
  const incearca = function (f) { try { f(); } catch (err) { console.log("sărit: " + err.message); } };
  incearca(function () { if (sh.getMaxColumns() < COLOANE.length) sh.insertColumnsAfter(sh.getMaxColumns(), COLOANE.length - sh.getMaxColumns()); });
  incearca(function () { sh.getRange(1, 1, 1, COLOANE.length).setValues([COLOANE]); });
  incearca(function () { sh.getRange(1, 1, 1, COLOANE.length).setFontWeight("bold").setBackground("#1F5F6B").setFontColor("#ffffff"); });
  incearca(function () { sh.setFrozenRows(1); });
  const n = Math.max(sh.getMaxRows() - 1, 1);
  const coloana = function (k) { return sh.getRange(2, C[k], n, 1); };
  incearca(function () { coloana("primitaApp").setNumberFormat("dd.MM.yyyy HH:mm"); });
  ["dataPrimire", "termen", "dataInchidere", "dataActiune", "termenInitial"].forEach(function (k) {
    incearca(function () { coloana(k).setNumberFormat("dd.MM.yyyy"); });
  });
  incearca(function () { coloana("telefon").setNumberFormat("@"); });
  const lista = function (k, valori) {
    incearca(function () { coloana(k).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(valori, true).setAllowInvalid(true).build()); });
  };
  lista("stare", STARI); lista("departament", DEPARTAMENTE); lista("sursa", SURSE);
  lista("reclFurnizor", RECL_FURNIZOR.filter(function (x) { return x; }));
  incearca(function () { sh.setColumnWidth(C.descriere, 360); sh.setColumnWidth(C.jurnal, 360); });
  incearca(function () { sh.hideColumns(C.inchisa); });
  incearca(function () { if (sh.getFilter()) sh.getFilter().remove(); sh.getRange(1, 1, sh.getMaxRows(), COLOANE.length).createFilter(); });
  incearca(function () {
    const tot = sh.getRange(2, 1, n, COLOANE.length);
    sh.setConditionalFormatRules([
      SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied("=$X2=1").setFontColor("#8A969C").setBackground("#F1F3F4").setRanges([tot]).build(),
      SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=AND($X2<>1,$D2<>"",$D2<TODAY())').setFontColor("#B23A2E").setBold(true).setRanges([sh.getRange(2, C.termen, n, 1)]).build()
    ]);
  });
  // rândurile existente: marcajul „închisă”, sursa și termenul inițial (o singură dată, unde lipsesc)
  const last = sh.getLastRow();
  if (last > 1) {
    const v = sh.getRange(2, 1, last - 1, COLOANE.length).getValues();
    v.forEach(function (r, i) {
      if (!r[C.id - 1] && !r[C.nr - 1]) return;
      const row = i + 2;
      incearca(function () {
        const inch = INCHISE.indexOf(r[C.stare - 1]) >= 0 ? 1 : 0;
        if (r[C.inchisa - 1] !== inch) sh.getRange(row, C.inchisa).setValue(inch);
        if (!r[C.sursa - 1]) sh.getRange(row, C.sursa).setValue("Client");
        if (!r[C.termenInitial - 1]) {
          const p = r[C.dataPrimire - 1];
          sh.getRange(row, C.termenInitial).setValue(p instanceof Date ? new Date(p.getTime() + TERMEN_ZILE * 86400000) : r[C.termen - 1]);
        }
      });
    });
  }
  ordoneaza(sh);
}

/** Deschise sus (cel mai apropiat termen primul), rezolvate și respinse jos. */
function ordoneaza(sh) {
  const last = sh.getLastRow();
  if (last < 3) return;
  try { sh.getRange(2, 1, last - 1, COLOANE.length).sort([{ column: C.inchisa, ascending: true }, { column: C.termen, ascending: true }]); } catch (err) { console.log("nesortat: " + err.message); }
}

/** Rulează singur când cineva schimbă Starea direct în foaie. */
function onEdit(e) {
  const sh = e && e.range && e.range.getSheet();
  if (!sh || sh.getName() !== FOAIE) return;
  const r0 = e.range.getRow(), c0 = e.range.getColumn();
  if (r0 < 2 || c0 > C.stare || c0 + e.range.getNumColumns() - 1 < C.stare) return;
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(10000)) return;
  try {
    const n = e.range.getNumRows();
    const st = sh.getRange(r0, C.stare, n, 1).getValues();
    const inch = sh.getRange(r0, C.dataInchidere, n, 1).getValues();
    const flag = [], data = [];
    for (let i = 0; i < n; i++) {
      const closed = INCHISE.indexOf(st[i][0]) >= 0;
      flag.push([closed ? 1 : 0]);
      data.push([closed ? (inch[i][0] || new Date()) : ""]);
    }
    sh.getRange(r0, C.inchisa, n, 1).setValues(flag);
    sh.getRange(r0, C.dataInchidere, n, 1).setValues(data);
    SpreadsheetApp.flush();
    ordoneaza(sh);
  } finally {
    lock.releaseLock();
  }
}

/* ---------------------------------------------------------------- ajutătoare */
function randDupaId(sh, id) {
  const last = sh.getLastRow();
  if (last < 2 || !id) return 0;
  const ids = sh.getRange(2, C.id, last - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) if (String(ids[i][0]) === String(id)) return i + 2;
  return 0;
}

function obiect(r) {
  const o = {};
  CHEI.forEach(function (k, i) { o[k] = r[i] instanceof Date ? (k === "primitaApp" ? r[i].toISOString() : zi(r[i])) : (r[i] == null ? "" : r[i]); });
  o.poze = String(o.poze || "").split(/\s+/).filter(function (x) { return x; });
  o.inchisa = INCHISE.indexOf(o.stare) >= 0;
  o.sursa = o.sursa || "Client";
  o.termenInitial = o.termenInitial || o.termen;
  return o;
}

function zi(v) { return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd") : String(v || ""); }
function ziRo(v) { return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), "dd.MM.yyyy") : String(v || ""); }
function stampila(tz) { return Utilities.formatDate(new Date(), tz, "dd.MM.yyyy HH:mm"); }
function adaugaLinie(vechi, linie, max) { const s = (vechi ? String(vechi) + "\n" : "") + linie; return s.length > max ? "…" + s.slice(s.length - max) : s; }
/** fără diacritice, litere mici: pentru potrivit nume */
function fara(v) { return String(v == null ? "" : v).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }

function curata(def, v) {
  if (def.t === "data") {
    if (v === "" || v == null) { if (def.obl) throw new Error("alege o dată"); return ""; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error("dată invalidă");
    return new Date(v + "T12:00:00");
  }
  if (def.t === "numar") {
    if (v === "" || v == null) return "";
    const n = Number(String(v).replace(/\s/g, "").replace(",", "."));
    if (isNaN(n) || n < 0) throw new Error("scrie un număr");
    return n;
  }
  if (def.t === "lista") { if (def.l.indexOf(v) < 0) throw new Error("valoare necunoscută"); return v; }
  return t(v, def.max);
}
function norm(def, v) {
  if (def.t === "data") return zi(v);
  if (def.t === "numar") return v === "" || v == null ? "" : String(Number(v));
  return String(v == null ? "" : v).replace(/^'/, "").trim();
}
function text(def, v) { return def.t === "data" ? ziRo(v) : norm(def, v); }

function numarNou(sh, an) {
  const pre = "REC-" + an + "-";
  let max = 0;
  const last = sh.getLastRow();
  if (last > 1) {
    sh.getRange(2, C.nr, last - 1, 1).getValues().forEach(function (r) {
      const v = String(r[0]);
      if (v.indexOf(pre) === 0) max = Math.max(max, parseInt(v.slice(pre.length), 10) || 0);
    });
  }
  return pre + ("000" + (max + 1)).slice(-4);
}

function salveazaPoze(nr, lista) {
  if (!lista.length) return [];
  const it = DriveApp.getFoldersByName(FOLDER_POZE);
  const folder = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_POZE);
  return lista.slice(0, 3).map(function (b64, i) {
    const blob = Utilities.newBlob(Utilities.base64Decode(b64), "image/jpeg", nr + "-" + (i + 1) + ".jpg");
    return folder.createFile(blob).getUrl();
  });
}

function t(v, max) { // text curat; nimic din aplicații nu poate deveni formulă în foaie
  const s = String(v == null ? "" : v).trim().slice(0, max || 500);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function raspuns(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** Rulează o dată din editor (▶ Run): permisiuni, coloanele noi, listele, filtrul, culorile. */
function pregateste() {
  formatare(foaie());
  foaieConturi();
  const it = DriveApp.getFoldersByName(FOLDER_POZE);
  if (!it.hasNext()) DriveApp.createFolder(FOLDER_POZE);
}
