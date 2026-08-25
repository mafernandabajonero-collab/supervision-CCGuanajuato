(() => {
  'use strict';

  const MAX_ATTENDEES = 12;
  const STORAGE_KEY = 'cedula-supervision-v2';
  const $ = (id) => document.getElementById(id);
  let previewUrl = null;

  const fields = ['unidad','otraUnidad','folio','fecha','horaInicio','horaTermino','hallazgos','areas','compromisos','buenasPracticas','seguimiento'];

  function setToday() {
    if (!$('fecha').value) {
      const d = new Date();
      const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0,10);
      $('fecha').value = local;
    }
  }

  function addAttendee(name = '', cargo = '') {
    const box = $('attendees');
    if (box.children.length >= MAX_ATTENDEES) return;
    const row = document.createElement('div');
    row.className = 'attendee-row';
    row.innerHTML = `
      <div class="row-number"></div>
      <input class="att-name" type="text" maxlength="90" placeholder="Nombre" aria-label="Nombre del asistente" value="${escapeHtml(name)}">
      <input class="att-role" type="text" maxlength="90" placeholder="Cargo" aria-label="Cargo del asistente" value="${escapeHtml(cargo)}">
      <button type="button" class="icon-btn" title="Eliminar asistente" aria-label="Eliminar asistente">×</button>`;
    row.querySelector('.icon-btn').addEventListener('click', () => {
      row.remove(); renumberAttendees(); saveDraft();
    });
    row.querySelectorAll('input').forEach(el => el.addEventListener('input', saveDraft));
    box.appendChild(row);
    renumberAttendees();
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>'"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
  }

  function renumberAttendees() {
    [...$('attendees').children].forEach((row, idx) => row.querySelector('.row-number').textContent = idx + 1);
    $('addAttendee').disabled = $('attendees').children.length >= MAX_ATTENDEES;
    $('attendeeHint').textContent = `${$('attendees').children.length} de ${MAX_ATTENDEES} filas utilizadas.`;
  }

  function selectedUnit() {
    return $('unidad').value === '__otra__' ? $('otraUnidad').value.trim() : $('unidad').value;
  }

  function formatDate(iso) {
    if (!iso) return '';
    const [y,m,d] = iso.split('-');
    return `${d}/${m}/${y}`;
  }

  function dataFromForm() {
    return {
      unidad: $('unidad').value,
      otraUnidad: $('otraUnidad').value,
      unidadFinal: selectedUnit(),
      folio: $('folio').value.trim(),
      fecha: $('fecha').value,
      horaInicio: $('horaInicio').value,
      horaTermino: $('horaTermino').value,
      hallazgos: $('hallazgos').value.trim(),
      areas: $('areas').value.trim(),
      compromisos: $('compromisos').value.trim(),
      buenasPracticas: $('buenasPracticas').value.trim(),
      seguimiento: $('seguimiento').value.trim(),
      asistentes: [...$('attendees').children].map(row => ({
        nombre: row.querySelector('.att-name').value.trim(),
        cargo: row.querySelector('.att-role').value.trim()
      })).filter(a => a.nombre || a.cargo)
    };
  }

  function saveDraft() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataFromForm()));
    $('saveStatus').textContent = 'Borrador guardado';
    clearTimeout(saveDraft.timer);
    saveDraft.timer = setTimeout(() => $('saveStatus').textContent = 'Borrador local', 1200);
    updateCounters();
  }

  function loadDraft() {
    let d;
    try { d = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch (_) { return false; }
    if (!d) return false;
    for (const id of fields) if (d[id] != null && $(id)) $(id).value = d[id];
    toggleOtherUnit();
    $('attendees').innerHTML = '';
    (d.asistentes || []).forEach(a => addAttendee(a.nombre, a.cargo));
    if (!$('attendees').children.length) { addAttendee(); addAttendee(); addAttendee(); }
    return true;
  }

  function toggleOtherUnit() {
    const show = $('unidad').value === '__otra__';
    $('otraUnidadWrap').classList.toggle('hidden', !show);
    $('otraUnidad').required = show;
  }

  function updateCounters() {
    document.querySelectorAll('[data-count-for]').forEach(el => {
      const target = $(el.dataset.countFor);
      el.textContent = target ? target.value.length : '0';
    });
  }

  function showMessage(text, error = false) {
    const el = $('message');
    el.textContent = text;
    el.classList.remove('hidden', 'error');
    if (error) el.classList.add('error');
  }

  function clearMessage() { $('message').classList.add('hidden'); }

  function validateForm() {
    clearMessage();
    const unit = selectedUnit();
    if (!unit) { showMessage('Selecciona o escribe una unidad.', true); $('unidad').focus(); return false; }
    const requiredIds = ['folio','fecha','horaInicio','horaTermino'];
    for (const id of requiredIds) {
      if (!$(id).value) { showMessage('Completa todos los datos obligatorios de la visita.', true); $(id).focus(); return false; }
    }
    if ($('horaInicio').value && $('horaTermino').value && $('horaTermino').value < $('horaInicio').value) {
      showMessage('La hora de término es anterior a la hora de inicio. Verifica los horarios.', true);
      return false;
    }
    const partial = dataFromForm().asistentes.find(a => !a.nombre || !a.cargo);
    if (partial) { showMessage('Cada asistente capturado debe tener Nombre y Cargo.', true); return false; }
    return true;
  }

  function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i=0; i<binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function cleanText(text) {
    return String(text || '')
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'")
      .replace(/[–—]/g, '-')
      .replace(/…/g, '...')
      .replace(/\u00A0/g, ' ');
  }

  function wrapText(text, font, size, maxWidth) {
    const paragraphs = cleanText(text).split(/\r?\n/);
    const lines = [];
    paragraphs.forEach((paragraph, pIndex) => {
      const words = paragraph.trim().split(/\s+/).filter(Boolean);
      if (!words.length) { lines.push(''); return; }
      let line = words.shift();
      for (const word of words) {
        const test = `${line} ${word}`;
        if (font.widthOfTextAtSize(test, size) <= maxWidth) line = test;
        else { lines.push(line); line = word; }
      }
      lines.push(line);
      if (pIndex < paragraphs.length - 1) lines.push('');
    });
    return lines;
  }

  function drawFitText(page, text, box, font, options = {}) {
    if (!text) return;
    const maxSize = options.maxSize || 9;
    const minSize = options.minSize || 6;
    const padding = options.padding ?? 7;
    const lineFactor = options.lineFactor || 1.18;
    let chosen = minSize;
    let chosenLines = [];
    for (let size=maxSize; size>=minSize; size -= 0.25) {
      const lines = wrapText(text, font, size, box.w - padding*2);
      const lineHeight = size * lineFactor;
      if (lines.length * lineHeight <= box.h - padding*2) { chosen = size; chosenLines = lines; break; }
      chosen = size; chosenLines = lines;
    }
    const lineHeight = chosen * lineFactor;
    const maxLines = Math.max(1, Math.floor((box.h - padding*2) / lineHeight));
    if (chosenLines.length > maxLines) {
      chosenLines = chosenLines.slice(0, maxLines);
      let last = chosenLines[maxLines-1];
      while (last.length && font.widthOfTextAtSize(last + '...', chosen) > box.w - padding*2) last = last.slice(0,-1);
      chosenLines[maxLines-1] = last + '...';
    }
    let y = box.y + box.h - padding - chosen;
    for (const line of chosenLines) {
      page.drawText(line, { x: box.x + padding, y, size: chosen, font });
      y -= lineHeight;
    }
  }

  async function buildPdf() {
    if (!window.PDFLib) throw new Error('No se pudo cargar el motor PDF. Conéctate a Internet una vez, recarga la aplicación y después quedará disponible sin conexión.');
    const { PDFDocument, StandardFonts } = window.PDFLib;
    const sourceBytes = base64ToBytes(window.TEMPLATE_PDF_BASE64);
    const pdfDoc = await PDFDocument.load(sourceBytes);
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const pages = pdfDoc.getPages();
    const p1 = pages[0], p2 = pages[1];
    const d = dataFromForm();

    // Página 1: datos generales.
    drawFitText(p1, d.unidadFinal, {x:165, y:528, w:184, h:60}, font, {maxSize:9, minSize:6.5, padding:6});
    drawFitText(p1, d.folio, {x:421, y:528, w:132, h:60}, font, {maxSize:10, minSize:7, padding:6});
    drawFitText(p1, formatDate(d.fecha), {x:101, y:488, w:156, h:40}, font, {maxSize:9, minSize:7, padding:6});
    drawFitText(p1, d.horaInicio, {x:322, y:488, w:75, h:40}, font, {maxSize:9, minSize:7, padding:6});
    drawFitText(p1, d.horaTermino, {x:455, y:488, w:98, h:40}, font, {maxSize:9, minSize:7, padding:6});

    // Página 1: asistentes (12 renglones).
    const rowTop = 391;
    const rowHeight = (663 - 391) / 12;
    d.asistentes.slice(0, MAX_ATTENDEES).forEach((a, i) => {
      const top = rowTop + i * rowHeight;
      const y = 792 - (top + rowHeight);
      drawFitText(p1, a.nombre, {x:51, y, w:204, h:rowHeight}, font, {maxSize:8.2, minSize:6.2, padding:4, lineFactor:1.05});
      drawFitText(p1, a.cargo, {x:255, y, w:155, h:rowHeight}, font, {maxSize:8.2, minSize:6.2, padding:4, lineFactor:1.05});
    });

    // Página 2: observaciones y comentarios.
    const rightX = 220, rightW = 333;
    drawFitText(p2, d.hallazgos,       {x:rightX, y:540, w:rightW, h:80}, font, {maxSize:9, minSize:5.5, padding:7, lineFactor:1.12});
    drawFitText(p2, d.areas,           {x:rightX, y:469, w:rightW, h:71}, font, {maxSize:9, minSize:5.5, padding:7, lineFactor:1.12});
    drawFitText(p2, d.compromisos,     {x:rightX, y:419, w:rightW, h:50}, font, {maxSize:8.5, minSize:5.5, padding:7, lineFactor:1.10});
    drawFitText(p2, d.buenasPracticas, {x:rightX, y:364, w:rightW, h:55}, font, {maxSize:8.5, minSize:5.5, padding:7, lineFactor:1.10});
    drawFitText(p2, d.seguimiento,     {x:rightX, y:309, w:rightW, h:55}, font, {maxSize:8.5, minSize:5.5, padding:7, lineFactor:1.10});

    return await pdfDoc.save();
  }

  function pdfFilename() {
    const d = dataFromForm();
    const safeUnit = cleanText(d.unidadFinal).replace(/[^a-zA-Z0-9áéíóúÁÉÍÓÚñÑ -]/g,'').replace(/\s+/g,'_').slice(0,45);
    return `Cedula_Supervision_${d.folio || 'sin_folio'}_${safeUnit || 'unidad'}.pdf`;
  }

  async function previewPdf() {
    if (!validateForm()) return;
    const btn = $('previewBtn');
    btn.disabled = true; btn.textContent = 'Generando...';
    try {
      const bytes = await buildPdf();
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = URL.createObjectURL(new Blob([bytes], {type:'application/pdf'}));
      $('pdfPreview').src = `${previewUrl}#toolbar=1&navpanes=0&view=FitH`;
      $('pdfPreview').classList.remove('hidden');
      $('previewEmpty').classList.add('hidden');
      showMessage('Vista previa actualizada. Revisa las dos páginas antes de descargar.');
    } catch (err) {
      showMessage(err.message || 'No fue posible generar la vista previa.', true);
    } finally {
      btn.disabled = false; btn.textContent = 'Vista previa';
    }
  }

  async function downloadPdf() {
    if (!validateForm()) return;
    const btn = $('generateBtn');
    btn.disabled = true; btn.textContent = 'Generando...';
    try {
      const bytes = await buildPdf();
      const blob = new Blob([bytes], {type:'application/pdf'});
      const filename = pdfFilename();
      const file = new File([blob], filename, {type:'application/pdf'});

      if (navigator.canShare && navigator.share && navigator.canShare({files:[file]})) {
        try {
          await navigator.share({files:[file], title:'Cédula de Supervisión', text:'Cédula de Supervisión de Asesoría'});
          showMessage('PDF generado. Puedes guardarlo en Archivos, imprimirlo o compartirlo desde el menú del dispositivo.');
          return;
        } catch (shareErr) {
          if (shareErr && shareErr.name === 'AbortError') {
            showMessage('PDF generado. Se canceló el menú para compartir.');
            return;
          }
        }
      }

      const url = URL.createObjectURL(blob);
      const isiOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      if (isiOS) {
        const opened = window.open(url, '_blank');
        if (!opened) location.href = url;
        showMessage('PDF generado. En iPhone/iPad se abrirá para que uses Compartir, Guardar en Archivos o Imprimir.');
        setTimeout(() => URL.revokeObjectURL(url), 60000);
      } else {
        const a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        showMessage('PDF generado correctamente. Ya está listo para abrirse o imprimirse.');
      }
    } catch (err) {
      showMessage(err.message || 'No fue posible generar el PDF.', true);
    } finally {
      btn.disabled = false; btn.textContent = 'Generar / compartir PDF';
    }
  }

  function clearAll() {
    if (!confirm('¿Deseas borrar todos los datos capturados en este formulario?')) return;
    localStorage.removeItem(STORAGE_KEY);
    $('cedulaForm').reset();
    $('attendees').innerHTML = '';
    addAttendee(); addAttendee(); addAttendee();
    setToday(); toggleOtherUnit(); updateCounters(); clearMessage();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null; $('pdfPreview').src = ''; $('pdfPreview').classList.add('hidden'); $('previewEmpty').classList.remove('hidden');
  }


  // PWA: instalación y funcionamiento offline.
  let deferredInstallPrompt = null;
  const isiOSDevice = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => navigator.serviceWorker.register('./service-worker.js').catch(() => {}));
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    $('installBtn').classList.remove('hidden');
  });

  $('installBtn').addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    $('installBtn').classList.add('hidden');
  });

  if (isiOSDevice && !isStandalone && !sessionStorage.getItem('ios-tip-hidden')) {
    $('iosInstallTip').classList.remove('hidden');
  }
  $('closeIosTip').addEventListener('click', () => {
    $('iosInstallTip').classList.add('hidden');
    sessionStorage.setItem('ios-tip-hidden','1');
  });

  $('unidad').addEventListener('change', () => { toggleOtherUnit(); saveDraft(); });
  fields.filter(id => id !== 'unidad').forEach(id => $(id).addEventListener('input', saveDraft));
  $('addAttendee').addEventListener('click', () => { addAttendee(); saveDraft(); });
  $('previewBtn').addEventListener('click', previewPdf);
  $('clearBtn').addEventListener('click', clearAll);
  $('cedulaForm').addEventListener('submit', e => { e.preventDefault(); downloadPdf(); });

  const restored = loadDraft();
  if (!restored) { addAttendee(); addAttendee(); addAttendee(); }
  setToday(); toggleOtherUnit(); updateCounters(); renumberAttendees();
})();
