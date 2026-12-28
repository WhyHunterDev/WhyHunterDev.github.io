// Twitch: chat por IRC anónimo (solo lectura, sin pedir login al creador).
// Mensajes, bits (cheers) y subs/resubs/subs regaladas.
import WebSocket from "ws";
import { Conector } from "./base.mjs";

export function parseIrc(line) {
  let rest = line;
  const out = { tags: {}, prefix: "", nick: "", command: "", params: [], text: "" };
  if (rest.startsWith("@")) {
    const i = rest.indexOf(" ");
    for (const kv of rest.slice(1, i).split(";")) {
      const j = kv.indexOf("=");
      out.tags[j < 0 ? kv : kv.slice(0, j)] = j < 0 ? "" : kv.slice(j + 1).replace(/\\s/g, " ").replace(/\\:/g, ";");
    }
    rest = rest.slice(i + 1);
  }
  if (rest.startsWith(":")) {
    const i = rest.indexOf(" ");
    out.prefix = rest.slice(1, i);
    out.nick = out.prefix.split("!")[0];
    rest = rest.slice(i + 1);
  }
  const t = rest.indexOf(" :");
  if (t >= 0) {
    out.text = rest.slice(t + 2);
    rest = rest.slice(0, t);
  }
  const parts = rest.split(" ").filter(Boolean);
  out.command = parts.shift() || "";
  out.params = parts;
  return out;
}

const SUBS = new Set(["sub", "resub", "subgift", "submysterygift", "giftpaidupgrade", "primepaidupgrade"]);

export class Twitch extends Conector {
  constructor() {
    super("twitch");
  }
  abrir() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket("wss://irc-ws.chat.twitch.tv:443");
      this.ws = ws;
      let listo = false;
      ws.on("open", () => {
        ws.send("CAP REQ :twitch.tv/tags twitch.tv/commands");
        ws.send("PASS SCHMOOPIIE");
        ws.send(`NICK justinfan${Math.floor(10000 + Math.random() * 80000)}`);
        ws.send(`JOIN #${this.canal.toLowerCase()}`);
      });
      ws.on("message", (buf) => {
        for (const line of buf.toString().split("\r\n")) {
          if (!line) continue;
          const m = parseIrc(line);
          if (m.command === "PING") ws.send(`PONG :${m.text}`);
          else if (m.command === "JOIN" && !listo) {
            listo = true;
            this.estado("conectado", `#${this.canal}`);
            resolve();
          } else if (m.command === "PRIVMSG") {
            const usuario = m.tags.login || m.nick;
            const nombre = m.tags["display-name"] || usuario;
            const bits = Number(m.tags.bits || 0);
            if (bits > 0) this.evento({ tipo: "gift", usuario, nombre, cantidad: bits, detalle: `${bits} bits` });
            this.evento({ tipo: "chat", usuario, nombre, texto: m.text });
          } else if (m.command === "USERNOTICE" && SUBS.has(m.tags["msg-id"])) {
            const usuario = m.tags.login;
            this.evento({ tipo: "sub", usuario, nombre: m.tags["display-name"] || usuario, detalle: m.tags["msg-id"] });
          } else if (m.command === "NOTICE" && /improperly|not exist|suspended/i.test(m.text)) {
            reject(new Error(m.text));
          }
        }
      });
      ws.on("error", (e) => {
        if (!listo) reject(e);
      });
      ws.on("close", () => {
        if (listo && this.activo) this.reintentar("Se cortó el chat");
        else if (!listo) reject(new Error("No se pudo entrar al chat"));
      });
      setTimeout(() => {
        if (!listo) {
          try {
            ws.terminate();
          } catch {}
          reject(new Error("Twitch no respondió"));
        }
      }, 15000);
    });
  }
  async cerrar() {
    const ws = this.ws;
    this.ws = null;
    if (ws) ws.removeAllListeners("close"), ws.close();
  }
}
