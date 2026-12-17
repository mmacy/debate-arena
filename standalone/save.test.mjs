import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { suggestedName, transcriptName } from "./public/filename.js";
import { saveTranscript } from "./save.mjs";

test("suggestions preserve non-English resolutions and always yield usable names", () => {
    assert.equal(suggestedName("¿El café es mejor que el té?"), "el-café-es-mejor-que-el-té");
    assert.equal(suggestedName("未来の交通"), "未来の交通");
    assert.equal(suggestedName("???"), "debate");
    const prefix = "a".repeat(75);
    assert.equal(suggestedName(prefix + " another word"), prefix);
    for (const topic of ["CON", "PRN", "🌎", "界".repeat(200), "界".repeat(75), "A long title ".repeat(10)]) {
        assert.doesNotThrow(() => transcriptName(suggestedName(topic)));
    }
});

test("the browser and server normalize the Markdown suffix and reject unsafe names", () => {
    assert.equal(transcriptName("  My debate.MD.md  "), "My debate.md");
    assert.equal(transcriptName("2026.12.16"), "2026.12.16.md");
    for (const invalid of ["", ".md", ".", "..", ".hidden", "a/b", "a\\b", "NUL.md", "x\0x", "文".repeat(90)]) {
        assert.throws(() => transcriptName(invalid), invalid);
    }
});

test("concurrent saves preserve the original and each write a different numbered copy", async t => {
    const directory = await mkdtemp(join(tmpdir(), "arena-save-"));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const original = join(directory, "resolution.md");
    await writeFile(original, "original");
    const copies = await Promise.all(["one", "two"].map(text => saveTranscript(directory, "resolution", text)));
    assert.deepEqual(copies.map(path => basename(path)).sort(), ["resolution (2).md", "resolution (3).md"]);
    assert.equal(await readFile(original, "utf8"), "original");
    assert.deepEqual(await Promise.all(copies.map(path => readFile(path, "utf8"))), ["one", "two"]);
    await assert.rejects(saveTranscript(directory, "../invalid", "invalid"));
    assert.equal((await readdir(directory)).length, 3);
});
