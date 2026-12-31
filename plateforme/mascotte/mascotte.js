// Mascotte 3D dessinée par le code (aucun fichier 3D à télécharger) : animal, couleur, accessoire et nom changent par crèche.
import * as THREE from 'three';

const ESPECES = {
  castor: { pelage: '#9a5b34', clair: '#f0cfa3', oreilles: 'rondes', queue: 'plate', dents: true, museau: 1.12 },
  ours: { pelage: '#b77b46', clair: '#f3d9b1', oreilles: 'grandes', queue: 'boule', museau: 1 },
  lapin: { pelage: '#cfc4bb', clair: '#fffaf3', oreilles: 'longues', queue: 'boule', dents: true, museau: 0.86 },
  renard: { pelage: '#e0752d', clair: '#fff3e2', oreilles: 'pointues', queue: 'touffue', museau: 0.9 },
  panda: { pelage: '#f7f4ee', clair: '#ffffff', sombre: '#33373a', oreilles: 'grandes', queue: 'boule', museau: 0.92, masque: true },
};
export const couleurParDefaut = (espece) => ESPECES[espece]?.pelage;

const sphere = new THREE.SphereGeometry(1, 64, 48);
const TAU = Math.PI * 2;

function matiere(couleur, o = {}) {
  return new THREE.MeshPhysicalMaterial({ color: couleur, roughness: 0.78, sheen: 0.7, sheenRoughness: 0.55, sheenColor: new THREE.Color(couleur).lerp(new THREE.Color('#fff1dc'), 0.55), ...o });
}
function boule(mat, x, y, z, sx, sy = sx, sz = sx) {
  const m = new THREE.Mesh(sphere, mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = true; m.receiveShadow = true;
  return m;
}
const groupe = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

// Petit relief de poils, commun à tout le pelage.
let relief;
function textureRelief() {
  if (relief) return relief;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256);
  let g = 7; const alea = () => (g = (g * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2600; i++) {
    x.strokeStyle = alea() > 0.5 ? 'rgba(255,255,255,.22)' : 'rgba(0,0,0,.2)'; x.lineWidth = 1 + alea();
    const a = alea() * 256, b = alea() * 256; x.beginPath(); x.moveTo(a, b); x.lineTo(a + alea() * 4 - 2, b + 6 + alea() * 7); x.stroke();
  }
  relief = new THREE.CanvasTexture(c); relief.wrapS = relief.wrapT = THREE.RepeatWrapping; relief.repeat.set(5, 4);
  return relief;
}
function textureQueue(couleur) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const x = c.getContext('2d'); x.fillStyle = couleur; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = 'rgba(40,18,8,.38)'; x.lineWidth = 4;
  for (let i = -256; i < 512; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 256, 256); x.moveTo(i + 256, 0); x.lineTo(i, 256); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.9, 0.9);
  return t;
}

function construire(config) {
  const e = ESPECES[config.espece] || ESPECES.castor;
  const poils = { bumpMap: textureRelief(), bumpScale: 0.9 };
  const pelage = matiere(config.couleur || e.pelage, poils);
  const membres = e.sombre ? matiere(e.sombre, poils) : pelage;
  const fonce = matiere(e.sombre || new THREE.Color(config.couleur || e.pelage).multiplyScalar(0.52), poils);
  const clair = matiere(e.clair, poils);
  const noir = new THREE.MeshPhysicalMaterial({ color: '#1d1412', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.08 });
  const blanc = new THREE.MeshPhysicalMaterial({ color: '#fffdf6', roughness: 0.3, clearcoat: 0.6 });
  const reflet = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const rose = matiere('#ef9a86', { transparent: true, opacity: 0.85, sheen: 0 });
  const interieur = matiere(e.sombre ? '#55595c' : '#e9a98c');
  const teinte = matiere(config.teinte || '#ec7f37', { sheen: 0.4 });

  const racine = new THREE.Group();
  const corps = groupe(racine, 0, 0, 0);
  corps.add(boule(pelage, 0, 0.98, 0, 0.86, 0.92, 0.78), boule(clair, 0, 0.94, 0.2, 0.64, 0.74, 0.63));

  // Pieds
  for (const s of [-1, 1]) {
    const pied = groupe(racine, s * 0.45, 0.13, 0.42); pied.rotation.y = s * 0.28;
    pied.add(boule(membres === pelage ? fonce : membres, 0, 0, 0.06, 0.27, 0.15, 0.38));
    for (const d of [-1, 0, 1]) pied.add(boule(membres === pelage ? fonce : membres, d * 0.14, -0.01, 0.36, 0.105, 0.1, 0.13));
  }
  // Bras
  const bras = [-1, 1].map((s) => {
    const epaule = groupe(corps, s * 0.7, 1.42, 0.12);
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.42, 12, 24), membres); b.position.y = -0.3; b.castShadow = true;
    epaule.add(b, boule(membres === pelage ? fonce : membres, 0, -0.62, 0.03, 0.2, 0.19, 0.2));
    epaule.rotation.z = s * 0.42; epaule.rotation.x = -0.35;
    return epaule;
  });
  // Queue
  const queue = groupe(corps, 0, 0.42, -0.6);
  if (e.queue === 'plate') {
    const f = new THREE.Shape(); f.absellipse(0, 0.78, 0.47, 0.82, 0, TAU);
    const geo = new THREE.ExtrudeGeometry(f, { depth: 0.08, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 6, curveSegments: 48 });
    const t = new THREE.Mesh(geo, matiere('#ffffff', { map: textureQueue('#8b5a3e'), roughness: 0.6, sheen: 0.2 }));
    t.castShadow = true; queue.add(t); queue.position.set(0.42, 0.5, -0.6); queue.rotation.set(-0.12, 0.12, -0.86);
  } else if (e.queue === 'touffue') {
    queue.add(boule(pelage, 0.42, 0.42, -0.12, 0.3, 0.62, 0.3), boule(clair, 0.62, 0.92, -0.12, 0.23, 0.32, 0.23)); queue.rotation.z = -0.32;
    queue.children.forEach((m) => { m.rotation.z = -0.35; });
  } else queue.add(boule(e.masque ? fonce : clair, 0, 0.12, -0.16, 0.24));

  // Tête
  const tete = groupe(corps, 0, 2.12, 0.08);
  tete.add(boule(pelage, 0, 0, 0, 0.92, 0.8, 0.8));
  for (const s of [-1, 1]) tete.add(boule(e.masque ? pelage : pelage, s * 0.46, -0.24, 0.24, 0.48, 0.42, 0.5));
  if (e.oreilles === 'pointues') {
    for (const s of [-1, 1]) tete.add(boule(clair, s * 0.5, -0.28, 0.36, 0.42, 0.34, 0.44));
  }
  // Oreilles
  const oreilles = [-1, 1].map((s) => {
    const o = groupe(tete, s * 0.62, 0.58, -0.05);
    if (e.oreilles === 'longues') {
      o.position.set(s * 0.32, 0.64, -0.05); o.rotation.z = -s * 0.16;
      o.add(boule(pelage, 0, 0.56, 0, 0.2, 0.68, 0.13), boule(interieur, 0, 0.56, 0.085, 0.115, 0.52, 0.07));
    } else if (e.oreilles === 'pointues') {
      const g = new THREE.ConeGeometry(0.32, 0.72, 40); g.scale(1, 1, 0.5);
      const c = new THREE.Mesh(g, pelage); c.position.y = 0.22; c.castShadow = true;
      const i = new THREE.Mesh(g, interieur); i.scale.setScalar(0.62); i.position.set(0, 0.16, 0.08);
      o.add(c, i); o.rotation.z = -s * 0.3;
    } else {
      const r = e.oreilles === 'grandes' ? 0.29 : 0.21;
      o.add(boule(e.masque ? fonce : pelage, 0, 0, 0, r, r, r * 0.6), boule(e.masque ? fonce : interieur, 0, 0, r * 0.34, r * 0.62, r * 0.62, r * 0.4));
    }
    return o;
  });
  // Museau, nez, sourire
  const k = e.museau;
  const museau = groupe(tete, 0, -0.24, 0.66);
  for (const s of [-1, 1]) museau.add(boule(clair, s * 0.17 * k, 0, 0, 0.27 * k, 0.23 * k, 0.24));
  museau.add(boule(clair, 0, -0.16, -0.05, 0.23 * k, 0.17, 0.2), boule(noir, 0, 0.17 * k, 0.17, 0.155 * k, 0.11 * k, 0.1));
  const nez = boule(reflet, -0.045, 0.21 * k, 0.262, 0.03, 0.018, 0.012); nez.castShadow = false; museau.add(nez);
  const trait = new THREE.MeshStandardMaterial({ color: '#4a2417', roughness: 0.7 });
  for (const s of [-1, 1]) {
    // Sourire posé sur la surface du museau.
    const pts = [[0, -0.02], [0.03, -0.075], [0.1, -0.105], [0.18, -0.085], [0.235, -0.025], [0.25, 0.01]].map(([x, y]) => {
      const X = x * k, Y = y * k, u = (X - 0.17 * k) / (0.27 * k), v = Y / (0.23 * k);
      return new THREE.Vector3(s * X, Y, 0.24 * Math.sqrt(Math.max(0, 1 - u * u - v * v)) + 0.006);
    });
    museau.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 0.0155, 8), trait));
  }
  if (e.dents) {
    for (const s of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.075, 6, 16), blanc);
      d.scale.set(1.1, 1, 0.55); d.position.set(s * 0.056, -0.165, 0.2); d.castShadow = true; museau.add(d);
    }
  }
  // Joues roses, yeux
  for (const s of [-1, 1]) { const j = boule(rose, s * 0.66, -0.13, 0.62, 0.15, 0.1, 0.07); j.rotation.y = s * 0.7; j.castShadow = false; tete.add(j); }
  const yeux = [-1, 1].map((s) => {
    if (e.masque) { const m = boule(fonce, s * 0.36, 0.08, 0.63, 0.25, 0.29, 0.13); m.rotation.set(-0.05, s * 0.38, -s * 0.45); tete.add(m); }
    const o = groupe(tete, s * 0.345, 0.12, 0.7); o.rotation.y = s * 0.3;
    const r1 = boule(reflet, 0.05, 0.075, 0.095, 0.045, 0.052, 0.02), r2 = boule(reflet, -0.045, -0.06, 0.105, 0.021, 0.021, 0.012);
    r1.castShadow = r2.castShadow = false;
    o.add(boule(noir, 0, 0, 0, 0.16, 0.2, 0.115), r1, r2);
    const sourcil = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.13, 6, 12), fonce);
    sourcil.position.set(s * 0.03, 0.29, 0.02); sourcil.rotation.z = Math.PI / 2 - s * 0.2; o.add(sourcil); o.userData.sourcil = sourcil;
    return o;
  });
  // Petite houppette
  if (!e.masque && e.oreilles !== 'longues') for (const [x, r] of [[-0.09, 0.45], [0.02, 0.05], [0.11, -0.4]]) {
    const m = boule(pelage, x, 0.84, 0.12, 0.065, 0.19, 0.065); m.rotation.z = r; m.rotation.x = 0.35; tete.add(m);
  }

  // Accessoires
  const acc = config.accessoire;
  if (acc === 'foulard') {
    const t = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.13, 18, 60), teinte); t.position.set(0, 1.5, 0.06); t.rotation.x = Math.PI / 2 - 0.12; t.scale.set(1.04, 0.94, 1); t.castShadow = true; corps.add(t);
    const f = new THREE.Shape(); f.moveTo(-0.3, 0); f.quadraticCurveTo(0, 0.1, 0.3, 0); f.quadraticCurveTo(0.12, -0.26, 0, -0.44); f.quadraticCurveTo(-0.12, -0.26, -0.3, 0);
    const p = new THREE.Mesh(new THREE.ExtrudeGeometry(f, { depth: 0.03, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.02, bevelSegments: 4, curveSegments: 20 }), teinte);
    p.position.set(0, 1.45, 0.69); p.rotation.x = -0.42; p.castShadow = true; corps.add(p);
  } else if (acc === 'noeud') {
    for (const s of [-1, 1]) { const b = boule(teinte, s * 0.21, 1.42, 0.76, 0.2, 0.14, 0.09); b.rotation.z = s * 0.3; corps.add(b); }
    corps.add(boule(teinte, 0, 1.42, 0.82, 0.085));
  } else if (acc === 'casquette' || acc === 'chantier') {
    const c = groupe(tete, 0, 0.42, 0.02); c.rotation.x = -0.08;
    const dur = acc === 'chantier' ? new THREE.MeshPhysicalMaterial({ color: config.teinte || '#f2b632', roughness: 0.35, clearcoat: 0.7 }) : teinte;
    const d = new THREE.Mesh(new THREE.SphereGeometry(0.8, 48, 24, 0, TAU, 0, Math.PI / 2), dur); d.scale.set(1, 0.74, 0.96); d.castShadow = true; c.add(d);
    if (acc === 'chantier') {
      const bord = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.055, 14, 60), dur); bord.rotation.x = Math.PI / 2; bord.scale.set(1.02, 1.03, 1); c.add(bord);
      const arete = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.07, 14, 40, Math.PI), dur); arete.rotation.y = Math.PI / 2; arete.scale.set(1.25, 1, 1); c.add(arete);
    } else c.add(boule(teinte, 0, 0.6, 0, 0.07, 0.045, 0.07));
    const v = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.56, 0.055, 48, 1, false, -Math.PI / 2, Math.PI), dur); v.scale.set(1, 1, 0.8); v.position.set(0, 0.03, 0.64); v.rotation.x = 0.16; v.castShadow = true; c.add(v);
    oreilles.forEach((o, i) => { if (e.oreilles !== 'longues') { o.position.x = (i ? 1 : -1) * 0.83; o.position.y = 0.36; } });
  }
  return { racine, corps, tete, bras, queue, oreilles, yeux, museau };
}

// Îlot, eau et rondins : le barrage grandit avec l'avancée collective.
function decor() {
  const g = new THREE.Group();
  const herbe = matiere('#8cbf6a', { roughness: 0.95 }), terre = matiere('#b98a5c', { roughness: 1 });
  const ilot = new THREE.Mesh(new THREE.CylinderGeometry(1.72, 1.6, 0.22, 72), herbe); ilot.position.y = -0.12; ilot.receiveShadow = true;
  const bord = new THREE.Mesh(new THREE.TorusGeometry(1.66, 0.11, 16, 72), herbe); bord.rotation.x = Math.PI / 2; bord.position.y = -0.1; bord.receiveShadow = true;
  const sol = new THREE.Mesh(new THREE.CylinderGeometry(1.66, 1.3, 0.34, 72), terre); sol.position.y = -0.36;
  const eau = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 0.06, 96), new THREE.MeshPhysicalMaterial({ color: '#79c8cf', roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.82 })); eau.position.y = -0.4; eau.receiveShadow = true;
  g.add(eau, sol, ilot, bord);
  const feuille = matiere('#5da15a'), tige = matiere('#74b05f');
  for (const [x, z, s] of [[-1.35, -0.55, 1], [-1.12, -0.95, 1.25], [1.42, 0.35, 0.7], [-1.45, 0.42, 0.7]]) {
    for (const r of [-0.4, 0, 0.45]) { const b = boule(r ? feuille : tige, x + r * 0.18 * s, 0.2 * s, z, 0.055 * s, 0.26 * s, 0.035 * s); b.rotation.z = -r; g.add(b); }
  }
  const petale = matiere('#fff7ea'), coeur = matiere('#f2a93b');
  for (const [x, z] of [[-1.05, 0.98], [1.18, 0.82]]) {
    const f = groupe(g, x, 0.1, z); f.rotation.x = 0.5;
    for (let i = 0; i < 5; i++) f.add(boule(petale, Math.cos(i / 5 * TAU) * 0.075, Math.sin(i / 5 * TAU) * 0.075, 0, 0.05, 0.05, 0.022));
    f.add(boule(coeur, 0, 0, 0.02, 0.042));
  }
  const ecorce = matiere('#8a5a38', { roughness: 0.95 }), coupe = matiere('#e7c08e');
  const rondins = [];
  const places = [[0, 0], [1, 0], [2, 0], [3, 0], [0.5, 1], [1.5, 1], [2.5, 1], [1, 2], [2, 2], [1.5, 3]];
  const tas = groupe(g, -1.72, -0.2, -0.75); tas.rotation.y = 0.5;
  for (const [i, n] of places) {
    const r = groupe(tas, (i - 1.5) * 0.3, n * 0.26, 0);
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.145, 0.145, 1, 24), ecorce); c.rotation.x = Math.PI / 2; c.castShadow = c.receiveShadow = true;
    const f = new THREE.Mesh(new THREE.CircleGeometry(0.115, 24), coupe); f.position.z = 0.503;
    const cerne = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.062, 24), ecorce); cerne.position.z = 0.506;
    r.add(c, f, cerne); r.rotation.z = i * 1.7; r.visible = false; r.scale.setScalar(0.001); rondins.push(r);
  }
  return { g, rondins, eau };
}

function environnement(rendu) {
  const s = new THREE.Scene(); s.background = new THREE.Color('#d9e6dd');
  const l = (c, i, x, y, z, w) => { const m = new THREE.Mesh(new THREE.SphereGeometry(w, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i) })); m.position.set(x, y, z); s.add(m); };
  l('#fff2dc', 9, 5, 7, 5, 2.4); l('#cfe8ff', 3, -7, 3, 2, 2.2); l('#ffd9b0', 2.5, 0, 2, -8, 2.5); l('#9cc58a', 0.8, 0, -8, 0, 5);
  const p = new THREE.PMREMGenerator(rendu), t = p.fromScene(s, 0.06).texture; p.dispose();
  return t;
}

function creerRendu(canvas) {
  const rendu = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: false });
  rendu.toneMapping = THREE.NeutralToneMapping; rendu.toneMappingExposure = 1.02;
  rendu.shadowMap.enabled = true; rendu.shadowMap.type = THREE.PCFShadowMap;
  return rendu;
}
function creerScene(rendu) {
  const scene = new THREE.Scene(); scene.environment = environnement(rendu); scene.environmentIntensity = 0.75;
  const soleil = new THREE.DirectionalLight('#fff0d8', 2.1); soleil.position.set(3.2, 6, 4.5); soleil.castShadow = true;
  soleil.shadow.mapSize.set(1024, 1024); soleil.shadow.radius = 5; soleil.shadow.bias = -0.0006; soleil.shadow.normalBias = 0.03;
  Object.assign(soleil.shadow.camera, { left: -3, right: 3, top: 4, bottom: -2 });
  const contre = new THREE.DirectionalLight('#ffd6a3', 1.1); contre.position.set(-4, 3.5, -4);
  scene.add(soleil, contre);
  return scene;
}
function jeter(objet) {
  objet.traverse((o) => { if (o.geometry && o.geometry !== sphere) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
}

/**
 * Affiche la mascotte dans un canvas.
 * options : { decor: bool, cadrage: 'pied' | 'buste', suivre: bool }
 */
export function creerMascotte(canvas, config, options = {}) {
  const rendu = creerRendu(canvas), scene = creerScene(rendu);
  const camera = new THREE.PerspectiveCamera(27, 1, 0.1, 50);
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let m = construire(config); scene.add(m.racine);
  const d = options.decor ? decor() : null; if (d) scene.add(d.g);
  let geste = null, debut = 0, cible = { x: 0, y: 0 }, image = 0, visible = true, mort = false, part = 0, dernier = 0, prochainClin = 2;
  const regard = { x: 0, y: 0 };

  function cadrer() {
    const w = canvas.clientWidth || 300, h = canvas.clientHeight || 300, ratio = w / h;
    rendu.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); rendu.setSize(w, h, false);
    camera.aspect = ratio;
    const [hauteur, centre] = options.cadrage === 'buste' ? (config.espece === 'lapin' ? [3.05, 2.3] : [2.35, 2.02]) : d ? [4.3, 1.36] : [3.75, 1.5];
    const largeur = options.cadrage === 'buste' ? 2.3 : d ? 4.9 : 3.7;
    const t = Math.tan(camera.fov * Math.PI / 360);
    const dist = Math.max(hauteur / 2 / t, largeur / 2 / t / ratio);
    camera.position.set(0, centre + dist * (d ? 0.17 : 0.09), dist); camera.lookAt(0, centre, 0); camera.updateProjectionMatrix();
  }
  const doux = (x) => x * x * (3 - 2 * x);
  function poser(t, dt) {
    regard.x += (cible.x - regard.x) * Math.min(1, dt * 5); regard.y += (cible.y - regard.y) * Math.min(1, dt * 5);
    const souffle = Math.sin(t * 2.1);
    m.racine.position.y = 0; m.racine.rotation.set(0, 0, 0);
    m.corps.scale.set(1 - souffle * 0.006, 1 + souffle * 0.012, 1 - souffle * 0.006); m.corps.rotation.z = Math.sin(t * 0.9) * 0.016;
    m.tete.rotation.set(regard.y * 0.24 + souffle * 0.01, regard.x * 0.48, Math.sin(t * 0.75) * 0.03);
    m.bras.forEach((b, i) => { const s = i ? 1 : -1; b.rotation.set(-0.35, 0, s * (0.42 + souffle * 0.025)); });
    m.queue.rotation.y = 0.12 + Math.sin(t * 1.3) * 0.1;
    m.oreilles.forEach((o, i) => { o.rotation.x = Math.sin(t * 1.7 + i) * 0.03; });
    let clin = 1; const c = t - prochainClin;
    if (c > 0) { clin = Math.max(0.06, Math.abs(1 - c / 0.075)); if (c > 0.15) { clin = 1; prochainClin = t + 2 + Math.random() * 3.5; } }
    let joie = 0;
    if (geste) {
      const a = t - debut, duree = { saluer: 2.4, bravo: 2.6, parler: 1.6, reflechir: 2.6 }[geste], u = a / duree;
      if (u >= 1) geste = null;
      else {
        const env = doux(Math.min(1, a * 5, (duree - a) * 4));
        if (geste === 'saluer') {
          m.bras[1].rotation.z += env * 2.05 + Math.sin(a * 11) * 0.24 * env; m.bras[1].rotation.x += env * 0.35; m.tete.rotation.z -= 0.13 * env; joie = env * 0.4;
        } else if (geste === 'bravo') {
          const saut = Math.abs(Math.sin(a * 5.2)) * env; m.racine.position.y = saut * 0.48; const e = 1 - (1 - saut) * 0.05 * env; m.racine.scale.set(2 - e, e, 2 - e);
          m.bras.forEach((b, i) => { b.rotation.z += (i ? 1 : -1) * 1.95 * env; b.rotation.x += Math.sin(a * 14 + i) * 0.16 * env; }); m.queue.rotation.y += Math.sin(a * 13) * 0.24 * env; joie = env;
        } else if (geste === 'parler') { m.tete.rotation.x += Math.sin(a * 9) * 0.055 * env; m.museau.scale.y = 1 + Math.abs(Math.sin(a * 13)) * 0.09 * env; m.bras[0].rotation.z -= 0.35 * env; m.bras[1].rotation.z += 0.35 * env; }
        else if (geste === 'reflechir') { m.tete.rotation.z += 0.2 * env; m.tete.rotation.x -= 0.1 * env; m.bras[1].rotation.x -= 1.55 * env; m.bras[1].rotation.z -= 0.95 * env; }
      }
    }
    if (!geste) m.racine.scale.set(1, 1, 1);
    m.yeux.forEach((o) => { o.scale.y = clin * (1 - joie * 0.12); o.userData.sourcil.position.y = 0.29 + joie * 0.06; });
    if (d) {
      const n = Math.round(part * d.rondins.length);
      d.rondins.forEach((r, i) => { const but = i < n ? 1 : 0, e = r.scale.x + (but - r.scale.x) * Math.min(1, dt * 5); r.scale.setScalar(Math.max(0.001, e)); r.visible = e > 0.01; });
      d.eau.position.y = -0.4 + Math.sin(t * 1.1) * 0.012;
    }
  }
  const dessiner = () => rendu.render(scene, camera);
  function boucle(ms) {
    image = 0; if (mort) return;
    const t = ms / 1000, dt = Math.min(0.05, t - dernier || 0.016); dernier = t;
    poser(t, dt); dessiner();
    if (visible && !document.hidden && !calme) image = requestAnimationFrame(boucle);
  }
  const relancer = () => {
    if (mort) return;
    if (calme) { poser(0.4, 1); dessiner(); } else if (!image) image = requestAnimationFrame(boucle);
  };
  const suivre = (e) => { const r = canvas.getBoundingClientRect(); cible = { x: THREE.MathUtils.clamp((e.clientX - r.left - r.width / 2) / innerWidth * 2, -1, 1), y: THREE.MathUtils.clamp((e.clientY - r.top - r.height * 0.4) / innerHeight * 2, -1, 1) }; };
  if (!calme) addEventListener('pointermove', suivre, { passive: true });
  document.addEventListener('visibilitychange', relancer);
  const vus = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) relancer(); }); vus.observe(canvas);
  const tailles = new ResizeObserver(() => { cadrer(); poser(dernier, 0); dessiner(); relancer(); }); tailles.observe(canvas);
  cadrer(); relancer();

  return {
    jouer(nom) { if (calme) return; geste = nom; debut = performance.now() / 1000; relancer(); },
    changer(nouvelle) { scene.remove(m.racine); jeter(m.racine); m = construire(nouvelle); scene.add(m.racine); relancer(); },
    progres(p) { part = p; if (calme && d) d.rondins.forEach((r, i) => { const v = i < Math.round(p * d.rondins.length); r.visible = v; r.scale.setScalar(v ? 1 : 0.001); }); relancer(); },
    detruire() {
      mort = true; cancelAnimationFrame(image); vus.disconnect(); tailles.disconnect(); removeEventListener('pointermove', suivre); document.removeEventListener('visibilitychange', relancer);
      jeter(scene); scene.environment.dispose(); rendu.dispose(); rendu.forceContextLoss();
    },
  };
}

// Portraits fixes (listes, boutons) : un seul rendu partagé, puis une image par mascotte.
const portraits = new Map(); let atelier;
export function portrait(config, taille = 192) {
  const cle = JSON.stringify([config.espece, config.couleur, config.accessoire, config.teinte, taille]);
  if (portraits.has(cle)) return portraits.get(cle);
  if (!atelier) { const c = document.createElement('canvas'), rendu = creerRendu(c); atelier = { c, rendu, scene: creerScene(rendu) }; }
  const { c, rendu, scene } = atelier;
  rendu.setPixelRatio(1); rendu.setSize(taille, taille, false);
  const cam = new THREE.PerspectiveCamera(25, 1, 0.1, 50), haut = config.espece === 'lapin' ? 0.45 : 0;
  cam.position.set(0, 2.25 + haut, 6.1 + haut * 4); cam.lookAt(0, 2.02 + haut, 0);
  const m = construire(config); m.tete.rotation.set(0.02, -0.16, 0.05); scene.add(m.racine); rendu.render(scene, cam);
  const url = c.toDataURL('image/png'); scene.remove(m.racine); jeter(m.racine);
  portraits.set(cle, url); return url;
}
