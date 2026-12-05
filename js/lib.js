// Bibliothèques externes, chargées uniquement quand on en a besoin (versions figées).

export const CDN = {
  qrcode: 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js',
  anthropic: 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@0.137.0/+esm',
};

const loaded = new Map();

export function loadScript(src) {
  if (!loaded.has(src)) {
    loaded.set(src, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.onload = resolve;
      s.onerror = () => {
        loaded.delete(src);
        s.remove();
        reject(new Error(`Impossible de charger ${new URL(src).hostname}. Vérifiez votre connexion.`));
      };
      document.head.append(s);
    }));
  }
  return loaded.get(src);
}
