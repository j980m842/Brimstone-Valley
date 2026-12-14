// Utility to resolve asset paths for both development and production Electron builds
// In dev: assets are served from the Vite dev server at absolute paths
// In prod: assets need to be relative to the loaded HTML file

/**
 * Resolves an asset path that works in both dev and production Electron builds.
 * @param {string} path - The asset path starting with / (e.g., '/images/heroes/Archer.webp')
 * @returns {string} - The resolved path
 */
export function getAssetPath(path) {
  // If path doesn't start with /, return as-is
  if (!path || !path.startsWith('/')) {
    return path;
  }
  
  // Production builds (Electron's file:// and web hosts that serve the game
  // from a subfolder, like GitHub Pages) need paths relative to the page.
  // In development the Vite server serves assets from the root.
  const isProdBuild = typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.PROD;
  if (typeof window !== 'undefined' && (window.location.protocol === 'file:' || isProdBuild)) {
    // Remove leading slash and make relative
    return '.' + path;
  }
  
  // In development or web, return the original path
  return path;
}

export default getAssetPath;
