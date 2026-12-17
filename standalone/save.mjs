import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { transcriptName } from "./public/filename.js";

export async function saveTranscript(directory, filename, markdown) {
    const stem = transcriptName(filename).slice(0, -3);
    const dir = resolve(directory);
    await mkdir(dir, { recursive: true });
    // Exclusive creation protects earlier runs, including simultaneous saves from two tabs.
    for (let i = 1; i <= 1000; i++) {
        const name = i === 1 ? `${stem}.md` : `${stem} (${i}).md`;
        const path = join(dir, name);
        if (dirname(path) !== dir) throw new Error("Invalid file name.");
        try {
            await writeFile(path, markdown, { encoding: "utf8", flag: "wx" });
            return path;
        } catch (error) {
            if (error.code !== "EEXIST") throw error;
        }
    }
    throw new Error("Too many copies of this transcript. Choose another name.");
}
