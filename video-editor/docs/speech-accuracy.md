# Caption accuracy on Tagalog / English (Taglish) speech

Measured 2026-12-19 on test recordings only, to pick the speech model that ships with the app.
Nothing from these recordings ships with the app.

**Test speech**
- Tagalog/Filipino with English mixed in: 22 unscripted recordings by 5 volunteer test speakers,
  18.5 minutes, with human-checked transcripts (SilencioNetwork/tagalog-filipino-speech, test
  split). Typical line: "Yes, nag-iisip din ako ng career change, kaso ang hirap na matanda na ako."
- English: 30 read sentences (LibriSpeech dummy validation set), to check that the Taglish
  setting doesn't hurt plain English.

**Method**: faster-whisper 1.2.1, CPU, 8-bit, voice filter on, the app's own noise filter on.
Word error rate = wrong + missing + extra words ÷ words in the reference (lower case, no punctuation).
Speed = processing time ÷ audio length on a 4-core cloud CPU (0.25 = 1 minute of video in 15 s).

| Model (size in app) | Tagalog/English: words right | English: words right | Speed |
|---|---|---|---|
| base (145 MB), the old default | 55% | — | 0.09 |
| small (484 MB) | 80% | 92% | 0.17-0.23 |
| medium (1.5 GB) | 89% | — | 0.70 |
| **large-v3-turbo, 8-bit (815 MB)**, the new default | **91%** (all 22), 94% (9-clip subset) | **96%** | **0.25** |

base, small and medium were measured on the 9-clip subset (5 min); turbo on both.

**Caption language setting**
- Tagalog vs auto-detect on the Taglish speech: identical (turbo 91.1% both). Auto-detect heard
  these recordings as Tagalog with 98-100% confidence.
- Taglish (decoded as Tagalog) on plain English speech: 95.8%, the same as English auto-detect,
  and the words stay English. So "Taglish" is safe to pick for mixed speakers.
- A Taglish prompt (a sample sentence of common Taglish words given to the model first) made
  turbo slightly worse (90.5% vs 91.1%) and made base drop whole sentences, so it is not used.
- Auto switches to Tagalog decoding when it guesses English or a neighbour language (Malay,
  Indonesian...) but Tagalog is a close second, because English decoding of Taglish garbles or
  translates the Tagalog parts.
