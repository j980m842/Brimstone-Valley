// Opens the Privacy Policy or Terms (static pages in public/legal, so app
// stores and game sites can link to them too).
export const LEGAL_PAGES = { privacy: './legal/privacy.html', terms: './legal/terms.html' };

export function openLegal(which) {
  const url = LEGAL_PAGES[which];
  if (!url) return;
  try {
    const w = window.open(url, '_blank', 'noopener');
    if (!w) window.location.href = url;
  } catch (e) {
    window.location.href = url;
  }
}
