// Links von außen (dscpln://…). Erlaubt ist nur, was in dieser Liste steht;
// alles andere öffnet die App dort, wo sie gerade ist.
const ALLOWED = ['/'];

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (ALLOWED.includes(path)) return path;
  return initial ? '/' : null;
}
