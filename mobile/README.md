# PDF Studio for Android

Offline Android 8+ app with an up-to-date Android System WebView. The packaged reader uses PDF.js and shares the desktop organizer. Android handles document selection and saving. No network or broad storage permission is requested.

Use Node 22.18+, JDK 17, Android SDK platform 35 and build tools 35.0.0 on Linux. Set ANDROID_HOME and KEYSTORE (absolute path to a private signing keystore). From the repository root run

    (cd ui && npm ci --ignore-scripts && node --test tests/organize.mjs)
    (cd mobile && npm ci --ignore-scripts)
    bash mobile/build.sh

The signer prompts for a password. Keep signing keys outside the repository. The output is mobile/out/PDF-Studio-1.6.apk. Use the same signing key for upgrades.

Check on Android by opening a three-page text PDF, searching for a word on the second page, saving a note and bookmark, and reopening the same file. Export pages 3,1 with a right rotation and append the original. Verify five pages, only the first two rotated. Check cancellation in both file pickers.

The app limits total input to 32 MB. Notes and bookmarks live in local app storage and are excluded from exports. Clearing app data or uninstalling removes them. Scans require a text layer to search. Use unencrypted PDFs for editing. Password-protected PDFs can be opened for reading. Interactive forms and signatures may not survive export.

## Android 1.1

The reader uses a dark desktop-inspired toolbar and bottom sheets. Swipe left or right at fit width to change pages. Use pinch or the zoom buttons to resize, and tap Fit to reset. Pages shows thumbnails in groups of nine. Tap the marker and drag a rectangle to highlight, then tap Done. Highlights and reading position are saved locally for each file and excluded from PDF export by default. The pin saves a private copy on this device. Removing a pinned copy leaves the original and local annotations in place.

Check phone widths from 320 to 412 pixels and landscape. Verify pin/reopen, page resume, undo, quick tools and rotation while reading. Install over v1.0 with the same signer to preserve previous local data.

## Android 1.2

Choose Watermark, Number or Odd / even on the home screen, or open Organize from the reader. Odd and even refer to physical pages of the original. Bookmarked selects saved pages in ascending order. Page numbers follow final export order, including appended files. Watermarks use the built-in Helvetica Bold character set. Both stamps can overlap existing content, so check the exported copy. Include highlights, pen and underlines permanently draws the selected pages’ colored marks into the copy before rotation. Notes stay local.

For desktop, open Document Pages and expand Organize & merge for odd/even selection, page numbers and watermark text.

## Android 1.3

Continuous vertical scrolling is the default. Open Pages and tap the reading mode to switch to single-page swiping. The layout preference survives reopening. Pinch or double-tap to zoom around the point of interest. Fit resets the width. The renderer only mounts the visible pages and their immediate neighbors.

Tap the marker and choose Highlight, Pen or Underline. Underlines follow the starting height of your drag. Use the arrows for page-specific undo and redo. Done returns to scrolling. Marks are local until you enable their inclusion under Organize. The exported PDF contains permanent marks. Redo history lasts until the document closes or you draw a new mark on that page.

## Android 1.4

Use the home shortcuts or open Tools in the reader. Saving always prompts for a destination. Choose a new filename to preserve the original.

- Sign PDF accepts a drawing or uploaded PNG/JPEG. Drag a box to place a visual signature. It is not a certificate-backed signature.
- Edit text replaces a rectangular area with a line of text, optionally on white. Add image fits an image inside a dragged box. Both flatten edited pages and leave unedited pages as PDF copies. These tools do not reflow paragraphs or match embedded fonts.
- Redact rebuilds every page into a fresh PDF from opaque rendered images with the selected pixels painted black before encoding. The output loses search, links, annotations, document metadata from the source and form fields. Check every mask and repeated occurrence before sharing. The original remains sensitive.
- Edits are temporary until saved. Done closes the sheet and clears these edits. Use Save edited copy before closing. The editing sheet does not include local reader annotations.
- Compress uses qpdf for lossless optimization, or JPEG recompression of rendered pages for scans. If a result would be larger, no copy is offered.
- Protect creates a password-protected copy using qpdf compiled to WebAssembly. Open a protected file with its password. Editing tools that use the original PDF structure require unencrypted inputs.
- Photos to PDF accepts JPG and PNG, with reorderable pages. PDF to Image exports the selected page to PNG or JPEG. Android handles file selection and destinations.
- Processing is local. Maximum combined input is 32 MB and output is 36 MB. Large scans may require smaller batches depending on device memory.

### Smoke test

With a built APK and its unpackaged assets in mobile/out/assets, use a temporary directory for test fixtures. Install Playwright, Pillow and PyMuPDF, then run the Python test under mobile/tests. The test uses Chromium and a simulated Android save bridge. Verify the system file picker and save flow separately on Android.

## Android 1.5

**Scan pages** opens a multi-page scan. Tap Camera to invoke the system camera or Add photos to select JPG and PNG files. The camera receives temporary access to one cache file. The app reads the returned photo into memory, then removes the file. Use the arrows to review pages, drag a rectangle to crop, rotate, and choose original color, grayscale or black and white. Reset crop restores the full frame. Clear Recognize printed English for an image-only PDF.

**OCR PDF** accepts an existing document. From the reader, tap Tools → Make PDF searchable. Select page numbers or ranges, then create the copy. Review the recognized text, copy it or save the PDF before tapping Done. Processing is local and cancellable. The APK includes Tesseract.js and the English best_int model, so no model download is needed.

The scan export rebuilds selected pages as JPEG images. The invisible text layer approximates each recognized line. Recognition may miss handwriting, low contrast, uncommon characters and non-English text. Original links, forms, signatures and reader notes are not preserved. Keep the original. Combined photo input is limited to 32 MB. Use smaller page ranges if a long job exceeds device memory or the output limit.

After building, run `python mobile/tests/scan.py` and `python mobile/tests/smoke.py` with Playwright Chromium, PyMuPDF and Pillow. The tests use simulated file inputs and Android save callbacks. On a phone, check camera success and cancellation, full-resolution images, portrait rotation, system document saving and reopening saved files in airplane mode.

## Android 1.6

Library reads the same IndexedDB files store used by previous releases. Add PDFs in bulk or pin an open document. Imports are limited to 32 MB per PDF. Identical files share a content ID. A PDF belongs to one folder and can have multiple tags. Choose a folder before importing or tap the file’s three dots to move it. Removing a folder leaves its PDFs under Unfiled. Removing a saved copy keeps the external original, page notes and reading position.

Search names, tags and folder names instantly. Search inside also checks each filtered PDF locally and links to its first matching page. It skips unreadable and password-protected contents. Scanned files need a text layer from OCR. Search runs on demand without saving a separate full-text index. Sorting offers recent activity, name or file size. Old saved files gain size and recency metadata when reopened.

The top-right lock opens the optional Android app lock. Authenticate to enable or disable it. On Android 10 and later the system prompt offers biometrics or device credentials where supported. Android 8–9 use screen-lock confirmation. Returning after the activity stops, including after using an external file picker, can prompt again. Reconfigure the device screen lock in Android settings if it was removed. The gate does not encrypt PDF files or app data. Use Protect for individual PDFs.

Run `python mobile/tests/library.py` with Playwright Chromium and PyMuPDF. Optionally set PREVIOUS_APK to an absolute v1.5 APK path to exercise reopening a v1.5 pin, and CHROMIUM to a browser binary. On-device checks include enabling and cancelling authentication, relaunching, backgrounding, failing and retrying unlock, returning from camera and file picker, disabling lock, and verifying notes are still available.
