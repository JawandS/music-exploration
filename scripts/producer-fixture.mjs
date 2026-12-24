// Synthetic source and mocked structured refinement. No provider traffic.
export const prompt=`130 BPM, 4/4. Total 108 seconds including the final tail. Seven 8-bar sections.
Bars 1–8: Intro — Instrumental. A close piano against soft rain, no drums. Keep the space between each attack audible.
Bars 9–16: Verse — English female rap with dry bass. Bring the consonants forward and leave space after every line.
Bars 17–24: Lift — Spanish male singing over strings. Widen the stereo field gradually.
Bars 25–32: Drop A — Instrumental. Switch to double-time drums and brass, keeping the original pulse underneath.
Bars 33–40: Bridge — English female whisper with cello. Pull the room close again.
Bars 41–48: Drop B — Instrumental. Switch to half-time drums with distorted guitar, no brass.
Bars 49–56: Outro — Instrumental piano. Hard cutoff at the end of bar 56, then a reverb tail to 108 seconds.`

const section=(name,positive,negative=[],lyrics='')=>({name,bars:8,seconds:null,positive,negative,lyrics})
export const sections=[
  section('Intro',['Instrumental close piano','Soft rain with silence between attacks'],['drums','vocals']),
  section('Verse',['English female rap','Dry bass, precise consonants and spaced lines'],[],'Sample line'),
  section('Lift',['Spanish male singing','Strings gradually widen in stereo'],[],'Línea de prueba'),
  section('Drop A',['Instrumental switch to double-time drums','Brass over the original pulse'],['vocals']),
  section('Bridge',['English female whisper','Close cello'],[],'Another sample'),
  section('Drop B',['Instrumental switch to half-time drums','Distorted guitar'],['brass','vocals']),
  section('Outro',['Instrumental piano','Hard cutoff at bar 56','Reverb tail to 108 seconds'],['vocals'])
]
