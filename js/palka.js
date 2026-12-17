/*
 * Pálka hráče – komponenta pp-palka-hrac (schéma ruka: right|left).
 * V brýlích: pálka „drží“ v ruce podle kloubů ruky z WebXR (hand tracking, bez ovladačů).
 * Na PC: pálka sleduje myš ve svislé rovině těsně za koncem stolu hráče, klik = švih dopředu.
 * Registruje se do PP.palky; poza() vrací { pos, normala, rychlost } ve světových souřadnicích nebo null.
 */
(function () {
  var THREE = AFRAME.THREE;

  // Vzdálenosti v ruce (metry)
  var DOSAH_CEPELE = 0.14;   // od středu dlaně ke středu plochy pálky (dopředu podél prstů)
  var ODSAZENI_DLAN = 0.025; // plocha pálky kousek před dlaní, aby neprotínala prsty
  var HISTORIE = 4;          // počet snímků pro průměr rychlosti

  // Model pálky: počátek = střed plochy, osa +Y = od rukojeti k čepeli, osa +Z = normála (červená strana).
  function postavModel() {
    var g = new THREE.Group();
    var R = PP.PALKA.polomer;
    var drevo = new THREE.MeshStandardMaterial({ color: 0xc8955a, roughness: 0.7 });
    var drevoTmave = new THREE.MeshStandardMaterial({ color: 0x8a5a2e, roughness: 0.6 });
    var cervena = new THREE.MeshStandardMaterial({ color: 0xc8161d, roughness: 0.55 });
    var cerna = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.6 });

    // Disk s osou Z (CylinderGeometry má osu Y -> otočit)
    function disk(polomer, tloustka, mat, z) {
      var m = new THREE.Mesh(new THREE.CylinderGeometry(polomer, polomer, tloustka, 48), mat);
      m.rotation.x = Math.PI / 2;
      m.position.z = z;
      m.scale.set(0.97, 1, 1.03); // lehce oválná čepel (po rotaci je Z modelu = výška)
      return m;
    }
    g.add(disk(R, 0.006, drevo, 0));                 // dřevěné jádro, viditelný okraj
    g.add(disk(R - 0.002, 0.003, cervena, 0.0045));  // červený potah
    g.add(disk(R - 0.002, 0.003, cerna, -0.0045));   // černý potah

    // Krček mezi čepelí a rukojetí
    var krcek = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.02, 0.012), drevo);
    krcek.position.y = -R - 0.002;
    g.add(krcek);

    // Rukojeť: světlé dřevo s tmavšími lištami, mírně rozšířená na konci
    var delkaR = 0.1;
    var rukojet = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.016, delkaR, 4), drevo);
    rukojet.rotation.y = Math.PI / 4;
    rukojet.scale.set(1.25, 1, 0.85);
    rukojet.position.y = -R - 0.01 - delkaR / 2;
    g.add(rukojet);
    var lista = new THREE.Mesh(new THREE.BoxGeometry(0.006, delkaR * 0.9, 0.026), drevoTmave);
    lista.position.y = rukojet.position.y;
    g.add(lista);
    var konec = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.006, 0.028), drevoTmave);
    konec.position.y = -R - 0.01 - delkaR;
    g.add(konec);

    g.traverse(function (o) { if (o.isMesh) { o.castShadow = true; } });
    return g;
  }

  AFRAME.registerComponent('pp-palka-hrac', {
    schema: {
      ruka: { default: 'right', oneOf: ['left', 'right'] }
    },

    init: function () {
      var self = this;
      this.model = postavModel();
      this.el.object3D.add(this.model);

      // Vyhlazená póza (světové souřadnice) a stav
      this.pos = new THREE.Vector3(0, 1.0, -0.4);
      this.quat = new THREE.Quaternion();
      this.normala = new THREE.Vector3(0, 0, -1);
      this.rychlost = new THREE.Vector3();
      this.rychlostZaklad = new THREE.Vector3(); // změřená rychlost (bez bonusu myši)
      this.bonusVpred = 0;
      this.viditelna = false;
      this.maPozu = false;
      this.historie = []; // [{p: Vector3, t: ms}]

      // Pomocné objekty (bez alokací v ticku)
      this.tmp = {
        w: new THREE.Vector3(), m: new THREE.Vector3(), i: new THREE.Vector3(), p: new THREE.Vector3(),
        f: new THREE.Vector3(), s: new THREE.Vector3(), n: new THREE.Vector3(), x: new THREE.Vector3(),
        cil: new THREE.Vector3(), mat: new THREE.Matrix4(), q: new THREE.Quaternion(),
        ray: new THREE.Raycaster(), ndc: new THREE.Vector2()
      };

      // Myš (PC záloha)
      // Výchozí poloha vpravo dole, ať pálka nezakrývá soupeře, dokud se myš nepohne
      this.mys = { x: 0.6, y: -0.95, ma: false };
      this.svih = 0; // čas začátku švihu (ms), 0 = žádný
      this.onMove = function (e) {
        var c = self.el.sceneEl.canvas;
        if (!c) { return; }
        var r = c.getBoundingClientRect();
        self.mys.x = ((e.clientX - r.left) / r.width) * 2 - 1;
        self.mys.y = -((e.clientY - r.top) / r.height) * 2 + 1;
        self.mys.ma = true;
      };
      this.onDown = function (e) { if (e.button === 0) { self.svih = performance.now(); } };
      window.addEventListener('mousemove', this.onMove);
      window.addEventListener('mousedown', this.onDown);

      this.zaznam = { el: this.el, kdo: 'hrac', poza: function () { return self.poza(); } };
      PP.palky.push(this.zaznam);
      this.el.object3D.visible = false;
    },

    remove: function () {
      window.removeEventListener('mousemove', this.onMove);
      window.removeEventListener('mousedown', this.onDown);
      var i = PP.palky.indexOf(this.zaznam);
      if (i >= 0) { PP.palky.splice(i, 1); }
    },

    poza: function () {
      if (!this.viditelna) { return null; }
      return { pos: this.pos.clone(), normala: this.normala.clone(), rychlost: this.rychlost.clone() };
    },

    tick: function (time) {
      var scena = this.el.sceneEl;
      var xr = scena.renderer && scena.renderer.xr;
      var ok;
      if (xr && xr.isPresenting && scena.xrSession) {
        ok = this.pozaZRuky(xr);
      } else {
        ok = this.pozaZMysi();
      }
      this.viditelna = ok;
      this.el.object3D.visible = ok;
      if (!ok) { this.historie.length = 0; this.rychlost.set(0, 0, 0); this.rychlostZaklad.set(0, 0, 0); this.maPozu = false; return; }

      // Zápis do scény (entita je přímo ve scéně -> světové = lokální)
      this.el.object3D.position.copy(this.pos);
      this.el.object3D.quaternion.copy(this.quat);
      this.normala.set(0, 0, 1).applyQuaternion(this.quat);

      // Rychlost: průměr přes posledních několik snímků se skutečným dt
      var h = this.historie;
      var t = performance.now();
      var zaz = h.length >= HISTORIE ? h.shift() : { p: new THREE.Vector3(), t: 0 };
      zaz.p.copy(this.pos); zaz.t = t;
      h.push(zaz);
      if (h.length >= 2) {
        var dt = (h[h.length - 1].t - h[0].t) / 1000;
        if (dt > 0.001 && dt < 0.25) {
          this.rychlostZaklad.subVectors(h[h.length - 1].p, h[0].p).divideScalar(dt);
        }
      }
      this.rychlost.copy(this.rychlostZaklad);
      if (this.bonusVpred) { this.rychlost.addScaledVector(this.normala, this.bonusVpred); }
    },

    // ---------- Hand tracking ----------
    pozaZRuky: function (xr) {
      var frame = xr.getFrame && xr.getFrame();
      var ref = xr.getReferenceSpace && xr.getReferenceSpace();
      var session = this.el.sceneEl.xrSession;
      if (!frame || !ref || !session) { return false; }
      var hand = null;
      for (var k = 0; k < session.inputSources.length; k++) {
        var src = session.inputSources[k];
        if (src.hand && src.handedness === this.data.ruka) { hand = src.hand; break; }
      }
      if (!hand) { return false; }
      var T = this.tmp;
      var jw = frame.getJointPose(hand.get('wrist'), ref);
      var jm = frame.getJointPose(hand.get('middle-finger-phalanx-proximal'), ref);
      var ji = frame.getJointPose(hand.get('index-finger-phalanx-proximal'), ref);
      var jp = frame.getJointPose(hand.get('pinky-finger-phalanx-proximal'), ref);
      if (!jw || !jm || !ji || !jp) { return false; }

      // Převod z referenčního prostoru do světa přes matici rigu #hrac
      var rig = document.getElementById('hrac');
      var mw = rig ? rig.object3D.matrixWorld : null;
      function bod(pose, v) {
        var p = pose.transform.position;
        v.set(p.x, p.y, p.z);
        if (mw) { v.applyMatrix4(mw); }
        return v;
      }
      bod(jw, T.w); bod(jm, T.m); bod(ji, T.i); bod(jp, T.p);

      // Rám ruky: f = dopředu (zápěstí -> kloub prostředníčku), s = napříč dlaní (malíček -> ukazováček)
      T.f.subVectors(T.m, T.w).normalize();
      T.s.subVectors(T.i, T.p);
      // Normála dlaně (ven z dlaně): pravá = s × f, levá = f × s
      if (this.data.ruka === 'right') { T.n.crossVectors(T.s, T.f); } else { T.n.crossVectors(T.f, T.s); }
      // Ortonormalizace: n kolmo na f
      T.n.addScaledVector(T.f, -T.n.dot(T.f)).normalize();
      if (T.n.lengthSq() < 0.5) { return false; }
      T.x.crossVectors(T.f, T.n); // X = Y × Z
      T.mat.makeBasis(T.x, T.f, T.n);
      T.q.setFromRotationMatrix(T.mat);

      // Střed dlaně -> střed čepele (dopředu za prsty, kousek před dlaní)
      T.cil.lerpVectors(T.w, T.m, 0.55)
        .addScaledVector(T.f, DOSAH_CEPELE)
        .addScaledVector(T.n, ODSAZENI_DLAN);

      this.bonusVpred = 0;
      this.vyhlad(T.cil, T.q, 0.6, 0.65);
      return true;
    },

    // Vyhlazení s adaptivním alfa (rychlý pohyb = skoro bez vyhlazení, klid = potlačení třesu)
    vyhlad: function (cil, q, alfaMin, alfaRotMin) {
      if (!this.maPozu) {
        this.pos.copy(cil); this.quat.copy(q); this.maPozu = true; return;
      }
      var posun = this.pos.distanceTo(cil);       // metry za snímek
      var a = Math.min(1, alfaMin + posun * 25);  // 1.6 cm/snímek -> alfa 1
      this.pos.lerp(cil, a);
      var uhel = 1 - Math.abs(this.quat.dot(q));
      var ar = Math.min(1, alfaRotMin + uhel * 60);
      this.quat.slerp(q, ar);
    },

    // ---------- PC záloha: myš ----------
    pozaZMysi: function () {
      var kamera = this.el.sceneEl.camera;
      if (!kamera) { return false; }
      var T = this.tmp;
      var S = PP.STUL;
      var zRovina = S.stred.z + S.delka / 2 + 0.15;

      T.ndc.set(this.mys.x, this.mys.y);
      T.ray.setFromCamera(T.ndc, kamera);
      var o = T.ray.ray.origin, d = T.ray.ray.direction;
      var x, y;
      if (Math.abs(d.z) > 1e-4 && (zRovina - o.z) / d.z > 0) {
        var t = (zRovina - o.z) / d.z;
        x = o.x + d.x * t;
        y = o.y + d.y * t;
      } else {
        x = 0; y = S.stred.y + 0.25;
      }
      x = Math.max(-S.sirka * 0.75, Math.min(S.sirka * 0.75, x));
      y = Math.max(S.stred.y + 0.05, Math.min(S.stred.y + 0.9, y));

      // Švih po kliknutí: pálka vyrazí dopředu a vrátí se (skutečný pohyb -> skutečná rychlost)
      var z = zRovina;
      if (this.svih) {
        var u = (performance.now() - this.svih) / 220;
        if (u >= 1) { this.svih = 0; } else { z -= Math.sin(u * Math.PI) * 0.3; }
      }

      // Natočení: plocha ke stolu (-Z), lehce otevřená nahoru a mířící ke středu stolu
      T.n.set(-x * 0.25, 0.22, -1).normalize();
      T.f.set(0, 1, 0).addScaledVector(T.n, -T.n.y).normalize();
      T.x.crossVectors(T.f, T.n);
      T.mat.makeBasis(T.x, T.f, T.n);
      T.q.setFromRotationMatrix(T.mat);
      T.cil.set(x, y, z);

      this.vyhlad(T.cil, T.q, 0.75, 0.5);

      // Myš se hýbe jen v rovině – švihu přidáme složku dopředu podle rychlosti v rovině
      var vr = this.rychlostZaklad;
      var vRovina = Math.sqrt(vr.x * vr.x + vr.y * vr.y);
      this.bonusVpred = Math.min(4, vRovina * 0.5);
      return true;
    }
  });
})();
