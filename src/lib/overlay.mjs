// Servidor local para los overlays de OBS (solo 127.0.0.1, no sale a internet).
//   /overlay/top       tops de la comunidad (vertical u horizontal)
//   /overlay/alertas   alertas en vivo (puntos, regalos, nuevos vínculos)
//   /overlay/codigo    cartel "escribe tu código en el chat"
//   /datos             datos actuales en JSON   ·   /eventos  stream SSE
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

export class OverlayServer {
  constructor(dir) {
    this.dir = dir;
    this.clientes = new Set();
    this.datos = {};
    this.puerto = null;
  }
  publicar(tipo, payload) {
    const msg = `data: ${JSON.stringify({ ...payload, canal: tipo })}\n\n`;
    for (const res of this.clientes) res.write(msg);
  }
  setDatos(d) {
    this.datos = d;
    this.publicar("datos", {});
  }
  async iniciar(puertos = [4777, 4778, 4779, 4780]) {
    for (const p of puertos) {
      try {
        await this.escuchar(p);
        this.puerto = p;
        return p;
      } catch {
        /* probar el siguiente */
      }
    }
    return null;
  }
  escuchar(p) {
    return new Promise((resolve, reject) => {
      const srv = http.createServer((req, res) => this.atender(req, res));
      srv.once("error", reject);
      srv.listen(p, "127.0.0.1", () => {
        this.srv = srv;
        resolve();
      });
    });
  }
  atender(req, res) {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/eventos") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
      res.write("retry: 2000\n\n");
      this.clientes.add(res);
      const ping = setInterval(() => res.write(": ping\n\n"), 20000);
      req.on("close", () => {
        clearInterval(ping);
        this.clientes.delete(res);
      });
      return;
    }
    if (url.pathname === "/datos") {
      res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
      return res.end(JSON.stringify(this.datos));
    }
    const mapa = {
      "/overlay/top": "top.html",
      "/overlay/alertas": "alertas.html",
      "/overlay/codigo": "codigo.html",
      "/overlay/comun.css": "comun.css",
      "/overlay/comun.js": "comun.js",
    };
    const f = mapa[url.pathname];
    if (!f) {
      res.writeHead(404);
      return res.end("No existe");
    }
    const tipo = f.endsWith(".css") ? "text/css" : f.endsWith(".js") ? "text/javascript" : "text/html";
    res.writeHead(200, { "content-type": `${tipo}; charset=utf-8`, "cache-control": "no-store" });
    fs.createReadStream(path.join(this.dir, f)).pipe(res);
  }
  cerrar() {
    for (const r of this.clientes) r.end();
    this.srv?.close();
  }
}
