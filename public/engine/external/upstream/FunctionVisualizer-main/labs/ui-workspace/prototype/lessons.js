// labs/ui-workspace/prototype/lessons.js

export async function importLesson() {
  try {
    const [handle] = await window.showOpenFilePicker({
      types: [{ description: 'Lesson JSON', accept: { 'application/json': ['.json'] } }],
      excludeAcceptAllOption: true
    });
    const file = await handle.getFile();
    const text = await file.text();

    const trimmed = text.trim();
    if (!/^[{\[]/.test(trimmed)) {
      throw new Error(`Selected file is not JSON (starts with ${JSON.stringify(trimmed.slice(0, 16))}).`);
    }
    return JSON.parse(trimmed);
  } catch (err) {
    if (err?.name === 'AbortError') return null;
    throw err;
  }
}

export async function exportLesson(data = { name: 'Untitled Lesson', steps: [] }) {
  const handle = await window.showSaveFilePicker({
    suggestedName: 'Lesson.json',
    types: [{ description: 'Lesson JSON', accept: { 'application/json': ['.json'] } }]
  });
  const writable = await handle.createWritable();
  await writable.write(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  await writable.close();
}
