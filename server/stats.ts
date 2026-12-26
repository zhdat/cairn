/** Balise lue par `src/stats.ts` ; vide si Umami n'est pas réglé, et le site ne mesure alors rien. */
export function umamiTag({ UMAMI_SCRIPT: script, UMAMI_WEBSITE_ID: website }: Record<string, string | undefined>): string {
  if (!script && !website) return ''
  if (!/^https?:\/\/[^\s"<>&]+$/.test(script ?? '') || !/^[\da-f-]{36}$/i.test(website ?? '')) {
    console.warn('Statistiques : UMAMI_SCRIPT ou UMAMI_WEBSITE_ID incorrect, rien ne sera mesuré.')
    return ''
  }
  return `<meta name="umami" data-script="${script}" data-website="${website}" />`
}
