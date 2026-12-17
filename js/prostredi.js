/*
 * Komponenta pp-prostredi: stůl, síť a tělocvična/herna kolem.
 * Vše z primitiv a canvas textur, minimum draw callů (cca 30), bez stínových map.
 */
AFRAME.registerComponent('pp-prostredi', {
  init: function () {
    var THREE = AFRAME.THREE;
    var S = PP.STUL;
    var root = new THREE.Group();
    this.el.object3D.add(root);

    // --- pomocné funkce ---
    function platno(w, h, kresli) {
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      kresli(c.getContext('2d'), w, h);
      var t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 4;
      return t;
    }
    function kvadr(w, h, d, mat, x, y, z) {
      var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      root.add(m);
      return m;
    }
    var lam = function (barva, extra) {
      var o = { color: barva }; for (var k in extra) o[k] = extra[k];
      return new THREE.MeshLambertMaterial(o);
    };

    // --- světla ---
    root.add(new THREE.HemisphereLight(0xdde8ff, 0x554433, 0.9));
    var slunce = new THREE.DirectionalLight(0xfff2dd, 0.8);
    slunce.position.set(2, 6, 2);
    root.add(slunce);
    var bod = new THREE.PointLight(0xffffff, 0.5, 12);
    bod.position.set(S.stred.x, 3.2, S.stred.z);
    root.add(bod);

    // --- podlaha (sportovní PVC s čárami) ---
    var cx = 0, cz = -2.5, W = 12, D = 16;
    var texPodlaha = platno(512, 512, function (g, w, h) {
      g.fillStyle = '#2f6f8f'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 2500; i++) {
        g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.04) + ')';
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 2;
      for (var j = 0; j <= 8; j++) { g.beginPath(); g.moveTo(0, j * 64); g.lineTo(w, j * 64); g.stroke(); }
    });
    texPodlaha.wrapS = texPodlaha.wrapT = THREE.RepeatWrapping;
    texPodlaha.repeat.set(W / 3, D / 3);
    var podlaha = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshLambertMaterial({ map: texPodlaha }));
    podlaha.rotation.x = -Math.PI / 2; podlaha.position.set(cx, 0, cz);
    root.add(podlaha);

    // Zóna kurtu: světlejší obdélník s bílým okrajem
    var kurtW = 6.2, kurtD = 9.6;
    var texKurt = platno(256, 384, function (g, w, h) {
      g.fillStyle = '#3b8c55'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
    });
    var kurt = new THREE.Mesh(new THREE.PlaneGeometry(kurtW, kurtD), new THREE.MeshLambertMaterial({ map: texKurt }));
    kurt.rotation.x = -Math.PI / 2; kurt.position.set(S.stred.x, 0.002, S.stred.z);
    root.add(kurt);

    // Falešný měkký stín pod stolem (rozmazaná canvas textura)
    var texStin = platno(256, 256, function (g, w, h) {
      var gr = g.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(0,0,0,0.65)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    });
    var stin = new THREE.Mesh(new THREE.PlaneGeometry(S.sirka * 1.9, S.delka * 1.35),
      new THREE.MeshBasicMaterial({ map: texStin, transparent: true, depthWrite: false }));
    stin.rotation.x = -Math.PI / 2; stin.position.set(S.stred.x, 0.005, S.stred.z);
    root.add(stin);

    // --- stěny, strop ---
    var texStena = platno(256, 256, function (g, w, h) {
      g.fillStyle = '#d9d6cc'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2a4d7a'; g.fillRect(0, h * 0.62, w, h * 0.38);   // tmavý spodní pás
      g.fillStyle = '#c8302e'; g.fillRect(0, h * 0.60, w, 6);
    });
    texStena.wrapS = texStena.wrapT = THREE.RepeatWrapping;
    var vyska = 4.5;
    var matStena = new THREE.MeshLambertMaterial({ map: texStena, side: THREE.BackSide });
    texStena.repeat.set(6, 1);
    var haly = new THREE.Mesh(new THREE.BoxGeometry(W, vyska, D), matStena);
    haly.position.set(cx, vyska / 2, cz);
    root.add(haly);

    // Strop zvlášť (jednobarevný) – box má jen jeden materiál, proto přikryjeme plochou
    var strop = new THREE.Mesh(new THREE.PlaneGeometry(W, D), lam(0x6f7378, { side: THREE.DoubleSide }));
    strop.rotation.x = Math.PI / 2; strop.position.set(cx, vyska - 0.01, cz);
    root.add(strop);

    // Zářivková světla na stropě (jedna geometrie přes InstancedMesh-like merge = jen pár meshů)
    var matSvetlo = new THREE.MeshBasicMaterial({ color: 0xfffff0 });
    for (var zi = 0; zi < 3; zi++) {
      for (var xi = -1; xi <= 1; xi += 2) {
        var sv = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.05, 3), matSvetlo);
        sv.position.set(xi * 2, vyska - 0.04, S.stred.z + (zi - 1) * 4);
        root.add(sv);
      }
    }

    // --- bandy kolem kurtu (červeno-modré) ---
    var bw = 0.04, bh = 0.7;
    var matC = lam(0xc8302e), matM = lam(0x1f4fa0);
    var hx = kurtW / 2, hz = kurtD / 2, z0 = S.stred.z;
    var bandy = [
      [kurtW, bh, bw, 0, bh / 2, z0 - hz, matM],
      [kurtW, bh, bw, 0, bh / 2, z0 + hz, matM],
      [bw, bh, kurtD, -hx, bh / 2, z0, matC],
      [bw, bh, kurtD, hx, bh / 2, z0, matC]
    ];
    bandy.forEach(function (b) {
      kvadr(b[0], b[1], b[2], b[6], b[3], b[4], b[5]);
      kvadr(b[0] + (b[0] < 1 ? 0 : 0.02), 0.03, b[2] + (b[2] < 1 ? 0 : 0.02), lam(0xffffff), b[3], bh + 0.015, b[5]);
    });

    // --- dekor: lavička, koš na míčky, plakát ---
    var matDrevo = lam(0x8a5a33);
    kvadr(1.6, 0.05, 0.35, matDrevo, -4.6, 0.45, -1);
    kvadr(0.06, 0.45, 0.3, lam(0x333333), -5.3, 0.22, -1);
    kvadr(0.06, 0.45, 0.3, lam(0x333333), -3.9, 0.22, -1);
    var kos = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.15, 0.5, 12, 1, true), lam(0xe0e0e0, { side: THREE.DoubleSide }));
    kos.position.set(4.5, 0.25, -4); root.add(kos);
    var texPlakat = platno(256, 128, function (g, w, h) {
      g.fillStyle = '#1b2a49'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff8c1a'; g.beginPath(); g.arc(50, 64, 28, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif'; g.fillText('PING-PONG', 88, 75);
    });
    var plakat = new THREE.Mesh(new THREE.PlaneGeometry(4, 2),
      new THREE.MeshLambertMaterial({ map: texPlakat, emissive: 0x222222 }));
    plakat.position.set(0, 2.4, cz - D / 2 + 0.02);
    root.add(plakat);
    var plakat2 = plakat.clone();
    plakat2.position.set(-W / 2 + 0.02, 2.4, S.stred.z); plakat2.rotation.y = Math.PI / 2;
    root.add(plakat2);

    // --- stůl ---
    var ty = S.stred.y, tx = S.stred.x, tz = S.stred.z;
    var texDeska = platno(512, 1024, function (g, w, h) {
      g.fillStyle = '#0f3d7a'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 1500; i++) {
        g.fillStyle = 'rgba(255,255,255,' + (Math.random() * 0.03) + ')';
        g.fillRect(Math.random() * w, Math.random() * h, 3, 3);
      }
      g.fillStyle = '#ffffff';
      var l = Math.round(w * 0.02 / S.sirka);            // 2 cm
      l = Math.max(l, 4);
      var lz = Math.max(Math.round(h * 0.02 / S.delka), 4);
      g.fillRect(0, 0, w, lz); g.fillRect(0, h - lz, w, lz);   // koncové čáry
      g.fillRect(0, 0, l, h); g.fillRect(w - l, 0, l, h);      // boční čáry
      g.fillRect(w / 2 - l / 4, 0, l / 2, h);                  // středová čára (podélná)
    });
    var deska = new THREE.Mesh(new THREE.PlaneGeometry(S.sirka, S.delka), new THREE.MeshLambertMaterial({ map: texDeska }));
    deska.rotation.x = -Math.PI / 2; deska.position.set(tx, ty + 0.0005, tz);
    root.add(deska);
    // tělo desky (tmavé) pod plochou
    kvadr(S.sirka, S.tloustka, S.delka, lam(0x0a2a55), tx, ty - S.tloustka / 2 - 0.0005, tz);
    // podélné trámy a nohy
    var matKov = lam(0x2b2b2e);
    kvadr(S.sirka * 0.8, 0.06, 0.05, matKov, tx, ty - S.tloustka - 0.03, tz - S.delka * 0.4);
    kvadr(S.sirka * 0.8, 0.06, 0.05, matKov, tx, ty - S.tloustka - 0.03, tz + S.delka * 0.4);
    kvadr(0.05, 0.06, S.delka * 0.8, matKov, tx, ty - S.tloustka - 0.03, tz);
    var nh = ty - S.tloustka;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (p) {
      kvadr(0.06, nh, 0.06, matKov, tx + p[0] * S.sirka * 0.4, nh / 2, tz + p[1] * S.delka * 0.4);
      kvadr(0.1, 0.02, 0.5, matKov, tx + p[0] * S.sirka * 0.4, 0.01, tz + p[1] * S.delka * 0.4);
    });

    // --- síť ---
    var presah = 0.08, sw = S.sirka + presah * 2;
    var texSit = platno(256, 32, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(20,20,20,0.9)'; g.lineWidth = 1;
      for (var x = 0; x <= w; x += 4) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (var y = 0; y <= h; y += 4) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, 4);          // horní bílá páska
    });
    texSit.wrapS = texSit.wrapT = THREE.RepeatWrapping;
    texSit.repeat.set(sw * 8, 1);
    var sit = new THREE.Mesh(new THREE.PlaneGeometry(sw, S.sit),
      new THREE.MeshBasicMaterial({ map: texSit, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    sit.position.set(tx, ty + S.sit / 2, tz);
    root.add(sit);
    var matSloupek = lam(0x1a1a1a);
    [-1, 1].forEach(function (s) {
      var sl = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, S.sit + 0.02, 8), matSloupek);
      sl.position.set(tx + s * (sw / 2), ty + (S.sit + 0.02) / 2, tz);
      root.add(sl);
      var sv = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.04), matSloupek);
      sv.position.set(tx + s * (S.sirka / 2 + 0.02), ty + 0.02, tz);
      root.add(sv);
    });
  }
});
