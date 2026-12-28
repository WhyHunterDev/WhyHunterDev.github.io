// TikTok LIVE: usa tiktok-live-connector (no oficial). Mensajes, likes,
// regalos (en monedas/diamantes), follows y suscripciones.
import { Conector } from "./base.mjs";

let lib = null;
async function cargar() {
  if (!lib) lib = await import("tiktok-live-connector");
  return lib;
}

const usr = (u) => (u ? u.uniqueId || u.displayId || u.nickname || "" : "");
const nom = (u) => (u ? u.nickname || usr(u) : "");

export class TikTok extends Conector {
  constructor() {
    super("tiktok");
  }
  async abrir() {
    const { TikTokLiveConnection, WebcastEvent, ControlEvent } = await cargar();
    const c = new TikTokLiveConnection(this.canal, { processInitialData: false, enableExtendedGiftInfo: false });
    this.c = c;
    c.on(WebcastEvent.CHAT, (d) => this.evento({ tipo: "chat", usuario: usr(d.user), nombre: nom(d.user), texto: d.comment || d.content || "" }));
    c.on(WebcastEvent.LIKE, (d) => this.evento({ tipo: "like", usuario: usr(d.user), nombre: nom(d.user), cantidad: d.likeCount || d.count || 1 }));
    c.on(WebcastEvent.FOLLOW, (d) => this.evento({ tipo: "follow", usuario: usr(d.user), nombre: nom(d.user) }));
    c.on(WebcastEvent.GIFT, (d) => {
      const g = d.gift || d.giftDetails || {};
      const racha = g.combo || g.type === 1 || g.giftType === 1;
      if (racha && !d.repeatEnd) return; // en rachas se cuenta solo al terminar
      const monedas = (g.diamondCount || 0) * Math.max(1, d.repeatCount || 1);
      if (monedas <= 0) return;
      this.evento({ tipo: "gift", usuario: usr(d.user), nombre: nom(d.user), cantidad: monedas, detalle: `${g.name || g.giftName || "regalo"} x${d.repeatCount || 1}` });
    });
    if (WebcastEvent.SUPER_FAN_JOIN) c.on(WebcastEvent.SUPER_FAN_JOIN, (d) => this.evento({ tipo: "sub", usuario: usr(d.user), nombre: nom(d.user), detalle: "super fan" }));
    c.on(WebcastEvent.STREAM_END, () => {
      this.estado("esperando", "El live terminó");
      this.reintentar("El live terminó");
    });
    c.on(ControlEvent.DISCONNECTED, () => {
      if (this.activo && this.c === c) this.reintentar("Se cortó la conexión");
    });
    try {
      await c.connect();
    } catch (e) {
      const msg = String(e?.message || e);
      if (/offline|not live|UserOffline|Room ID|room id/i.test(msg + (e?.name || ""))) throw new Error("No está en vivo ahora (se conecta solo cuando empieces)");
      if (/ENOTFOUND|ECONN|ETIMEDOUT|network/i.test(msg)) throw new Error("Sin conexión a TikTok");
      if (/rate|429|limit/i.test(msg)) throw new Error("TikTok pidió esperar un poco");
      throw new Error(msg.slice(0, 120));
    }
    this.estado("conectado", `@${this.canal}`);
  }
  async cerrar() {
    const c = this.c;
    this.c = null;
    if (c) {
      c.removeAllListeners();
      await c.disconnect().catch(() => {});
    }
  }
}
