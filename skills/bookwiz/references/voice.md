# Reading, narration and caption films

Use a short listening pass to check rhythm, repeated words, dialogue and the first and last lines of a chapter. Keep a separate narration script when changing prose for the ear; a request for an audiobook or podcast does not by itself replace the manuscript. The project's `book.voice` field describes writing style, not an installed speech voice.

## From a portable skill project

Run `validate`, then read the selected chapter's path from `bookwiz.json`. Its UTF-8 Markdown source is available without the BookWiz application. For a full reader copy, use:

```sh
python3 /path/to/bookwiz/scripts/bookwiz.py export ./my-book --format markdown
```

Prepare a separate spoken script with only the intended chapter or passage. Check which headings, notes and pronunciation cues should be spoken. Preserve names, dialogue and the ending; keep any conversational podcast adaptation as a separate draft for the writer to review.

The portable CLI exports Markdown, EPUB and backup JSON. It does not synthesize audio or video, bundle a speech model or FFmpeg, or install a narration service. If the agent host has a suitable speech tool, use its documented capabilities and the writer's existing sharing authorization. Before using a new external service, identify the service and the exact passage to be shared and obtain approval. Do not promise a downloadable audio file when the available tool only plays speech.

## Optional BookWiz Voice studio

The separate BookWiz application opens Voice studio directly from **Listen** in a book. Paste a portable project's prepared script into **Passage / episode script**; edits there do not replace the manuscript. Device voices play through installed system speech. Local neural narration uses an explicit ~65 MB Phonon 31m English download and then streams on the device. Cloud speech uses the writer's own OpenAI connection after sharing approval. No Python helper is required for these in-app engines.

Local and cloud engines can create WAV episodes, SRT passage captions and themed caption videos with optional quiet original backgrounds. Video is a browser-recorded MP4 or WebM according to supported codecs, not generated scene footage. Productions are bounded to ten minutes and 64 MB of PCM; keep long books in sections. Device-only playback cannot produce downloadable audio. Local neural voices are English-only; do not assume a downloaded model supports another language.

The runtime and model are part of the application workflow, not this portable agent bundle. The CLI remains dependency-free and does not synthesize speech. Follow the [Voice studio guide](https://github.com/muneebwanee/BookWizOfficial/blob/HEAD/docs/VOICE_STUDIO.md) for app setup and the optional older Python/FFmpeg computer helper. Dessa and Moshi are external demonstrations, not supported BookWiz narration engines.

Preview a short passage first. Review names, pronunciation, pauses, missing or repeated lines, sound levels and the ending. Captions follow generated passage durations, not forced-aligned word timings; inspect and correct the SRT before publication. Save finished downloads before closing the app. Check the chosen model and voice terms and identify AI-generated audio when sharing it. A successful export verifies file production, not voice quality or publication rights.
