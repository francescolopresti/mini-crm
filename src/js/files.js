// Salvataggio file: download nel browser, foglio di condivisione nell'app Android.
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const isApp = () => Capacitor.isNativePlatform();
const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });

export async function saveFile(name, blob) {
  name = name.replace(/[^\p{L}\p{N} ._-]+/gu, '-');
  if (isApp()) {
    const { uri } = await Filesystem.writeFile({ path: name, data: await b64(blob), directory: Directory.Cache });
    try { await Share.share({ title: name, files: [uri] }); } catch { /* condivisione annullata */ }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const saveText = (name, text, type) => saveFile(name, new Blob([text], { type }));
