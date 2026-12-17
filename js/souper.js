/*
 * AI soupeř pro VR ping-pong – komponenta `pp-souper` (schéma obtiznost 1..3).
 * Viditelná postavička (plovoucí trup + hlava z primitiv) s pálkou na vzdálené straně stolu.
 * Předpovídá dráhu míčku (gravitace + kvadratický odpor + jeden odraz od desky),
 * přesouvá pálku s omezenou rychlostí/zrychlením, nápřah + švih načasovaný na kontakt.
 * Registruje se do PP.palky jako { el, kdo: 'souper', poza, odpal }.
 * Metoda podani(): legální podání (odraz na vlastní půlce, pak na půlce hráče).
 */
(function () {
  var THREE = AFRAME.THREE;

  // Odpor vzduchu: a = -K * |v| * v   (0.5 * rho * Cd * S / m)
  var K_ODPOR = 0.5 * 1.2 * 0.47 * Math.PI * 0.02 * 0.02 / 0.0027;
  var RESTITUCE = 0.88;
  var DT_SIM = 1 / 240;

  // Parametry podle obtížnosti (index 1..3)
  var OBT = {
    1: { maxV: 2.2, maxA: 9, reakce: 0.28, chyba: 0.12, sum: 0.02, okraj: 0.45, cist: [0.25, 0.4], hloubka: [0.55, 0.45], posun: 0.15 },
    2: { maxV: 3.2, maxA: 16, reakce: 0.16, chyba: 0.09, sum: 0.015, okraj: 0.3, cist: [0.15, 0.28], hloubka: [0.4, 0.3], posun: 0.08 },
    3: { maxV: 4.8, maxA: 30, reakce: 0.07, chyba: 0.04, sum: 0.006, okraj: 0.07, cist: [0.05, 0.12], hloubka: [0.22, 0.07] }
  };

  function nahoda(a, b) { return a + Math.random() * (b - a); }
  function omez(v, a, b) { return v < a ? a : (v > b ? b : v); }

  // Rozměry stolu (počítané líně, PP už existuje)
  function horni() { return PP.STUL.stred.y + PP.MICEK.polomer; } // výška středu míčku při dopadu
  function konecSouper() { return PP.STUL.stred.z - PP.STUL.delka / 2; }
  function konecHrac() { return PP.STUL.stred.z + PP.STUL.delka / 2; }

  // Jeden krok simulace (semi-implicitní Euler), p/v jsou prosté objekty {x,y,z}
  function krok(p, v, dt) {
    var s = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
    var kd = K_ODPOR * s;
    v.x -= kd * v.x * dt;
    v.y += (PP.GRAVITACE - kd * v.y) * dt;
    v.z -= kd * v.z * dt;
    p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt;
  }

  // Je bod nad deskou stolu?
  function nadStolem(p) {
    return Math.abs(p.x - PP.STUL.stred.x) <= PP.STUL.sirka / 2 && Math.abs(p.z - PP.STUL.stred.z) <= PP.STUL.delka / 2;
  }

  // Odraz od desky v simulaci; vrací true, když se odrazil
  function odraz(p, v) {
    if (p.y < horni() && v.y < 0 && nadStolem(p)) {
      p.y = horni();
      v.y = -v.y * RESTITUCE;
      return true;
    }
    return false;
  }

  // Simulace bez odrazu po čas T, vrací koncovou pozici
  function letBezOdrazu(start, v0, T) {
    var p = { x: start.x, y: start.y, z: start.z }, v = { x: v0.x, y: v0.y, z: v0.z };
    var n = Math.max(1, Math.round(T / (1 / 120))), dt = T / n;
    for (var i = 0; i < n; i++) krok(p, v, dt);
    return p;
  }

  // Střelba: najdi počáteční rychlost, aby míček za čas T doletěl do cíle (bez odrazu)
  function strelba(start, cil, T) {
    var g = PP.GRAVITACE;
    var v = { x: (cil.x - start.x) / T, y: (cil.y - start.y) / T - 0.5 * g * T, z: (cil.z - start.z) / T };
    for (var it = 0; it < 10; it++) {
      var p = letBezOdrazu(start, v, T);
      v.x += (cil.x - p.x) / T; v.y += (cil.y - p.y) / T; v.z += (cil.z - p.z) / T;
    }
    return v;
  }

  // Výška míčku nad vrcholem sítě při přeletu (záporné = do sítě)
  function rezervaSite(start, v0, sOdrazem) {
    var p = { x: start.x, y: start.y, z: start.z }, v = { x: v0.x, y: v0.y, z: v0.z };
    var zs = PP.STUL.stred.z, smer = v.z > 0 ? 1 : -1;
    for (var i = 0; i < 900; i++) {
      var zPred = p.z;
      krok(p, v, DT_SIM);
      if (sOdrazem) odraz(p, v);
      if ((zPred - zs) * (p.z - zs) <= 0 && smer * (p.z - zPred) > 0) {
        return p.y - PP.MICEK.polomer - (PP.STUL.stred.y + PP.STUL.sit);
      }
      if (p.y < 0) break;
    }
    return -1;
  }

  // Najdi rychlost úderu z bodu start na dopad cil s požadovanou rezervou nad sítí (bisekce v čase letu)
  function resUderu(start, cil, rezerva) {
    var lo = 0.22, hi = 1.6, v = null;
    var vLo = strelba(start, cil, lo), vHi = strelba(start, cil, hi);
    if (rezervaSite(start, vLo, false) >= rezerva) return vLo; // i nejrychlejší úder je dost vysoko
    if (rezervaSite(start, vHi, false) <= rezerva) return vHi; // i lob je nízko
    for (var i = 0; i < 16; i++) {
      var T = 0.5 * (lo + hi);
      v = strelba(start, cil, T);
      if (rezervaSite(start, v, false) < rezerva) lo = T; else hi = T;
    }
    return v || strelba(start, cil, hi);
  }

  AFRAME.registerComponent('pp-souper', {
    schema: { obtiznost: { type: 'int', default: 2 } },

    init: function () {
      var self = this;
      this.par = function () { return OBT[omez(self.data.obtiznost | 0, 1, 3)]; };

      // Výchozí (pohotovostní) poloha pálky
      this.pripravena = new THREE.Vector3(0, PP.STUL.stred.y + 0.25, konecSouper() - 0.3);
      this.zaklad = this.pripravena.clone();     // poloha "těla" pálky (bez švihu)
      this.zakladV = new THREE.Vector3();        // rychlost základu
      this.palkaPos = this.pripravena.clone();   // skutečná poloha pálky
      this.palkaPred = this.pripravena.clone();
      this.palkaRychlost = new THREE.Vector3();
      this.normala = new THREE.Vector3(0, 0, 1);
      this.cas = 0;
      this.posledniOdpal = -10;
      this.dotah = 0;           // zbývající čas dotažení švihu po úderu
      this.odskocil = false;    // míček už se odrazil na naší půlce
      this.reakce = 0;          // zbývající reakční prodleva
      this.stav = 'hra';        // 'hra' | 'podani'
      this.podaniCas = 0;
      this.podaniPos = null;
      this.tkontakt = 1;

      this.postavTelo();

      // Události míčku
      var scena = this.el.sceneEl;
      this.naStul = function (e) {
        if (e.detail && e.detail.strana === 'souper') self.odskocil = true;
      };
      this.naUder = function (e) {
        self.odskocil = false;
        if (e.detail && e.detail.kdo === 'hrac') { self.reakce = self.par().reakce; self.stav = 'hra'; }
      };
      scena.addEventListener('pp-stul', this.naStul);
      scena.addEventListener('pp-uder', this.naUder);

      this.zaznam = {
        el: this.el,
        kdo: 'souper',
        poza: function () {
          return { pos: self.palkaPos.clone(), normala: self.normala.clone(), rychlost: self.palkaRychlost.clone() };
        },
        odpal: function (micek) { return self.odpal(micek); }
      };
      PP.palky.push(this.zaznam);
    },

    remove: function () {
      var scena = this.el.sceneEl;
      scena.removeEventListener('pp-stul', this.naStul);
      scena.removeEventListener('pp-uder', this.naUder);
      var i = PP.palky.indexOf(this.zaznam);
      if (i >= 0) PP.palky.splice(i, 1);
      this.el.removeObject3D('souper');
    },

    // ---------- Vzhled: postavička + pálka z primitiv ----------
    postavTelo: function () {
      var koren = new THREE.Group();
      function mat(barva, opt) {
        var o = { color: barva, roughness: 0.55, metalness: 0.05 };
        if (opt) for (var k in opt) o[k] = opt[k];
        return new THREE.MeshStandardMaterial(o);
      }

      // Tělo (plovoucí trup + hlava)
      var telo = new THREE.Group();
      var trup = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.28, 8, 16), mat('#2bb3a3'));
      trup.position.y = 1.18;
      telo.add(trup);
      var pas = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.025, 8, 24), mat('#f2f2f2'));
      pas.rotation.x = Math.PI / 2; pas.position.y = 1.05;
      telo.add(pas);
      // Měkký kontaktní stín (radiální gradient v canvasu)
      var cs = document.createElement('canvas'); cs.width = cs.height = 128;
      var gs = cs.getContext('2d'), grs = gs.createRadialGradient(64, 64, 0, 64, 64, 64);
      grs.addColorStop(0, 'rgba(0,0,0,0.5)'); grs.addColorStop(0.5, 'rgba(0,0,0,0.25)'); grs.addColorStop(1, 'rgba(0,0,0,0)');
      gs.fillStyle = grs; gs.fillRect(0, 0, 128, 128);
      var stin = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.75), new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(cs), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      stin.rotation.x = -Math.PI / 2; stin.position.y = 0.006; stin.renderOrder = 1;
      this.stin = stin;

      var hlava = new THREE.Group();
      hlava.position.y = 1.62;
      var lebka = new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 18), mat('#ffd2a8'));
      hlava.add(lebka);
      // Vlasy / čepice
      var cepice = new THREE.Mesh(new THREE.SphereGeometry(0.155, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2.3), mat('#ff7a3d'));
      cepice.position.y = 0.01;
      hlava.add(cepice);
      var kSilt = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.012, 20, 1, false, -Math.PI / 2, Math.PI), mat('#ff7a3d'));
      kSilt.position.set(0, 0.055, 0.1); kSilt.rotation.y = Math.PI;
      hlava.add(kSilt);
      // Oči (dívají se k hráči, +Z)
      [-0.055, 0.055].forEach(function (x) {
        var oko = new THREE.Mesh(new THREE.SphereGeometry(0.032, 14, 10), mat('#ffffff', { roughness: 0.2 }));
        oko.position.set(x, 0.015, 0.128);
        var zor = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), mat('#1a1a2e', { roughness: 0.1 }));
        zor.position.set(0, 0, 0.022);
        oko.add(zor);
        hlava.add(oko);
      });
      // Úsměv
      var usmev = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 16, Math.PI), mat('#a3324a'));
      usmev.position.set(0, -0.045, 0.138); usmev.rotation.z = Math.PI;
      hlava.add(usmev);
      // Tvářičky
      [-0.09, 0.09].forEach(function (x) {
        var t = new THREE.Mesh(new THREE.CircleGeometry(0.022, 12), new THREE.MeshBasicMaterial({ color: '#ff9aa8', transparent: true, opacity: 0.7 }));
        t.position.set(x, -0.03, 0.137); t.rotation.y = x * 2.5;
        hlava.add(t);
      });
      telo.add(hlava);
      this.hlava = hlava;

      // Volná (levá) ruka – krátká, visí u těla
      var volna = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.2, 6, 10), mat('#2bb3a3'));
      volna.position.set(-0.22, 1.18, 0.02); volna.rotation.z = -0.35;
      telo.add(volna);
      var dlanL = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 10), mat('#ffd2a8'));
      dlanL.position.set(-0.27, 1.03, 0.04);
      telo.add(dlanL);
      this.telo = telo;
      koren.add(telo);
      koren.add(stin);

      // Pálka: +Z skupiny = normála plochy (modrý potah k hráči)
      var palka = new THREE.Group();
      var R = PP.PALKA.polomer;
      var drevo = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.006, 32), mat('#c9a06a'));
      drevo.rotation.x = Math.PI / 2;
      palka.add(drevo);
      var modra = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.002, R - 0.002, 0.003, 32), mat('#1f5fd6', { roughness: 0.8 }));
      modra.rotation.x = Math.PI / 2; modra.position.z = 0.0045;
      palka.add(modra);
      var cervena = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.002, R - 0.002, 0.003, 32), mat('#c8202a', { roughness: 0.8 }));
      cervena.rotation.x = Math.PI / 2; cervena.position.z = -0.0045;
      palka.add(cervena);
      var drzadlo = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.1, 0.022), mat('#8a5a2b'));
      drzadlo.position.y = -R - 0.045;
      palka.add(drzadlo);
      var dlan = new THREE.Mesh(new THREE.SphereGeometry(0.042, 12, 10), mat('#ffd2a8'));
      dlan.position.set(0, -R - 0.05, -0.01);
      palka.add(dlan);
      this.palka = palka;
      koren.add(palka);

      // Ruka s pálkou: válec od ramene k dlani (orientuje se v ticku)
      var paze = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 1, 10), mat('#2bb3a3'));
      this.paze = paze;
      koren.add(paze);

      this.koren = koren;
      this.el.setObject3D('souper', koren);
      this.telo.position.set(0, 0, konecSouper() - 0.75);
    },

    // ---------- Předpověď míčku ----------
    // Vrací { bod: Vector3, t: čas do kontaktu } nebo null
    predpovez: function (m) {
      var p = { x: m.pos.x, y: m.pos.y, z: m.pos.z }, v = { x: m.vel.x, y: m.vel.y, z: m.vel.z };
      var poOdrazu = this.odskocil, zKonec = konecSouper(), h = PP.STUL.stred.y;
      var odrazu = 0;
      for (var i = 1; i < 480; i++) {
        krok(p, v, DT_SIM);
        if (odraz(p, v)) {
          odrazu++;
          if (p.z > PP.STUL.stred.z || odrazu > 1 || poOdrazu) return null; // dopad na stranu hráče nebo dvojitý odraz
          poOdrazu = true;
          continue;
        }
        if (p.y < h - 0.3) return null; // míček mimo stůl / na podlahu
        if (!poOdrazu) continue;
        // Pohodlná výška: padající míček ~0.2–0.4 m nad deskou, nebo už hodně za koncem stolu
        if ((v.y < 0 && p.y < h + 0.36) || p.z < zKonec - 0.55) {
          return { bod: new THREE.Vector3(p.x, Math.max(p.y, h + 0.1), p.z), t: i * DT_SIM };
        }
      }
      return null;
    },

    // ---------- Úder (volá micek.js při kolizi) ----------
    odpal: function (micek) {
      var par = this.par();
      // Ochrana proti dvojitému zásahu
      if (this.cas - this.posledniOdpal < 0.25) return micek.vel.clone();
      this.posledniOdpal = this.cas;
      this.dotah = 0.3;
      this.odskocil = false;
      if (this.stav === 'podani') return this.uderPodani();

      var sirka = PP.STUL.sirka, zs = PP.STUL.stred.z, zk = konecHrac();
      var okraj = par.okraj;
      // Cíl na straně hráče; těžší = do rohů a hlouběji
      var x = nahoda(-1, 1);
      if (this.data.obtiznost >= 3) x = (Math.random() < 0.5 ? -1 : 1) * nahoda(0.5, 1);
      x = PP.STUL.stred.x + x * (sirka / 2 - okraj) + (par.posun || 0); // posun k ruce s pálkou
      var z = nahoda(zs + par.hloubka[0] + 0.1, zk - par.hloubka[1]);
      var rezerva = nahoda(par.cist[0], par.cist[1]);

      // Chyba podle obtížnosti
      if (Math.random() < par.chyba) {
        var typ = Math.random();
        if (typ < 0.4) rezerva = -nahoda(0.02, 0.06);                  // do sítě
        else if (typ < 0.75) z = zk + nahoda(0.12, 0.4);                // dlouhý
        else x = PP.STUL.stred.x + (x >= 0 ? 1 : -1) * (sirka / 2 + nahoda(0.08, 0.25)); // vedle
      }

      var start = { x: micek.pos.x, y: micek.pos.y, z: micek.pos.z };
      var v = resUderu(start, { x: x, y: horni(), z: z }, rezerva);
      // Drobný šum
      var s = Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z) * par.sum;
      return new THREE.Vector3(v.x + nahoda(-s, s), v.y + nahoda(-s, s), v.z + nahoda(-s, s));
    },

    // ---------- Podání ----------
    podani: function () {
      var m = PP.micek;
      if (!m) return;
      this.stav = 'podani';
      this.podaniCas = 0;
      this.odskocil = false;
      this.dotah = 0;
      this.posledniOdpal = -10;
      var x = PP.STUL.stred.x + nahoda(-0.35, 0.35);
      this.podaniPos = new THREE.Vector3(x, PP.STUL.stred.y + 0.12, konecSouper() - 0.12);
      // Pálku hned za míček do nápřahu (bez omezení rychlosti – ať nekoliduje při nadhozu)
      this.zaklad.set(x, PP.STUL.stred.y + 0.1, konecSouper() - 0.45);
      this.zakladV.set(0, 0, 0);
      m.podej(this.podaniPos.clone(), new THREE.Vector3(0, 2.4, 0)); // nadhoz
    },

    // Spočítá rychlost legálního podání z aktuální pozice míčku
    uderPodani: function () {
      var m = PP.micek;
      this.stav = 'hra';
      var S = { x: m.pos.x, y: m.pos.y, z: m.pos.z };
      var zs = PP.STUL.stred.z, zk = konecHrac(), polS = PP.STUL.sirka / 2;
      var z2 = nahoda(zs + 0.5, zk - 0.25);                      // cíl na půlce hráče
      var x2 = PP.STUL.stred.x + nahoda(-1, 1) * (polS - this.par().okraj - 0.05);
      var nej = null, nejChyba = 1e9;
      // Zkoušíme několik míst prvního odrazu na vlastní půlce
      var podily = [nahoda(0.3, 0.4), 0.36, 0.42, 0.3];
      for (var k = 0; k < podily.length && !nej; k++) {
      var z1 = zs - PP.STUL.delka * podily[k];
      var x1 = S.x + (x2 - S.x) * ((z1 - S.z) / (z2 - S.z));
      var B1 = { x: x1, y: horni(), z: z1 };
      for (var T1 = 0.05; T1 <= 0.6; T1 += 0.01) {
        var v0 = strelba(S, B1, T1);
        // Simulace s odrazy: potřebujeme 1. dopad u nás, 2. u hráče
        var p = { x: S.x, y: S.y, z: S.z }, v = { x: v0.x, y: v0.y, z: v0.z };
        var odrazy = 0, dopad = null, rez = 1;
        for (var i = 0; i < 700; i++) {
          var zPred = p.z;
          krok(p, v, DT_SIM);
          if ((zPred - zs) * (p.z - zs) <= 0) rez = p.y - PP.MICEK.polomer - (PP.STUL.stred.y + PP.STUL.sit);
          if (odraz(p, v)) {
            odrazy++;
            if (odrazy === 2) { dopad = { x: p.x, z: p.z }; break; }
          }
          if (p.y < PP.STUL.stred.y - 0.2) break;
        }
        if (!dopad || dopad.z <= zs + 0.1 || dopad.z > zk - 0.05 || Math.abs(dopad.x) > polS - 0.03) continue;
        if (rez < 0.03 || rez > 0.4) continue;
        var ch = Math.abs(dopad.z - z2) + Math.abs(dopad.x - x2) + Math.abs(rez - 0.08);
        if (ch < nejChyba) { nejChyba = ch; nej = v0; }
      }
      }
      var vys;
      if (nej) vys = new THREE.Vector3(nej.x, nej.y, nej.z);
      else {
        // Záloha: jemné přímé podání na půlku hráče
        var w = resUderu(S, { x: x2, y: horni(), z: z2 }, 0.15);
        vys = new THREE.Vector3(w.x, w.y, w.z);
      }
      return vys;
    },

    // ---------- Pohyb ----------
    tick: function (t, dtMs) {
      var dt = Math.min((dtMs || 16) / 1000, 0.05) * (PP.TEMPO || 1); // stejné zpomalení jako míček
      if (dt <= 0) return;
      this.cas += dt;
      var par = this.par();
      var m = PP.micek;
      var cil = this.pripravena, svih = -0.12, tk = 1;

      if (this.reakce > 0) this.reakce -= dt;

      if (this.stav === 'podani' && m) {
        // Podání: pálka za míčkem, švih dopředu ve chvíli, kdy míček klesne do výšky úderu
        this.podaniCas += dt;
        var pp = this.podaniPos;
        cil = new THREE.Vector3(pp.x + 0.02, PP.STUL.stred.y + 0.17, pp.z - 0.02);
        var pada = m.vel.y < 0;
        var vyska = m.pos.y - PP.STUL.stred.y;
        svih = -0.35;
        if (pada) svih = -0.35 + omez((0.3 - vyska) / 0.12, 0, 1) * 0.3;
        if (pada && vyska <= 0.2 && this.podaniCas > 0.2) {
          // Úder podání (přímo, ať nezávisíme na kolizi)
          this.posledniOdpal = this.cas;
          this.dotah = 0.3;
          var v = this.uderPodani();
          m.podej(m.pos.clone(), v);
          this.el.sceneEl.emit('pp-uder', { kdo: 'souper', podani: true });
        }
        if (this.podaniCas > 3) this.stav = 'hra'; // pojistka
      } else if (m && m.aktivni && m.vel.z < 0 && this.reakce <= 0) {
        var pr = this.predpovez(m);
        if (pr) {
          cil = pr.bod;
          tk = pr.t;
          // Nápřah → švih: posun pálky v ose Z podle času do kontaktu (rychlost švihu ~2.2 m/s)
          svih = omez(-tk * 2.2, -0.32, 0.15);
        }
      }
      this.tkontakt = tk;

      // Dotažení po úderu: pálka pokračuje dopředu a nahoru
      var dotahZ = 0, dotahY = 0;
      if (this.dotah > 0) {
        this.dotah -= dt;
        var f = 1 - Math.max(this.dotah, 0) / 0.3;
        dotahZ = Math.sin(f * Math.PI) * 0.22;
        dotahY = Math.sin(f * Math.PI) * 0.12;
        if (this.stav !== 'podani') svih = 0;
      }

      // Základ pálky: omezená rychlost a zrychlení (rychlost úměrná vzdálenosti, ořezaná)
      var dx = cil.x - this.zaklad.x, dy = cil.y - this.zaklad.y, dz = cil.z - this.zaklad.z;
      var chtena = new THREE.Vector3(dx, dy, dz).multiplyScalar(7);
      if (chtena.length() > par.maxV) chtena.setLength(par.maxV);
      var dv = chtena.sub(this.zakladV);
      var maxDv = par.maxA * dt;
      if (dv.length() > maxDv) dv.setLength(maxDv);
      this.zakladV.add(dv);
      this.zaklad.addScaledVector(this.zakladV, dt);

      // Výsledná poloha pálky = základ + švih + dotažení
      this.palkaPred.copy(this.palkaPos);
      this.palkaPos.set(this.zaklad.x, this.zaklad.y + dotahY, this.zaklad.z + svih + dotahZ);
      this.palkaRychlost.copy(this.palkaPos).sub(this.palkaPred).divideScalar(dt);

      // Natočení pálky: lehce zavřená při švihu, náklon podle strany (forhend/bekhend)
      var bok = omez((this.palkaPos.x - this.telo.position.x) * 2, -0.6, 0.6);
      this.palka.position.copy(this.palkaPos);
      this.palka.rotation.set(0.12 + omez(this.palkaRychlost.z * 0.05, -0.1, 0.25), -bok * 0.3, -bok);
      this.normala.set(0, 0, 1).applyQuaternion(this.palka.quaternion).normalize();

      this.animujTelo(dt);
    },

    animujTelo: function (dt) {
      var telo = this.telo, c = this.cas;
      // Tělo pomalu následuje pálku (stojí vlevo od ní z pohledu postavy), vznáší se
      var cx = omez(this.palkaPos.x + 0.3, -1.1, 1.1);
      telo.position.x += (cx - telo.position.x) * Math.min(1, dt * 3);
      var cz = Math.min(this.palkaPos.z - 0.45, konecSouper() - 0.55);
      telo.position.z += (cz - telo.position.z) * Math.min(1, dt * 2.5);
      telo.position.y = Math.sin(c * 2.2) * 0.03;
      telo.rotation.y = omez((this.palkaPos.x - telo.position.x) * 0.5, -0.5, 0.5);
      telo.rotation.z = Math.sin(c * 1.3) * 0.03;
      this.stin.position.set(telo.position.x, 0.005, telo.position.z);
      // Hlava sleduje míček
      var m = PP.micek;
      if (m && m.pos) {
        var hx = m.pos.x - telo.position.x, hz = m.pos.z - telo.position.z;
        this.hlava.rotation.y = omez(Math.atan2(hx, hz), -0.8, 0.8) - telo.rotation.y;
        this.hlava.rotation.x = omez(-(m.pos.y - 1.6) * 0.6, -0.4, 0.4);
      }

      // Paže od pravého ramene k dlani pod pálkou
      telo.updateMatrixWorld();
      var rameno = new THREE.Vector3(0.22, 1.32, 0).applyMatrix4(telo.matrix);
      var dlan = new THREE.Vector3(0, -PP.PALKA.polomer - 0.05, -0.01).applyEuler(this.palka.rotation).add(this.palkaPos);
      var smer = dlan.clone().sub(rameno);
      var delka = Math.max(smer.length(), 0.05);
      this.paze.position.copy(rameno).addScaledVector(smer, 0.5);
      this.paze.scale.set(1, delka, 1);
      this.paze.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), smer.normalize());
    }
  });
})();
