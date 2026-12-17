/*
 * Míček – fyzika (pevný krok 240 Hz), odrazy od stolu/sítě/podlahy, odpal pálkou
 * se spojitou kolizí, spin + Magnusův jev, stopa za míčkem a měkký stín.
 * Jádro fyziky jsou čisté funkce (PPFyz) nad objekty {x,y,z} – fungují i s THREE.Vector3
 * a dají se testovat v node bez A-Frame.
 */
(function () {
  var PPx = (typeof window !== 'undefined' && window.PP) || (typeof global !== 'undefined' && global.PP);

  // --- konstanty ---
  var KROK = 1 / 240;          // pevný krok simulace
  var MAX_DT = 0.05;           // ořez dt snímku
  var RHO = 1.2;               // hustota vzduchu
  var CD = 0.47;               // součinitel odporu koule
  var ODRAZ_STUL = 0.88;       // restituce stůl (normálová)
  var TRENI_STUL = 0.9;        // zachování tečné rychlosti při dopadu
  var ODRAZ_PALKA = 0.85;      // restituce pálka
  var TECNA_PALKA = 0.7;       // zachování tečné relativní rychlosti
  var SPIN_UTLUM = 0.4;        // útlum spinu za sekundu (exp)
  var SPIN_MAX = 150;          // rad/s
  var ASISTENCE = 0.85;        // síla pomocného míření hráčových úderů (silná – hraje se rukama bez ovladače)
  var ZASAH_R = 1.9;           // zásahová plocha pálky je větší než viditelná (násobek poloměru)
  var ZASAH_HLOUBKA = 0.035;   // přidaná tloušťka zásahové zóny (m) – míček se lépe trefí
  var COOLDOWN = 0.4;          // s mezi údery jedné pálky (větší zásahová zóna → delší pauza proti dvojitému zásahu)

  // --- vektorové pomůcky nad {x,y,z} ---
  function v3(x, y, z) { return { x: x, y: y, z: z }; }
  function kopie(a) { return v3(a.x, a.y, a.z); }
  function nastav(o, a) { o.x = a.x; o.y = a.y; o.z = a.z; return o; }
  function plus(a, b) { return v3(a.x + b.x, a.y + b.y, a.z + b.z); }
  function minus(a, b) { return v3(a.x - b.x, a.y - b.y, a.z - b.z); }
  function krat(a, s) { return v3(a.x * s, a.y * s, a.z * s); }
  function dot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
  function cross(a, b) { return v3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
  function delka(a) { return Math.sqrt(dot(a, a)); }
  function norm(a) { var d = delka(a) || 1; return krat(a, 1 / d); }
  function lerp(a, b, t) { return v3(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t); }

  function konstanty(PP) {
    var r = PP.MICEK.polomer, m = PP.MICEK.hmotnost, A = Math.PI * r * r;
    return {
      r: r,
      kOdpor: 0.5 * RHO * CD * A / m,          // a = -k|v|v
      kMagnus: 0.5 * RHO * A * r / m           // a = kM (ω × v)
    };
  }

  /*
   * Volný let + stůl + síť + podlaha za jeden krok h.
   * st = {pos, vel, spin, sitCas}; emit(nazev, data). Vrací false, když míček skončil (podlaha).
   */
  function krokLetu(PP, K, st, h, emit) {
    var p = st.pos, v = st.vel, w = st.spin, S = PP.STUL, r = K.r;
    var rychl = delka(v);
    // zrychlení: gravitace + kvadratický odpor + Magnus
    var ax = -K.kOdpor * rychl * v.x, ay = PP.GRAVITACE - K.kOdpor * rychl * v.y, az = -K.kOdpor * rychl * v.z;
    var mg = cross(w, v);
    ax += K.kMagnus * mg.x; ay += K.kMagnus * mg.y; az += K.kMagnus * mg.z;
    v.x += ax * h; v.y += ay * h; v.z += az * h;
    var py = p.y, pz = p.z;
    p.x += v.x * h; p.y += v.y * h; p.z += v.z * h;
    // útlum spinu
    var u = Math.exp(-SPIN_UTLUM * h);
    w.x *= u; w.y *= u; w.z *= u;

    var vrch = S.stred.y;
    var naStole = Math.abs(p.x - S.stred.x) <= S.sirka / 2 && Math.abs(p.z - S.stred.z) <= S.delka / 2;

    // --- odraz od desky (jen shora a uvnitř obdélníku) ---
    if (naStole && v.y < 0 && p.y - r < vrch && py - r >= vrch - 0.02) {
      p.y = vrch + r;
      var dopad = -v.y;
      v.y = dopad * ODRAZ_STUL;
      if (dopad < 0.25) {
        // míček se už jen kutálí – žádná další událost
        v.y = 0; v.x *= 0.995; v.z *= 0.995;
      } else {
      // tečná rychlost bodu dotyku: v_t + ω × (-r ŷ) – tření ji zčásti vyrovná
      var bod = cross(w, v3(0, -r, 0));
      var slipX = v.x + bod.x, slipZ = v.z + bod.z;
      v.x = v.x * TRENI_STUL - slipX * 0.06;
      v.z = v.z * TRENI_STUL - slipZ * 0.06;
      // spin se třením částečně „spotřebuje“ a srovná s valením
      w.x = w.x * 0.7 + (v.z / r) * 0.05;
      w.z = w.z * 0.7 - (v.x / r) * 0.05;
      w.y *= 0.85;
      emit('pp-stul', { strana: PP.strana(p.z) });
      }
    }

    // --- síť: tenký svislý kvádr v z = stred.z ---
    var sz = S.stred.z, horniHrana = vrch + S.sit, pulSirka = S.sirka / 2 + 0.16;
    var prekrizil = (pz - sz) * (p.z - sz) <= 0 || Math.abs(p.z - sz) < r;
    if (prekrizil && st.sitCas <= 0 && Math.abs(p.x - S.stred.x) <= pulSirka && p.y - r < horniHrana && p.y + r > vrch) {
      var strana = (pz - sz) >= 0 ? 1 : -1;
      if (p.y > horniHrana - r * 0.6) {
        // páska sítě – míček se přelije, ale zpomalí
        v.z *= 0.45; v.x *= 0.7; v.y = Math.abs(v.y) * 0.3 + 0.4;
        p.y = horniHrana + r;
      } else {
        // plná síť – míček se odrazí zpět a ztratí energii
        p.z = sz + strana * (r + 0.002);
        v.z = -v.z * 0.12; v.x *= 0.4; v.y *= 0.3;
        w.x *= 0.3; w.y *= 0.3; w.z *= 0.3;
      }
      st.sitCas = 0.2;
      emit('pp-sit', {});
    }
    if (st.sitCas > 0) st.sitCas -= h;

    // --- podlaha ---
    if (p.y - r <= 0) {
      p.y = r;
      emit('pp-podlaha', { pos: kopie(p) });
      return false;
    }
    return true;
  }

  /*
   * Kontrola kolize s pálkou v jednom substepu.
   * a = poza na začátku substepu, b = na konci ({pos, normala}); vPalky = rychlost pálky.
   * Vrací znaménko strany (±1), ze které míček narazil, nebo 0.
   */
  function kolizePalky(PP, K, p, a, b) {
    var R = PP.PALKA.polomer, pulT = PP.PALKA.tloustka / 2, r = K.r;
    var dA = dot(minus(p.pred, a.pos), a.normala);  // vzdálenost od plochy před substepem
    var dB = dot(minus(p.ted, b.pos), b.normala);   // po substepu
    var rel = minus(p.ted, b.pos);
    var radial = delka(minus(rel, krat(b.normala, dB)));
    if (radial > R * ZASAH_R + r) return 0;
    var dosah = r + pulT + ZASAH_HLOUBKA;
    if (Math.abs(dB) < dosah) return dA >= 0 ? 1 : -1;
    if (dA * dB < 0) return dA >= 0 ? 1 : -1;       // přeskočil plochu během substepu
    return 0;
  }

  /*
   * Odezva na úder (bez odpal()): odraz relativní rychlosti, spin z tečného pohybu pálky.
   * n = normála otočená na stranu, kam míček odlétá.
   */
  function odrazOdPalky(K, vel, spin, n, vPalky) {
    var vr = minus(vel, vPalky);
    var vn = dot(vr, n);
    if (vn < 0) vr = minus(vr, krat(n, (1 + ODRAZ_PALKA) * vn));
    var vnN = dot(vr, n);
    var vt = minus(vr, krat(n, vnN));
    var vtNew = krat(vt, TECNA_PALKA);
    var nova = plus(plus(krat(n, Math.max(vnN, 0.3)), vtNew), vPalky);
    // spin: tečný skluz pálky vůči míčku ( ω = (-n) × Δv_t / r, zmenšeno )
    var dvt = minus(vtNew, vt); // změna tečné rychlosti způsobená třením (míček vůči pálce)
    var dw = krat(cross(krat(n, -1), dvt), 0.5 / K.r);
    var w = plus(krat(spin, 0.3), dw);
    var wl = delka(w);
    if (wl > SPIN_MAX) w = krat(w, SPIN_MAX / wl);
    return { vel: nova, spin: w };
  }

  // Jednoduchá predikce (bez odporu): kde míček dopadne na úroveň desky a jestli přeletí síť.
  function predikce(PP, p, v) {
    var S = PP.STUL, g = PP.GRAVITACE, cil = S.stred.y + PP.MICEK.polomer;
    var dy = p.y - cil;
    var D = v.y * v.y + 2 * -g * dy;
    if (D < 0) return null;
    var t = (v.y + Math.sqrt(D)) / -g;
    var res = { x: p.x + v.x * t, z: p.z + v.z * t, presSit: true };
    if (v.z < 0 && p.z > S.stred.z) {
      var tn = (S.stred.z - p.z) / v.z;
      var yn = p.y + v.y * tn + 0.5 * g * tn * tn;
      res.presSit = yn > S.stred.y + S.sit + 0.03;
    }
    return res;
  }

  // Pomocné míření pro hráče: slabé nebo křivé údery jemně přitáhne k dopadu na soupeřovu půlku.
  function asistence(PP, p, v) {
    var S = PP.STUL, g = PP.GRAVITACE;
    var pr = predikce(PP, p, v);
    var zSouper0 = S.stred.z - S.delka / 2, zSouper1 = S.stred.z - 0.05;
    var dobre = pr && pr.presSit && v.z < -2 && pr.z > zSouper0 + 0.05 && pr.z < zSouper1 &&
      Math.abs(pr.x - S.stred.x) < S.sirka / 2 - 0.03;
    if (dobre) return v;
    // cíl: zhruba ve směru úderu, ale uvnitř soupeřovy půlky
    var cx = pr ? pr.x : p.x + v.x * 0.5;
    cx = Math.max(S.stred.x - S.sirka / 2 + 0.15, Math.min(S.stred.x + S.sirka / 2 - 0.15, cx));
    var cz = S.stred.z - S.delka * 0.3;
    var cy = S.stred.y + PP.MICEK.polomer;
    var dx = cx - p.x, dz = cz - p.z, dist = Math.sqrt(dx * dx + dz * dz);
    var hor = Math.max(Math.sqrt(v.x * v.x + v.z * v.z), 3.2);
    var T = Math.max(0.35, Math.min(0.95, dist / hor));
    var cil = v3(dx / T, (cy - p.y - 0.5 * g * T * T) / T, dz / T);
    // pojistka výšky nad sítí
    var tn = (S.stred.z - p.z) / cil.z;
    if (tn > 0 && tn < T) {
      var yn = p.y + cil.y * tn + 0.5 * g * tn * tn, min = S.stred.y + S.sit + 0.06;
      if (yn < min) cil.y += (min - yn) / tn;
    }
    cil = krat(cil, 1.04); // drobná kompenzace odporu vzduchu
    var s = Math.min(1, v.z > 0 ? ASISTENCE * 1.15 : ASISTENCE);
    // výšku (přelet sítě) dorovnáme silněji než směr – úder pořád působí fyzikálně
    var vys = lerp(v, cil, s);
    vys.y = v.y + (cil.y - v.y) * Math.min(1, s * 2);
    // pojistka: když letí k soupeři, zvedni ho aspoň tak, aby přeletěl síť
    if (vys.z < -0.5 && p.z > S.stred.z) {
      var t2 = (S.stred.z - p.z) / vys.z, minY = S.stred.y + S.sit + 0.09;
      var vyMin = ((minY - p.y - 0.5 * g * t2 * t2) / t2) * 1.12;
      if (vys.y < vyMin) vys.y = vyMin;
    }
    return vys;
  }

  var PPFyz = {
    KROK: KROK, MAX_DT: MAX_DT, COOLDOWN: COOLDOWN,
    v3: v3, kopie: kopie, nastav: nastav, plus: plus, minus: minus, krat: krat, dot: dot, cross: cross,
    delka: delka, norm: norm, lerp: lerp,
    konstanty: konstanty, krokLetu: krokLetu, kolizePalky: kolizePalky, odrazOdPalky: odrazOdPalky,
    predikce: predikce, asistence: asistence
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = PPFyz;
  if (typeof window !== 'undefined') window.PPFyz = PPFyz;

  if (typeof AFRAME === 'undefined') return;
  var THREE = AFRAME.THREE;

  // Měkký kruhový stín – radiální přechod na canvasu
  function texturaStinu() {
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    var t = new THREE.CanvasTexture(c);
    return t;
  }

  var POCET_STOPY = 7;

  AFRAME.registerComponent('pp-micek', {
    init: function () {
      var PP = window.PP;
      PP.micek = this;
      this.K = konstanty(PP);
      this.pos = this.el.object3D.position.clone();
      this.vel = new THREE.Vector3();
      this.spin = new THREE.Vector3();
      this.aktivni = false;
      this.sitCas = 0;
      this.akum = 0;
      this.cas = 0;
      this.predPozy = [];      // poslední pozy pálek (pro interpolaci)
      this.posledniUder = [];  // čas posledního úderu pro každou pálku

      var scena = this.el.sceneEl.object3D;
      // stín
      this.stin = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
        map: texturaStinu(), transparent: true, depthWrite: false, opacity: 0.6
      }));
      this.stin.rotation.x = -Math.PI / 2;
      this.stin.renderOrder = 2;
      scena.add(this.stin);
      // stopa: pár průhledných kuliček s klesající opacitou
      var geo = new THREE.SphereGeometry(PP.MICEK.polomer, 8, 6);
      this.stopa = [];
      this.historie = [];
      for (var i = 0; i < POCET_STOPY; i++) {
        var m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
          color: 0xffb060, transparent: true, depthWrite: false, opacity: 0
        }));
        m.visible = false;
        m.scale.setScalar(0.9 - i * 0.1);
        scena.add(m);
        this.stopa.push(m);
      }
    },

    remove: function () {
      var scena = this.el.sceneEl.object3D;
      scena.remove(this.stin);
      this.stopa.forEach(function (m) { scena.remove(m); });
      if (window.PP.micek === this) window.PP.micek = null;
    },

    // Nastaví pozici a rychlost a spustí simulaci
    podej: function (pos, vel) {
      this.pos.set(pos.x, pos.y, pos.z);
      this.vel.set(vel.x, vel.y, vel.z);
      this.spin.set(0, 0, 0);
      this.sitCas = 0;
      this.akum = 0;
      this.historie.length = 0;
      this.posledniUder.length = 0;
      this.aktivni = true;
      this.el.object3D.position.copy(this.pos);
    },

    zastav: function () {
      this.aktivni = false;
      this.vel.set(0, 0, 0);
      this.spin.set(0, 0, 0);
      this.historie.length = 0;
    },

    tick: function (t, dtMs) {
      var PP = window.PP;
      var dt = Math.min((dtMs || 0) / 1000, MAX_DT) * (window.PP.TEMPO || 1);
      this.cas = t / 1000;

      // pozy pálek: jednou za snímek, interpolace mezi minulým a tímto snímkem
      var palky = [];
      for (var i = 0; i < PP.palky.length; i++) {
        var pk = PP.palky[i], pz = pk.poza ? pk.poza() : null;
        if (!pz) { this.predPozy[i] = null; continue; }
        var ted = { pos: kopie(pz.pos), normala: norm(pz.normala) };
        var pred = this.predPozy[i] || ted;
        var rych = pz.rychlost ? kopie(pz.rychlost) : (dt > 0 ? krat(minus(ted.pos, pred.pos), 1 / dt) : v3(0, 0, 0));
        palky.push({ i: i, palka: pk, a: pred, b: ted, rychlost: rych });
        this.predPozy[i] = ted;
      }

      if (this.aktivni && dt > 0) {
        this.akum += dt;
        var n = Math.floor(this.akum / KROK);
        this.akum -= n * KROK;
        var st = { pos: this.pos, vel: this.vel, spin: this.spin, sitCas: this.sitCas };
        var sceneEl = this.el.sceneEl, self = this;
        var konec = false;
        var emit = function (jm, d) {
          if (jm === 'pp-podlaha') konec = true;
          sceneEl.emit(jm, d);
        };
        for (var k = 0; k < n && this.aktivni; k++) {
          var t0 = k / n, t1 = (k + 1) / n;
          var pred = kopie(this.pos);
          if (!krokLetu(PP, this.K, st, KROK, emit)) { konec = true; break; }
          // kolize s pálkami
          for (var j = 0; j < palky.length; j++) {
            var P = palky[j];
            if (this.cas - (this.posledniUder[P.i] || -10) < COOLDOWN) continue;
            var a = { pos: lerp(P.a.pos, P.b.pos, t0), normala: norm(lerp(P.a.normala, P.b.normala, t0)) };
            var b = { pos: lerp(P.a.pos, P.b.pos, t1), normala: norm(lerp(P.a.normala, P.b.normala, t1)) };
            var strana = kolizePalky(PP, this.K, { pred: pred, ted: this.pos }, a, b);
            if (!strana) continue;
            this.uder(P, b, strana);
            break;
          }
        }
        this.sitCas = st.sitCas;
        if (konec) this.zastav();
      }

      this.el.object3D.position.copy(this.pos);
      this.vizual(dt);
    },

    // Provede úder pálkou P (b = aktuální interpolovaná poza, strana = ±1 vůči normále)
    uder: function (P, b, strana) {
      var PP = window.PP;
      var n = krat(b.normala, strana);
      var nova;
      if (typeof P.palka.odpal === 'function') {
        var r = P.palka.odpal(this);
        nova = r ? kopie(r) : odrazOdPalky(this.K, this.vel, this.spin, n, P.rychlost).vel;
        this.spin.multiplyScalar(0.2);
      } else {
        var o = odrazOdPalky(this.K, this.vel, this.spin, n, P.rychlost);
        nova = o.vel;
        this.spin.set(o.spin.x, o.spin.y, o.spin.z);
        if (P.palka.kdo === 'hrac') nova = asistence(PP, this.pos, nova);
      }
      // míček musí skončit na straně normály, kam letí
      var d = dot(minus(this.pos, b.pos), n);
      var min = this.K.r + PP.PALKA.tloustka / 2 + 0.002;
      if (d < min) nastav(this.pos, plus(this.pos, krat(n, min - d)));
      this.vel.set(nova.x, nova.y, nova.z);
      this.posledniUder[P.i] = this.cas;
      this.el.sceneEl.emit('pp-uder', { kdo: P.palka.kdo });
    },

    // Stín a stopa
    vizual: function (dt) {
      var PP = window.PP, S = PP.STUL, p = this.pos;
      var naStole = Math.abs(p.x - S.stred.x) <= S.sirka / 2 && Math.abs(p.z - S.stred.z) <= S.delka / 2 && p.y >= S.stred.y;
      var zem = naStole ? S.stred.y + 0.002 : 0.003;
      var vyska = Math.max(0, p.y - zem);
      this.stin.position.set(p.x, zem, p.z);
      var sc = PP.MICEK.polomer * 2.6 * (1 + vyska * 1.2);
      this.stin.scale.set(sc, sc, sc);
      this.stin.material.opacity = Math.max(0.08, 0.65 / (1 + vyska * 3));
      this.stin.visible = this.el.object3D.visible;

      // historie pozic jen při rychlém letu
      var rychly = this.aktivni && this.vel.length() > 3;
      if (rychly) {
        this.historie.unshift(kopie(p));
        if (this.historie.length > POCET_STOPY + 1) this.historie.length = POCET_STOPY + 1;
      } else if (this.historie.length) {
        this.historie.pop();
      }
      for (var i = 0; i < POCET_STOPY; i++) {
        var m = this.stopa[i], h = this.historie[i + 1];
        if (!h || !this.el.object3D.visible) { m.visible = false; continue; }
        m.visible = true;
        m.position.set(h.x, h.y, h.z);
        m.material.opacity = 0.35 * (1 - i / POCET_STOPY);
      }
    }
  });
})();
