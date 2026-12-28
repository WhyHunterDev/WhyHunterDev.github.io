import { test } from "node:test";
import assert from "node:assert/strict";
import { Motor, codigoDe } from "../src/lib/motor.mjs";
import { parseIrc } from "../src/conectores/twitch.mjs";

test("codigoDe solo acepta mensajes que son el código", () => {
  assert.equal(codigoDe("4821"), "4821");
  assert.equal(codigoDe(" !xyro 4821 "), "4821");
  assert.equal(codigoDe("#4821"), "4821");
  assert.equal(codigoDe("gané 4821 puntos"), null);
  assert.equal(codigoDe("48210"), null);
});

test("comentarios se limitan a 1 por minuto por usuario, el código siempre pasa", () => {
  let t = 0;
  const m = new Motor({ ahora: () => t });
  assert.equal(m.entrada({ plataforma: "tiktok", tipo: "chat", usuario: "@Luis", texto: "hola" }).length, 1);
  assert.equal(m.entrada({ plataforma: "tiktok", tipo: "chat", usuario: "luis", texto: "otra" }).length, 0);
  const c = m.entrada({ plataforma: "tiktok", tipo: "chat", usuario: "luis", texto: "1234" });
  assert.equal(c[0].codigo, "1234");
  t = 61_000;
  assert.equal(m.entrada({ plataforma: "tiktok", tipo: "chat", usuario: "luis", texto: "ya" }).length, 1);
});

test("no vinculados se pausan 10 min salvo código o regalo", () => {
  let t = 0;
  const m = new Motor({ ahora: () => t });
  const ev = m.entrada({ plataforma: "kick", tipo: "chat", usuario: "ana", texto: "hola" });
  m.respuesta(ev, [{ ok: false, motivo: "fan no vinculado" }]);
  t = 40_000;
  assert.equal(m.entrada({ plataforma: "kick", tipo: "chat", usuario: "ana", texto: "hey" }).length, 0);
  assert.equal(m.entrada({ plataforma: "kick", tipo: "gift", usuario: "ana", cantidad: 100 }).length, 1);
  assert.equal(m.entrada({ plataforma: "kick", tipo: "chat", usuario: "ana", texto: "5555" }).length, 1);
});

test("minutos vistos para activos de los últimos 5 min", () => {
  let t = 0;
  const m = new Motor({ ahora: () => t });
  m.entrada({ plataforma: "twitch", tipo: "like", usuario: "pepe" });
  t = 60_000;
  assert.equal(m.tickMinuto().length, 1);
  t = 7 * 60_000;
  assert.equal(m.tickMinuto().length, 0);
});

test("parseIrc lee tags, bits y subs de Twitch", () => {
  const a = parseIrc("@bits=100;display-name=Pepe :pepe!pepe@pepe.tmi.twitch.tv PRIVMSG #canal :Cheer100 vamos");
  assert.equal(a.command, "PRIVMSG");
  assert.equal(a.tags.bits, "100");
  assert.equal(a.nick, "pepe");
  assert.equal(a.text, "Cheer100 vamos");
  const s = parseIrc("@msg-id=resub;login=ana :tmi.twitch.tv USERNOTICE #canal :gracias");
  assert.equal(s.command, "USERNOTICE");
  assert.equal(s.tags["msg-id"], "resub");
  assert.equal(s.tags.login, "ana");
});
