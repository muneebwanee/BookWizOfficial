<div align="center">

# Changelog

### From the first idea to the reader's copy.

What is new in the writing room.

[Download BookWiz](https://github.com/muneebwanee/BookWizOfficial/releases) · [Explore the studio](README.md) · [Created by muneebwanee](https://github.com/muneebwanee)

</div>

---

## Unreleased · Responsive creation controls

- Keep playback, navigation and Cancel buttons usable while video progress updates, including a press held across several render frames.
- Synchronize Pause, Resume and Stop in Listen, Create, Saved and the writing player; retain the native audio control when playback starts.
- Load playable files separately from chapter samples, preserving existing saved productions through a local database upgrade.
- Prepare video audio in short cancellable blocks and align shelf cards, playback controls and job progress across phone, tablet and desktop layouts.

## Unreleased · A voice for your writing room

- Separate simple Listen controls from the visual creation workspace and saved production library.
- Keep playback controls available while writing and queue audio/video creation across in-app navigation, with progress, cancellation and completion alerts.
- Store finished productions locally for replay and download; order saved chapter audio into a single caption film without repeating speech generation.
- Add previewable themes, animation presets, aspect and text controls, the BookWiz mark and production credits that reflect local or cloud speech provenance.
- Document storage limits, independent media downloads and the limits of background work when browsers or operating systems suspend the app.

## Next prepared release · Platform build tests

- Run native proof navigation tests for the host actually included in each platform package, retaining failures for missing required source.
- Check the test against all eight packaged source layouts and deliberately missing host files before dispatching release builds.

## Next prepared release · Reliable voice-runtime checks

- Make voice-runtime verification reproducible after Git and browser uploads normalize text line endings, retaining original upstream hashes and exact binary checks.
- Exercise a real Git checkout, CRLF text and rejected JavaScript/WebAssembly changes in regression coverage.

## Next prepared release · Your pages, aloud

- Android and iOS permit trusted embedded book proofs while retaining external-navigation restrictions.
- Listen opens an in-app Voice studio with installed voices, opt-in local Phonon English narration and streamed OpenAI speech.
- Separate episode scripts produce WAV audio, passage captions and themed caption videos, with optional quiet original backgrounds.
- Local model downloads, worker cancellation, playback, exports and preview isolation have regression coverage; the runtime and model provenance are pinned.
- The developer design tour remains at `preview.html`; ordinary writing navigation uses the manuscript's Preview book action.

## 1.0.17 · A clearer room, a portable writing partner

- Refined folded-book identity, outlined wordmarks, optical small-size marks, platform icons and a reproducible brand generator.
- More consistent alignment, control spacing, readable metadata and mobile layouts, preserving chosen palettes, reading preferences and the compact editor.
- Preview studio opens an isolated sample library at phone, tablet and desktop sizes, with real page navigation, ten palettes, control profiles, brand downloads and bounded motion studies.
- Three bundled pixel effects play once on request; a short paper celebration marks a writing session with new words. Reduced motion keeps them still, and headings arrive without blur.
- A self-contained BookWiz skill/plugin bundle supplies editable workflows, templates, local project tools, snapshots and reader exports for supported Agent Skills hosts.
- Shared application/skill/plugin versioning, integrity checks and a single agent-bundle download join the current release after all eight app builds are ready.

## 1.0.11

- The Book menu closes before The Red Pen opens, keeping the panel interactive and focusing its controls without opening the keyboard.
- The mobile chapter selector no longer repeats the outline action already available in the Book menu.
- Enabling reminders during the startup schedule check retains the notification permission request; turning reminders off cancels the pending request.
- Patched the desktop build tools' affected glob matchers with scoped dependency overrides.
- Added regression checks for menu-to-panel navigation and the remaining outline entry.

## 1.0.5

- Successful platform builds explicitly queue the combined release publisher, including version-tag builds whose completion event did not start publication.
- Publication waits briefly for the notifying workflow to complete and retains its existing all-platform checks, stable release page and cleanup rules.
- Added workflow-handshake tests for every platform and documented how to publish already-built packages manually.

## 1.0.2

- Compact mobile section and chapter pickers keep the manuscript in view; writing tools open in a small menu.
- Android print layout follows the paper actually selected by the system service, preserving readable type and margins.
- Nine Android widgets use distinct, responsive layouts with progress charts, useful clock shortcuts and daily inspiration.
- Android writing reminders continue beyond two weeks and recover after restart or timezone changes. Added test notifications and optional session-finished alerts.
- One current release contains all eight editions. Verified publication reuses its version tag and removes superseded generated pages after every replacement package is ready.
- Windows and Unix checkouts now produce the same release fingerprint.

---

## 1.0.1 · Mobile layouts, native PDF and home-screen shortcuts

- Android widgets now have distinct layouts and grid sizes, with a clock, writing shortcuts and weekly progress. Book tiles restore their saved chapter; other tiles open the controls they name.
- Mobile library list rows keep their covers and titles aligned. Draft Flow labels fit and the final controls scroll clear of navigation.
- Cover selection and book proofs keep their controls visible; proofs default to fitting the complete page.
- Literary polish opens a visible text-model chooser when needed and produces revisions for review after sharing approval.
- Mobile PDF options use the device’s print engine. Android requests the book’s trim, avoids extra system margins and embeds the local fonts.
- A shared automatic patch version advances on source updates; all editions build from one immutable version tag. Missing active workflow definitions are restored, and star-history pushes retry concurrent uploads. Source pushes automatically prepare and publish all editions. All eight source ZIPs, platform READMEs, checksums, origin metadata and the offline cache refresh automatically, without duplicate release builds. ZIP-only source distributions retain verified extraction.

## 1.0.0

### The writing room

- A local library with three original reading samples and JSON backups for moving your own work.
- A guided book brief, editable chapter outline, character sheets, world notes and quick capture.
- Rich manuscript editing with focus mode, word counts, find and replace, undo/redo and saved versions.
- Draft Flow with streaming continuation previews, phrase pins, live steering, a timeline playhead, saved alternatives and guarded chapter insertion.
- The Red Pen for close reading and optional model suggestions that stay under the writer's control.
- Writing sessions, word goals, read-aloud and ten light/dark theme collections.

### A book you can carry out

- 32 cover directions with editable typography, color and composition.
- Trim-aware page proofs and independent EPUB, Markdown, JSON, print/PDF and LaTeX source exports.
- Optional local Unicode typesetting through a compatible compiler.

### On your devices

- A responsive shared studio for web, Android, iPhone/iPad and desktop hosts.
- A universal Mac application, a combined Windows installer, Linux packages, Android APK/AAB output and Apple project sources.
- Widgets, local writing reminders, file controls and speech on supported mobile editions.
- An Apple Watch companion for captured thoughts and progress, and an Apple TV reading room with local book transfer.

- Citation metadata for BookWiz by muneebwanee, available through GitHub’s Cite this repository action.

### Connections and privacy

- Optional hosted providers and compatible endpoints, with explicit sharing approval.
- Automatic local-model discovery for running Ollama, LM Studio and llama.cpp services.
- Apple Intelligence on compatible iPhone/iPad devices when the device model is available.
- Locally bundled fonts, provider marks and application assets; no BookWiz account or application telemetry.

---

<div align="center">

**Created and maintained by [muneebwanee](https://github.com/muneebwanee).**

[Contribute](CONTRIBUTING.md) · [Support BookWiz](SUPPORT.md) · [License](LICENSE)

</div>

## Voice studio update

- Add an optional local Kyutai Pocket TTS studio with chapter previews, WAV narration, MP3 episodes and three MP4 caption themes.
- Include quiet original ambient tones, rain-like texture and downloadable passage-timed captions.
- Keep manuscripts unchanged; document computer setup and distinguish Dessa/Moshi conversation demos from available text narration.
- Repair the uploaded effects catalog export that prevented the app from loading.

## Release consistency repair

- Commit app, skill, plugin and marketplace versions together before dispatching builds.
- Restore the missing native plugin manifests and reject incomplete version updates in source checks.
- Prepare a fresh version above the existing immutable tags; retain published downloads until every replacement package is verified.
- Restore the truncated agent project CLI and character template, and synchronize desktop icons with the generated brand manifest.
- Update compatible build dependencies; retain the upstream node-gyp tar version required by its streaming extraction API.

## Complete upload and agent update

- Recover hidden native plugin manifests from visible templates before shared version preparation.
- Include visible copies and direct editor instructions for the two GitHub release workflows; detect stale workflow copies early.
- Add portable voice-production guidance to the agent bundle and verify every CLI command/export after its source bundle is removed.
