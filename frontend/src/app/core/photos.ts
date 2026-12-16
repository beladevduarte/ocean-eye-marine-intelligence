/**
 * Fotos reais das espécies, do iNaturalist. Só entram fotos com licença Creative Commons;
 * o crédito do autor e a licença aparecem junto de cada imagem.
 */
export interface SpeciesPhoto {
  url: string;
  large: string;
  author: string;
  license: string;
  page: string;
}

export const PHOTOS: Record<string, SpeciesPhoto> = {
  'Megaptera novaeangliae': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/255461843/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/255461843/large.jpg',
    author: 'Wayne and Pam Osborn',
    license: 'CC BY-NC',
    page: 'https://www.inaturalist.org/photos/255461843',
  },
  'Eubalaena australis': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/399482023/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/399482023/large.jpg',
    author: 'Oregon State University',
    license: 'CC BY-SA',
    page: 'https://www.inaturalist.org/photos/399482023',
  },
  'Physeter macrocephalus': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/255460036/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/255460036/large.jpg',
    author: 'Wayne and Pam Osborn',
    license: 'CC BY-NC',
    page: 'https://www.inaturalist.org/photos/255460036',
  },
  'Orcinus orca': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/363511814/medium.jpeg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/363511814/large.jpeg',
    author: 'Martín Acosta Albarracín',
    license: 'CC BY',
    page: 'https://www.inaturalist.org/photos/363511814',
  },
  'Tursiops truncatus': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/186561621/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/186561621/large.jpg',
    author: 'Laurent Bouveret',
    license: 'CC BY-SA',
    page: 'https://www.inaturalist.org/photos/186561621',
  },
  'Sotalia guianensis': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/110630841/medium.jpeg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/110630841/large.jpeg',
    author: 'Jakob Fahr',
    license: 'CC BY-NC',
    page: 'https://www.inaturalist.org/photos/110630841',
  },
  'Pontoporia blainvillei': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/366103394/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/366103394/large.jpg',
    author: 'Victoria Ulman',
    license: 'CC BY-SA',
    page: 'https://www.inaturalist.org/photos/366103394',
  },
  'Trichechus manatus': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/17174106/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/17174106/large.jpg',
    author: 'U.S. Fish and Wildlife Service Headquarters',
    license: 'CC BY',
    page: 'https://www.inaturalist.org/photos/17174106',
  },
  'Rhincodon typus': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/229381770/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/229381770/large.jpg',
    author: 'Daniel Benák',
    license: 'CC BY',
    page: 'https://www.inaturalist.org/photos/229381770',
  },
  'Sphyrna lewini': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/86555463/medium.jpeg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/86555463/large.jpeg',
    author: 'Kris Mikael Krister',
    license: 'CC BY',
    page: 'https://www.inaturalist.org/photos/86555463',
  },
  'Mobula birostris': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/84538845/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/84538845/large.jpg',
    author: 'Stevelaycock21',
    license: 'CC BY-SA',
    page: 'https://www.inaturalist.org/photos/84538845',
  },
  'Chelonia mydas': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/160686955/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/160686955/large.jpg',
    author: 'Paul Asman and Jill Lenoble',
    license: 'CC BY',
    page: 'https://www.inaturalist.org/photos/160686955',
  },
  'Caretta caretta': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/355273645/medium.jpeg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/355273645/large.jpeg',
    author: 'Radu Teodoreanu',
    license: 'CC BY',
    page: 'https://www.inaturalist.org/photos/355273645',
  },
  'Dermochelys coriacea': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/32807091/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/32807091/large.jpg',
    author: 'Bill Levine',
    license: 'CC BY',
    page: 'https://www.inaturalist.org/photos/32807091',
  },
  'Eretmochelys imbricata': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/464186508/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/464186508/large.jpg',
    author: 'B.navez',
    license: 'CC BY-SA',
    page: 'https://www.inaturalist.org/photos/464186508',
  },
  'Epinephelus itajara': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/8000663/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/8000663/large.jpg',
    author: 'LASZLO ILYES from Cleveland, Ohio, USA',
    license: 'CC BY',
    page: 'https://www.inaturalist.org/photos/8000663',
  },
  'Spheniscus magellanicus': {
    url: 'https://inaturalist-open-data.s3.amazonaws.com/photos/4115244/medium.jpg',
    large: 'https://inaturalist-open-data.s3.amazonaws.com/photos/4115244/large.jpg',
    author: 'John Barkla',
    license: 'CC BY',
    page: 'https://www.inaturalist.org/photos/4115244',
  },
};

export function photoOf(scientificName: string): SpeciesPhoto | null {
  return PHOTOS[scientificName] ?? null;
}
