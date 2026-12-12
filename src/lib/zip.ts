import { unzip } from "fflate";

const MEDIA = /\.(pdf|mp3|m4a|wav|ogg|aac)$/i;

export function isZip(f: File): boolean {
  return /\.zip$/i.test(f.name) || f.type === "application/zip" || f.type === "application/x-zip-compressed";
}

/**
 * Unpack the PDF and audio files from a .zip, ignoring folders inside it,
 * macOS "__MACOSX" metadata and hidden files. Lets Dad load a whole book by
 * picking a single file, on tablets whose file picker allows only one at a time.
 */
export async function extractZip(zip: File): Promise<File[]> {
  const data = new Uint8Array(await zip.arrayBuffer());
  const entries = await new Promise<Record<string, Uint8Array>>((resolve, reject) =>
    unzip(
      data,
      {
        filter: (e) => {
          const base = e.name.split("/").pop() ?? "";
          return !e.name.startsWith("__MACOSX/") && !base.startsWith(".") && MEDIA.test(base);
        },
      },
      (err, out) => (err ? reject(err) : resolve(out)),
    ),
  );
  return Object.entries(entries).map(([path, bytes]) => {
    const name = path.split("/").pop()!;
    const type = /\.pdf$/i.test(name) ? "application/pdf" : "audio/mpeg";
    return new File([bytes as Uint8Array<ArrayBuffer>], name, { type });
  });
}
