// Ajustes guardados en la PC (carpeta de datos de la app). El token de la app
// se guarda cifrado con safeStorage (DPAPI de Windows) cuando está disponible.
import fs from "node:fs";
import path from "node:path";

export const SERVIDOR_POR_DEFECTO = "https://creators.xyrostudio.net";

export class Config {
  constructor(dir, safeStorage) {
    this.file = path.join(dir, "xyro-fans.json");
    this.safe = safeStorage;
    try {
      this.data = JSON.parse(fs.readFileSync(this.file, "utf8"));
    } catch {
      this.data = {};
    }
  }
  get(k, def) {
    return this.data[k] ?? def;
  }
  set(k, v) {
    if (v === undefined || v === null) delete this.data[k];
    else this.data[k] = v;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2));
  }
  get servidor() {
    return (process.env.XYRO_FANS_SERVIDOR || this.get("servidor") || SERVIDOR_POR_DEFECTO).replace(/\/+$/, "");
  }
  get token() {
    const t = this.get("token");
    if (!t) return null;
    if (t.enc && this.safe?.isEncryptionAvailable()) {
      try {
        return this.safe.decryptString(Buffer.from(t.enc, "base64"));
      } catch {
        return null;
      }
    }
    return t.plain ?? null;
  }
  set token(v) {
    if (!v) return this.set("token", null);
    if (this.safe?.isEncryptionAvailable()) this.set("token", { enc: this.safe.encryptString(v).toString("base64") });
    else this.set("token", { plain: v });
  }
}
