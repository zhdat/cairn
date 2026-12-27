/** Partage des liens et moteurs de recherche : tout ce qui demande une adresse absolue. */

const PAGES = ['/', '/decouvrir']

/** Adresse du site (ORIGIN), ou rien si elle manque ou est incorrecte. */
export function siteOrigin(origin: string | undefined): string | undefined {
  if (!origin) return
  if (/^https?:\/\/[^\s"<>&/]+$/.test(origin)) return origin
  console.warn('Partage : ORIGIN incorrect, ni image pour les liens partagés, ni référencement.')
}

/** Balises ajoutées à une page. Le reste de l'aperçu (titre, description) est écrit dans la page. */
export function shareTags(origin: string | undefined, path: string): string {
  if (!origin) return ''
  return [
    `<link rel="canonical" href="${origin}${path}" />`,
    `<meta property="og:url" content="${origin}${path}" />`,
    `<meta property="og:image" content="${origin}/partage.png" />`,
    '<meta property="og:image:type" content="image/png" />',
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="Cairn, prépare ta sortie en montagne : une trace qui monte vers un sommet" />',
    '<meta name="twitter:card" content="summary_large_image" />',
  ].join('')
}

export const robots = (origin: string) => `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`

export const sitemap = (origin: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${PAGES.map((p) => `  <url><loc>${origin}${p}</loc></url>\n`).join('')}</urlset>\n`

/** Présente la vidéo de la page « Découvrir » aux moteurs de recherche. */
export function videoTags(origin: string | undefined): string {
  if (!origin) return ''
  const video = {
    '@context': 'https://schema.org',
    '@type': 'VideoObject',
    name: 'Préparer une sortie à ski avec Cairn',
    description: 'Tracer un itinéraire, lire les pentes et le bulletin avalanche, choisir son départ : Cairn en une minute.',
    thumbnailUrl: `${origin}/cairn-video.jpg`,
    contentUrl: `${origin}/cairn.mp4`,
    uploadDate: '2026-12-27T00:00:00+01:00',
    duration: 'PT1M',
  }
  return `<script type="application/ld+json">${JSON.stringify(video)}</script>`
}
