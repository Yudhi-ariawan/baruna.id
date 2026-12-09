// Unit test: src/lib/knowledge-hub/video-utils.ts (tautan video trainer & Knowledge Hub,
// termasuk Google Drive; CATATAN 2ds). Run: npm run test:video-links
import { extractDriveFileId, getVideoEmbedUrl, isDriveFolderUrl, videoLinkKind } from "../src/lib/knowledge-hub/video-utils.ts";

let passed = 0, failed = 0;
const check = (c, l) => { c ? passed++ : failed++; console.log(c ? "  ok  " : "  FAIL", l); };
const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";

check(extractDriveFileId(`https://drive.google.com/file/d/${ID}/view?usp=sharing`) === ID, "Drive: link bagikan /file/d/<id>/view");
check(extractDriveFileId(`https://drive.google.com/file/d/${ID}/preview`) === ID, "Drive: /preview");
check(extractDriveFileId(`https://drive.google.com/open?id=${ID}`) === ID, "Drive: open?id=");
check(extractDriveFileId(`https://drive.google.com/uc?id=${ID}&export=download`) === ID, "Drive: uc?id=");
check(extractDriveFileId(`https://docs.google.com/file/d/${ID}/edit`) === ID, "Drive: docs.google.com/file/d");
check(extractDriveFileId(`https://evil.example.com/file/d/${ID}/view`) === null, "bukan host Google: ditolak");
check(getVideoEmbedUrl(`https://drive.google.com/file/d/${ID}/view?usp=sharing`) === `https://drive.google.com/file/d/${ID}/preview`, "embed Drive = /preview");
check(isDriveFolderUrl("https://drive.google.com/drive/folders/1xyzFOLDERid123456") && videoLinkKind("https://drive.google.com/drive/folders/1xyzFOLDERid123456") === "drive_folder", "folder Drive dikenali (tidak bisa diputar)");
check(getVideoEmbedUrl("https://youtu.be/dQw4w9WgXcQ")?.startsWith("https://www.youtube.com/embed/dQw4w9WgXcQ"), "YouTube tetap");
check(getVideoEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5") ?.startsWith("https://www.youtube.com/embed/dQw4w9WgXcQ"), "YouTube watch?v= dengan parameter lain");
check(getVideoEmbedUrl("https://vimeo.com/123456789") === "https://player.vimeo.com/video/123456789", "Vimeo tetap");
check(videoLinkKind("https://example.com/video.mp4") === "direct", "berkas .mp4 langsung");
check(videoLinkKind("https://example.com/halaman-video") === "unsupported", "halaman web biasa: tidak didukung");
check(videoLinkKind("  ") === "empty", "kosong");

console.log(`\n${passed} lulus, ${failed} gagal`);
if (failed) process.exit(1);
