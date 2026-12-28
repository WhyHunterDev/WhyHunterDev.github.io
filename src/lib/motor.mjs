// Motor de eventos de Xyro Fans (sin Electron, se puede probar con node --test).
// Recibe eventos ya normalizados de TikTok/Twitch/Kick y arma los eventos que
// entiende el servidor (/api/fans/eventos). Los topes reales los pone la base;
// aquí solo se evita mandar ruido (spam de likes, comentarios seguidos, etc.).

export const CODIGO_RE = /^\s*(?:!(?:xyro|fans|fan|codigo|code)\s*)?#?(\d{4})\s*$/i;

/** Saca el código de 4 dígitos si el mensaje es SOLO el código (o "!xyro 1234"). */
export function codigoDe(texto) {
  const m = CODIGO_RE.exec(String(texto ?? ""));
  return m ? m[1] : null;
}

export const limpiarUsuario = (u) =>
  String(u ?? "").trim().replace(/^@/, "").toLowerCase().slice(0, 40);

export class Motor {
  constructor({ ahora = () => Date.now() } = {}) {
    this.ahora = ahora;
    this.cola = [];
    this.ultimoComentario = new Map(); // plat:usuario -> ms
    this.ultimoLike = new Map();
    this.activos = new Map(); // plat:usuario -> ms (última actividad, para minutos vistos)
    this.noVinculados = new Map(); // plat:usuario -> ms hasta cuándo no reintentar
    this.contadores = { mensajes: 0, likes: 0, regalos: 0, enviados: 0, vinculos: 0 };
  }

  clave(p, u) {
    return `${p}:${u}`;
  }

  /** Evento normalizado: { plataforma, tipo: chat|like|gift|follow|sub, usuario, texto?, cantidad? } */
  entrada(ev) {
    const plataforma = ev.plataforma;
    const usuario = limpiarUsuario(ev.usuario);
    if (!usuario || !["tiktok", "twitch", "kick"].includes(plataforma)) return [];
    const k = this.clave(plataforma, usuario);
    const t = this.ahora();
    this.activos.set(k, t);
    const out = [];

    if (ev.tipo === "chat") {
      this.contadores.mensajes++;
      const codigo = codigoDe(ev.texto);
      if (codigo) {
        // Siempre se manda: así el servidor aprende "este usuario = este fan".
        this.noVinculados.delete(k);
        out.push({ tipo: "comentario_live", plataforma, usuario, codigo });
      } else if (t - (this.ultimoComentario.get(k) ?? -Infinity) >= 60_000) {
        this.ultimoComentario.set(k, t);
        out.push({ tipo: "comentario_live", plataforma, usuario });
      }
    } else if (ev.tipo === "like") {
      this.contadores.likes += Math.max(1, ev.cantidad | 0);
      if (t - (this.ultimoLike.get(k) ?? -Infinity) >= 60_000) {
        this.ultimoLike.set(k, t);
        out.push({ tipo: "like_live", plataforma, usuario });
      }
    } else if (ev.tipo === "gift") {
      const cantidad = Math.max(1, Math.min(100000, Math.floor(Number(ev.cantidad) || 1)));
      this.contadores.regalos++;
      out.push({ tipo: "regalo_live", plataforma, usuario, cantidad });
    } else if (ev.tipo === "follow") {
      out.push({ tipo: "follow", plataforma, usuario });
    } else if (ev.tipo === "sub") {
      out.push({ tipo: "sub", plataforma, usuario });
    }

    const filtrados = out.filter((e) => e.codigo || e.tipo === "regalo_live" || e.tipo === "sub" || !this.esNoVinculado(k));
    this.cola.push(...filtrados);
    return filtrados;
  }

  esNoVinculado(k) {
    const hasta = this.noVinculados.get(k);
    if (!hasta) return false;
    if (hasta < this.ahora()) {
      this.noVinculados.delete(k);
      return false;
    }
    return true;
  }

  /** Cada minuto: 1 minuto visto para quien tuvo actividad en los últimos 5 min. */
  tickMinuto() {
    const t = this.ahora();
    const out = [];
    for (const [k, ultimo] of this.activos) {
      if (t - ultimo > 5 * 60_000) {
        this.activos.delete(k);
        continue;
      }
      if (this.esNoVinculado(k)) continue;
      const [plataforma, ...resto] = k.split(":");
      out.push({ tipo: "vista_live", plataforma, usuario: resto.join(":"), cantidad: 1 });
    }
    this.cola.push(...out);
    return out;
  }

  /** Saca hasta `max` eventos para mandar. */
  tomar(max = 200) {
    return this.cola.splice(0, max);
  }

  /** Devuelve a la cola lo que no se pudo mandar (sin red). */
  devolver(eventos) {
    this.cola.unshift(...eventos);
    if (this.cola.length > 5000) this.cola.length = 5000;
  }

  /** Procesa la respuesta del servidor para cada evento enviado. */
  respuesta(eventos, resultados) {
    const hechos = [];
    eventos.forEach((e, i) => {
      const r = resultados?.[i];
      if (!r) return;
      const k = this.clave(e.plataforma, e.usuario);
      if (r.ok) {
        this.contadores.enviados++;
        if (e.codigo) this.contadores.vinculos++;
        hechos.push({ ...e, puntos: r.puntos ?? 0, fan: r.fan ?? null });
      } else if (r.motivo === "fan no vinculado") {
        this.noVinculados.set(k, this.ahora() + 10 * 60_000);
      }
    });
    return hechos;
  }
}
