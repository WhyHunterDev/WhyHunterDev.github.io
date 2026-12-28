// Utilidades de los overlays (sin librerías).
window.XF = {
  q: new URLSearchParams(location.search),
  el(tag, cls, txt) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (txt != null) e.textContent = txt;
    return e;
  },
  av(nombre, foto) {
    const a = XF.el("span", "av");
    if (foto && /^https:\/\//.test(foto)) a.style.backgroundImage = `url("${foto.replace(/["\\]/g, "")}")`;
    else a.textContent = (nombre || "?").trim().charAt(0).toUpperCase();
    return a;
  },
  async datos() {
    try {
      return await (await fetch("/datos", { cache: "no-store" })).json();
    } catch {
      return {};
    }
  },
  escuchar(fn) {
    const es = new EventSource("/eventos");
    es.onmessage = (m) => {
      try {
        fn(JSON.parse(m.data));
      } catch {}
    };
  },
};
