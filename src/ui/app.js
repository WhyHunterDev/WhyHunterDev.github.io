// Ventana principal de Xyro Fans. Todo texto que viene de fans o de chats se pone con textContent.
"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const X = window.xyro;
let E = null; // estado de la app
let topKey = "hoy.activos";

const fmt = (n) => Number(n || 0).toLocaleString("es-PE");
const errTxt = (e) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (t.hidden = true), 2600);
}
function el(tag, cls, txt) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (txt != null) e.textContent = txt;
  return e;
}
function avatar(nombre, foto, grande) {
  const a = el("span", "avatar" + (grande ? " grande" : ""));
  if (foto && /^https:\/\//.test(foto)) a.style.backgroundImage = `url("${foto.replace(/["\\]/g, "")}")`;
  else a.textContent = (nombre || "?").trim().charAt(0).toUpperCase();
  return a;
}
function hace(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "ahora";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `hace ${Math.floor(s / 86400)} d`;
}
const TIPO = {
  comentario: "comentó en tu muro",
  comentario_live: "comentó en tu live",
  like_live: "dio likes",
  regalo_live: "te apoyó con un regalo",
  vista_live: "vio tu live",
  follow: "te siguió",
  sub: "se suscribió",
  racha_live: "mantiene su racha de lives 🔥",
  reaccion: "reaccionó en tu muro",
  voto: "votó en tu encuesta",
  checkin: "entró a la comunidad hoy",
  reto: "completó los retos del día",
};
const webUrl = () => (E?.comunidad ? `${E.servidor}/fans/${E.comunidad.slug}` : E?.servidor + "/fans/panel");

// ---------- Vistas ----------
function pintar() {
  $("#v-vincular").hidden = E.vinculado;
  $("#v-app").hidden = !E.vinculado;
  $("#ver").textContent = E.version;
  if (!E.vinculado) return;
  const c = E.datos?.comunidad || E.comunidad || {};
  $("#com-nombre").textContent = c.nombre || "Mi comunidad";
  $("#com-slug").textContent = c.slug ? `/fans/${c.slug}` : "";
  $("#com-foto").replaceWith(Object.assign(avatar(c.nombre, c.foto_url, true), { id: "com-foto" }));
  for (const p of ["tiktok", "twitch", "kick"]) {
    const box = $(`.plat[data-p="${p}"]`);
    const inp = $("input", box);
    if (!inp.value && E.canales?.[p]) inp.value = E.canales[p];
    pintarConector({ estado: "apagado", ...(E.conectores?.[p] || {}), plataforma: p });
  }
  $("#a-auto").checked = !!E.autoConectar;
  $("#a-servidor").value = E.servidor;
  pintarOverlays();
  pintarContadores(E.contadores);
  pintarUpd();
  if (E.datos) pintarDatos(E.datos);
}

function pintarUpd() {
  const u = E.actualizacion;
  const box = $("#upd");
  box.hidden = !u;
  if (!u) return;
  box.replaceChildren();
  if (u.estado === "lista") {
    box.append(el("span", "", `✨ Versión ${u.version} lista`));
    const b = el("button", "btn mini", "Reiniciar y actualizar");
    b.onclick = () => X.instalar();
    box.append(b);
  } else box.append(el("span", "", `⬇️ Descargando versión ${u.version}…`));
}

function pintarDatos(d) {
  $("#s-fans").textContent = fmt(d.fans);
  $("#s-nuevos").textContent = fmt(d.nuevos?.length);
  $("#s-puntos").textContent = fmt(d.hoy?.puntos);
  $("#s-activos").textContent = fmt(d.hoy?.activos);
  pintarTop(d);
  const act = $("#l-act");
  act.replaceChildren();
  for (const a of d.actividad || []) {
    const li = el("li");
    li.append(el("span", `tag ${a.plataforma}`, a.plataforma), el("span", "u", a.alias), el("span", "t", TIPO[a.tipo] || a.tipo));
    li.append(el("span", "p", `+${a.puntos}`), el("span", "muted chico", hace(a.en)));
    act.append(li);
  }
  if (!act.children.length) act.append(el("li", "vacio", "Todavía no hay actividad. Comparte tu comunidad o conecta tu live."));
  const nu = $("#l-nuevos");
  nu.replaceChildren();
  for (const n of d.nuevos || []) {
    const li = el("li");
    li.append(avatar(n.alias, n.foto_url), el("span", "", n.alias), el("span", "muted chico", `#${n.numero_fan}`));
    nu.append(li);
  }
  if (!nu.children.length) nu.append(el("li", "vacio", "Sin fans nuevos hoy."));
}

function pintarTop(d) {
  const [a, b] = topKey.split(".");
  const rows = d?.tops?.[a]?.[b] || [];
  const ol = $("#l-top");
  ol.replaceChildren();
  rows.forEach((r) => {
    const li = el("li");
    const nom = el("span", "nom", r.alias);
    nom.append(el("span", "nivel", `Nv ${r.nivel}`));
    li.append(el("span", "pos", String(r.puesto)), avatar(r.alias, r.foto_url), nom, el("span", "pts", fmt(r.puntos)));
    ol.append(li);
  });
  if (!rows.length) ol.append(el("li", "vacio", "Aún nadie en este top."));
}

function pintarConector(e) {
  const box = $(`.plat[data-p="${e.plataforma}"]`);
  if (!box) return;
  const est = $(".estado", box);
  const nombres = { conectado: "En vivo", conectando: "Conectando…", esperando: "Esperando", apagado: "Apagado", error: "Error" };
  est.textContent = nombres[e.estado] || e.estado;
  est.className = `estado ${e.estado}`;
  box.classList.toggle("conectado", e.estado === "conectado");
  $(".det", box).textContent = e.detalle || "";
  const btn = $("button", box);
  const on = e.estado !== "apagado";
  btn.textContent = on ? "Desconectar" : "Conectar";
  btn.classList.toggle("sec", on);
  if (E?.conectores) E.conectores[e.plataforma] = e;
  const live = Object.values(E?.conectores || {}).some((c) => c.estado === "conectado");
  $("#dot-vivo").classList.toggle("live", live);
}

function pintarContadores(c) {
  if (!c) return;
  for (const k of ["mensajes", "likes", "regalos", "vinculos", "enviados"]) $(`#c-${k}`).textContent = fmt(c[k]);
}

function agregarFeed(lista, li) {
  const ul = $(lista);
  if (ul.firstElementChild?.classList.contains("vacio")) ul.replaceChildren();
  ul.prepend(li);
  while (ul.children.length > 150) ul.lastElementChild.remove();
}

const OVERLAYS = [
  { t: "🏆 Top de fans (vertical)", q: "/overlay/top?periodo=hoy&tipo=activos&forma=vertical", d: "Para TikTok o pantallas verticales. 400×700." },
  { t: "🏆 Top de fans (horizontal)", q: "/overlay/top?periodo=hoy&tipo=activos&forma=horizontal", d: "Barra abajo, para Twitch y Kick. 1280×160." },
  { t: "🔔 Alertas de fans", q: "/overlay/alertas", d: "Puntos, regalos, subs y fans que se vinculan. 800×300." },
  { t: "🔗 Cartel «escribe tu código»", q: "/overlay/codigo", d: "Enseña a tus fans a vincularse. 600×200." },
];
function pintarOverlays() {
  const box = $("#ovs");
  box.replaceChildren();
  if (!E.overlay) {
    box.append(el("p", "error", "No se pudo abrir el servidor de overlays (puertos 4777-4780 ocupados)."));
    return;
  }
  for (const o of OVERLAYS) {
    const url = E.overlay + o.q;
    const card = el("div", "ov");
    card.append(el("b", "", o.t), el("p", "muted chico", o.d), el("code", "", url));
    const fila = el("div", "fila");
    const copiar = el("button", "btn mini", "Copiar enlace");
    copiar.onclick = () => X.copiar(url).then(() => toast("Enlace copiado. Pégalo en OBS → Navegador."));
    const ver = el("button", "btn mini sec", "Ver");
    ver.onclick = () => X.abrir(url);
    fila.append(copiar, ver);
    card.append(fila);
    box.append(card);
  }
}

// ---------- Eventos de la UI ----------
$("#f-vincular").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const codigo = $("#i-codigo").value.toUpperCase().replace(/[^A-Z0-9]/g, "");
  $("#vin-error").textContent = "";
  if (codigo.length !== 8) return ($("#vin-error").textContent = "El código tiene 8 letras o números.");
  const b = $("#f-vincular button");
  b.disabled = true;
  try {
    E = await X.vincular(codigo);
    pintar();
    toast("¡Listo! Tu PC quedó vinculada.");
  } catch (e) {
    $("#vin-error").textContent = errTxt(e);
  } finally {
    b.disabled = false;
  }
});
$("#i-codigo").addEventListener("input", (e) => {
  const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  e.target.value = v.length > 4 ? `${v.slice(0, 4)}-${v.slice(4)}` : v;
});
$("#b-panel-web").onclick = () => X.abrir(`${E.servidor}/fans/panel`);
$("#b-ver-web").onclick = () => X.abrir(webUrl());

$$("nav button").forEach((b) =>
  b.addEventListener("click", () => {
    $$("nav button").forEach((x) => x.classList.toggle("on", x === b));
    $$(".tab").forEach((t) => (t.hidden = t.id !== `t-${b.dataset.tab}`));
  }),
);
$$("#seg-top button").forEach((b) =>
  b.addEventListener("click", () => {
    topKey = b.dataset.k;
    $$("#seg-top button").forEach((x) => x.classList.toggle("on", x === b));
    pintarTop(E.datos);
  }),
);
$$(".plat").forEach((box) => {
  const p = box.dataset.p;
  const inp = $("input", box);
  const go = async () => {
    const on = (E.conectores?.[p]?.estado || "apagado") !== "apagado";
    if (on) await X.desconectar(p);
    else if (inp.value.trim()) await X.conectar(p, inp.value.trim());
    else inp.focus();
  };
  $("button", box).addEventListener("click", go);
  inp.addEventListener("keydown", (e) => e.key === "Enter" && go());
});
$("#b-probar").onclick = () => X.probarAlerta().then(() => toast("Alerta enviada al overlay."));
$("#a-auto").onchange = (e) => X.ajuste("autoConectar", e.target.checked);
$("#b-servidor").onclick = async () => {
  E = await X.ajuste("servidor", $("#a-servidor").value);
  toast("Servidor guardado.");
  pintar();
};
$("#b-desvincular").onclick = async () => {
  E = await X.desvincular();
  pintar();
};

// ---------- Eventos del proceso principal ----------
X.on.estado((e) => {
  E = e;
  pintar();
});
X.on.datos((d) => {
  E.datos = d;
  pintarDatos(d);
});
X.on.conector(pintarConector);
X.on.contadores(pintarContadores);
X.on.aviso(toast);
X.on.feed((f) => {
  if (f.tipo === "like") return;
  const li = el("li");
  li.append(el("span", `tag ${f.plataforma}`, f.plataforma), el("span", "u", f.nombre || f.usuario));
  const txt = f.tipo === "chat" ? f.texto : f.tipo === "gift" ? `🎁 ${f.detalle || "regalo"}` : f.tipo === "sub" ? `⭐ ${f.detalle || "sub"}` : "➕ te siguió";
  li.append(el("span", "t", txt));
  agregarFeed("#l-feed", li);
});
X.on.puntos((h) => {
  const li = el("li");
  li.append(el("span", `tag ${h.plataforma}`, h.plataforma), el("span", "u", h.fan?.alias || h.usuario));
  li.append(el("span", "t", h.codigo ? `🔗 se vinculó como @${h.usuario}` : TIPO[h.tipo] || h.tipo));
  if (h.puntos > 0) li.append(el("span", "p", `+${h.puntos}`));
  agregarFeed("#l-puntos", li);
});

(async () => {
  E = await X.estado();
  pintar();
  ["#l-feed", "#l-puntos"].forEach((s) => $(s).append(el("li", "vacio", "Conecta un live para ver la actividad aquí.")));
})();
