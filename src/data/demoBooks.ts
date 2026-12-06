import coverCoastalBotanicals from '../assets/images/cover_coastal_botanicals_1796529246569.jpg';
import coverMaterialCraft from '../assets/images/cover_material_craft_1796529248927.jpg';
import coverNorthernObservatory from '../assets/images/cover_northern_observatory_1796529251861.jpg';
import coverQuietLight from '../assets/images/cover_quiet_light_1796529250224.jpg';
import { paginateChapters } from '../lib/readerRules';
import type { BookPage, BookRecord, NoteFile } from '../types/ebook';

export interface SampleBookBundle {
  record: BookRecord;
  pages: BookPage[];
}

function createBundle(config: {
  id: string;
  title: string;
  author: string;
  format: 'epub' | 'pdf' | 'mobi';
  description: string;
  coverUrl: string;
  coverAccent: string;
  filePath: string;
  fileSizeBytes: number;
  currentPage: number;
  chapters: Array<{ title: string; subheading?: string; paragraphs: string[] }>;
}): SampleBookBundle {
  const { pages, toc } = paginateChapters(config.chapters, 920);
  return {
    record: {
      id: config.id,
      title: config.title,
      author: config.author,
      format: config.format,
      description: config.description,
      coverUrl: config.coverUrl,
      coverAccent: config.coverAccent,
      totalPages: pages.length,
      currentPage: Math.min(config.currentPage, Math.max(0, pages.length - 1)),
      addedAt: '2026-11-28T09:30:00.000Z',
      lastReadAt: config.currentPage > 0 ? '2026-12-04T21:15:00.000Z' : undefined,
      filePath: config.filePath,
      storageMode: 'bundled-sample',
      fileSizeBytes: config.fileSizeBytes,
      chapters: toc,
      isSample: true,
    },
    pages,
  };
}

export const SAMPLE_BOOKS: SampleBookBundle[] = [
  createBundle({
    id: 'sample_quiet_light',
    title: 'The Architecture of Quiet Light',
    author: 'Elena Vance',
    format: 'epub',
    description:
      'Spatial essays on limestone courtyards, deep window reveals, and the slow movement of daylight across silent interiors.',
    coverUrl: coverQuietLight,
    coverAccent: '#2F5D46',
    filePath: 'library/the-architecture-of-quiet-light.epub',
    fileSizeBytes: 2_480_120,
    currentPage: 2,
    chapters: [
      {
        title: 'Chapter 1: Thresholds and Shadow',
        subheading: 'ON ENTERING A ROOM BEFORE NAMING IT',
        paragraphs: [
          'Every memorable room begins long before its four walls are measured. It begins at the threshold where exterior glare yields to tempered interior calm, allowing the eye a few unhurried seconds to adjust.',
          'When limestone is cut to a matte finish rather than polished to a mirror, it refuses to shout back at the sun. Instead, it absorbs the sharpest edge of noon and releases it gradually across the floor as a warm, breathable haze.',
          'In traditional courtyard dwellings around the Mediterranean basin, architects rarely treated shadow as an absence of illumination. Shadow was sculpted with the same structural deliberation as masonry, giving weight to corners and coolness to midday thresholds.',
          'Walk through a narrow loggia at three in the afternoon and watch how the colonnade translates time into geometry. Each slender column lays an elongated bar across the travertine paving, turning the floor into a silent sundial that asks nothing of the viewer except attention.',
          'Modern glass curtain walls promised total transparency, yet they frequently erased the very intimacy that makes shelter comforting. Without solid piers to frame the view, the horizon flattens and the room loses its acoustic and visual center of gravity.',
          'A single deeply recessed aperture carved through sixty centimeters of pale plaster can illuminate an entire reading desk more generously than a wall of plate glass, because its splayed reveals soften contrast and guide brightness gently across the ceiling plane.',
        ],
      },
      {
        title: 'Chapter 2: Acoustic Stillness',
        subheading: 'MATERIAL WEIGHT AND THE SHAPE OF SILENCE',
        paragraphs: [
          'Silence in architecture is never truly empty; it is the careful tuning of reverberation so footsteps, turning pages, and distant rain remain legible without ever turning harsh.',
          'Porous lime plaster, unfinished cedar ceilings, and woven wool textiles all drink high-frequency reflections. In their presence, conversation lowers instinctively to a calmer register.',
          'Consider the reading halls of nineteenth-century civic libraries. Even when two hundred scholars occupied long oak tables, the volume of the room absorbed restless whispers into a steady, comforting murmur that sharpened concentration.',
          'When we design contemporary spaces for study, we often neglect how deeply surface texture shapes mental fatigue. A room lined solely with glossy synthetic panels bounces every clink and hum back at its inhabitants.',
          'By contrast, pairing stone underfoot with timber overhead establishes a quiet tactile dialogue. The eye senses the density of both materials before a hand ever touches them, creating an immediate sense of grounded permanence.',
          'Ultimately, the finest architecture recedes into the background of human thought. It holds light, steadies sound, and leaves enough generous emptiness for a reader to lose track of the hour.',
        ],
      },
      {
        title: 'Chapter 3: The Reading Room at Dusk',
        subheading: 'ARTIFICIAL LAMPS AND EVENING RITUALS',
        paragraphs: [
          'As twilight cools the courtyard outside to slate blue, the hierarchy of light inside a house reverses. Windows transform from luminous openings into dark mirrors, and attention gathers around low, warm pools of lamplight.',
          'Rather than flooding an entire ceiling with uniform overhead glare, localized task lamps preserve a comforting penumbra in the corners of the room. This gentle gradient allows the nervous system to unwind after sunset.',
          'Books themselves contribute to this evening atmosphere. Rows of clothbound spines break up flat wall planes, diffusing both light and sound while surrounding the reader with quiet companions gathered over decades.',
          'Good reading posture relies equally on chair height, table depth, and the angle at which light strikes paper. When brightness can be dimmed smoothly to match the dusk outside, reading becomes restorative rather than tiring.',
        ],
      },
    ],
  }),
  createBundle({
    id: 'sample_coastal_botanicals',
    title: 'Atlas of Coastal Botanicals',
    author: 'Dr. Henrik Lindqvist',
    format: 'pdf',
    description:
      'Field plates and morphological notes documenting salt-tolerant flora, kelp beds, and shoreline lichens across the North Atlantic.',
    coverUrl: coverCoastalBotanicals,
    coverAccent: '#1A626A',
    filePath: 'library/atlas-of-coastal-botanicals.pdf',
    fileSizeBytes: 8_940_512,
    currentPage: 0,
    chapters: [
      {
        title: 'Plate I: Crithmum maritimum (Sea Fennel)',
        subheading: 'INTERTIDAL CLIFF CREVICES · NORTH ATLANTIC',
        paragraphs: [
          'Specimen collected along windward chalk ledges six meters above mean high water. Crithmum maritimum thrives where salt spray excludes almost all inland competitors, anchoring deep rhizomes into microscopic fissures of coastal stone.',
          'Its fleshy, bluish-green leaflets are coated in a waxy cuticle that sharply curtails water loss during summer gales. When crushed lightly between the fingers, the foliage releases an unmistakable aroma combining citrus peel, crushed fennel seed, and sea mineral.',
          'During late July, compound umbels open in muted yellow-green clusters that sustain solitary coastal bees and hoverflies. By early autumn, buoyant corky seeds detach and ride tidal currents to colonize neighboring headlands.',
          'Historical maritime journals record barrels of pickled sea fennel carried aboard northern merchant vessels as a reliable antiscorbutic vegetable rich in vitamin C and trace iodine.',
        ],
      },
      {
        title: 'Plate II: Fucus vesiculosus (Bladder Wrack)',
        subheading: 'MID-LITTORAL ROCKY SHORES · PHAEOPHYCEAE',
        paragraphs: [
          'Along sheltered basalt coves, Fucus vesiculosus forms dense olive-bronze canopies that rise and fall twice daily with the tide. Paired air bladders arranged along a prominent central midrib lift the fronds toward filtered sunlight whenever seawater submerges the reef.',
          'At low tide, the gelatinous alginates coating each frond prevent desiccation while creating a damp micro-refuge for periwinkles, amphipods, and juvenile shore crabs waiting for the return of the flood.',
          'Pressed onto archival rag paper immediately after rinsing in freshwater, the mucilage within the frond binds naturally to cotton fibers, preserving translucent olive veins for over a century without synthetic adhesives.',
          'Long-term herbarium comparisons from 1890 to the present show subtle northward range shifts in rocky littoral zones, making careful field collections invaluable baselines for coastal ecology.',
        ],
      },
      {
        title: 'Plate III: Artemisia maritima (Sea Wormwood)',
        subheading: 'ESTUARINE SALT MARSHES · UPPER TIDAL MARGIN',
        paragraphs: [
          'Clothed in fine silvery-white hairs that scatter intense shoreline sun, Artemisia maritima paints the upper edges of salt marshes in soft celadon mist from spring until the first frost.',
          'Each finely dissected leaf folds inward slightly under midday heat, trapping a thin cushion of humid air close to the stomata. This quiet structural adaptation permits steady photosynthesis even in saline clay soils.',
          'In botanical drawing, rendering silvery foliage demands restraint: leaving the pale tone of the cotton sheet untouched along leaf ridges conveys sunlit down far more convincingly than opaque white pigment.',
        ],
      },
    ],
  }),
  createBundle({
    id: 'sample_northern_observatory',
    title: 'Letters from the Northern Observatory',
    author: 'Clara Montfort',
    format: 'mobi',
    description:
      'Winter dispatches from a sub-arctic meridian station recording astrolabe calibrations, auroral stillness, and celestial mechanics.',
    coverUrl: coverNorthernObservatory,
    coverAccent: '#3B4F92',
    filePath: 'library/letters-from-the-northern-observatory.mobi',
    fileSizeBytes: 1_315_840,
    currentPage: 0,
    chapters: [
      {
        title: 'Letter I: November Meridian',
        subheading: 'LATITUDE 68° 21′ NORTH · CLEAR FROST',
        paragraphs: [
          'My dear friend, the noon sun no longer clears the southern ridge, yet the sky at midday glows with an extraordinary pale apricot rim that lingers for nearly three hours before surrendering to violet twilight.',
          'Tonight we opened the cedar shutters of the transit dome at seven o’clock. The brass circles were stiff with frost, and our breath rose in small bright clouds past the eyepiece as Cassiopeia swung steadily above the zenith.',
          'There is a peculiar clarity to instruments cooled to minus eighteen degrees. Every gear tooth engages with crisp certainty, and the sidereal clock ticking in the alcove below sounds like a calm heartbeat keeping pace with the rotation of the earth.',
          'When newcomers arrive at the station, they expect solitude to feel heavy. In truth, watching stars cross a spider-silk reticle night after night makes the hemisphere feel companionable, ordered, and unexpectedly close.',
        ],
      },
      {
        title: 'Letter II: On Brass and Starlight',
        subheading: 'DECEMBER SOLSTICE · BAROMETER STEADY',
        paragraphs: [
          'Yesterday afternoon I spent four quiet hours cleaning the engraved degree rings of our nineteenth-century planispheric astrolabe. Though modern photographic plates capture fainter magnitudes, nothing teaches the geometry of the sky as intuitively as turning a pierced brass rete by hand.',
          'With one gentle rotation, you witness why circumpolar constellations never set at this latitude while Orion skirts low along the southern horizon like a passing lantern.',
          'After midnight a curtain of pale emerald aurora unfurled quietly across Ursa Major, folding in slow ribbons that paused our photometric measurements for twenty minutes. Even our chief chronometrist set down his ledger and stepped onto the snow balcony to watch in silence.',
          'I keep my marginal notes for each observing run in separate dated sheets tucked beside the star charts; when spring finally returns, those loose pages tell the truest story of the winter.',
        ],
      },
      {
        title: 'Letter III: First Return of Dawn',
        subheading: 'LATE JANUARY · HORIZON BRIGHTENING',
        paragraphs: [
          'For the first time in seven weeks, a thin silver crescent of direct sunlight touched the snow cornices on Mount Vester at twelve-fourteen. No bells were rung, yet everyone paused beside the library window until the beam slid slowly off the stone.',
          'Our catalog of northern binary pairs now exceeds four hundred verified observations. Reviewing the neatly inked tables by lamplight reminds me how patience accumulates: a single quiet measurement each clear night builds an archive that outlives its makers.',
        ],
      },
    ],
  }),
  createBundle({
    id: 'sample_material_craft',
    title: 'Field Notes on Material Craft',
    author: 'Kenji Takahashi',
    format: 'epub',
    description:
      'Conversations with joiners, potters, and papermakers on hand tools, grain direction, and enduring everyday objects.',
    coverUrl: coverMaterialCraft,
    coverAccent: '#8A432B',
    filePath: 'library/field-notes-on-material-craft.epub',
    fileSizeBytes: 3_120_400,
    currentPage: 0,
    chapters: [
      {
        title: '01. Reading the Grain',
        subheading: 'HINOKI TIMBER AND THE HAND PLANE',
        paragraphs: [
          'Before a joiner draws a single layout line across a cedar beam, he rests his palm on the timber and listens to how the fibers lie. Wood is never an inert block; it remembers the slope of the mountain where it grew and the prevailing wind it leaned against for eighty winters.',
          'A sharp Japanese kanna plane pulled smoothly with the grain leaves behind a surface so luminous and tight that rainwater beads upon it without varnish. No abrasive sandpaper can match the sheared clarity of a honed steel blade.',
          'In mortise-and-tenon joinery assembled without nails, a hidden wooden wedge locks two beams together while still permitting minute seasonal expansion as humidity rises in June and drops in January.',
          'Good tools invite calm posture. When a workshop bench is arranged cleanly and each chisel returns to its rack after a cut, speed emerges naturally from precision rather than haste.',
        ],
      },
      {
        title: '02. Wet Clay and Ash Glaze',
        subheading: 'KILN ATMOSPHERE AND UNPLANNED BEAUTY',
        paragraphs: [
          'Inside a wood-fired climbing kiln, pine ash drifts through the flame path and settles organically onto the shoulders of unglazed stoneware vessels. At thirteen hundred degrees, that fine dust melts into pale celadon rivulets that no brush could ever imitate.',
          'Potters who work with local river clay accept subtle variations from season to season. Slight iron flecks that industrial factories filter away become the quiet constellation giving each teacup its individual character.',
          'Hold a well-balanced ceramic cup with both hands and notice the foot ring underneath. Even the unseen underside receives careful trimming, because the fingers know instantly whether an object was finished with respect.',
        ],
      },
    ],
  }),
];

export const INITIAL_SAMPLE_NOTES: NoteFile[] = [
  {
    id: 'note_init01',
    bookId: 'sample_quiet_light',
    bookTitle: 'The Architecture of Quiet Light',
    pageNumber: 0,
    filename: 'the-architecture-of-quiet-light_p001_init01.md',
    directory: 'Notes/the-architecture-of-quiet-light',
    quote: 'Shadow was sculpted with the same structural deliberation as masonry, giving weight to corners and coolness to midday thresholds.',
    content: 'Key thesis on treating shadow as an active architectural material rather than merely the absence of light.',
    createdAt: '2026-12-04T20:42:00.000Z',
    updatedAt: '2026-12-04T20:42:00.000Z',
  },
];
