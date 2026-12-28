// Kick: chat público por Pusher (el mismo que usa kick.com). Mensajes, subs,
// subs regaladas y Kicks (regalos). El id del chat se pide a la API pública
// de Kick; si Cloudflare la bloquea, main.mjs la abre en una ventana oculta.
import WebSocket from "ws";
import { Conector } from "./base.mjs";

const PUSHER = "wss://ws-us2.pusher.com/app/32cbd69e4b950bf97679?protocol=7&client=js&version=8.4.0&flash=false";

export class Kick extends Conector {
  /** @param {(slug:string)=>Promise<{chatroomId:number, channelId:number}>} buscarCanal */
  constructor(buscarCanal) {
    super("kick");
    this.buscarCanal = buscarCanal;
  }
  async abrir() {
    const { chatroomId, channelId } = await this.buscarCanal(this.canal.toLowerCase());
    if (!chatroomId) throw new Error("No encontré ese canal de Kick");
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(PUSHER);
      this.ws = ws;
      let listo = false;
      ws.on("message", (buf) => {
        let msg;
        try {
          msg = JSON.parse(buf.toString());
        } catch {
          return;
        }
        const data = typeof msg.data === "string" ? safe(msg.data) : msg.data || {};
        switch (msg.event) {
          case "pusher:connection_established":
            ws.send(JSON.stringify({ event: "pusher:subscribe", data: { auth: "", channel: `chatrooms.${chatroomId}.v2` } }));
            if (channelId) ws.send(JSON.stringify({ event: "pusher:subscribe", data: { auth: "", channel: `channel.${channelId}` } }));
            break;
          case "pusher_internal:subscription_succeeded":
            if (!listo) {
              listo = true;
              this.estado("conectado", this.canal);
              resolve();
            }
            break;
          case "pusher:ping":
            ws.send(JSON.stringify({ event: "pusher:pong", data: {} }));
            break;
          case "App\\Events\\ChatMessageEvent": {
            const s = data.sender || {};
            this.evento({ tipo: "chat", usuario: s.slug || s.username, nombre: s.username, texto: data.content || "" });
            break;
          }
          case "App\\Events\\SubscriptionEvent":
            this.evento({ tipo: "sub", usuario: data.username, nombre: data.username, detalle: "sub" });
            break;
          case "App\\Events\\GiftedSubscriptionsEvent":
            this.evento({
              tipo: "sub",
              usuario: data.gifter_username,
              nombre: data.gifter_username,
              detalle: `regaló ${(data.gifted_usernames || []).length} subs`,
            });
            break;
          case "KicksGifted":
          case "App\\Events\\KicksGifted": {
            const s = data.sender || {};
            const amount = Number(data.gift?.amount || data.amount || 0);
            if (amount > 0) this.evento({ tipo: "gift", usuario: s.username, nombre: s.username, cantidad: amount, detalle: `${amount} Kicks` });
            break;
          }
          case "App\\Events\\StreamerIsLive":
            this.emit("live", true);
            break;
          case "App\\Events\\StopStreamBroadcast":
            this.emit("live", false);
            break;
        }
      });
      ws.on("error", (e) => {
        if (!listo) reject(e);
      });
      ws.on("close", () => {
        if (listo && this.activo) this.reintentar("Se cortó el chat");
        else if (!listo) reject(new Error("No se pudo entrar al chat de Kick"));
      });
      setTimeout(() => {
        if (!listo) {
          try {
            ws.terminate();
          } catch {}
          reject(new Error("Kick no respondió"));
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

function safe(s) {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}
