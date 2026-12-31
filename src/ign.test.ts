import { afterEach, expect, it, vi } from 'vitest'
import { searchPlaces } from './ign'

afterEach(() => vi.unstubAllGlobals())

const poi = (toponym: string, city: string | null, postcode: string, score: number, at = [6, 45]) => ({
  geometry: { coordinates: at },
  properties: { _type: 'poi', toponym, name: [toponym], city: city && [city], postcode: [postcode], score },
})
const address = (type: string, name: string, city: string, postcode: string, score: number) => ({
  geometry: { coordinates: [6, 45] },
  properties: { _type: 'address', type, name, city, postcode, score },
})
const labels = async (...features: object[]) => {
  vi.stubGlobal('fetch', async () => Response.json({ features }))
  return (await searchPlaces('essai')).map((p) => p.label)
}

it('interroge aussi les adresses', async () => {
  const f = vi.fn(async (_url: string) => Response.json({ features: [] }))
  vi.stubGlobal('fetch', f)
  await searchPlaces("place de l'aravet")
  expect(new URL(f.mock.calls[0][0]).searchParams.get('index')).toBe('address,poi')
})

it('trouve une place et un numéro de rue', async () => {
  expect(await labels(
    address('street', 'Place de l’Aravet', 'La Salle-les-Alpes', '05240', 0.945),
    poi("l'Aravet", 'La Roche-de-Rame', '05310', 0.359),
  )).toEqual(['Place de l’Aravet, La Salle-les-Alpes, 05', "l'Aravet, La Roche-de-Rame, 05"])
  expect(await labels(
    poi('République', 'Grenoble', '38000', 0.9),
    address('housenumber', '10 Rue de la République', 'Grenoble', '38000', 0.97),
  )).toEqual(['10 Rue de la République, Grenoble, 38', 'République, Grenoble, 38'])
})

it('garde un sommet devant une rue du même nom', async () => {
  expect(await labels(
    address('street', 'Mont Blanc', 'Saint-Germain-sur-Renon', '01240', 0.933),
    poi('Mont Blanc', 'Chamonix-Mont-Blanc', '74400', 0.891),
  )).toEqual(['Mont Blanc, Chamonix-Mont-Blanc, 74', 'Mont Blanc, Saint-Germain-sur-Renon, 01'])
})

it('ne répète pas une commune, mais garde deux lacs homonymes', async () => {
  expect(await labels(
    poi('Grenoble', null, '38000', 1),
    address('municipality', 'Grenoble', 'Grenoble', '38000', 0.958),
  )).toEqual(['Grenoble, 38'])
  expect(await labels(poi('Lac Blanc', 'Névache', '05100', 0.85), poi('Lac Blanc', 'Névache', '05100', 0.85, [6.5, 45]))).toHaveLength(2)
})

it('ajoute un col qui manque à l’IGN, devant une rue qui lui ressemble', async () => {
  const lieu = { id: 1, kind: 'pass', name: 'Pas de la Demi-Lune', at: [5.36, 43.21], where: 'Marseille, 13', score: 1 }
  const stub = (features: object[]) => vi.stubGlobal('fetch', async (url: string) => Response.json(url.startsWith('/api/lieux') ? [lieu] : { features }))
  stub([address('street', 'Passage de la Demi-Lune', 'Mulhouse', '68100', 0.6586)])
  expect((await searchPlaces('pas de la demi lune')).map((p) => p.label)).toEqual(['Pas de la Demi-Lune, Marseille, 13', 'Passage de la Demi-Lune, Mulhouse, 68'])
  // Déjà connu de l'IGN au même endroit : une seule fois.
  stub([poi('Pas de la Demi-Lune', 'Marseille', '13008', 0.9, [5.3601, 43.2101])])
  expect(await searchPlaces('pas de la demi lune')).toHaveLength(1)
})
