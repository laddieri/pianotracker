import { describe, expect, it } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { extractZip, isZip } from "./zip";

describe("extractZip", () => {
  it("returns media files from any folder, skipping macOS junk and other files", async () => {
    const bytes = zipSync({
      "Primer D/Supersonics Primer D.pdf": strToU8("%PDF"),
      "Primer D/tracks/Far, Far Away.mp3": strToU8("ID3"),
      "__MACOSX/Primer D/._Far, Far Away.mp3": strToU8("x"),
      "Primer D/.DS_Store": strToU8("x"),
      "Primer D/readme.txt": strToU8("x"),
    });
    const zip = new File([bytes], "Primer D.zip", { type: "application/zip" });
    expect(isZip(zip)).toBe(true);
    const files = await extractZip(zip);
    expect(files.map((f) => f.name).sort()).toEqual(["Far, Far Away.mp3", "Supersonics Primer D.pdf"]);
    expect(files.find((f) => f.name.endsWith(".pdf"))?.type).toBe("application/pdf");
    expect(await files.find((f) => f.name.endsWith(".mp3"))!.text()).toBe("ID3");
  });
});
