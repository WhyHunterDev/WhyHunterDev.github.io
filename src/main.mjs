// Xyro Fans para Windows — proceso principal.
import { app, BrowserWindow, ipcMain, shell, clipboard, safeStorage, net, Menu } from "electron";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import updaterPkg from "electron-updater";
import { Config } from "./lib/config.mjs";
import { Api } from "./lib/api.mjs";
import { Motor } from "./lib/motor.mjs";
import { OverlayServer } from "./lib/overlay.mjs";
import { TikTok } from "./conectores/tiktok.mjs";
import { Twitch } from "./conectores/twitch.mjs";
import { Kick } from "./conectores/kick.mjs";

const { autoUpdater } = updaterPkg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VERSION = app.getVersion();

if (!app.requestSingleInstanceLock()) app.quit();

let win = null;
let config, api, overlay;
const motor = new Motor();
let datos = null; // última respuesta de /api/fans/app/yo
let actualizacion = null;

const enviarUI = (canal, payload) => {
  if (win && !win.isDestroyed()) win.webContents.send(canal, payload);
};

// ---------- Kick: buscar el id del chat ----------
async function buscarCanalKick(slug) {
  const url = `https://kick.com/api/v2/channels/${encodeURIComponent(slug)}`;
  const leer = (j) => ({ chatroomId: j?.chatroom?.id, channelId: j?.id, live: !!j?.livestream });
  try {
    const r = await net.fetch(url, { headers: { accept: "application/json" } });
    if (r.ok) return leer(await r.json());
  } catch {
    /* sigue con la ventana oculta */
  }
  // Cloudflare a veces pide un navegador real: se abre la API en una ventana oculta.
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, contextIsolation: true } });
  try {
    await w.loadURL(url);
    for (let i = 0; i < 10; i++) {
      const txt = await w.webContents.executeJavaScript("document.body ? document.body.innerText : ''");
      try {
        return leer(JSON.parse(txt));
      } catch {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    throw new Error("Kick no dejó leer el canal");
  } finally {
    w.destroy();
  }
}

// ---------- Conectores ----------
const conectores = { tiktok: new TikTok(), twitch: new Twitch(), kick: new Kick(buscarCanalKick) };
for (const c of Object.values(conectores)) {
  c.on("estado", (e) => enviarUI("conector", e));
  c.on("evento", (e) => {
    motor.entrada(e);
    enviarUI("feed", { ...e, en: Date.now() });
    if (e.tipo === "gift" || e.tipo === "sub" || e.tipo === "follow") overlay?.publicar("evento", e);
  });
}
const algunoConectado = () => Object.values(conectores).some((c) => c.ultimoEstado?.estado === "conectado");

// ---------- Envío de eventos al servidor ----------
let enviando = false;
async function vaciarCola() {
  if (enviando || !config.token) return;
  const lote = motor.tomar(200);
  if (!lote.length) return;
  enviando = true;
  try {
    const r = await api.eventos(lote);
    const hechos = motor.respuesta(lote, r.resultados);
    for (const h of hechos) {
      if (h.puntos > 0 || h.codigo) {
        enviarUI("puntos", h);
        overlay.publicar("puntos", h);
      }
    }
    enviarUI("contadores", { ...motor.contadores, cola: motor.cola.length });
  } catch (e) {
    if (e.status === 401) {
      enviarUI("aviso", "Esta PC ya no está vinculada. Vuelve a vincularla con un código nuevo.");
      config.token = null;
      enviarUI("estado", estadoApp());
    } else motor.devolver(lote);
  } finally {
    enviando = false;
  }
}

async function refrescarDatos() {
  if (!config.token) return null;
  try {
    datos = await api.yo();
    overlay.setDatos({ ...datos, servidor: config.servidor });
    enviarUI("datos", datos);
  } catch (e) {
    if (e.status === 401) {
      config.token = null;
      enviarUI("estado", estadoApp());
    }
  }
  return datos;
}

function estadoApp() {
  return {
    version: VERSION,
    vinculado: !!config.token,
    comunidad: config.get("comunidad"),
    servidor: config.servidor,
    canales: config.get("canales", {}),
    autoConectar: config.get("autoConectar", true),
    overlay: overlay?.puerto ? `http://127.0.0.1:${overlay.puerto}` : null,
    conectores: Object.fromEntries(Object.entries(conectores).map(([k, c]) => [k, c.ultimoEstado ?? { estado: "apagado" }])),
    contadores: { ...motor.contadores, cola: motor.cola.length },
    actualizacion,
    datos,
  };
}

// ---------- IPC ----------
function registrarIpc() {
  ipcMain.handle("estado", () => estadoApp());
  ipcMain.handle("vincular", async (_e, codigo) => {
    const equipo = `${os.hostname()}`.slice(0, 60);
    const r = await api.vincular(String(codigo || ""), equipo);
    config.token = r.token;
    config.set("comunidad", r.comunidad);
    await refrescarDatos();
    const redes = datos?.comunidad?.redes || {};
    const canales = config.get("canales", {});
    for (const p of ["tiktok", "twitch", "kick"]) if (!canales[p] && redes[p]) canales[p] = redes[p];
    config.set("canales", canales);
    return estadoApp();
  });
  ipcMain.handle("desvincular", async () => {
    await Promise.all(Object.values(conectores).map((c) => c.desconectar()));
    config.token = null;
    config.set("comunidad", null);
    datos = null;
    return estadoApp();
  });
  ipcMain.handle("refrescar", () => refrescarDatos());
  ipcMain.handle("conectar", async (_e, plataforma, canal) => {
    const c = conectores[plataforma];
    if (!c) return;
    const canales = config.get("canales", {});
    canales[plataforma] = canal;
    config.set("canales", canales);
    await c.conectar(canal);
  });
  ipcMain.handle("desconectar", async (_e, plataforma) => conectores[plataforma]?.desconectar());
  ipcMain.handle("ajuste", (_e, k, v) => {
    if (k === "autoConectar") config.set("autoConectar", !!v);
    if (k === "servidor") {
      const s = String(v || "").trim();
      config.set("servidor", /^https?:\/\/[^\s]+$/i.test(s) ? s : null);
    }
    return estadoApp();
  });
  ipcMain.handle("abrir", (_e, url) => {
    if (/^https:\/\//i.test(url) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(url)) shell.openExternal(url);
  });
  ipcMain.handle("copiar", (_e, txt) => clipboard.writeText(String(txt)));
  ipcMain.handle("instalar", () => autoUpdater.quitAndInstall());
  ipcMain.handle("probarAlerta", () => {
    const h = { tipo: "regalo_live", plataforma: "tiktok", usuario: "fan_de_prueba", puntos: 50, fan: { alias: "Fan de prueba", nivel: 7 } };
    overlay.publicar("puntos", h);
    enviarUI("puntos", h);
  });
}

// ---------- Ventana ----------
function crearVentana() {
  win = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 940,
    minHeight: 620,
    backgroundColor: "#09090B",
    title: "Xyro Fans",
    icon: path.join(__dirname, "..", "build", "icon.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, "ui", "index.html"));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
}

function actualizaciones() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.on("update-available", (i) => {
    actualizacion = { estado: "descargando", version: i.version };
    enviarUI("estado", estadoApp());
  });
  autoUpdater.on("update-downloaded", (i) => {
    actualizacion = { estado: "lista", version: i.version };
    enviarUI("estado", estadoApp());
  });
  autoUpdater.on("error", () => {});
  autoUpdater.checkForUpdates().catch(() => {});
  setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 3 * 3600_000);
}

// Solo desarrollo: eventos falsos para probar la app sin estar en vivo.
function simular() {
  const c = conectores.tiktok;
  c.canal = "simulado";
  c.estado("conectado", "@simulado (prueba)");
  const users = ["luna", "diego_gg", "valeria", "elpapu", "mika"];
  let i = 0;
  setInterval(() => {
    const u = users[i++ % users.length];
    const r = i % 7;
    if (r === 0) c.evento({ tipo: "gift", usuario: u, nombre: u, cantidad: 30, detalle: "Rosa x30" });
    else if (r === 3) c.evento({ tipo: "chat", usuario: u, nombre: u, texto: String(1000 + i) });
    else c.evento({ tipo: "chat", usuario: u, nombre: u, texto: `mensaje ${i}` });
  }, 400);
}

app.on("second-instance", () => {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  config = new Config(app.getPath("userData"), safeStorage);
  api = new Api(config, VERSION);
  overlay = new OverlayServer(path.join(__dirname, "overlays"));
  await overlay.iniciar();
  registrarIpc();
  crearVentana();
  actualizaciones();
  await refrescarDatos();
  if (config.token && config.get("autoConectar", true)) {
    const canales = config.get("canales", {});
    for (const [p, canal] of Object.entries(canales)) if (canal && conectores[p]) conectores[p].conectar(canal);
  }
  if (!app.isPackaged && process.env.XYRO_FANS_SIMULAR) simular();
  setInterval(vaciarCola, 4000);
  setInterval(() => {
    if (algunoConectado()) motor.tickMinuto();
  }, 60_000);
  setInterval(refrescarDatos, 30_000);
});

app.on("window-all-closed", async () => {
  await vaciarCola().catch(() => {});
  await Promise.all(Object.values(conectores).map((c) => c.desconectar()));
  overlay?.cerrar();
  app.quit();
});
