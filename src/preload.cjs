// Puente seguro entre la ventana y el proceso principal.
const { contextBridge, ipcRenderer } = require("electron");

const escuchar = (canal) => (fn) => {
  const h = (_e, d) => fn(d);
  ipcRenderer.on(canal, h);
  return () => ipcRenderer.removeListener(canal, h);
};

contextBridge.exposeInMainWorld("xyro", {
  estado: () => ipcRenderer.invoke("estado"),
  vincular: (codigo) => ipcRenderer.invoke("vincular", codigo),
  desvincular: () => ipcRenderer.invoke("desvincular"),
  refrescar: () => ipcRenderer.invoke("refrescar"),
  conectar: (plataforma, canal) => ipcRenderer.invoke("conectar", plataforma, canal),
  desconectar: (plataforma) => ipcRenderer.invoke("desconectar", plataforma),
  ajuste: (k, v) => ipcRenderer.invoke("ajuste", k, v),
  abrir: (url) => ipcRenderer.invoke("abrir", url),
  copiar: (txt) => ipcRenderer.invoke("copiar", txt),
  instalar: () => ipcRenderer.invoke("instalar"),
  probarAlerta: () => ipcRenderer.invoke("probarAlerta"),
  on: {
    estado: escuchar("estado"),
    datos: escuchar("datos"),
    conector: escuchar("conector"),
    feed: escuchar("feed"),
    puntos: escuchar("puntos"),
    contadores: escuchar("contadores"),
    aviso: escuchar("aviso"),
  },
});
