/*
 * Pravidla, průběh hry, tabule skóre, zprávy, zvuky a menu (komponenta pp-hra na <a-scene>).
 * Bod se vyhodnocuje z událostí míčku: pp-uder {kdo}, pp-stul {strana}, pp-sit, pp-podlaha.
 * Texty se kreslí do canvasu (A-Frame font neumí česká písmena jako ř, ě, ť).
 */
(function () {
  var THREE = AFRAME.THREE;

  // ---------- pomocné ----------
  function druhy(kdo) { return kdo === 'hrac' ? 'souper' : 'hrac'; }
  function deg(r) { return r * 180 / Math.PI; }

  // Plocha s canvas texturou – vrací { mesh, canvas, ctx, tex }
  function canvasPlocha(sirka, vyska, px, py, pruhledna) {
    var canvas = document.createElement('canvas');
    canvas.width = px; canvas.height = py;
    var tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    var mat = new THREE.MeshBasicMaterial({ map: tex, transparent: !!pruhledna, depthWrite: !pruhledna });
    var mesh = new THREE.Mesh(new THREE.PlaneGeometry(sirka, vyska), mat);
    return { mesh: mesh, canvas: canvas, ctx: canvas.getContext('2d'), tex: tex };
  }

  // Popisek (průhledná plocha s textem) jako A-Frame entita
  function popisek(text, sirka, vyska, barva, velikost) {
    var el = document.createElement('a-entity');
    var p = canvasPlocha(sirka, vyska, 512, Math.round(512 * vyska / sirka), true);
    var c = p.ctx;
    c.clearRect(0, 0, p.canvas.width, p.canvas.height);
    c.fillStyle = barva || '#ffffff';
    c.font = 'bold ' + (velikost || Math.round(p.canvas.height * 0.6)) + 'px sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, p.canvas.width / 2, p.canvas.height / 2 + 2);
    p.tex.needsUpdate = true;
    el.setObject3D('mesh', p.mesh);
    el.popisek = p;
    return el;
  }

  // ---------- zvuky (WebAudio, syntetizované) ----------
  var ac = null;
  function audio() {
    if (!ac) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { return null; }
      ac = new AC();
    }
    if (ac.state === 'suspended') { ac.resume(); }
    return ac;
  }

  // Krátký tón s rychlým útlumem
  function ton(frekv, frekvKonec, delka, hlasitost, typ, zacatek) {
    var a = audio(); if (!a) { return; }
    var t = a.currentTime + (zacatek || 0);
    var o = a.createOscillator();
    var g = a.createGain();
    o.type = typ || 'sine';
    o.frequency.setValueAtTime(frekv, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, frekvKonec), t + delka);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(hlasitost, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + delka);
    o.connect(g); g.connect(a.destination);
    o.start(t); o.stop(t + delka + 0.02);
  }

  // Šum přes filtr (klepnutí, tupý náraz)
  function sum(filtr, frekv, q, delka, hlasitost) {
    var a = audio(); if (!a) { return; }
    var t = a.currentTime;
    var n = Math.floor(a.sampleRate * delka);
    var buf = a.createBuffer(1, n, a.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) { d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 4); }
    var src = a.createBufferSource();
    src.buffer = buf;
    var f = a.createBiquadFilter();
    f.type = filtr; f.frequency.value = frekv; f.Q.value = q;
    var g = a.createGain();
    g.gain.value = hlasitost;
    src.connect(f); f.connect(g); g.connect(a.destination);
    src.start(t);
  }

  var ZVUK = {
    uder: function (sila) {
      var h = Math.min(1, 0.35 + sila * 0.08);
      sum('bandpass', 3200, 1.2, 0.04, 0.9 * h);
      ton(1400, 500, 0.05, 0.35 * h, 'triangle');
    },
    stul: function () {
      ton(2100, 1500, 0.06, 0.3, 'triangle');
      sum('highpass', 4000, 0.7, 0.02, 0.25);
    },
    sit: function () {
      sum('lowpass', 350, 0.8, 0.15, 0.9);
      ton(160, 90, 0.12, 0.25, 'sine');
    },
    bodVyhran: function () {
      ton(660, 660, 0.12, 0.2, 'sine', 0);
      ton(880, 880, 0.12, 0.2, 'sine', 0.1);
      ton(1320, 1320, 0.25, 0.2, 'sine', 0.2);
    },
    bodProhran: function () {
      ton(520, 500, 0.15, 0.2, 'triangle', 0);
      ton(390, 370, 0.3, 0.2, 'triangle', 0.14);
    },
    vyhra: function () {
      var noty = [523, 659, 784, 1047, 784, 1047];
      for (var i = 0; i < noty.length; i++) { ton(noty[i], noty[i], 0.22, 0.2, 'square', i * 0.13); }
    },
    prohra: function () {
      var noty = [392, 349, 311, 262];
      for (var i = 0; i < noty.length; i++) { ton(noty[i], noty[i] * 0.97, 0.3, 0.18, 'triangle', i * 0.2); }
    },
    klik: function () { ton(900, 700, 0.04, 0.15, 'square'); }
  };

  AFRAME.registerComponent('pp-hra', {
    init: function () {
      var self = this;
      var S = PP.STUL;
      this.skore = { hrac: 0, souper: 0 };
      this.sety = { hrac: 0, souper: 0 };
      this.prvniPodava = 'hrac';     // kdo podával první v aktuální hře
      this.stav = 'start';           // start | podani-hrac | podani-souper | hra | pauza | konec
      this.pozastaveno = false;
      this.casStavu = 0;             // ms ve stavu
      this.casUdalosti = 0;          // ms od poslední události míčku v rozehře
      this.posledni = null;          // kdo naposledy udeřil
      this.odrazy = { hrac: 0, souper: 0 }; // dopady od posledního úderu na každé straně
      this.podaniFaze = false;       // právě letí podání
      this.sitFlag = false;          // míček se po posledním úderu dotkl sítě
      this.cekej = 0;                // odpočet pauzy po bodu (ms)
      this.dalsi = null;             // co spustit po pauze
      this.ulozeny = null;           // míček při pauze
      this.tmpV = new THREE.Vector3();
      this.tmpP = new THREE.Vector3();

      // Místo podání hráče: kousek za koncovou čárou, na straně pálkující ruky
      var palkaEl = document.querySelector('[pp-palka-hrac]');
      var ruka = palkaEl && palkaEl.getAttribute('pp-palka-hrac');
      var leva = ruka && ruka.ruka === 'left';
      this.mistoPodani = new THREE.Vector3(leva ? -0.2 : 0.2, S.stred.y + 0.3, S.stred.z + S.delka / 2 + 0.05);

      this.postavTabuli();
      this.postavZpravu();
      this.postavMenu();

      // Zvuk se smí spustit až po interakci uživatele
      var odemkni = function () { audio(); };
      ['pointerdown', 'keydown', 'touchstart'].forEach(function (e) { window.addEventListener(e, odemkni); });
      this.el.addEventListener('enter-vr', odemkni);
      this.el.addEventListener('dotyk', odemkni);

      // Události míčku
      this.el.addEventListener('pp-uder', function (e) { self.naUder(e.detail || {}); });
      this.el.addEventListener('pp-stul', function (e) { self.naStul(e.detail || {}); });
      this.el.addEventListener('pp-sit', function () { self.naSit(); });
      this.el.addEventListener('pp-podlaha', function () { self.naPodlahu(); });

      var start = function () {
        // Na PC skloň výchozí pohled trochu dolů, ať je vidět i míček při podání (v brýlích se neuplatní)
        var kam = document.querySelector('[look-controls]');
        var lc = kam && kam.components['look-controls'];
        if (lc && lc.pitchObject && !self.el.is('vr-mode')) { lc.pitchObject.rotation.x = -0.22; }
        setTimeout(function () { self.novaHra(); }, 800);
      };
      if (this.el.hasLoaded) { start(); } else { this.el.addEventListener('loaded', start); }
    },

    // ---------- průběh ----------
    novaHra: function () {
      this.skore.hrac = 0; this.skore.souper = 0;
      this.pozastaveno = false;
      this.popisekPauzy('Pauza');
      this.prekresliTabuli();
      this.zprava('Nová hra', '#ffffff');
      this.naplanuj(1200);
    },

    // Kdo podává při daném skóre (po 2 bodech, od 10:10 po každém)
    podavajici: function () {
      var celkem = this.skore.hrac + this.skore.souper;
      var p = this.prvniPodava;
      if (this.skore.hrac >= 10 && this.skore.souper >= 10) { return celkem % 2 === 0 ? p : druhy(p); }
      return Math.floor(celkem / 2) % 2 === 0 ? p : druhy(p);
    },

    naplanuj: function (ms) {
      this.stav = 'pauza';
      this.cekej = ms;
      if (PP.micek) { PP.micek.zastav(); }
    },

    dalsiPodani: function () {
      this.posledni = null;
      this.odrazy.hrac = 0; this.odrazy.souper = 0;
      this.podaniFaze = false;
      this.sitFlag = false;
      this.casStavu = 0;
      this.casUdalosti = 0;
      this.prekresliTabuli();
      if (this.podavajici() === 'hrac') {
        this.stav = 'podani-hrac'; // míček visí ve vzduchu, dokud ho hráč neodpálí (viz tick)
      } else {
        this.stav = 'podani-souper';
        this.podaniSoupere();
      }
    },

    podaniSoupere: function () {
      var s = document.querySelector('[pp-souper]');
      var k = s && s.components['pp-souper'];
      if (k && k.podani) { k.podani(); return; }
      // Záloha, kdyby soupeř neexistoval: jednoduché podání z jeho strany
      if (PP.micek) {
        var S = PP.STUL;
        PP.micek.podej(new THREE.Vector3(0, S.stred.y + 0.25, S.stred.z - S.delka / 2 + 0.1), new THREE.Vector3(0, 1.2, 3.6));
        this.el.emit('pp-uder', { kdo: 'souper' });
      }
    },

    zacniRozehru: function (kdo) {
      this.stav = 'hra';
      this.posledni = kdo;
      this.odrazy.hrac = 0; this.odrazy.souper = 0;
      this.podaniFaze = true;
      this.sitFlag = false;
      this.casUdalosti = 0;
    },

    bod: function (vitez, duvod) {
      if (this.stav !== 'hra' && this.stav.indexOf('podani') !== 0) { return; }
      this.skore[vitez]++;
      this.prekresliTabuli();
      var h = this.skore.hrac, s = this.skore.souper;
      if ((h >= 11 || s >= 11) && Math.abs(h - s) >= 2) {
        var hracVyhral = h > s;
        this.sety[hracVyhral ? 'hrac' : 'souper']++;
        this.prekresliTabuli();
        this.zprava(hracVyhral ? 'Vyhrál jsi!' : 'Prohrál jsi', hracVyhral ? '#7dff8a' : '#ff7b6b', 3.5);
        if (hracVyhral) { ZVUK.vyhra(); } else { ZVUK.prohra(); }
        this.stav = 'konec';
        this.cekej = 6000;
        if (PP.micek) { PP.micek.zastav(); }
        return;
      }
      if (vitez === 'hrac') {
        this.zprava(duvod ? 'Bod! ' + duvod : 'Bod!', '#7dff8a');
        ZVUK.bodVyhran();
      } else {
        this.zprava(duvod || 'Bod soupeře', '#ff7b6b');
        ZVUK.bodProhran();
      }
      this.naplanuj(1200);
    },

    // ---------- události míčku ----------
    naUder: function (d) {
      var kdo = d.kdo;
      var sila = PP.micek && PP.micek.vel ? PP.micek.vel.length() : 5;
      ZVUK.uder(sila);
      if (this.pozastaveno) { return; }
      if (this.stav === 'podani-hrac' && kdo === 'hrac') { this.zacniRozehru('hrac'); return; }
      if (this.stav === 'podani-souper' && kdo === 'souper') { this.zacniRozehru('souper'); return; }
      if (this.stav !== 'hra') { return; }
      if (kdo === this.posledni) { return; } // opakovaný dotek téže pálky ignorujeme (chvění ruky)
      this.casUdalosti = 0;
      // Příjemce odpálil míček, který ještě nedopadl na jeho stranu
      if (this.odrazy[kdo] === 0) {
        var m = PP.micek, S = PP.STUL;
        var nadStolem = m && Math.abs(m.pos.x - S.stred.x) < S.sirka / 2 && Math.abs(m.pos.z - S.stred.z) < S.delka / 2;
        if (nadStolem) { this.bod(this.posledni, 'Bez dopadu'); } else { this.bod(kdo, 'Aut'); }
        return;
      }
      this.posledni = kdo;
      this.odrazy.hrac = 0; this.odrazy.souper = 0;
      this.podaniFaze = false;
      this.sitFlag = false;
    },

    naStul: function (d) {
      ZVUK.stul();
      if (this.pozastaveno) { return; }
      var strana = d.strana || (PP.micek ? PP.strana(PP.micek.pos.z) : 'hrac');
      // Soupeř podal, ale událost úderu nepřišla – podání začíná dopadem
      if (this.stav === 'podani-souper') { this.zacniRozehru('souper'); }
      if (this.stav !== 'hra') { return; }
      this.casUdalosti = 0;
      this.odrazy[strana]++;
      var hitter = this.posledni;
      if (strana === hitter) {
        // Dopad na vlastní stranu: povolený jen jako první dopad podání
        if (this.podaniFaze && this.odrazy[hitter] === 1 && this.odrazy[druhy(hitter)] === 0) { return; }
        this.bod(druhy(hitter), this.sitFlag ? 'Síť' : 'Chyba');
        return;
      }
      // Dopad na stranu příjemce
      this.podaniFaze = false;
      if (this.odrazy[strana] >= 2) { this.bod(hitter, 'Dvojí dopad'); }
    },

    naSit: function () {
      ZVUK.sit();
      if (this.stav === 'hra') { this.sitFlag = true; this.casUdalosti = 0; }
    },

    naPodlahu: function () {
      if (this.pozastaveno || this.stav !== 'hra') { return; }
      var prijemce = druhy(this.posledni);
      if (this.odrazy[prijemce] >= 1) { this.bod(this.posledni, prijemce === 'hrac' ? 'Nevrátil jsi' : ''); }
      else { this.bod(prijemce, this.sitFlag ? 'Síť' : 'Aut'); }
    },

    // ---------- tick ----------
    tick: function (t, dt) {
      if (!dt) { return; }
      dt = Math.min(dt, 100);
      this.animujZpravu(dt);
      if (this.pozastaveno) { return; }
      this.casStavu += dt;

      if (this.stav === 'pauza' || this.stav === 'konec') {
        this.cekej -= dt;
        if (this.cekej <= 0) {
          if (this.stav === 'konec') { this.prvniPodava = druhy(this.prvniPodava); this.skore.hrac = 0; this.skore.souper = 0; }
          this.dalsiPodani();
        }
        return;
      }

      var m = PP.micek;
      if (!m) { return; }

      if (this.stav === 'podani-hrac') {
        // Míček visí ve vzduchu a jemně se pohupuje, dokud ho hráč neodpálí
        var f = this.casStavu / 1000 * 2.4;
        this.tmpP.copy(this.mistoPodani);
        this.tmpP.y += Math.sin(f) * 0.025;
        this.tmpV.set(0, Math.cos(f) * 0.025 * 2.4, 0);
        m.podej(this.tmpP, this.tmpV);
        return;
      }

      if (this.stav === 'podani-souper') {
        // Soupeř nepodal (nebo míček zmizel) – zkusit znovu
        if (this.casStavu > 4000) { this.casStavu = 0; this.podaniSoupere(); }
        return;
      }

      if (this.stav === 'hra') {
        this.casUdalosti += dt;
        // Míček se zasekl, zastavil nebo odletěl pryč – rozhodnout podle stavu
        var pryc = Math.abs(m.pos.x) > 8 || Math.abs(m.pos.z - PP.STUL.stred.z) > 10;
        if (this.casUdalosti > 5000 || !m.aktivni || pryc) {
          var prijemce = druhy(this.posledni);
          if (this.odrazy[prijemce] >= 1) { this.bod(this.posledni, ''); } else { this.bod(prijemce, 'Aut'); }
        }
      }
    },

    // ---------- tabule skóre ----------
    postavTabuli: function () {
      var S = PP.STUL;
      // Vpravo za sítí, mimo dráhu míčku a mimo pohled na soupeře
      var x = S.stred.x + S.sirka / 2 + 1.45, z = S.stred.z - 1.6;
      var stojan = document.createElement('a-entity');
      stojan.setAttribute('position', x + ' 0 ' + z);
      stojan.setAttribute('rotation', '0 ' + deg(Math.atan2(-x, -z)).toFixed(1) + ' 0');
      stojan.setAttribute('scale', '1.2 1.2 1.2');
      // Noha a podstavec
      var noha = document.createElement('a-cylinder');
      noha.setAttribute('radius', 0.035); noha.setAttribute('height', 1.1);
      noha.setAttribute('position', '0 0.55 -0.02'); noha.setAttribute('color', '#30343a');
      noha.setAttribute('material', 'metalness: 0.6; roughness: 0.4');
      var podstavec = document.createElement('a-cylinder');
      podstavec.setAttribute('radius', 0.25); podstavec.setAttribute('height', 0.04);
      podstavec.setAttribute('position', '0 0.02 -0.02'); podstavec.setAttribute('color', '#30343a');
      var ram = document.createElement('a-box');
      ram.setAttribute('width', 1.38); ram.setAttribute('height', 0.8); ram.setAttribute('depth', 0.05);
      ram.setAttribute('position', '0 1.45 -0.03'); ram.setAttribute('color', '#15181d');
      stojan.appendChild(noha); stojan.appendChild(podstavec); stojan.appendChild(ram);
      // Displej (canvas)
      var displej = document.createElement('a-entity');
      this.tabule = canvasPlocha(1.3, 0.72, 1024, 568, false);
      displej.setObject3D('mesh', this.tabule.mesh);
      displej.setAttribute('position', '0 1.45 0.0');
      stojan.appendChild(displej);
      this.el.appendChild(stojan);
      this.prekresliTabuli();
    },

    prekresliTabuli: function () {
      if (!this.tabule) { return; }
      var c = this.tabule.ctx, w = this.tabule.canvas.width, h = this.tabule.canvas.height;
      var g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#1d2633'); g.addColorStop(1, '#0b0f15');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
      c.strokeStyle = '#3d8bff'; c.lineWidth = 8; c.strokeRect(8, 8, w - 16, h - 16);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      var pod = (this.stav === 'start') ? 'hrac' : this.podavajici();
      // Jména
      c.font = 'bold 64px sans-serif';
      c.fillStyle = '#9fd0ff'; c.fillText('TY', w * 0.25, 80);
      c.fillStyle = '#ffb59f'; c.fillText('SOUPEŘ', w * 0.75, 80);
      // Body
      c.font = 'bold 250px sans-serif';
      c.fillStyle = '#ffffff';
      c.fillText(String(this.skore.hrac), w * 0.25, 280);
      c.fillText(String(this.skore.souper), w * 0.75, 280);
      c.font = 'bold 160px sans-serif'; c.fillStyle = '#5c6b80';
      c.fillText(':', w * 0.5, 270);
      // Indikátor podání (míček)
      c.fillStyle = '#ff8c1a';
      c.beginPath(); c.arc(pod === 'hrac' ? w * 0.25 - 150 : w * 0.75 - 200, 80, 18, 0, Math.PI * 2); c.fill();
      // Spodní řádek: sety a podání
      c.font = '44px sans-serif'; c.fillStyle = '#c8d2e0';
      c.fillText('Sety ' + this.sety.hrac + ' : ' + this.sety.souper + '   ·   Podává: ' + (pod === 'hrac' ? 'ty' : 'soupeř'), w / 2, h - 70);
      this.tabule.tex.needsUpdate = true;
    },

    // ---------- plovoucí zprávy ----------
    postavZpravu: function () {
      var S = PP.STUL;
      this.zpravaEl = document.createElement('a-entity');
      this.zpr = canvasPlocha(1.6, 0.4, 1024, 256, true);
      this.zpr.mesh.material.opacity = 0;
      this.zpr.mesh.renderOrder = 10;
      this.zpravaEl.setObject3D('mesh', this.zpr.mesh);
      this.zpravaEl.setAttribute('position', S.stred.x + ' ' + (S.stred.y + 0.75) + ' ' + (S.stred.z - 0.4));
      this.el.appendChild(this.zpravaEl);
      this.zprCas = -1;
      this.zprDelka = 1.4;
    },

    zprava: function (text, barva, delka) {
      var c = this.zpr.ctx, w = this.zpr.canvas.width, h = this.zpr.canvas.height;
      c.clearRect(0, 0, w, h);
      c.font = 'bold 150px sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 14; c.strokeStyle = 'rgba(0,0,0,0.75)';
      c.strokeText(text, w / 2, h / 2 + 6);
      c.fillStyle = barva || '#ffffff';
      c.fillText(text, w / 2, h / 2 + 6);
      this.zpr.tex.needsUpdate = true;
      this.zprCas = 0;
      this.zprDelka = delka || 1.4;
    },

    animujZpravu: function (dt) {
      if (this.zprCas < 0) { return; }
      this.zprCas += dt / 1000;
      var t = this.zprCas, D = this.zprDelka;
      var o3 = this.zpravaEl.object3D;
      var mat = this.zpr.mesh.material;
      if (t >= D) { mat.opacity = 0; this.zprCas = -1; return; }
      // Nástup: přeskočí z 0.4 na 1 (ease-out s malým překmitem), konec: vyblednutí a stoupání
      var nastup = Math.min(1, t / 0.28);
      var e = 1 + 2.2 * Math.pow(nastup - 1, 3) + 1.2 * Math.pow(nastup - 1, 2);
      var sc = 0.4 + 0.6 * e;
      var konec = Math.max(0, (t - (D - 0.45)) / 0.45);
      o3.scale.set(sc, sc, sc);
      o3.position.y = PP.STUL.stred.y + 0.75 + konec * 0.15;
      mat.opacity = Math.min(1, nastup * 1.5) * (1 - konec);
    },

    // ---------- menu (tlačítka po levé ruce v pase) ----------
    postavMenu: function () {
      var self = this;
      var menu = document.createElement('a-entity');
      menu.setAttribute('position', '-0.5 0.95 -0.25');
      menu.setAttribute('rotation', '25 25 0');
      var deska = document.createElement('a-box');
      deska.setAttribute('width', 0.42); deska.setAttribute('height', 0.02); deska.setAttribute('depth', 0.24);
      deska.setAttribute('color', '#1d2633'); deska.setAttribute('material', 'roughness: 0.6');
      menu.appendChild(deska);
      var nadpis = popisek('Obtížnost', 0.2, 0.04, '#9fd0ff');
      nadpis.setAttribute('position', '0.08 0.012 0.005');
      nadpis.setAttribute('rotation', '-90 0 0');
      menu.appendChild(nadpis);

      function tlacitko(text, x, z, sirka, barva, akce) {
        var b = document.createElement('a-box');
        b.setAttribute('width', sirka); b.setAttribute('height', 0.025); b.setAttribute('depth', 0.06);
        b.setAttribute('position', x + ' 0.022 ' + z);
        b.setAttribute('color', barva);
        b.setAttribute('tlacitko', '');
        var p = popisek(text, sirka * 0.95, 0.05, '#ffffff');
        p.setAttribute('position', '0 0.0135 0');
        p.setAttribute('rotation', '-90 0 0');
        b.appendChild(p);
        b.addEventListener('dotyk', function () { audio(); ZVUK.klik(); akce(b); });
        menu.appendChild(b);
        return b;
      }

      tlacitko('Nová hra', -0.1, -0.065, 0.18, '#2e8b57', function () {
        if (PP.micek) { PP.micek.zastav(); }
        self.novaHra();
      });
      this.tlPauza = tlacitko('Pauza', -0.1, 0.05, 0.18, '#b8860b', function () { self.prepniPauzu(); });
      this.tlObt = [];
      var aktualni = 2;
      var s = document.querySelector('[pp-souper]');
      if (s) { aktualni = parseInt((s.getAttribute('pp-souper') || {}).obtiznost, 10) || 2; }
      [1, 2, 3].forEach(function (n, i) {
        var b = tlacitko(String(n), 0.025 + i * 0.06, 0.05, 0.05, n === aktualni ? '#3d8bff' : '#4a5363', function () {
          var sEl = document.querySelector('[pp-souper]');
          if (sEl) { sEl.setAttribute('pp-souper', 'obtiznost', n); }
          self.tlObt.forEach(function (o, j) { o.setAttribute('color', j === i ? '#3d8bff' : '#4a5363'); });
          self.zprava('Obtížnost ' + n, '#9fd0ff');
        });
        self.tlObt.push(b);
      });
      this.el.appendChild(menu);
    },

    popisekPauzy: function (text) {
      if (!this.tlPauza) { return; }
      var p = this.tlPauza.firstChild && this.tlPauza.firstChild.popisek;
      if (!p) { return; }
      var c = p.ctx, w = p.canvas.width, h = p.canvas.height;
      c.clearRect(0, 0, w, h);
      c.fillStyle = '#ffffff';
      c.font = 'bold ' + Math.round(h * 0.6) + 'px sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(text, w / 2, h / 2 + 2);
      p.tex.needsUpdate = true;
    },

    prepniPauzu: function () {
      var m = PP.micek;
      if (!this.pozastaveno) {
        this.pozastaveno = true;
        if (m) {
          this.ulozeny = m.aktivni ? { pos: m.pos.clone(), vel: m.vel.clone() } : null;
          m.zastav();
        }
        this.popisekPauzy('Pokračuj');
        this.zprava('Pauza', '#ffd27a', 1.2);
      } else {
        this.pozastaveno = false;
        if (m && this.ulozeny && this.stav === 'hra') { m.podej(this.ulozeny.pos, this.ulozeny.vel); }
        this.ulozeny = null;
        this.popisekPauzy('Pauza');
      }
    }
  });
})();
