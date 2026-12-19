/**
 * Prints a React-rendered DOM subtree inside a hidden same-origin iframe
 * using clone/importNode (zero window.open, zero raw HTML string injection).
 */
export function safePrintElement(element: HTMLElement | null, documentTitle = 'HisabVeda Document'): void {
  if (!element || typeof document === 'undefined') return;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const win = iframe.contentWindow;
  const doc = win?.document;
  if (!win || !doc) {
    document.body.removeChild(iframe);
    window.print();
    return;
  }

  doc.open();
  doc.write('<!doctype html><html><head></head><body></body></html>');
  doc.close();
  doc.title = documentTitle;

  // Copy active stylesheets (Tailwind/fonts) safely
  const headNodes = document.querySelectorAll('link[rel="stylesheet"], style');
  headNodes.forEach((node) => {
    try {
      doc.head.appendChild(doc.importNode(node, true));
    } catch {
      // Ignore cross-origin or non-cloneable nodes
    }
  });

  const printStyle = doc.createElement('style');
  printStyle.textContent = `
    @page { size: auto; margin: 10mm; }
    html, body { background: #ffffff !important; color: #0f172a !important; margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .hv-print-root { padding: 4mm; width: 100%; box-sizing: border-box; }
  `;
  doc.head.appendChild(printStyle);

  const wrapper = doc.createElement('div');
  wrapper.className = 'hv-print-root';
  wrapper.appendChild(doc.importNode(element, true));
  doc.body.appendChild(wrapper);

  setTimeout(() => {
    try {
      win.focus();
      win.print();
    } finally {
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 600);
    }
  }, 220);
}
