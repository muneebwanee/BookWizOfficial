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

The separate BookWiz application/source distribution offers a local Voice studio on a computer. From a book, **Listen → Voice studio · podcast & video** downloads chapter text for import into that studio. A portable project's prepared script can also be imported directly, without first importing the project into the app.

That optional distribution includes `tools/voice-studio.py` and its browser assets; those files are not included in this agent bundle. Follow the [Voice studio setup guide](https://github.com/muneebwanee/BookWizOfficial/blob/HEAD/docs/VOICE_STUDIO.md) only when that workflow is wanted. The standalone writing skill continues to work without it.

The current studio uses Pocket TTS's default English model and built-in voices for local WAV narration. MP3 episodes and landscape MP4 caption films also need FFmpeg. First use downloads model weights and voice assets; subsequent generation can use cached assets locally. It supports a plain voice track or quiet original synthetic backgrounds. Video shows themed captions, rather than generated scene footage. Other model languages and voice cloning are not exposed. Dessa and Moshi are linked as separate demos, not supported book-narration engines.

Preview a short passage first. Review names, pronunciation, pauses, missing or repeated lines, sound levels and the ending. Captions follow generated passage durations, not forced-aligned word timings; inspect and correct the SRT before publication. Save finished downloads before closing the local helper, which keeps temporary outputs only for its session. Check the chosen model and voice terms and identify AI-generated audio when sharing it. A successful export verifies file production, not voice quality or publication rights.
