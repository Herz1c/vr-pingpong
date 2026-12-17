/*
 * Komponenta pp-prostredi: stůl, síť a sportovní hala kolem.
 * Vše z primitiv a canvas textur, bez stínových map. Statické části se slučují do
 * jedné geometrie na materiál (cca 25 draw callů), mantinely jsou InstancedMesh.
 * Hala ~9 × 15 m, výška 5 m, středem pod stolem; kurt (mantinely) 6 × 12 m.
 */
AFRAME.registerComponent('pp-prostredi', {
  init: function () {
    var THREE = AFRAME.THREE;
    var S = PP.STUL;
    var root = new THREE.Group();
    this.el.object3D.add(root);

    var tx = S.stred.x, ty = S.stred.y, tz = S.stred.z;
    var HW = 9, HL = 15, HH = 5;          // hala: šířka (X), délka (Z), výška
    var hz = tz;                          // střed haly v Z = střed stolu
    var KW = 6, KL = 12, KH = 0.6;        // kurt ohraničený mantinely

    // ---------- pomocné ----------
    function platno(w, h, kresli) {
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      kresli(c.getContext('2d'), w, h);
      var t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    }
    function nahoda(a, b) { return a + Math.random() * (b - a); }
    function pridej(geo, mat, x, y, z) {
      var m = new THREE.Mesh(geo, mat);
      m.position.set(x || 0, y || 0, z || 0);
      root.add(m);
      return m;
    }
    // Kvádr jako geometrie posunutá na místo (pro slučování)
    function kvadrG(w, h, d, x, y, z) {
      var g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      return g;
    }
    function valecG(r, h, x, y, z, seg) {
      var g = new THREE.CylinderGeometry(r, r, h, seg || 12);
      g.translate(x, y, z);
      return g;
    }
    // Sloučí geometrie (position/normal/uv) do jedné -> jeden draw call
    function sloucit(seznam) {
      var casti = seznam.map(function (g) { return g.index ? g.toNonIndexed() : g; });
      var n = 0;
      casti.forEach(function (g) { n += g.attributes.position.count; });
      var pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      var o = 0;
      casti.forEach(function (g) {
        pos.set(g.attributes.position.array, o * 3);
        nor.set(g.attributes.normal.array, o * 3);
        if (g.attributes.uv) { uv.set(g.attributes.uv.array, o * 2); }
        o += g.attributes.position.count;
      });
      var vys = new THREE.BufferGeometry();
      vys.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      vys.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      vys.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      return vys;
    }
    // Rozmazaný obdélník (měkký stín) přes shadowBlur – tvar se nakreslí mimo plátno, vidět je jen stín
    function mekkyObdelnik(g, x, y, w, h, blur, alfa) {
      g.save();
      g.shadowColor = 'rgba(0,0,0,' + alfa + ')';
      g.shadowBlur = blur;
      g.shadowOffsetX = 4000;
      g.fillStyle = '#000';
      g.fillRect(x - 4000, y, w, h);
      g.restore();
    }
    function skvrna(g, x, y, r, alfa) {
      var gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(0,0,0,' + alfa + ')');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // ---------- světla (bez stínů) ----------
    root.add(new THREE.HemisphereLight(0xf2f5ff, 0x7a5a3c, 1.05));
    var slunce = new THREE.DirectionalLight(0xfff4e6, 1.0);
    slunce.position.set(1.2, 6, 1.5);
    root.add(slunce);

    // ---------- hala: jeden box (zevnitř), 6 materiálů = stěny, strop, podlaha ----------
    // Dřevěná sportovní podlaha (palubky podél Z); plátno = 4 × 4 m, opakuje se
    var texPodlaha = platno(1024, 1024, function (g, w, h) {
      var pw = 32; // 12.5 cm
      for (var col = 0; col < w / pw; col++) {
        var start = Math.random() * h, y = 0;
        while (y < h) {
          var len = Math.min(nahoda(220, 520), h - y);
          var L = nahoda(54, 64), hue = nahoda(27, 34);
          var yy = (start + y) % h;
          for (var k = 0; k < 2; k++) { // kreslit i přetečení přes okraj (bezešvé opakování)
            var y0 = yy - k * h;
            g.fillStyle = 'hsl(' + hue + ',' + nahoda(42, 52) + '%,' + L + '%)';
            g.fillRect(col * pw, y0, pw, len);
            for (var s = 0; s < 5; s++) { // jemná kresba dřeva
              g.fillStyle = 'rgba(90,50,20,' + nahoda(0.03, 0.08) + ')';
              g.fillRect(col * pw + nahoda(2, pw - 3), y0, nahoda(1, 2), len);
            }
            g.fillStyle = 'rgba(70,40,15,0.45)';
            g.fillRect(col * pw, y0, pw, 2);         // příčná spára
          }
          y += len;
        }
        g.fillStyle = 'rgba(70,40,15,0.35)';
        g.fillRect(col * pw, 0, 1.5, h);             // podélná spára
      }
    });
    texPodlaha.wrapS = texPodlaha.wrapT = THREE.RepeatWrapping;
    texPodlaha.repeat.set(HW / 4, HL / 4);
    var matPodlaha = new THREE.MeshPhongMaterial({ map: texPodlaha, specular: 0x2a2018, shininess: 45, side: THREE.BackSide });

    // Stěny: světlý gradient nahoře, tmavý sokl s oranžovým proužkem, panely, okna pod stropem
    function texStena(delkaM, okna) {
      var ppm = 80; // px na metr
      return platno(Math.min(2048, Math.round(delkaM * ppm)), HH * ppm, function (g, w, h) {
        var m = h / HH; // px na metr (svisle)
        var gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, '#c9d2dd'); gr.addColorStop(0.25, '#e9eef4'); gr.addColorStop(0.72, '#dde4ec'); gr.addColorStop(1, '#cfd7e1');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        var px = w / delkaM;
        // svislé spáry panelů po 2.5 m
        g.fillStyle = 'rgba(40,60,90,0.08)';
        for (var x = 0; x < delkaM; x += 2.5) { g.fillRect(x * px, 0, 2, h); }
        // okna pod stropem
        if (okna) {
          for (var o = 1.25; o + 1 < delkaM; o += 2.5) {
            var ox = (o - 0.9) * px, oy = (HH - 4.3) * m, ow = 1.8 * px, oh = 0.9 * m;
            var go = g.createLinearGradient(0, oy, 0, oy + oh);
            go.addColorStop(0, '#d9ecff'); go.addColorStop(1, '#9cc4ea');
            g.fillStyle = '#7d8896'; g.fillRect(ox - 4, oy - 4, ow + 8, oh + 8);
            g.fillStyle = go; g.fillRect(ox, oy, ow, oh);
            g.fillStyle = '#7d8896'; g.fillRect(ox + ow / 2 - 2, oy, 4, oh);
          }
        }
        // sokl 0–1.3 m
        var sy = h - 1.3 * m;
        var gs = g.createLinearGradient(0, sy, 0, h);
        gs.addColorStop(0, '#243a5e'); gs.addColorStop(1, '#16243d');
        g.fillStyle = gs; g.fillRect(0, sy, w, h - sy);
        g.fillStyle = '#ff8c1a'; g.fillRect(0, sy - 0.07 * m, w, 0.07 * m);
        g.fillStyle = '#ffffff'; g.fillRect(0, sy - 0.11 * m, w, 0.025 * m);
        // měkké zatmavení u podlahy a u stropu (falešná AO)
        var ga = g.createLinearGradient(0, h - 0.5 * m, 0, h);
        ga.addColorStop(0, 'rgba(0,0,0,0)'); ga.addColorStop(1, 'rgba(0,0,0,0.35)');
        g.fillStyle = ga; g.fillRect(0, h - 0.5 * m, w, 0.5 * m);
        var gc = g.createLinearGradient(0, 0, 0, 0.6 * m);
        gc.addColorStop(0, 'rgba(0,0,0,0.25)'); gc.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = gc; g.fillRect(0, 0, w, 0.6 * m);
      });
    }
    var matBok = new THREE.MeshLambertMaterial({ map: texStena(HL, true), side: THREE.BackSide });
    var matCelo = new THREE.MeshLambertMaterial({ map: texStena(HW, false), side: THREE.BackSide });

    // Strop: akustické kazety + LED panely (svítí přes emissiveMap)
    var ppmS = 60, swPx = HW * ppmS, slPx = HL * ppmS;
    var ledy = [];
    [-2.4, 0, 2.4].forEach(function (lx) {
      for (var lz = -6; lz <= 6; lz += 2.4) { ledy.push([lx, lz]); }
    });
    function kresliLedy(g, zare) {
      ledy.forEach(function (l) {
        var x = (l[0] + HW / 2 - 0.6) * ppmS, y = (l[1] + HL / 2 - 0.3) * ppmS;
        if (zare) { g.shadowColor = 'rgba(255,248,225,0.9)'; g.shadowBlur = 18; }
        g.fillStyle = '#fffaf0'; g.fillRect(x, y, 1.2 * ppmS, 0.6 * ppmS);
        g.shadowBlur = 0;
        g.fillStyle = 'rgba(200,200,190,0.5)'; g.fillRect(x + 0.6 * ppmS - 1, y, 2, 0.6 * ppmS);
      });
    }
    var texStrop = platno(swPx, slPx, function (g, w, h) {
      g.fillStyle = '#5d646e'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(30,34,40,0.55)';
      for (var x = 0; x < w; x += 0.6 * ppmS) { g.fillRect(x, 0, 2, h); }
      for (var y = 0; y < h; y += 0.6 * ppmS) { g.fillRect(0, y, w, 2); }
      kresliLedy(g, false);
    });
    var texStropSvit = platno(swPx, slPx, function (g, w, h) {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      kresliLedy(g, true);
    });
    var matStrop = new THREE.MeshLambertMaterial({ map: texStrop, emissiveMap: texStropSvit, emissive: 0xffffff, side: THREE.BackSide });

    // BoxGeometry skupiny: +X, -X, +Y (strop), -Y (podlaha), +Z, -Z
    pridej(new THREE.BoxGeometry(HW, HH, HL), [matBok, matBok, matStrop, matPodlaha, matCelo, matCelo], 0, HH / 2, hz);

    // Ocelové vazníky pod stropem (jeden mesh)
    var vazniky = [];
    for (var vz = -7.5 + 1.2; vz < 7.5; vz += 2.4) {
      vazniky.push(kvadrG(HW, 0.28, 0.12, 0, HH - 0.22, hz + vz));
    }
    pridej(sloucit(vazniky), new THREE.MeshLambertMaterial({ color: 0x3a4250 }));

    // ---------- kurt: sportovní povrch (červenohnědý) ----------
    var texKurt = platno(256, 512, function (g, w, h) {
      g.fillStyle = '#8a3329'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 4000; i++) {
        g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      var gv = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, h * 0.62);
      gv.addColorStop(0, 'rgba(0,0,0,0)'); gv.addColorStop(1, 'rgba(0,0,0,0.25)');
      g.fillStyle = gv; g.fillRect(0, 0, w, h);
    });
    var kurt = pridej(new THREE.PlaneGeometry(KW, KL),
      new THREE.MeshLambertMaterial({ map: texKurt, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), tx, 0.002, tz);
    kurt.rotation.x = -Math.PI / 2;

    // ---------- falešný měkký stín pod stolem ----------
    var stinW = S.sirka + 0.9, stinD = S.delka + 0.9;
    var texStin = platno(256, 512, function (g, w, h) {
      var sx = w / stinW, sz = h / stinD;
      mekkyObdelnik(g, (w - S.sirka * sx) / 2, (h - S.delka * sz) / 2, S.sirka * sx, S.delka * sz, 40, 0.42);
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (p) {
        skvrna(g, w / 2 + p[0] * S.sirka * 0.4 * sx, h / 2 + p[1] * S.delka * 0.38 * sz, 22, 0.45);
      });
    });
    var stin = pridej(new THREE.PlaneGeometry(stinW, stinD),
      new THREE.MeshBasicMaterial({ map: texStin, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), tx, 0.004, tz);
    stin.rotation.x = -Math.PI / 2;
    stin.renderOrder = 1;

    // ---------- mantinely: segmenty 2 m (InstancedMesh = 1 draw call) ----------
    var texBanda = platno(512, 160, function (g, w, h) {
      var gb = g.createLinearGradient(0, 0, 0, h);
      gb.addColorStop(0, '#22396a'); gb.addColorStop(1, '#101c36');
      g.fillStyle = gb; g.fillRect(0, 0, w, h);
      // šikmé pruhy vpravo (bez loga)
      var barvy = ['#19b3a6', '#ffffff', '#ff8c1a'];
      for (var i = 0; i < 3; i++) {
        g.fillStyle = barvy[i];
        var x0 = w * 0.62 + i * 34;
        g.beginPath(); g.moveTo(x0, h); g.lineTo(x0 + 22, h); g.lineTo(x0 + 22 + 60, 0); g.lineTo(x0 + 60, 0); g.closePath(); g.fill();
      }
      g.fillStyle = '#19b3a6'; g.fillRect(0, h * 0.68, w * 0.6, 6);
      g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(0, 0, w, 6);      // horní hrana
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, 0, 3, h); g.fillRect(w - 3, 0, 3, h); // konce segmentu
    });
    var segmenty = [];
    for (var sx = -KW / 2 + 1; sx < KW / 2; sx += 2) {
      segmenty.push([tx + sx, tz - KL / 2, 0]);
      segmenty.push([tx + sx, tz + KL / 2, 0]);
    }
    for (var sz = -KL / 2 + 1; sz < KL / 2; sz += 2) {
      segmenty.push([tx - KW / 2, tz + sz, Math.PI / 2]);
      segmenty.push([tx + KW / 2, tz + sz, Math.PI / 2]);
    }
    var bandy = new THREE.InstancedMesh(new THREE.BoxGeometry(1.98, KH, 0.03),
      new THREE.MeshLambertMaterial({ map: texBanda }), segmenty.length);
    var dummy = new THREE.Object3D();
    segmenty.forEach(function (s, i) {
      dummy.position.set(s[0], KH / 2, s[1]);
      dummy.rotation.set(0, s[2], 0);
      dummy.updateMatrix();
      bandy.setMatrixAt(i, dummy.matrix);
    });
    root.add(bandy);

    // ---------- transparenty na stěnách (text změřený, aby se vešel) ----------
    var texPlakat = platno(1024, 256, function (g, w, h) {
      var gp = g.createLinearGradient(0, 0, w, 0);
      gp.addColorStop(0, '#13213d'); gp.addColorStop(1, '#22396a');
      g.fillStyle = gp; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ff8c1a'; g.fillRect(0, h - 14, w, 14);
      g.fillStyle = '#19b3a6'; g.fillRect(0, 0, w, 8);
      // míček
      var r = h * 0.28, mx = h * 0.5;
      var gm = g.createRadialGradient(mx - r * 0.3, h / 2 - r * 0.3, r * 0.1, mx, h / 2, r);
      gm.addColorStop(0, '#ffd09a'); gm.addColorStop(1, '#ff7a00');
      g.fillStyle = gm; g.beginPath(); g.arc(mx, h / 2, r, 0, Math.PI * 2); g.fill();
      // text – zmenšovat, dokud se nevejde
      var text = 'STOLNÍ TENIS', x0 = h * 0.95, maxW = w - x0 - 40, vel = 150;
      g.font = 'bold ' + vel + 'px sans-serif';
      while (g.measureText(text).width > maxW && vel > 20) { vel -= 4; g.font = 'bold ' + vel + 'px sans-serif'; }
      g.textBaseline = 'middle'; g.textAlign = 'left';
      g.fillStyle = '#ffffff';
      g.fillText(text, x0 + (maxW - g.measureText(text).width) / 2, h / 2 + 4);
    });
    var matPlakat = new THREE.MeshLambertMaterial({ map: texPlakat, emissive: 0x333333, emissiveMap: texPlakat });
    var geoPlakat = new THREE.PlaneGeometry(4.8, 1.2);
    pridej(geoPlakat, matPlakat, 0, 2.6, hz - HL / 2 + 0.03);
    var p2 = pridej(geoPlakat, matPlakat, -HW / 2 + 0.03, 2.4, tz + 0.6); p2.rotation.y = Math.PI / 2;
    var p3 = pridej(geoPlakat, matPlakat, HW / 2 - 0.03, 2.4, tz + 0.6); p3.rotation.y = -Math.PI / 2;

    // ---------- dekor za mantinely: lavička a koš s míčky ----------
    var lavicka = [kvadrG(1.8, 0.05, 0.38, 0, 0.45, 0)];
    [-0.75, 0.75].forEach(function (x) { lavicka.push(kvadrG(0.05, 0.43, 0.32, x, 0.215, 0)); });
    var lav = pridej(sloucit(lavicka), new THREE.MeshLambertMaterial({ color: 0x9a6a3e }), -HW / 2 + 0.45, 0, tz + 1);
    lav.rotation.y = Math.PI / 2;
    pridej(new THREE.CylinderGeometry(0.22, 0.17, 0.55, 16, 1, true),
      new THREE.MeshLambertMaterial({ color: 0xd8dde3, side: THREE.DoubleSide }), HW / 2 - 0.6, 0.275, tz - 3);
    pridej(new THREE.CircleGeometry(0.2, 16), new THREE.MeshLambertMaterial({ color: 0xff8c1a }), HW / 2 - 0.6, 0.5, tz - 3).rotation.x = -Math.PI / 2;

    // ---------- stůl ----------
    var texDeska = platno(256, 512, function (g, w, h) {
      g.fillStyle = '#17457f'; g.fillRect(0, 0, w, h);
      for (var i = 0; i < 2500; i++) {
        g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,20,0.04)';
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    });
    var deska = pridej(new THREE.PlaneGeometry(S.sirka, S.delka),
      new THREE.MeshPhongMaterial({ map: texDeska, specular: 0x334455, shininess: 70 }), tx, ty + 0.0005, tz);
    deska.rotation.x = -Math.PI / 2;
    // tělo desky
    pridej(new THREE.BoxGeometry(S.sirka, S.tloustka, S.delka), new THREE.MeshLambertMaterial({ color: 0x0d2a52 }),
      tx, ty - S.tloustka / 2 - 0.0005, tz);
    // bílé čáry jako geometrie (ostré i z dálky): 2 cm okraje, 3 mm středová
    var cy = ty + 0.0015, l = 0.02;
    var cary = [
      kvadrG(S.sirka, 0.002, l, tx, cy, tz - S.delka / 2 + l / 2),
      kvadrG(S.sirka, 0.002, l, tx, cy, tz + S.delka / 2 - l / 2),
      kvadrG(l, 0.002, S.delka, tx - S.sirka / 2 + l / 2, cy, tz),
      kvadrG(l, 0.002, S.delka, tx + S.sirka / 2 - l / 2, cy, tz),
      kvadrG(0.003, 0.002, S.delka, tx, cy, tz),
      // tenké bílé lemování boků desky
      kvadrG(S.sirka + 0.002, 0.006, 0.002, tx, ty - 0.003, tz - S.delka / 2),
      kvadrG(S.sirka + 0.002, 0.006, 0.002, tx, ty - 0.003, tz + S.delka / 2),
      kvadrG(0.002, 0.006, S.delka, tx - S.sirka / 2, ty - 0.003, tz),
      kvadrG(0.002, 0.006, S.delka, tx + S.sirka / 2, ty - 0.003, tz)
    ];
    pridej(sloucit(cary), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x303030 }));

    // podnož: rám pod deskou, nohy, příčky, patky (jeden mesh)
    var nh = ty - S.tloustka, nx = S.sirka * 0.42, nz = S.delka * 0.38;
    var podnoz = [
      kvadrG(S.sirka - 0.12, 0.05, 0.04, tx, nh - 0.025, tz - S.delka / 2 + 0.08),
      kvadrG(S.sirka - 0.12, 0.05, 0.04, tx, nh - 0.025, tz + S.delka / 2 - 0.08),
      kvadrG(0.04, 0.05, S.delka - 0.16, tx - S.sirka / 2 + 0.08, nh - 0.025, tz),
      kvadrG(0.04, 0.05, S.delka - 0.16, tx + S.sirka / 2 - 0.08, nh - 0.025, tz)
    ];
    [-1, 1].forEach(function (pz) {
      [-1, 1].forEach(function (px) {
        podnoz.push(kvadrG(0.05, nh - 0.05, 0.05, tx + px * nx, (nh - 0.05) / 2 + 0.04, tz + pz * nz));
        podnoz.push(valecG(0.035, 0.04, tx + px * nx, 0.02, tz + pz * nz, 12)); // kolečko/patka
      });
      podnoz.push(kvadrG(nx * 2, 0.04, 0.04, tx, 0.18, tz + pz * nz));            // spodní příčka
    });
    podnoz.push(kvadrG(0.04, 0.04, nz * 2, tx, 0.18, tz));                        // podélná příčka
    pridej(sloucit(podnoz), new THREE.MeshPhongMaterial({ color: 0x2b2f36, specular: 0x555a60, shininess: 40 }));

    // ---------- síť ----------
    var presah = 0.1525, sw = S.sirka + presah * 2;
    var texSit = platno(32, 32, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(15,20,28,0.9)';
      g.fillRect(0, 0, w, 4); g.fillRect(0, 0, 4, h);
    });
    texSit.wrapS = texSit.wrapT = THREE.RepeatWrapping;
    texSit.repeat.set(sw / 0.014, S.sit / 0.014);
    pridej(new THREE.PlaneGeometry(sw, S.sit - 0.012),
      new THREE.MeshBasicMaterial({ map: texSit, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
      tx, ty + (S.sit - 0.012) / 2, tz);
    // bílá páska nahoře + tmavá šňůra dole
    pridej(new THREE.BoxGeometry(sw, 0.015, 0.006), new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x404040 }),
      tx, ty + S.sit - 0.0075, tz);
    // kovové sloupky a svorky
    var kov = [];
    [-1, 1].forEach(function (s) {
      kov.push(valecG(0.011, S.sit + 0.03, tx + s * (sw / 2 + 0.006), ty + (S.sit + 0.03) / 2 - 0.03, tz, 12));
      kov.push(kvadrG(0.03, 0.01, 0.024, tx + s * (sw / 2 + 0.006), ty + S.sit + 0.004, tz));  // hlavička
      kov.push(kvadrG(sw / 2 - S.sirka / 2 + 0.05, 0.012, 0.04, tx + s * (S.sirka / 2 + (presah - 0.05) / 2 + 0.006), ty + 0.006, tz));  // rameno svorky
      kov.push(kvadrG(0.02, 0.05, 0.04, tx + s * (S.sirka / 2 + 0.012), ty - 0.02, tz));         // čelist pod deskou
    });
    pridej(sloucit(kov), new THREE.MeshPhongMaterial({ color: 0xb9c0c9, specular: 0xffffff, shininess: 90 }));
  }
});
