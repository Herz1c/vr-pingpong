/*
 * Společné konstanty a stav ping-pongu. Načítá se jako první skript.
 * Souřadnice: hráč stojí v počátku (0 0 0, local-floor), dívá se ve směru -Z.
 * Stůl: střed desky v PP.STUL.stred, dlouhá osa = Z. Strana hráče: z > stred.z, soupeř: z < stred.z.
 */
var PP = window.PP = {
  STUL: {
    stred: { x: 0, y: 0.92, z: -1.87 }, // střed horní plochy desky (výš než reálných 0,76 m – hraje se ve stoje rukama)
    delka: 2.74,   // osa Z
    sirka: 1.525,  // osa X
    tloustka: 0.03,
    sit: 0.1525    // výška sítě nad deskou
  },
  MICEK: { polomer: 0.02, hmotnost: 0.0027 },
  PALKA: { polomer: 0.075, tloustka: 0.012 }, // kruhová plocha pálky (bez rukojeti)
  GRAVITACE: -9.81,
  TEMPO: 0.8, // zpomalení hry (1 = reálná rychlost); používá míček i soupeř

  // Pálky se registrují sem: { el, kdo: 'hrac'|'souper', poza: function () -> {pos:Vector3, normala:Vector3, rychlost:Vector3} | null,
  //   odpal: (volitelně) function (micek) -> Vector3 nová rychlost míčku (pro AI soupeře) }
  palky: [],

  // Odkaz na komponentu míčku (nastaví micek-fyzika v init)
  micek: null,

  // Pomocná: strana podle z souřadnice
  strana: function (z) { return z > PP.STUL.stred.z ? 'hrac' : 'souper'; }
};
