import { EventEmitter } from "node:events";

/** Base de los conectores: estado + reconexión con espera creciente. */
export class Conector extends EventEmitter {
  constructor(plataforma) {
    super();
    this.plataforma = plataforma;
    this.canal = null;
    this.activo = false;
    this.intentos = 0;
    this.timer = null;
  }
  estado(estado, detalle = "") {
    this.ultimoEstado = { plataforma: this.plataforma, canal: this.canal, estado, detalle };
    this.emit("estado", this.ultimoEstado);
  }
  evento(e) {
    this.emit("evento", { plataforma: this.plataforma, ...e });
  }
  async conectar(canal) {
    await this.desconectar();
    this.canal = String(canal || "").trim().replace(/^@/, "").replace(/^https?:\/\/[^/]+\/@?/, "").split(/[/?#]/)[0];
    if (!this.canal) return;
    this.activo = true;
    this.intentos = 0;
    this.intentar();
  }
  async intentar() {
    if (!this.activo) return;
    this.estado("conectando");
    try {
      await this.abrir();
      this.intentos = 0;
    } catch (e) {
      this.reintentar(e?.message || String(e));
    }
  }
  reintentar(detalle) {
    if (!this.activo) return;
    if (/ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ETIMEDOUT/.test(detalle)) detalle = "Sin conexión a internet";
    detalle = String(detalle).slice(0, 120);
    this.intentos++;
    const seg = Math.min(120, 5 * 2 ** Math.min(this.intentos - 1, 5));
    this.estado("esperando", `${detalle} · reintento en ${seg} s`);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.intentar(), seg * 1000);
  }
  async desconectar() {
    this.activo = false;
    clearTimeout(this.timer);
    try {
      await this.cerrar();
    } catch {
      /* nada */
    }
    if (this.canal) this.estado("apagado");
  }
  async abrir() {}
  async cerrar() {}
}
