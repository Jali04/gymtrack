// Nur für die Vorschau im Browser
export const clearExports = () => {};

export async function shareFile(name: string, text: string): Promise<void> {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text]));
  link.download = name;
  link.click();
}

export const pickFile = () => new Promise<Uint8Array | null>((done) => {
  const input = document.createElement('input');
  input.type = 'file';
  input.oncancel = () => done(null);
  input.onchange = async () => done(input.files?.[0] ? new Uint8Array(await input.files[0].arrayBuffer()) : null);
  input.click();
});
