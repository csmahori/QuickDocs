// ==UserScript==
// @name         Monkey Face Filter for OmeTV
// @namespace    monkey-filter
// @version      1.0.0
// @description  Draws a cartoon monkey face over your face before the camera video is sent.
// @match        https://ome.tv/*
// @match        https://*.ome.tv/*
// @run-at       document-start
// @inject-into  page
// @grant        none
// ==/UserScript==

(() => {
  'use strict';
  const md = navigator.mediaDevices;
  if (!md || !md.getUserMedia) return;

  const LIB = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
  const MODES = ['full', 'partial', 'off'];
  let mode = localStorage.getItem('monkeyMode') || 'full';
  if (!MODES.includes(mode)) mode = 'full';
  let status = 'loading';
  let trackerPromise;

  function loadTracker() {
    trackerPromise ||= (async () => {
      const vision = await import(LIB + '/vision_bundle.mjs');
      const files = await vision.FilesetResolver.forVisionTasks(LIB + '/wasm');
      const make = delegate => vision.FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: 'VIDEO',
        numFaces: 2,
      });
      const tracker = await make('GPU').catch(() => make('CPU'));
      status = 'ready';
      return tracker;
    })().catch(err => {
      console.error('[monkey-filter]', err);
      status = 'failed';
      trackerPromise = null;
      return null;
    });
    return trackerPromise;
  }

  const BROWN = '#6b3f22', DARK = '#3a2010', TAN = '#e8b98a';

  function oval(g, x, y, rx, ry, fill) {
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  }

  // Draws in face coordinates: origin between the eyes, unit = face width.
  function drawMonkey(g, lm, w, h, full) {
    const p = i => ({ x: lm[i].x * w, y: lm[i].y * h });
    const left = p(33), right = p(263);
    const angle = Math.atan2(right.y - left.y, right.x - left.x);
    const size = Math.hypot(p(454).x - p(234).x, p(454).y - p(234).y);
    const o = { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
    const local = i => {
      const q = p(i), dx = q.x - o.x, dy = q.y - o.y;
      return {
        x: (dx * Math.cos(angle) + dy * Math.sin(angle)) / size,
        y: (-dx * Math.sin(angle) + dy * Math.cos(angle)) / size,
      };
    };
    const nose = local(1), top = local(10), chin = local(152);
    const lipTop = local(13), lipBottom = local(14);
    const mouthL = local(61), mouthR = local(291);
    const open = Math.max(0, lipBottom.y - lipTop.y);

    g.save();
    g.translate(o.x, o.y);
    g.rotate(angle);
    g.scale(size, size);

    for (const s of [-1, 1]) {
      const y = full ? 0 : top.y - 0.05;
      oval(g, s * 0.66, y, 0.24, 0.26, BROWN);
      oval(g, s * 0.67, y, 0.15, 0.17, TAN);
    }

    if (full) {
      const cy = (top.y + chin.y) / 2 - 0.08;
      oval(g, 0, cy, 0.68, (chin.y - top.y) / 2 + 0.24, BROWN);
      for (const s of [-1, 1]) oval(g, s * 0.2, -0.01, 0.27, 0.24, TAN);
      oval(g, 0, nose.y + 0.12, 0.44, chin.y - nose.y + 0.02, TAN);
      for (const i of [[468, 33, 133], [473, 263, 362]]) {
        const a = local(i[1]), b = local(i[2]);
        const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
        const iris = lm[i[0]] ? local(i[0]) : { x, y };
        oval(g, x, y, 0.11, 0.085, '#fff');
        oval(g, iris.x, iris.y, 0.055, 0.055, DARK);
        oval(g, iris.x + 0.018, iris.y - 0.018, 0.014, 0.014, '#fff');
      }
    } else {
      oval(g, nose.x, (nose.y + chin.y) / 2, 0.36, (chin.y - nose.y) / 2 + 0.06, TAN);
    }

    oval(g, nose.x, nose.y, 0.13, 0.085, BROWN);
    for (const s of [-1, 1]) oval(g, nose.x + s * 0.05, nose.y + 0.01, 0.025, 0.035, DARK);

    const mx = (mouthL.x + mouthR.x) / 2, my = (lipTop.y + lipBottom.y) / 2;
    const half = Math.abs(mouthR.x - mouthL.x) / 2 + 0.05;
    if (open > 0.04) {
      oval(g, mx, my, half * 0.8, open / 2 + 0.02, DARK);
      oval(g, mx, my + open / 4, half * 0.45, open / 5, '#d9626b');
    } else {
      g.beginPath();
      g.moveTo(mx - half, my - 0.02);
      g.quadraticCurveTo(mx, my + 0.09, mx + half, my - 0.02);
      g.lineWidth = 0.025;
      g.lineCap = 'round';
      g.strokeStyle = DARK;
      g.stroke();
    }
    g.restore();
  }

  function cover(g, w, h, text) {
    g.fillStyle = BROWN;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.font = `${Math.round(w / 18)}px sans-serif`;
    g.fillText(text, w / 2, h / 2);
  }

  async function filtered(source) {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = new MediaStream(source.getVideoTracks());
    await video.play();

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const g = canvas.getContext('2d');
    cover(g, canvas.width, canvas.height, 'Starting filter…');

    let tracker = null;
    loadTracker().then(t => { tracker = t; });
    let lastTime = -1, faces = [], seenAt = 0;
    const out = canvas.captureStream(30);
    const track = out.getVideoTracks()[0];
    const camera = source.getVideoTracks()[0];

    const draw = () => {
      if (track.readyState === 'ended') {
        camera.stop();
        return;
      }
      setTimeout(draw, 33);
      const w = video.videoWidth, h = video.videoHeight;
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      if (mode === 'off') return g.drawImage(video, 0, 0, w, h);
      if (!tracker) {
        return cover(g, w, h, status === 'failed' ? 'Filter failed to load' : 'Starting filter…');
      }
      try {
        if (video.currentTime !== lastTime) {
          lastTime = video.currentTime;
          const found = tracker.detectForVideo(video, performance.now()).faceLandmarks;
          if (found.length) {
            faces = found;
            seenAt = performance.now();
          }
        }
        // Never show a bare face: cover the frame when tracking is lost.
        if (performance.now() - seenAt > 150) return cover(g, w, h, 'Looking for face…');
        g.drawImage(video, 0, 0, w, h);
        for (const lm of faces) drawMonkey(g, lm, w, h, mode === 'full');
      } catch (err) {
        console.error('[monkey-filter]', err);
        cover(g, w, h, 'Filter error');
      }
    };
    draw();

    const settings = camera.getSettings.bind(camera);
    track.getSettings = () => ({ ...settings(), width: canvas.width, height: canvas.height });
    camera.addEventListener('ended', () => track.stop());
    return new MediaStream([track, ...source.getAudioTracks()]);
  }

  const original = md.getUserMedia.bind(md);
  md.getUserMedia = async constraints => {
    const source = await original(constraints);
    if (!source.getVideoTracks().length) return source;
    try {
      return await filtered(source);
    } catch (err) {
      source.getTracks().forEach(t => t.stop());
      throw err;
    }
  };

  function addButton() {
    if (window !== window.top) return;
    const button = document.createElement('button');
    const label = () => { button.textContent = `🐵 ${mode}`; };
    button.style.cssText = 'position:fixed;left:8px;top:40%;z-index:2147483647;padding:10px 14px;'
      + 'border:0;border-radius:20px;background:#6b3f22;color:#fff;font:14px sans-serif';
    button.onclick = () => {
      mode = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
      localStorage.setItem('monkeyMode', mode);
      label();
    };
    label();
    document.body.appendChild(button);
  }
  if (document.body) addButton();
  else addEventListener('DOMContentLoaded', addButton);
})();
