// Simple file save/load helpers with JSON guards

export async function saveWorkspace(ws) {
  const blob = new Blob([JSON.stringify(ws, null, 2)], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = `${ws.id || 'workspace'}.json`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 0);
}

export async function loadWorkspace() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json';
  return new Promise((resolve, reject) => {
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) { resolve(null); return; }
      try {
        const txt = await file.text();
        // Guard against pasted markdown or non‑JSON
        const firstNonWs = (txt.match(/[^\s]/) || [''])[0];
        if (firstNonWs === '#' || firstNonWs === '<') {
          throw new Error('Selected file is not JSON.');
        }
        const data = JSON.parse(txt);
        resolve(data);
      } catch (e) { reject(e); }
    };
    input.click();
  });
}
