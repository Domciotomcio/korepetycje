// Whiteboard – nieskończone płótno z rysowaniem, kształtami, tekstem i obrazami.
// Tablica zapisuje się przy uczniu jako "<nazwa>.tablica.json" (edytowalna)
// oraz "<nazwa>.tablica.png" (gotowy obraz do wysłania).
(function () {
  'use strict';

  const COLORS = ['#111827', '#dc2626', '#2563eb', '#16a34a', '#f59e0b', '#7c3aed', '#ffffff'];
  const WIDTHS = [2, 4, 8, 14];
  const DOTS = [3, 5, 8, 12];
  const TEXT_SIZES = [20, 30, 46, 68];
  const FONT = 'system-ui, "Segoe UI", sans-serif';
  const TOOLS = [
    ['select', '↖', 'Zaznacz i przesuń (V)'],
    ['hand', '✋', 'Przesuwanie widoku (lub spacja + przeciągnięcie)'],
    ['pen', '✏️', 'Pióro (P)'],
    ['hl', '🖍️', 'Zakreślacz (M)'],
    ['eraser', '🧽', 'Gumka – usuwa cały element (E)'],
    ['line', '／', 'Linia (L), z Shift co 15°'],
    ['arrow', '➜', 'Strzałka (A)'],
    ['rect', '▭', 'Prostokąt (R), z Shift kwadrat'],
    ['ellipse', '◯', 'Elipsa (O), z Shift koło'],
    ['text', 'T', 'Tekst (T)'],
  ];
  const KEYS = { v: 'select', p: 'pen', m: 'hl', e: 'eraser', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse', t: 'text' };

  const CSS = `
.wb{position:fixed;inset:0;z-index:15;background:#e9edf3;display:flex;flex-direction:column;font:14px system-ui,"Segoe UI",sans-serif;color:#1f2430}
.wb-bar{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 10px;background:#fff;border-bottom:1px solid #e1e4e8}
.wb-bar button,.wb-bar select{font:inherit;border:1px solid #e1e4e8;background:#fff;border-radius:8px;padding:5px 9px;cursor:pointer;color:inherit}
.wb-bar button:hover{background:#f0f2f5}
.wb-bar button.on{background:#dbe7ff;border-color:#2f6fed}
.wb-bar button:disabled{opacity:.4;cursor:default}
.wb-bar button.primary{background:#2f6fed;border-color:#2f6fed;color:#fff}
.wb-bar button.primary:hover{background:#2459c4}
.wb-sep{width:1px;height:24px;background:#e1e4e8;margin:0 4px}
.wb-title{border:1px solid #e1e4e8;border-radius:8px;padding:5px 9px;font:inherit;width:210px}
.wb-bar button.wb-sw{width:24px;height:24px;border-radius:50%;padding:0;border:2px solid #fff;box-shadow:0 0 0 1px #c5cbd5}
.wb-bar button.wb-sw.on{box-shadow:0 0 0 2px #2f6fed;background-clip:padding-box}
.wb-bar button.wb-wd{width:32px;display:inline-flex;align-items:center;justify-content:center}
.wb-wd i{display:block;background:#1f2430;border-radius:50%}
.wb-stage{position:relative;flex:1;overflow:hidden}
.wb-stage canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none;background:#fff;display:block}
.wb-ta{position:absolute;margin:0;padding:0 2px;border:1px dashed #2f6fed;background:rgba(255,255,255,.85);outline:none;resize:none;overflow:hidden;font-family:system-ui,"Segoe UI",sans-serif;line-height:1.25;white-space:pre;min-width:60px;border-radius:0}
.wb-status{color:#6b7280;font-size:13px;margin-left:auto}
.wb-status.err{color:#dc2626}
.wb-modal{position:absolute;inset:0;background:rgba(15,18,25,.5);display:flex;align-items:center;justify-content:center;z-index:5}
.wb-modal>div{background:#fff;border-radius:12px;padding:16px;max-width:760px;width:92%;max-height:80%;overflow:auto}
.wb-pick{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;margin-top:10px}
.wb-pick button{padding:0;overflow:hidden;border-radius:8px;display:flex;flex-direction:column;text-align:left;border:1px solid #e1e4e8;background:#fff;cursor:pointer;font:inherit}
.wb-pick img{width:100%;height:90px;object-fit:cover}
.wb-pick span{font-size:12px;padding:4px 6px;word-break:break-all}
.wb-menu-wrap{position:relative;display:inline-flex}
.wb-bar .wb-menu{display:none;position:absolute;top:100%;right:0;margin-top:4px;flex-direction:column;min-width:170px;background:#fff;border:1px solid #e1e4e8;border-radius:10px;padding:4px;box-shadow:0 6px 20px rgba(0,0,0,.12);z-index:20}
.wb-bar .wb-menu.open{display:flex}
.wb-bar .wb-menu button{border:0;border-radius:6px;text-align:left;width:100%;background:none;padding:7px 10px;color:#1f2430}
.wb-bar .wb-menu button:hover{background:#f0f2f5}`;

  function el(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e[k] = v;
    }
    for (const k of kids) e.append(k);
    return e;
  }
  const uid = () => Math.random().toString(36).slice(2, 10);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const fileUrl = (sid, n) => `/pliki/${sid}/${encodeURIComponent(n)}`;
  const sanitize = n => String(n || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim().replace(/^\.+/, '').slice(0, 100);
  const pad2 = n => String(n).padStart(2, '0');
  function defaultTitle() {
    const d = new Date();
    return `Tablica ${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}-${pad2(d.getMinutes())}`;
  }
  function distSeg(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
    let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }
  const mctx = document.createElement('canvas').getContext('2d');
  function measureText(o) {
    mctx.font = `${o.size}px ${FONT}`;
    const lines = o.text.split('\n');
    return { w: Math.max(...lines.map(l => mctx.measureText(l).width), 10), h: lines.length * o.size * 1.25 };
  }
  function bounds(o) {
    switch (o.t) {
      case 'pen': case 'hl': {
        let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
        for (let i = 0; i < o.pts.length; i += 2) {
          x1 = Math.min(x1, o.pts[i]); x2 = Math.max(x2, o.pts[i]);
          y1 = Math.min(y1, o.pts[i + 1]); y2 = Math.max(y2, o.pts[i + 1]);
        }
        const r = (o.t === 'hl' ? o.w * 3 : o.w) / 2;
        return { x1: x1 - r, y1: y1 - r, x2: x2 + r, y2: y2 + r };
      }
      case 'line': case 'arrow': case 'rect': case 'ellipse': {
        const r = o.w / 2;
        return { x1: Math.min(o.x1, o.x2) - r, y1: Math.min(o.y1, o.y2) - r, x2: Math.max(o.x1, o.x2) + r, y2: Math.max(o.y1, o.y2) + r };
      }
      case 'text': { const m = measureText(o); return { x1: o.x, y1: o.y, x2: o.x + m.w, y2: o.y + m.h }; }
      case 'img': return { x1: o.x, y1: o.y, x2: o.x + o.w, y2: o.y + o.h };
    }
  }
  function hit(o, x, y, tol) {
    switch (o.t) {
      case 'pen': case 'hl': {
        const r = (o.t === 'hl' ? o.w * 3 : o.w) / 2 + tol, p = o.pts;
        if (p.length <= 2) return Math.hypot(x - p[0], y - p[1]) <= r;
        for (let i = 0; i < p.length - 2; i += 2) if (distSeg(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= r) return true;
        return false;
      }
      case 'line': case 'arrow': return distSeg(x, y, o.x1, o.y1, o.x2, o.y2) <= o.w / 2 + tol;
      case 'rect': {
        const r = o.w / 2 + tol, a = Math.min(o.x1, o.x2), b = Math.min(o.y1, o.y2), c = Math.max(o.x1, o.x2), d = Math.max(o.y1, o.y2);
        return distSeg(x, y, a, b, c, b) <= r || distSeg(x, y, c, b, c, d) <= r || distSeg(x, y, c, d, a, d) <= r || distSeg(x, y, a, d, a, b) <= r;
      }
      case 'ellipse': {
        const cx = (o.x1 + o.x2) / 2, cy = (o.y1 + o.y2) / 2;
        const a = Math.abs(o.x2 - o.x1) / 2 || 0.001, b = Math.abs(o.y2 - o.y1) / 2 || 0.001;
        const rr = Math.hypot((x - cx) / a, (y - cy) / b);
        return Math.abs(rr - 1) * Math.min(a, b) <= o.w / 2 + tol;
      }
      default: { const b = bounds(o); return x >= b.x1 - tol && x <= b.x2 + tol && y >= b.y1 - tol && y <= b.y2 + tol; }
    }
  }
  function translated(o, dx, dy) {
    const n = { ...o };
    switch (o.t) {
      case 'pen': case 'hl': n.pts = o.pts.map((v, i) => v + (i % 2 ? dy : dx)); break;
      case 'text': case 'img': n.x = o.x + dx; n.y = o.y + dy; break;
      default: n.x1 = o.x1 + dx; n.x2 = o.x2 + dx; n.y1 = o.y1 + dy; n.y2 = o.y2 + dy;
    }
    return n;
  }

  function open(opts) {
    const { studentId, studentName = '', name: existingName, imageNames = [], onClose, suggestedName } = opts;

    if (!document.getElementById('wb-css')) document.head.append(el('style', { id: 'wb-css', textContent: CSS }));
    window.__wbOpen = true;

    let title = existingName || sanitize(opts.suggestedName) || defaultTitle();
    let isNew = !existingName;
    let objs = [], sel = null, tool = 'pen', color = COLORS[0], wIdx = 1;
    let view = { x: 40, y: 40, s: 1 }, bg = 'grid';
    let undoStack = [], redoStack = [];
    let dirty = false, pngStale = false, saving = false, loadFailed = false;
    let draft = null, drag = null, textEditor = null, editingId = null, spaceDown = false;
    const imgCache = new Map();
    let dpr = window.devicePixelRatio || 1;

    // ---------- interfejs ----------
    const root = el('div', { class: 'wb' });
    const bar = el('div', { class: 'wb-bar' });
    const stage = el('div', { class: 'wb-stage' });
    const canvas = el('canvas');
    stage.append(canvas); root.append(bar, stage); document.body.append(root);
    const ctx = canvas.getContext('2d');

    const status = el('span', { class: 'wb-status' });
    const setStatus = (t, err) => { status.textContent = t; status.className = 'wb-status' + (err ? ' err' : ''); };
    const sep = () => el('span', { class: 'wb-sep' });

    const titleInput = el('input', { class: 'wb-title', value: title, placeholder: 'Nazwa tablicy', onchange: () => onTitleChange() });
    const toolBtns = {};
    for (const [id, icon, tip] of TOOLS) toolBtns[id] = el('button', { textContent: icon, title: tip, onclick: () => setTool(id) });
    const swatches = COLORS.map(c => el('button', { class: 'wb-sw', style: `background:${c}`, title: 'Kolor', onclick: () => setColor(c) }));
    const widthBtns = DOTS.map((d, i) => el('button', { class: 'wb-wd', title: 'Grubość / rozmiar tekstu', onclick: () => setWidth(i) }, el('i', { style: `width:${d}px;height:${d}px` })));
    const undoBtn = el('button', { textContent: '↶', title: 'Cofnij (Ctrl+Z)', onclick: () => undo() });
    const redoBtn = el('button', { textContent: '↷', title: 'Ponów (Ctrl+Y)', onclick: () => redo() });
    const delBtn = el('button', { textContent: '🗑', title: 'Usuń zaznaczone (Delete)', onclick: () => deleteSel() });
    const bgSel = el('select', { title: 'Tło', onchange: () => { bg = bgSel.value; markDirty(); render(); } },
      el('option', { value: 'grid', textContent: 'Kratka' }), el('option', { value: 'lines', textContent: 'Linie' }), el('option', { value: 'blank', textContent: 'Puste' }));
    const zoomLabel = el('button', { title: 'Wróć do 100%', onclick: () => { zoomTo(1); } });
    const filePicker = el('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async () => { for (const f of filePicker.files) await addImageBlob(f); filePicker.value = ''; } });

    // eksport schowany w menu, żeby nie zajmował paska narzędzi
    const exportMenu = el('div', { class: 'wb-menu' },
      el('button', { textContent: 'Pobierz PDF', title: 'Plik PDF – do wysłania uczniowi', onclick: () => { closeExport(); downloadPdf(); } }),
      el('button', { textContent: 'Pobierz PNG', onclick: () => { closeExport(); downloadPng(); } }),
      el('button', { textContent: 'Kopiuj PNG', title: 'Skopiuj obraz do schowka', onclick: () => { closeExport(); copyPng(); } }));
    const exportBtn = el('button', { textContent: 'Eksport ▾', title: 'Pobierz lub skopiuj tablicę', onclick: () => exportMenu.classList.toggle('open') });
    const exportWrap = el('span', { class: 'wb-menu-wrap' }, exportBtn, exportMenu);
    function closeExport() { exportMenu.classList.remove('open'); }
    // zamknij menu po kliknięciu poza nim (bez zamykania przy najechaniu)
    const onDocClick = e => { if (!exportWrap.contains(e.target)) closeExport(); };
    document.addEventListener('click', onDocClick);

    bar.append(
      el('button', { textContent: '← Wróć', onclick: () => closeBoard() }),
      titleInput, sep(),
      ...Object.values(toolBtns), sep(),
      ...swatches, sep(), ...widthBtns, sep(),
      undoBtn, redoBtn, delBtn, sep(),
      bgSel, sep(),
      el('button', { textContent: '−', title: 'Pomniejsz', onclick: () => zoomAt(1 / 1.25) }), zoomLabel,
      el('button', { textContent: '+', title: 'Powiększ', onclick: () => zoomAt(1.25) }),
      el('button', { textContent: 'Dopasuj', title: 'Pokaż całą zawartość', onclick: () => fit() }), sep(),
      el('button', { textContent: '🖼 Wstaw z plików', title: 'Wstaw obraz z plików ucznia', onclick: () => pickFromFiles() }),
      el('button', { textContent: '📎 Wstaw obraz', title: 'Wstaw obraz z dysku (albo wklej Ctrl+V / przeciągnij)', onclick: () => filePicker.click() }), filePicker, sep(),
      exportWrap, sep(),
      el('button', { class: 'primary', textContent: 'Zapisz', title: 'Zapisz (Ctrl+S)', onclick: () => save({ png: true, wait: true }) }),
      status);

    // ---------- stan i historia ----------
    const snap = () => objs.map(o => ({ ...o }));
    function markDirty() { dirty = true; pngStale = true; setStatus('Niezapisane zmiany'); }
    function pushHistory() { undoStack.push(snap()); if (undoStack.length > 100) undoStack.shift(); redoStack = []; markDirty(); updateUI(); }
    function undo() { if (!undoStack.length) return; redoStack.push(snap()); objs = undoStack.pop(); sel = null; markDirty(); updateUI(); render(); }
    function redo() { if (!redoStack.length) return; undoStack.push(snap()); objs = redoStack.pop(); sel = null; markDirty(); updateUI(); render(); }
    const getSel = () => objs.find(o => o.id === sel) || null;
    function replaceObj(n) { const i = objs.findIndex(o => o.id === n.id); if (i >= 0) objs[i] = n; }
    function deleteSel() { const o = getSel(); if (!o) return; pushHistory(); objs = objs.filter(x => x.id !== o.id); sel = null; updateUI(); render(); }

    function setTool(t) { if (textEditor) commitText(); tool = t; if (t !== 'select') sel = null; updateUI(); render(); }
    function setColor(c) {
      color = c; const o = getSel();
      if (o && o.t !== 'img') { pushHistory(); const n = { ...o, c }; replaceObj(n); }
      updateUI(); render();
    }
    function setWidth(i) {
      wIdx = i; const o = getSel();
      if (o && o.t !== 'img') { pushHistory(); replaceObj(o.t === 'text' ? { ...o, size: TEXT_SIZES[i] } : { ...o, w: WIDTHS[i] }); }
      updateUI(); render();
    }
    function updateUI() {
      for (const id in toolBtns) toolBtns[id].classList.toggle('on', id === tool);
      swatches.forEach((b, i) => b.classList.toggle('on', COLORS[i] === color));
      widthBtns.forEach((b, i) => b.classList.toggle('on', i === wIdx));
      undoBtn.disabled = !undoStack.length; redoBtn.disabled = !redoStack.length; delBtn.disabled = !sel;
      zoomLabel.textContent = Math.round(view.s * 100) + '%';
      canvas.style.cursor = spaceDown || tool === 'hand' ? 'grab' : tool === 'select' ? 'default' : tool === 'text' ? 'text' : tool === 'eraser' ? 'cell' : 'crosshair';
    }

    // ---------- obrazy ----------
    function getImg(o) {
      let im = imgCache.get(o.id);
      if (!im) { im = new Image(); im.onload = () => render(); im.src = o.src; imgCache.set(o.id, im); }
      return im;
    }
    function loadImg(src) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Nie da się wczytać obrazu')); im.src = src; }); }
    async function blobToDataUrl(blob) {
      const objUrl = URL.createObjectURL(blob);
      try {
        const im = await loadImg(objUrl);
        const max = 1800, k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
        return c.toDataURL(blob.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92);
      } finally { URL.revokeObjectURL(objUrl); }
    }
    function viewCenter() { return { x: (stage.clientWidth / 2 - view.x) / view.s, y: (stage.clientHeight / 2 - view.y) / view.s }; }
    async function addImageBlob(blob, at) {
      try {
        const src = await blobToDataUrl(blob);
        const im = await loadImg(src);
        const maxW = (stage.clientWidth * 0.7) / view.s;
        let w = im.naturalWidth, h = im.naturalHeight;
        if (w > maxW) { h = h * maxW / w; w = maxW; }
        const c = at || viewCenter();
        pushHistory();
        const o = { id: uid(), t: 'img', x: c.x - w / 2, y: c.y - h / 2, w, h, src };
        imgCache.set(o.id, im); objs.push(o);
        tool = 'select'; sel = o.id; updateUI(); render();
      } catch (e) { setStatus('Błąd obrazu: ' + e.message, true); }
    }
    function pickFromFiles() {
      if (!imageNames.length) { setStatus('Uczeń nie ma jeszcze żadnych obrazów w plikach', true); return; }
      const modal = el('div', { class: 'wb-modal', onclick: e => { if (e.target === modal) modal.remove(); } });
      const grid = el('div', { class: 'wb-pick' });
      for (const n of imageNames) {
        grid.append(el('button', { onclick: async () => {
          modal.remove();
          const r = await fetch(fileUrl(studentId, n)); await addImageBlob(await r.blob());
        } }, el('img', { src: fileUrl(studentId, n), loading: 'lazy' }), el('span', { textContent: n })));
      }
      modal.append(el('div', {}, el('b', { textContent: 'Wstaw obraz z plików ucznia' }), grid));
      root.append(modal);
    }

    // ---------- rysowanie ----------
    function drawBg(c, x, y, w, h, s) {
      if (bg === 'blank') return;
      c.save(); c.lineWidth = 1 / s;
      if (bg === 'grid') {
        const step = 30;
        if (step * s >= 6) {
          for (let gx = Math.floor(x / step); gx * step <= x + w; gx++) { c.strokeStyle = gx % 5 === 0 ? '#c3d0e2' : '#e3eaf4'; c.beginPath(); c.moveTo(gx * step, y); c.lineTo(gx * step, y + h); c.stroke(); }
          for (let gy = Math.floor(y / step); gy * step <= y + h; gy++) { c.strokeStyle = gy % 5 === 0 ? '#c3d0e2' : '#e3eaf4'; c.beginPath(); c.moveTo(x, gy * step); c.lineTo(x + w, gy * step); c.stroke(); }
        }
      } else {
        const step = 40; c.strokeStyle = '#d5deec';
        if (step * s >= 6) for (let gy = Math.floor(y / step); gy * step <= y + h; gy++) { c.beginPath(); c.moveTo(x, gy * step); c.lineTo(x + w, gy * step); c.stroke(); }
      }
      c.restore();
    }
    function drawObj(c, o) {
      c.save();
      c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = o.c; c.fillStyle = o.c; c.lineWidth = o.w;
      switch (o.t) {
        case 'pen': case 'hl': {
          if (o.t === 'hl') { c.globalAlpha = 0.35; c.lineWidth = o.w * 3; }
          const p = o.pts; c.beginPath(); c.moveTo(p[0], p[1]);
          if (p.length <= 2) c.lineTo(p[0] + 0.01, p[1]);
          else {
            for (let i = 2; i < p.length - 2; i += 2) c.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
            c.lineTo(p[p.length - 2], p[p.length - 1]);
          }
          c.stroke(); break;
        }
        case 'line': case 'arrow': {
          c.beginPath(); c.moveTo(o.x1, o.y1); c.lineTo(o.x2, o.y2); c.stroke();
          if (o.t === 'arrow') {
            const a = Math.atan2(o.y2 - o.y1, o.x2 - o.x1), L = Math.max(14, o.w * 4);
            c.beginPath(); c.moveTo(o.x2 - L * Math.cos(a - 0.5), o.y2 - L * Math.sin(a - 0.5)); c.lineTo(o.x2, o.y2); c.lineTo(o.x2 - L * Math.cos(a + 0.5), o.y2 - L * Math.sin(a + 0.5)); c.stroke();
          }
          break;
        }
        case 'rect': c.strokeRect(Math.min(o.x1, o.x2), Math.min(o.y1, o.y2), Math.abs(o.x2 - o.x1), Math.abs(o.y2 - o.y1)); break;
        case 'ellipse':
          c.beginPath(); c.ellipse((o.x1 + o.x2) / 2, (o.y1 + o.y2) / 2, Math.abs(o.x2 - o.x1) / 2, Math.abs(o.y2 - o.y1) / 2, 0, 0, Math.PI * 2); c.stroke(); break;
        case 'text': {
          c.font = `${o.size}px ${FONT}`; c.textBaseline = 'top';
          o.text.split('\n').forEach((l, i) => c.fillText(l, o.x, o.y + i * o.size * 1.25)); break;
        }
        case 'img': {
          const im = getImg(o);
          if (im.complete && im.naturalWidth) c.drawImage(im, o.x, o.y, o.w, o.h);
          else { c.fillStyle = '#e5e7eb'; c.fillRect(o.x, o.y, o.w, o.h); }
          break;
        }
      }
      c.restore();
    }

    let rafPending = false;
    function render() { if (!rafPending) { rafPending = true; requestAnimationFrame(() => { rafPending = false; paint(); }); } }
    function paint() {
      const W = canvas.clientWidth, H = canvas.clientHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
      ctx.save(); ctx.translate(view.x, view.y); ctx.scale(view.s, view.s);
      drawBg(ctx, -view.x / view.s, -view.y / view.s, W / view.s, H / view.s, view.s);
      for (const o of objs) if (o.id !== editingId) drawObj(ctx, o);
      if (draft) drawObj(ctx, draft);
      const so = getSel();
      if (so && so.id !== editingId) {
        const b = bounds(so), s = view.s, m = 4 / s;
        ctx.save(); ctx.strokeStyle = '#2f6fed'; ctx.lineWidth = 1.5 / s; ctx.setLineDash([6 / s, 4 / s]);
        ctx.strokeRect(b.x1 - m, b.y1 - m, b.x2 - b.x1 + 2 * m, b.y2 - b.y1 + 2 * m);
        if (so.t === 'img') { ctx.setLineDash([]); ctx.fillStyle = '#2f6fed'; ctx.fillRect(so.x + so.w - 5 / s, so.y + so.h - 5 / s, 10 / s, 10 / s); }
        ctx.restore();
      }
      ctx.restore();
    }
    function resize() {
      dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(stage.clientWidth * dpr));
      canvas.height = Math.max(1, Math.round(stage.clientHeight * dpr));
      render();
    }
    const ro = new ResizeObserver(resize); ro.observe(stage);

    // ---------- widok ----------
    function zoomAt(f, cx = stage.clientWidth / 2, cy = stage.clientHeight / 2) {
      const ns = Math.max(0.1, Math.min(5, view.s * f)), k = ns / view.s;
      view.x = cx - (cx - view.x) * k; view.y = cy - (cy - view.y) * k; view.s = ns; updateUI(); render();
    }
    function zoomTo(s) { zoomAt(s / view.s); }
    function allBounds() {
      if (!objs.length) return null;
      let b = null;
      for (const o of objs) { const x = bounds(o); b = b ? { x1: Math.min(b.x1, x.x1), y1: Math.min(b.y1, x.y1), x2: Math.max(b.x2, x.x2), y2: Math.max(b.y2, x.y2) } : x; }
      return b;
    }
    function fit() {
      const b = allBounds(), W = stage.clientWidth, H = stage.clientHeight;
      if (!b) { view = { x: 40, y: 40, s: 1 }; }
      else {
        const s = Math.max(0.1, Math.min(1.5, Math.min(W / (b.x2 - b.x1 + 80), H / (b.y2 - b.y1 + 80))));
        view = { s, x: W / 2 - (b.x1 + b.x2) / 2 * s, y: H / 2 - (b.y1 + b.y2) / 2 * s };
      }
      updateUI(); render();
    }

    // ---------- wskaźnik ----------
    const toWorld = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - view.x) / view.s, y: (e.clientY - r.top - view.y) / view.s }; };
    const topHit = (x, y, tol) => { for (let i = objs.length - 1; i >= 0; i--) if (hit(objs[i], x, y, tol)) return objs[i]; return null; };

    canvas.addEventListener('pointerdown', e => {
      if (e.button === 2) return;
      if (textEditor) commitText();
      canvas.setPointerCapture(e.pointerId);
      const p = toWorld(e), tol = 6 / view.s;
      if (tool === 'hand' || e.button === 1 || spaceDown) { drag = { k: 'pan', sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y }; canvas.style.cursor = 'grabbing'; return; }
      switch (tool) {
        case 'select': {
          const so = getSel();
          if (so && so.t === 'img' && Math.abs(p.x - (so.x + so.w)) <= 10 / view.s && Math.abs(p.y - (so.y + so.h)) <= 10 / view.s) { drag = { k: 'resize', orig: { ...so }, moved: false }; return; }
          const h = topHit(p.x, p.y, tol); sel = h ? h.id : null;
          if (h) drag = { k: 'move', orig: { ...h }, sx: p.x, sy: p.y, moved: false };
          updateUI(); render(); break;
        }
        case 'pen': case 'hl':
          draft = { id: uid(), t: tool, pts: [p.x, p.y], c: color, w: WIDTHS[wIdx] }; drag = { k: 'draw' }; render(); break;
        case 'line': case 'arrow': case 'rect': case 'ellipse':
          draft = { id: uid(), t: tool, x1: p.x, y1: p.y, x2: p.x, y2: p.y, c: color, w: WIDTHS[wIdx] }; drag = { k: 'shape' }; render(); break;
        case 'eraser': drag = { k: 'erase', done: false }; eraseAt(p, drag); break;
        case 'text': drag = { k: 'text', p }; break;
      }
    });

    function eraseAt(p, d) {
      const tol = (8 + WIDTHS[wIdx]) / view.s;
      const gone = objs.filter(o => hit(o, p.x, p.y, tol));
      if (!gone.length) return;
      if (!d.done) { pushHistory(); d.done = true; }
      objs = objs.filter(o => !gone.includes(o));
      if (sel && !objs.some(o => o.id === sel)) sel = null;
      updateUI(); render();
    }

    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      if (drag.k === 'pan') { view.x = drag.vx + e.clientX - drag.sx; view.y = drag.vy + e.clientY - drag.sy; render(); return; }
      const p = toWorld(e);
      switch (drag.k) {
        case 'draw': {
          const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
          for (const ev of (evs.length ? evs : [e])) {
            const q = toWorld(ev), n = draft.pts.length;
            if (Math.hypot(q.x - draft.pts[n - 2], q.y - draft.pts[n - 1]) * view.s >= 1) draft.pts.push(q.x, q.y);
          }
          render(); break;
        }
        case 'shape': {
          let x2 = p.x, y2 = p.y; const dx = x2 - draft.x1, dy = y2 - draft.y1;
          if (e.shiftKey) {
            if (draft.t === 'line' || draft.t === 'arrow') {
              const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12), L = Math.hypot(dx, dy);
              x2 = draft.x1 + L * Math.cos(a); y2 = draft.y1 + L * Math.sin(a);
            } else { const m = Math.max(Math.abs(dx), Math.abs(dy)); x2 = draft.x1 + Math.sign(dx || 1) * m; y2 = draft.y1 + Math.sign(dy || 1) * m; }
          }
          draft.x2 = x2; draft.y2 = y2; render(); break;
        }
        case 'erase': eraseAt(p, drag); break;
        case 'move': {
          const dx = p.x - drag.sx, dy = p.y - drag.sy;
          if (!drag.moved) { if (Math.hypot(dx, dy) * view.s < 3) return; drag.moved = true; pushHistory(); }
          replaceObj(translated(drag.orig, dx, dy)); render(); break;
        }
        case 'resize': {
          const o = drag.orig;
          if (!drag.moved) { drag.moved = true; pushHistory(); }
          const w = Math.max(20, p.x - o.x); replaceObj({ ...o, w, h: w * o.h / o.w }); render(); break;
        }
      }
    });

    function endPointer() {
      if (!drag) return;
      const d = drag; drag = null; updateUI();
      if (d.k === 'draw' && draft) { pushHistory(); objs.push(draft); draft = null; render(); }
      else if (d.k === 'shape' && draft) {
        const len = Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1);
        if (len * view.s > 4) { pushHistory(); objs.push(draft); }
        draft = null; render();
      } else if (d.k === 'text') {
        const p = d.p, h = topHit(p.x, p.y, 6 / view.s);
        setTimeout(() => openTextEditor(h && h.t === 'text' ? h.x : p.x, h && h.t === 'text' ? h.y : p.y, h && h.t === 'text' ? h : null), 0);
      }
    }
    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);
    canvas.addEventListener('dblclick', e => {
      const p = toWorld(e), h = topHit(p.x, p.y, 6 / view.s);
      if (h && h.t === 'text') { sel = h.id; openTextEditor(h.x, h.y, h); }
    });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { const r = canvas.getBoundingClientRect(); zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - r.left, e.clientY - r.top); }
      else { view.x -= e.deltaX; view.y -= e.deltaY; render(); }
    }, { passive: false });

    // ---------- tekst ----------
    function openTextEditor(x, y, obj) {
      if (textEditor) commitText();
      const size = obj ? obj.size : TEXT_SIZES[wIdx];
      const ta = el('textarea', { class: 'wb-ta', value: obj ? obj.text : '', wrap: 'off' });
      ta.style.left = (view.x + x * view.s) + 'px'; ta.style.top = (view.y + y * view.s) + 'px';
      ta.style.fontSize = (size * view.s) + 'px'; ta.style.color = obj ? obj.c : color;
      const fitTa = () => {
        ta.style.height = '0px'; ta.style.width = '0px';
        ta.style.height = ta.scrollHeight + 'px'; ta.style.width = Math.max(60, ta.scrollWidth + 6) + 'px';
      };
      ta.addEventListener('input', fitTa);
      ta.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Escape') { cancelText(); }
        else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); commitText(); }
      });
      ta.addEventListener('blur', () => setTimeout(() => { if (textEditor && textEditor.ta === ta) commitText(); }, 0));
      stage.append(ta);
      textEditor = { ta, x, y, obj, size, color: obj ? obj.c : color };
      editingId = obj ? obj.id : null;
      fitTa(); ta.focus(); render();
    }
    function closeTextEditor() { const t = textEditor; textEditor = null; editingId = null; if (t) t.ta.remove(); render(); }
    function cancelText() { closeTextEditor(); }
    function commitText() {
      const t = textEditor; if (!t) return;
      const value = t.ta.value.replace(/\s+$/, '');
      textEditor = null; editingId = null; t.ta.remove();
      if (t.obj) {
        if (!value) { pushHistory(); objs = objs.filter(o => o.id !== t.obj.id); sel = null; }
        else if (value !== t.obj.text) { pushHistory(); replaceObj({ ...t.obj, text: value }); }
      } else if (value) {
        pushHistory(); const o = { id: uid(), t: 'text', x: t.x, y: t.y, text: value, c: t.color, size: t.size }; objs.push(o);
      }
      updateUI(); render();
    }

    // ---------- eksport ----------
    async function renderExport(maxDim = 4096) {
      const b = allBounds(); if (!b) return null;
      await Promise.all(objs.filter(o => o.t === 'img').map(o => { const im = getImg(o); return im.decode ? im.decode().catch(() => {}) : Promise.resolve(); }));
      const padd = 40, bx = b.x1 - padd, by = b.y1 - padd, bw = b.x2 - b.x1 + 2 * padd, bh = b.y2 - b.y1 + 2 * padd;
      const sc = Math.min(2, maxDim / Math.max(bw, bh));
      const c = document.createElement('canvas'); c.width = Math.ceil(bw * sc); c.height = Math.ceil(bh * sc);
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.scale(sc, sc); x.translate(-bx, -by);
      drawBg(x, bx, by, bw, bh, sc);
      for (const o of objs) drawObj(x, o);
      return c;
    }
    const toBlob = c => new Promise(r => c.toBlob(r, 'image/png'));
    async function copyPng() {
      if (textEditor) commitText();
      const c = await renderExport(); if (!c) { setStatus('Tablica jest pusta', true); return; }
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': await toBlob(c) })]); setStatus('✓ Obraz skopiowany do schowka'); }
      catch (e) { setStatus('Nie udało się skopiować: ' + e.message, true); }
    }
    async function downloadPng() {
      if (textEditor) commitText();
      const c = await renderExport(); if (!c) { setStatus('Tablica jest pusta', true); return; }
      const a = el('a', { href: URL.createObjectURL(await toBlob(c)), download: (sanitize(title) || 'tablica') + '.png' });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
    // PDF z jednym obrazem JPEG (bez zewnętrznych bibliotek)
    async function downloadPdf() {
      if (textEditor) commitText();
      const c = await renderExport(); if (!c) { setStatus('Tablica jest pusta', true); return; }
      const jpgBlob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
      const jpg = new Uint8Array(await jpgBlob.arrayBuffer());
      const W = c.width, H = c.height, pw = +(W * 0.75).toFixed(2), ph = +(H * 0.75).toFixed(2);
      const enc = new TextEncoder(); const parts = []; let len = 0; const offs = [];
      const push = d => { const u = typeof d === 'string' ? enc.encode(d) : d; parts.push(u); len += u.length; };
      const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n${body}\nendobj\n`); };
      push('%PDF-1.4\n');
      obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
      obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
      obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
      offs[4] = len;
      push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`);
      push(jpg); push('\nendstream\nendobj\n');
      const content = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
      obj(5, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
      const xref = len;
      let x = 'xref\n0 6\n0000000000 65535 f \n';
      for (let i = 1; i <= 5; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
      push(x);
      push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
      const pdf = new Blob(parts, { type: 'application/pdf' });
      const a = el('a', { href: URL.createObjectURL(pdf), download: (sanitize(title) || 'tablica') + '.pdf' });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      setStatus('✓ PDF pobrany');
    }

    // ---------- zapis ----------
    async function put(fname, blob) {
      const r = await fetch(`/api/students/${studentId}/files/${encodeURIComponent(fname)}`, { method: 'PUT', body: blob });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Błąd ' + r.status);
    }
    async function save({ png = true, wait = false } = {}) {
      if (loadFailed) return false;
      if (textEditor) commitText();
      if (saving) { if (!wait) return true; while (saving) await sleep(80); }
      saving = true; setStatus('Zapisywanie…');
      const wasDirty = dirty; dirty = false;
      try {
        if (isNew) {
          const list = await (await fetch(`/api/students/${studentId}/files`)).json();
          const taken = new Set(list.map(f => f.name.toLowerCase()));
          const base = sanitize(titleInput.value) || defaultTitle();
          let n = base, i = 2;
          while (taken.has((n + '.tablica.json').toLowerCase())) n = `${base} (${i++})`;
          title = n; titleInput.value = n; isNew = false;
        }
        await put(title + '.tablica.json', new Blob([JSON.stringify({ v: 1, bg, view, objs })], { type: 'application/json' }));
        if (png && objs.length) {
          const c = await renderExport();
          if (c) { await put(title + '.tablica.png', await toBlob(c)); pngStale = false; }
        }
        setStatus(png ? '✓ Zapisano' : '✓ Zapisano automatycznie');
        return true;
      } catch (e) { dirty = dirty || wasDirty; setStatus('Błąd zapisu: ' + e.message, true); return false; }
      finally { saving = false; }
    }
    const autosave = setInterval(() => { if (dirty && !saving && !textEditor && !(isNew && !objs.length)) save({ png: false }); }, 5000);

    async function onTitleChange() {
      const nv = sanitize(titleInput.value);
      if (isNew) { return; } // nazwa zostanie użyta przy pierwszym zapisie
      if (!nv || nv === title) { titleInput.value = title; return; }
      while (saving) await sleep(80);
      try {
        const patch = async (from, to) => {
          const r = await fetch(`/api/students/${studentId}/files/${encodeURIComponent(from)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: to }) });
          if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Błąd ' + r.status);
          return (await r.json()).name;
        };
        const newJson = await patch(title + '.tablica.json', nv + '.tablica.json');
        const base = newJson.replace(/\.tablica\.json$/, '');
        try { await patch(title + '.tablica.png', base + '.tablica.png'); } catch { /* brak PNG – pomijamy */ }
        title = base; titleInput.value = base; setStatus('✓ Zmieniono nazwę');
      } catch (e) { titleInput.value = title; setStatus('Nie udało się zmienić nazwy: ' + e.message, true); }
    }

    // ---------- wklejanie, przeciąganie, klawisze ----------
    const imagesFrom = dt => [...(dt?.files || [])].filter(f => f.type.startsWith('image/'));
    function onPaste(e) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
      const imgs = imagesFrom(e.clipboardData);
      if (!imgs.length) return;
      e.preventDefault(); imgs.forEach(f => addImageBlob(f));
    }
    stage.addEventListener('dragover', e => e.preventDefault());
    stage.addEventListener('drop', e => { e.preventDefault(); const p = toWorld(e); imagesFrom(e.dataTransfer).forEach(f => addImageBlob(f, p)); });

    function onKeyDown(e) {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === 's') { e.preventDefault(); save({ png: true, wait: true }); }
      else if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
      else if (k === 'delete' || k === 'backspace') { if (sel) { e.preventDefault(); deleteSel(); } }
      else if (k === 'escape') { sel = null; updateUI(); render(); }
      else if (k === ' ') { if (!spaceDown) { spaceDown = true; updateUI(); } e.preventDefault(); }
      else if (!mod && KEYS[k]) setTool(KEYS[k]);
    }
    function onKeyUp(e) { if (e.key === ' ') { spaceDown = false; updateUI(); } }
    function onBeforeUnload(e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } }
    window.addEventListener('paste', onPaste);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('beforeunload', onBeforeUnload);

    // ---------- zamykanie ----------
    function cleanup() {
      clearInterval(autosave); ro.disconnect(); document.removeEventListener('click', onDocClick);
      window.removeEventListener('paste', onPaste); window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp); window.removeEventListener('beforeunload', onBeforeUnload);
      root.remove(); window.__wbOpen = false;
      if (onClose) onClose();
    }
    async function closeBoard() {
      if (textEditor) commitText();
      if (!loadFailed && !(isNew && !objs.length) && (dirty || pngStale || saving)) {
        const ok = await save({ png: true, wait: true });
        if (!ok && !confirm('Nie udało się zapisać tablicy. Zamknąć mimo to (zmiany przepadną)?')) return;
      }
      cleanup();
    }

    // ---------- start ----------
    (async () => {
      if (existingName) {
        try {
          const r = await fetch(fileUrl(studentId, existingName + '.tablica.json'));
          if (!r.ok) throw new Error('Błąd ' + r.status);
          const d = await r.json();
          objs = Array.isArray(d.objs) ? d.objs : []; bg = d.bg || 'grid'; bgSel.value = bg;
          if (d.view && d.view.s) view = d.view; else fit();
          if (d.needsPng) pngStale = true; // tablica z MCP: przy zamknięciu dorobimy podgląd PNG
          titleInput.title = 'Zmień nazwę i zatwierdź Enterem';
        } catch (e) { loadFailed = true; setStatus('Nie udało się wczytać tablicy: ' + e.message, true); }
      }
      resize(); updateUI(); render();
      if (isNew) setStatus('Nowa tablica – wklej zrzut (Ctrl+V) albo zacznij rysować');
    })();
  }

  window.Whiteboard = { open };
})();
