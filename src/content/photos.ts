import type { CityId } from '../engine/types';

/**
 * Photographs of the real places, supplied as the "Ilm 1600 selected photos" pack.
 * Shown photos live in public/photos (<id>.jpg and <id>-t.jpg thumbnails).
 * Reference-only photos shaped the 3D scenes but are not shipped (see `note`).
 * Licences and credits are kept exactly as supplied; `ilmEdits` records our changes.
 */
export interface PlacePhoto {
  id: string;
  city: CityId;
  title: string;
  photographer: string;
  license: string;
  licenseUrl: string;
  source: string;
  /** Edits made when the pack was assembled. */
  packEdits: string;
  /** Shown in the game (otherwise used as a 3D reference only). */
  shown: boolean;
  /** Landmark cards that open this photo first. */
  landmarks: string[];
  w?: number;
  h?: number;
  /** Edits made for Ilm 1600. */
  ilmEdits?: string;
  note?: string;
}

export const PHOTOS: PlacePhoto[] = [
  {
    "id": "TAS01",
    "city": "tashkent",
    "title": "Chorsu Bazaar",
    "photographer": "Adam Harangozó",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Chorsu_Bazaar_in_Tashkent.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "chorsu"
    ],
    "w": 1280,
    "h": 853,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "TAS02",
    "city": "tashkent",
    "title": "Inside Chorsu Bazaar",
    "photographer": "Benjamin Goetzinger",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Inside_Chorsu_bazaar_in_Tashkent,_Uzbekistan.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "chorsu"
    ],
    "w": 1280,
    "h": 793,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "TAS03",
    "city": "tashkent",
    "title": "Kosmonavtlar ceramic portrait",
    "photographer": "Kagansky",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Tashkent_Metro,_Kosmonavtlar_Station.jpeg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": false,
    "landmarks": [],
    "note": "Reference only: the photo shows a ceramic artwork (a portrait of a real person) whose rights are separate from the photo licence. Only the tile colours and glaze were used."
  },
  {
    "id": "TAS04",
    "city": "tashkent",
    "title": "Toshkent metro station",
    "photographer": "Tim Adams",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Toshkent_station_of_Tashkent_metro_on_Uzbekistan_Line_in_Tashkent_Uzbekistan.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "metro"
    ],
    "w": 1160,
    "h": 1200,
    "ilmEdits": "cropped to the platform and train; the ceramic relief on the left is a separate artwork and was left out; resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "TAS05",
    "city": "tashkent",
    "title": "Kosmonavtlar wall medallion",
    "photographer": "Schokifaktor",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Kosmonaut_3,_Metrostation_Kosmonavtlar_in_Taschkent.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": false,
    "landmarks": [],
    "note": "Reference only: the photo shows a ceramic artwork whose rights are separate from the photo licence. Only the tile courses and glaze were used."
  },
  {
    "id": "AST01",
    "city": "astana",
    "title": "Baiterek observation tower",
    "photographer": "אמר מר",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Baiterek.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "bayterek"
    ],
    "w": 960,
    "h": 1280,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "AST03",
    "city": "astana",
    "title": "Nurzhol Boulevard",
    "photographer": "Bernard Gagnon",
    "license": "CC0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "source": "https://commons.wikimedia.org/wiki/File:Nurjol_Boulevard,_Astana.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "khan-shatyr",
      "bayterek"
    ],
    "w": 500,
    "h": 843,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "AST04",
    "city": "astana",
    "title": "Ishim River embankment",
    "photographer": "Vmenkov",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "source": "https://commons.wikimedia.org/wiki/File:Astana-Ishim-River-embankment-7797.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "ak-orda"
    ],
    "w": 1280,
    "h": 960,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "AST05",
    "city": "astana",
    "title": "Astana Tower and river traffic",
    "photographer": "Ninaras",
    "license": "CC BY 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Astana,_capital_of_Kazakhstan_06.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "ak-orda"
    ],
    "w": 1280,
    "h": 853,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "DXB01",
    "city": "dubai",
    "title": "Dubai Marina",
    "photographer": "Sudheeshthulaseedharan",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Dubai_Marina_-_Marina_Walk_View.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [],
    "w": 622,
    "h": 1280,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "DXB02",
    "city": "dubai",
    "title": "Marina Walk from railing height",
    "photographer": "88mahasalah",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0",
    "source": "https://commons.wikimedia.org/wiki/File:Marina_Walk.JPG",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [],
    "w": 1280,
    "h": 956,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "DXB03",
    "city": "dubai",
    "title": "Abra crossing Dubai Creek",
    "photographer": "Katiestockell24",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Abra_crossing_the_creek.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "souk"
    ],
    "w": 1280,
    "h": 720,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "DXB04",
    "city": "dubai",
    "title": "Dubai Creek from an abra",
    "photographer": "CT Cooper",
    "license": "Public domain",
    "licenseUrl": "https://commons.wikimedia.org/wiki/File:Dubai_Creek_from_an_abra.jpg#Licensing",
    "source": "https://commons.wikimedia.org/wiki/File:Dubai_Creek_from_an_abra.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "souk"
    ],
    "w": 1280,
    "h": 960,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "DXB05",
    "city": "dubai",
    "title": "The Walk at JBR",
    "photographer": "Fabio Achilli from Milano, Italy",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "source": "https://commons.wikimedia.org/wiki/File:The_Walk_at_JBR,_Dubai_Marina,_Dubai_(9710295763).jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": false,
    "landmarks": [],
    "note": "Reference only (paving, fountains and frontage materials); shop branding is prominent."
  },
  {
    "id": "LON01",
    "city": "london",
    "title": "Westminster Bridge in monochrome",
    "photographer": "chris.rycroft",
    "license": "CC BY 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by/2.0",
    "source": "https://commons.wikimedia.org/wiki/File:Westminster_Bridge_and_the_River_Thames.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "elizabeth-tower"
    ],
    "w": 1280,
    "h": 800,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "LON02",
    "city": "london",
    "title": "Westminster Bridge and Parliament",
    "photographer": "Adrian Pingstone (Arpingstone)",
    "license": "Public domain",
    "licenseUrl": "https://commons.wikimedia.org/wiki/File:Westminster_Bridge,_River_Thames,_London,_England.jpg#Licensing",
    "source": "https://commons.wikimedia.org/wiki/File:Westminster_Bridge,_River_Thames,_London,_England.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "elizabeth-tower"
    ],
    "w": 750,
    "h": 536,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "LON03",
    "city": "london",
    "title": "London Bridge station concourse",
    "photographer": "Rexogamer",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:London_Bridge_station_concourse_-_London_Underground_entrance.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": false,
    "landmarks": [],
    "note": "Reference only (station circulation and materials); no matching place in the game yet."
  },
  {
    "id": "LON04",
    "city": "london",
    "title": "London Bridge from the South Bank",
    "photographer": "oyxman",
    "license": "CC BY-SA 3.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/3.0/",
    "source": "https://commons.wikimedia.org/wiki/File:London_Bridge_from_South_bank.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [],
    "w": 1280,
    "h": 960,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "LON05",
    "city": "london",
    "title": "London Bridge Underground entrance",
    "photographer": "Christine Matthews",
    "license": "CC BY-SA 2.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/2.0",
    "source": "https://commons.wikimedia.org/wiki/File:London_Bridge_Underground_Station_Entrance,_London_SE1_-_geograph.org.uk_-_1303666.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": false,
    "landmarks": [],
    "note": "Reference only (brick viaduct and arched entrance); transport logos are prominent."
  },
  {
    "id": "NYC01",
    "city": "newyork",
    "title": "Brooklyn Bridge and skyline",
    "photographer": "NYC Guru",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:NYC_Skyline_Brooklyn_Bridge.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "brooklyn-bridge"
    ],
    "w": 1280,
    "h": 767,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "NYC02",
    "city": "newyork",
    "title": "Under the Brooklyn Bridge",
    "photographer": "Christian David",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Lower_Manhattan_skyline_from_under_the_Brooklyn_Bridge_deck,_New_York_City.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "brooklyn-bridge"
    ],
    "w": 1280,
    "h": 960,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "NYC03",
    "city": "newyork",
    "title": "Subway entrance and city street",
    "photographer": "Z3lvs",
    "license": "CC0",
    "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/deed.en",
    "source": "https://commons.wikimedia.org/wiki/File:Subway_entrance_and_city_street,_New_York_City.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": false,
    "landmarks": [],
    "note": "Reference only (sidewalk scale and the globe lamp post); shop branding dominates the frame."
  },
  {
    "id": "NYC04",
    "city": "newyork",
    "title": "Elevated subway station entrance",
    "photographer": "GK tramrunner RU",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:NYC_Subway_entrance.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [
      "subway"
    ],
    "w": 1234,
    "h": 700,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  },
  {
    "id": "NYC05",
    "city": "newyork",
    "title": "Manhattan Bridge from Brooklyn",
    "photographer": "Christian David",
    "license": "CC BY-SA 4.0",
    "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0",
    "source": "https://commons.wikimedia.org/wiki/File:Manhattan_Bridge_and_Lower_Manhattan_from_Brooklyn,_New_York_City.jpg",
    "packEdits": "JPEG re-encoded; long edge limited to 1800 px; framing retained.",
    "shown": true,
    "landmarks": [],
    "w": 960,
    "h": 640,
    "ilmEdits": "resized for the web (long edge 1280 px, thumbnail 320 px); JPEG re-encoded"
  }
];

/** Which photos shaped which 3D scene (by photo ID). */
export const SCENE_REFERENCES: { city: CityId; scene: string; photos: string[]; used: string }[] = [
  { city: 'tashkent', scene: 'Chorsu Bazaar', photos: ['TAS01', 'TAS02'], used: 'the shallow dome with white ribs and its turquoise and blue mosaic, the ring of tall white pointed arches with glazing, and the hall’s scale.' },
  { city: 'tashkent', scene: 'Metro station', photos: ['TAS03', 'TAS04', 'TAS05'], used: 'the glazed blue ceramic courses on the frieze (colour and glaze only; the artworks are not reproduced), the marble, and the train livery — white cars, blue cab ends, blue and green stripes.' },
  { city: 'astana', scene: 'Bayterek', photos: ['AST01'], used: 'the sheaf of white columns that pinches in and opens into a spiky crown around the gold glass sphere. Its height is the 105 m stated in the Bayterek Survey mission, which the explainer uses too.' },
  { city: 'astana', scene: 'Nurzhol Boulevard', photos: ['AST03'], used: 'flower parterres, globe lamps and blue spruces along the axis toward Khan Shatyr.' },
  { city: 'astana', scene: 'Esil embankment', photos: ['AST04', 'AST05'], used: 'granite promenades with a balustrade, white rotundas, warm-coloured towers on the far bank, and a tour boat for scale.' },
  { city: 'dubai', scene: 'Dubai Creek', photos: ['DXB03', 'DXB04'], used: 'abras with flat canopies crossing between the quays, moored dhows, and low sand-coloured buildings on the far bank.' },
  { city: 'dubai', scene: 'Dubai Marina', photos: ['DXB01', 'DXB02', 'DXB05'], used: 'a canal between closely spaced slim towers, yachts, and the railed Marina Walk with palms and pale paving.' },
  { city: 'london', scene: 'Westminster Bridge', photos: ['LON01', 'LON02'], used: 'seven green elliptical arches on stone piers beside the Elizabeth Tower, with lamps along the parapet. The river sits lower so the arches show.' },
  { city: 'london', scene: 'London Bridge', photos: ['LON04'], used: 'three concrete spans with haunched girders on granite piers.' },
  { city: 'london', scene: 'Station viaduct', photos: ['LON05', 'LON03'], used: 'brown brick railway arches, with glazed arches for the station entrance.' },
  { city: 'newyork', scene: 'Brooklyn Bridge', photos: ['NYC01', 'NYC02'], used: 'granite towers with twin pointed arches, four cables with suspenders and diagonal stays, and the dark deck truss.' },
  { city: 'newyork', scene: 'Manhattan Bridge', photos: ['NYC05'], used: 'steel towers with an arched portal and the deep deck truss, upstream of the Brooklyn Bridge.' },
  { city: 'newyork', scene: 'Subway entrance and elevated line', photos: ['NYC03', 'NYC04'], used: 'green ironwork and globe lamps, the stair opening, and an elevated line with a red-roofed station and a stair from the sidewalk.' },
];

/** Relative, so the demo build served from a sub-folder finds its photos too. */
export const photoUrl = (id: string, thumb = false) => `photos/${id}${thumb ? '-t' : ''}.jpg`;

/** The landmark's own photos first, then the rest of the city's. */
export function photosFor(city: CityId, landmark?: string): PlacePhoto[] {
  const shown = PHOTOS.filter((p) => p.shown && p.city === city);
  const own = landmark ? shown.filter((p) => p.landmarks.includes(landmark)) : [];
  return [...own, ...shown.filter((p) => !own.includes(p))];
}
export const hasOwnPhoto = (landmark: string) => PHOTOS.some((p) => p.shown && p.landmarks.includes(landmark));
