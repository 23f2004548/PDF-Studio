# PDF Studio for Android

Offline Android 8+ app with an up-to-date Android System WebView. The packaged reader uses PDF.js and shares the desktop organizer. Android handles document selection and saving. No network or broad storage permission is requested.

Use Node 22.18+, JDK 17, Android SDK platform 35 and build tools 35.0.0 on Linux. Set ANDROID_HOME and KEYSTORE (absolute path to a private signing keystore). From the repository root run

    (cd ui && npm ci --ignore-scripts && node --test tests/organize.mjs)
    bash mobile/build.sh

The signer prompts for a password. Keep signing keys outside the repository. The output is mobile/out/PDF-Studio-1.3.apk. Use the same signing key for upgrades.

Check on Android by opening a three-page text PDF, searching for a word on the second page, saving a note and bookmark, and reopening the same file. Export pages 3,1 with a right rotation and append the original. Verify five pages, only the first two rotated. Check cancellation in both file pickers.

The app limits total input to 32 MB. Notes and bookmarks live in local app storage and are excluded from exports. Clearing app data or uninstalling removes them. Scans require a text layer to search. Use unencrypted PDFs. Interactive forms and signatures may not survive export.

## Android 1.1

The reader uses a dark desktop-inspired toolbar and bottom sheets. Swipe left or right at fit width to change pages. Use pinch or the zoom buttons to resize, and tap Fit to reset. Pages shows thumbnails in groups of nine. Tap the marker and drag a rectangle to highlight, then tap Done. Highlights and reading position are saved locally for each file and excluded from PDF export by default. The pin saves a private copy on this device. Removing a pinned copy leaves the original and local annotations in place.

Check phone widths from 320 to 412 pixels and landscape. Verify pin/reopen, page resume, undo, quick tools and rotation while reading. Install over v1.0 with the same signer to preserve previous local data.

## Android 1.2

Choose Watermark, Number or Odd / even on the home screen, or open Organize from the reader. Odd and even refer to physical pages of the original. Bookmarked selects saved pages in ascending order. Page numbers follow final export order, including appended files. Watermarks use the built-in Helvetica Bold character set. Both stamps can overlap existing content, so check the exported copy. Include highlights, pen and underlines permanently draws the selected pages’ colored marks into the copy before rotation. Notes stay local.

For desktop, open Document Pages and expand Organize & merge for odd/even selection, page numbers and watermark text.

## Android 1.3

Continuous vertical scrolling is the default. Open Pages and tap the reading mode to switch to single-page swiping. The layout preference survives reopening. Pinch or double-tap to zoom around the point of interest. Fit resets the width. The renderer only mounts the visible pages and their immediate neighbors.

Tap the marker and choose Highlight, Pen or Underline. Underlines follow the starting height of your drag. Use the arrows for page-specific undo and redo. Done returns to scrolling. Marks are local until you enable their inclusion under Organize. The exported PDF contains permanent marks. Redo history lasts until the document closes or you draw a new mark on that page.
