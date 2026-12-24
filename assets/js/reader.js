// Shows a PDF as a column of pages with selectable text. pdf.js is hosted here as well.
(() => {
  const holder = document.getElementById('pages');
  const note = document.getElementById('pages-note');
  const where = document.getElementById('where');
  const fail = () => { note.innerHTML = `The pages could not be shown here. <a href="${holder.dataset.pdf}">Open the PDF</a> instead.`; };
  const lib = window.pdfjsLib;
  if (!lib) return fail();
  lib.GlobalWorkerOptions.workerSrc = holder.dataset.worker;

  // isEvalSupported: false keeps fonts inside the PDF from running code (CVE-2024-4367).
  lib.getDocument({ url: holder.dataset.pdf, isEvalSupported: false, verbosity: 0 }).promise.then(async (pdf) => {
    const first = (await pdf.getPage(1)).getViewport({ scale: 1 });
    note.remove();
    const sheets = Array.from({ length: pdf.numPages }, (_, i) => {
      const sheet = document.createElement('section');
      sheet.className = 'sheet';
      sheet.dataset.page = i + 1;
      sheet.setAttribute('aria-label', `Page ${i + 1} of ${pdf.numPages}`);
      sheet.style.aspectRatio = `${first.width} / ${first.height}`;
      holder.append(sheet);
      return sheet;
    });
    const tell = (n) => { where.textContent = `Page ${n} of ${pdf.numPages}`; where.hidden = false; };
    tell(1);

    async function render(sheet) {
      if (sheet.dataset.done) return;
      sheet.dataset.done = '1';
      const page = await pdf.getPage(Number(sheet.dataset.page));
      const base = page.getViewport({ scale: 1 });
      sheet.style.aspectRatio = `${base.width} / ${base.height}`;
      const scale = sheet.clientWidth / base.width;
      const sharp = page.getViewport({ scale: scale * Math.min(devicePixelRatio || 1, 2.5) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(sharp.width);
      canvas.height = Math.floor(sharp.height);
      canvas.setAttribute('aria-hidden', 'true');
      const text = document.createElement('div');
      text.className = 'words';
      text.style.setProperty('--scale-factor', scale);
      sheet.append(canvas, text);
      page.render({ canvasContext: canvas.getContext('2d'), viewport: sharp });
      lib.renderTextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: page.getViewport({ scale }) });
    }

    const near = new IntersectionObserver((seen) => {
      for (const e of seen) if (e.isIntersecting) render(e.target);
    }, { rootMargin: '900px 0px' });
    const middle = new IntersectionObserver((seen) => {
      for (const e of seen) if (e.isIntersecting) tell(e.target.dataset.page);
    }, { rootMargin: '-45% 0px -50% 0px' });
    for (const s of sheets) { near.observe(s); middle.observe(s); }

    new ResizeObserver(() => {
      for (const t of holder.querySelectorAll('.words')) t.style.setProperty('--scale-factor', t.clientWidth / first.width);
    }).observe(holder);
  }).catch(fail);
})();
