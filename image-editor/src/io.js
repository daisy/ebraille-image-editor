import { getImageInfo, setImageInfo, isDirty, clearDirty } from "./state.js";
import { getPublicationRoot } from "./publication.js";

let savedPath = null;
let savedAsZip = false;

const RECENT_KEY = "image-editor-recent";
const MAX_RECENT = 10;

export function getRecentPublications() {
    try {
        return JSON.parse(localStorage.getItem(RECENT_KEY)) || [];
    } catch {
        return [];
    }
}

export function addRecentPublication(filePath, title, zip = false) {
    let recent = getRecentPublications();
    recent = recent.filter(r => r.path !== filePath);
    recent.unshift({ path: filePath, title, zip });
    if (recent.length > MAX_RECENT)
        recent.length = MAX_RECENT;
    localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
}

export async function loadEditorState(publication, { zipSource = null } = {}) {
    const pubRoot = getPublicationRoot();
    let found = false;
    let hasMeta = false;
    let nonTactilePaths = [];
    try {
        const metaPath = window.electronAPI.pathJoin(
            pubRoot, "META-INF", "image-editor.json");
        const json = await window.electronAPI.readFile(metaPath);
        const meta = JSON.parse(json);
        hasMeta = true;
        if (meta.nonTactile)
            nonTactilePaths = meta.nonTactile;
    } catch {}
    for (const docURL of publication.documents) {
        const docPath = decodeURIComponent(new URL(docURL).pathname);
        const html = await window.electronAPI.readFile(docPath);
        const doc = new DOMParser().parseFromString(html, "text/html");
        const imgs = doc.querySelectorAll("img");
        for (let i = 0; i < imgs.length; i++) {
            const imgElement = imgs[i];
            const image = publication.images.find(
                img => img.document === docURL && img.index === i);
            if (!image) continue;
            const alt = imgElement.getAttribute("alt");
            if (alt !== null)
                await setImageInfo(image, { altText: alt });
            if (imgElement.parentElement?.tagName === "PICTURE") {
                const source = imgElement.parentElement.querySelector("source");
                if (source) {
                    const srcset = source.getAttribute("srcset");
                    const resolvedPath = decodeURIComponent(
                        new URL(srcset, docURL).pathname);
                    await setImageInfo(image, {
                        tactileSource: {
                            name: srcset.split("/").pop(),
                            filePath: resolvedPath
                        },
                        nonTactile: false
                    });
                    found = true;
                }
            }
            if (nonTactilePaths.length > 0) {
                const src = imgElement.getAttribute("src");
                const resolvedRelative = decodeURIComponent(
                    new URL(src, docURL).pathname).substring(pubRoot.length);
                if (nonTactilePaths.includes(resolvedRelative)) {
                    await setImageInfo(image, { nonTactile: true });
                    found = true;
                }
            }
        }
    }
    if (found || hasMeta) {
        if (zipSource) {
            savedPath = zipSource;
            savedAsZip = true;
        } else {
            savedPath = pubRoot;
        }
    }
}

export async function closePublication(publication) {
    if (isDirty()) {
        const result = await window.electronAPI.showMessageBox({
            type: "warning",
            message: "You have unsaved changes.",
            buttons: ["Save", "Close without saving", "Cancel"],
            defaultId: 0,
            cancelId: 2
        });
        if (result.response === 2) return;
        if (result.response === 0) {
            await savePublication(publication);
            if (isDirty()) return;
        }
    }
    window.location.href = window.electronAPI.editorURL + "/landing.html";
}

export async function canCloseWindow(publication) {
    if (!isDirty()) return true;
    const result = await window.electronAPI.showMessageBox({
        type: "warning",
        message: "You have unsaved changes.",
        buttons: ["Save", "Close without saving", "Cancel"],
        defaultId: 0,
        cancelId: 2
    });
    if (result.response === 2) return false;
    if (result.response === 0) {
        await savePublication(publication);
        return !isDirty();
    }
    return true;
}

export async function openPublication() {
    const result = await window.electronAPI.showOpenDialog({
        properties: ["openFile"],
        title: "Open eBraille publication",
        filters: [{ name: "eBraille", extensions: ["html", "zip"] }]
    });
    if (result.canceled || !result.filePaths.length)
        return;
    let filePath = result.filePaths[0];
    if (filePath.endsWith(".zip")) {
        sessionStorage.setItem("image-editor-zip-source", filePath);
        filePath = await window.electronAPI.extractZip(filePath);
    }
    window.location.href = "file://" + filePath;
}

export async function savePublication(publication) {
    if (!savedPath)
        return saveAsPublication(publication);
    const name = savedPath.replace(/\/+$/, "").split("/").pop();
    const result = await window.electronAPI.showMessageBox({
        type: "question",
        message: "Overwrite \"" + name + "\"?",
        buttons: ["Overwrite", "Save as...", "Cancel"],
        defaultId: 0,
        cancelId: 2
    });
    if (result.response === 2)
        return;
    if (result.response === 1)
        return saveAsPublication(publication);
    if (savedAsZip)
        await writeZipSave(publication, savedPath);
    else
        await writeSave(publication, savedPath);
}

export async function saveAsPublication(publication) {
    const formatResult = await window.electronAPI.showMessageBox({
        type: "question",
        message: "Choose format",
        buttons: ["Directory", "ZIP", "Cancel"],
        defaultId: 0,
        cancelId: 2
    });
    if (formatResult.response === 2) return;
    if (formatResult.response === 1)
        return saveAsZipImpl(publication);
    return saveAsDirImpl(publication);
}

export async function exportPublication(publication) {
    const formatResult = await window.electronAPI.showMessageBox({
        type: "question",
        message: "Choose format",
        buttons: ["Directory", "ZIP", "Cancel"],
        defaultId: 0,
        cancelId: 2
    });
    if (formatResult.response === 2) return;
    const keepResult = await window.electronAPI.showMessageBox({
        type: "question",
        message: "Keep original images?",
        detail: "Keeping originals preserves the visual fallback for readers"
            + " that do not support tactile alternatives.",
        buttons: ["Keep", "Drop", "Cancel"],
        defaultId: 0,
        cancelId: 2
    });
    if (keepResult.response === 2) return;
    const keepOriginals = keepResult.response === 0;
    const opts = { keepOriginals, includeMeta: false };
    if (formatResult.response === 1)
        return exportAsZip(publication, opts);
    return exportAsDir(publication, opts);
}

async function exportAsDir(publication, opts) {
    const pubRoot = getPublicationRoot();
    const baseDir = savedPath
        ? window.electronAPI.pathJoin(savedPath, "..")
        : window.electronAPI.pathJoin(pubRoot, "..");
    let defaultPath = window.electronAPI.pathJoin(
        baseDir, publication.title || "publication");
    if (await window.electronAPI.pathExists(defaultPath))
        defaultPath = baseDir;
    for (;;) {
        const dirResult = await window.electronAPI.showSaveDialog({
            title: "Export eBraille publication...",
            buttonLabel: "Export",
            defaultPath
        });
        if (dirResult.canceled)
            return;
        if (dirResult.filePath.startsWith(pubRoot)) {
            await window.electronAPI.showMessageBox({
                type: "error",
                message: "Cannot export inside the source publication.",
                detail: "Choose a location outside the publication directory."
            });
            continue;
        }
        if (await window.electronAPI.pathExists(dirResult.filePath)) {
            await window.electronAPI.showMessageBox({
                type: "error",
                message: "\"" + dirResult.filePath.split("/").pop() + "\" already exists.",
                detail: "Choose a different name."
            });
            continue;
        }
        await writePublicationToDir(publication, dirResult.filePath,
            { ...opts, forDirectory: true });
        window.alert("Exported: " + dirResult.filePath);
        return;
    }
}

async function exportAsZip(publication, opts) {
    const pubRoot = getPublicationRoot();
    const baseDir = savedPath
        ? window.electronAPI.pathJoin(savedPath, "..")
        : window.electronAPI.pathJoin(pubRoot, "..");
    const defaultPath = window.electronAPI.pathJoin(
        baseDir, (publication.title || "publication") + ".zip");
    const result = await window.electronAPI.showSaveDialog({
        title: "Export eBraille publication as ZIP...",
        buttonLabel: "Export",
        defaultPath,
        filters: [{ name: "eBraille ZIP", extensions: ["zip"] }]
    });
    if (result.canceled)
        return;
    const tempDir = await window.electronAPI.createTempDir();
    try {
        await writePublicationToDir(publication, tempDir, opts);
        const opfRelative = decodeURIComponent(
            publication.opfLocation.pathname).substring(pubRoot.length);
        await window.electronAPI.createZip(tempDir, result.filePath, opfRelative);
    } finally {
        await window.electronAPI.removeDir(tempDir);
    }
    window.alert("Exported: " + result.filePath);
}

async function saveAsDirImpl(publication) {
    const pubRoot = getPublicationRoot();
    const baseDir = savedPath
        ? window.electronAPI.pathJoin(savedPath, "..")
        : window.electronAPI.pathJoin(pubRoot, "..");
    let defaultPath = window.electronAPI.pathJoin(
        baseDir, publication.title || "publication");
    if (await window.electronAPI.pathExists(defaultPath))
        defaultPath = baseDir;
    for (;;) {
        const dirResult = await window.electronAPI.showSaveDialog({
            title: "Save eBraille publication as...",
            buttonLabel: "Save",
            defaultPath
        });
        if (dirResult.canceled)
            return;
        if (dirResult.filePath.startsWith(pubRoot)) {
            await window.electronAPI.showMessageBox({
                type: "error",
                message: "Cannot save inside the source publication.",
                detail: "Choose a location outside the publication directory."
            });
            continue;
        }
        if (await window.electronAPI.pathExists(dirResult.filePath)) {
            await window.electronAPI.showMessageBox({
                type: "error",
                message: "\"" + dirResult.filePath.split("/").pop() + "\" already exists.",
                detail: "Choose a different name."
            });
            continue;
        }
        savedPath = dirResult.filePath;
        savedAsZip = false;
        await writeSave(publication, savedPath);
        return;
    }
}

async function saveAsZipImpl(publication) {
    const pubRoot = getPublicationRoot();
    const baseDir = savedPath
        ? window.electronAPI.pathJoin(savedPath, "..")
        : window.electronAPI.pathJoin(pubRoot, "..");
    const defaultPath = window.electronAPI.pathJoin(
        baseDir, (publication.title || "publication") + ".zip");
    const result = await window.electronAPI.showSaveDialog({
        title: "Save eBraille publication as ZIP...",
        buttonLabel: "Save",
        defaultPath,
        filters: [{ name: "eBraille ZIP", extensions: ["zip"] }]
    });
    if (result.canceled)
        return;
    savedPath = result.filePath;
    savedAsZip = true;
    await writeZipSave(publication, savedPath);
}

async function writePublicationToDir(publication, outputDir,
                                    { keepOriginals = true, includeMeta = true,
                                      forDirectory = false } = {}) {
    const pubRoot = getPublicationRoot();
    const { modifications, nonTactilePaths } = await collectModifications(publication, pubRoot);
    const allOriginalPaths = modifications.flatMap(m => m.entries.map(e => e.originalRelative));
    const tactileDir = tactileDirFor(allOriginalPaths);
    for (const mod of modifications)
        for (const e of mod.entries) {
            const fromPub = e.info.tactileSource.filePath.startsWith(pubRoot);
            e.tactileName = fromPub
                ? e.info.tactileSource.name
                : e.image.globalIndex + "_" + e.info.tactileSource.name;
        }
    const exclude = !keepOriginals ? allOriginalPaths : [];
    if (!includeMeta)
        exclude.push("META-INF/image-editor.json");
    if (forDirectory) {
        exclude.push("mimetype");
        const containerPath = window.electronAPI.pathJoin(
            pubRoot, "META-INF", "container.xml");
        if (await window.electronAPI.pathExists(containerPath)) {
            const xml = await window.electronAPI.readFile(containerPath);
            const rootfiles = xml.match(/<rootfile[\s>]/g);
            if (!rootfiles || rootfiles.length <= 1)
                exclude.push("META-INF/container.xml");
        }
    }
    if (pubRoot !== outputDir) {
        await window.electronAPI.removeDir(outputDir);
        await window.electronAPI.copyDir(pubRoot, outputDir,
            exclude.length > 0 ? exclude : undefined);
    }
    for (const { docRelative, doc, entries } of modifications) {
        for (const { info, imgElement, inPicture, tactileName } of entries) {
            const tactileRelative = tactileDir + "/" + tactileName;
            const tactileDest = window.electronAPI.pathJoin(outputDir, tactileRelative);
            if (info.tactileSource.filePath !== tactileDest)
                await window.electronAPI.copyFile(info.tactileSource.filePath, tactileDest);
            const srcsetValue = relativizePath(docRelative, tactileRelative);
            const type = guessMediaType(info.tactileSource.name);
            if (inPicture) {
                const source = imgElement.parentElement.querySelector("source");
                source.setAttribute("srcset", srcsetValue);
                if (type)
                    source.setAttribute("type", type);
                else
                    source.removeAttribute("type");
            } else {
                const picture = doc.createElement("picture");
                const source = doc.createElement("source");
                source.setAttribute("srcset", srcsetValue);
                if (type)
                    source.setAttribute("type", type);
                imgElement.parentNode.replaceChild(picture, imgElement);
                picture.appendChild(source);
                picture.appendChild(imgElement);
            }
        }
        const outputDocPath = window.electronAPI.pathJoin(outputDir, docRelative);
        const serialized = "<!DOCTYPE html>\n" + doc.documentElement.outerHTML;
        await window.electronAPI.writeFile(outputDocPath, serialized);
    }
    await updateOpf(publication, pubRoot, outputDir, modifications, tactileDir);
    if (includeMeta) {
        const editorMetaPath = window.electronAPI.pathJoin(
            outputDir, "META-INF", "image-editor.json");
        const metaContent = {};
        if (nonTactilePaths.length > 0)
            metaContent.nonTactile = nonTactilePaths;
        await window.electronAPI.writeFile(
            editorMetaPath, JSON.stringify(metaContent, null, 2));
    }
}

async function writeSave(publication, outputDir) {
    await writePublicationToDir(publication, outputDir, { forDirectory: true });
    const pubRoot = getPublicationRoot();
    const entryRelative = decodeURIComponent(
        window.location.pathname).substring(pubRoot.length);
    addRecentPublication(
        window.electronAPI.pathJoin(outputDir, entryRelative), publication.title);
    clearDirty();
    window.alert("Saved: " + outputDir);
}

async function writeZipSave(publication, destZip) {
    const pubRoot = getPublicationRoot();
    const tempDir = await window.electronAPI.createTempDir();
    try {
        await writePublicationToDir(publication, tempDir);
        const opfRelative = decodeURIComponent(
            publication.opfLocation.pathname).substring(pubRoot.length);
        await window.electronAPI.createZip(tempDir, destZip, opfRelative);
    } finally {
        await window.electronAPI.removeDir(tempDir);
    }
    addRecentPublication(destZip, publication.title, true);
    clearDirty();
    window.alert("Saved: " + destZip);
}

async function updateOpf(publication, pubRoot, outputDir, modifications, tactileDir) {
    const opfRelative = decodeURIComponent(publication.opfLocation.pathname).substring(pubRoot.length);
    const outputOpfPath = window.electronAPI.pathJoin(outputDir, opfRelative);
    const opfXml = await window.electronAPI.readFile(outputOpfPath);
    const opfDoc = new DOMParser().parseFromString(opfXml, 'application/xml');
    const OPF_NS = 'http://www.idpf.org/2007/opf';
    const manifest = opfDoc.getElementsByTagNameNS(OPF_NS, 'manifest')[0];
    if (!manifest)
        return;
    for (const item of [...manifest.getElementsByTagNameNS(OPF_NS, 'item')]) {
        if (item.getAttribute('id')?.startsWith('tactile_'))
            item.remove();
    }
    const tactileTypes = new Set();
    for (const { entries } of modifications) {
        for (const { image, info, tactileName } of entries) {
            const tactileRelative = tactileDir + "/" + tactileName;
            const item = opfDoc.createElementNS(OPF_NS, 'item');
            item.setAttribute('id', 'tactile_' + image.globalIndex);
            item.setAttribute('href', relativizePath(opfRelative, tactileRelative));
            const type = guessMediaType(info.tactileSource.name);
            if (type)
                item.setAttribute('media-type', type);
            manifest.insertBefore(opfDoc.createTextNode("\n        "), manifest.lastChild);
            manifest.insertBefore(item, manifest.lastChild);
            const ext = info.tactileSource.name.split(".").pop().toUpperCase();
            tactileTypes.add(ext === "JPEG" ? "JPG" : ext);
        }
    }
    const metadata = opfDoc.getElementsByTagNameNS(OPF_NS, 'metadata')[0];
    if (metadata) {
        for (const meta of [...metadata.getElementsByTagNameNS(OPF_NS, 'meta')]) {
            if (meta.getAttribute('property') === 'a11y:tactileGraphics')
                meta.remove();
        }
        if (tactileTypes.size > 0) {
            const meta = opfDoc.createElementNS(OPF_NS, 'meta');
            meta.setAttribute('property', 'a11y:tactileGraphics');
            meta.textContent = [...tactileTypes].sort().join(',');
            metadata.insertBefore(opfDoc.createTextNode("\n        "), metadata.lastChild);
            metadata.insertBefore(meta, metadata.lastChild);
        }
    }
    await window.electronAPI.writeFile(outputOpfPath,
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        + new XMLSerializer().serializeToString(opfDoc.documentElement));
}

async function collectModifications(publication, pubRoot) {
    const imagesByDoc = new Map();
    for (const image of publication.images) {
        const info = await getImageInfo(image);
        if (!imagesByDoc.has(image.document))
            imagesByDoc.set(image.document, []);
        imagesByDoc.get(image.document).push({ image, info });
    }
    const result = [];
    const nonTactilePaths = [];
    for (const [docURL, imageEntries] of imagesByDoc) {
        const docPath = decodeURIComponent(new URL(docURL).pathname);
        const docRelative = docPath.substring(pubRoot.length);
        const html = await window.electronAPI.readFile(docPath);
        const doc = new DOMParser().parseFromString(html, "text/html");
        const imgs = doc.querySelectorAll("img");
        const entries = [];
        let modified = false;
        for (const { image, info } of imageEntries) {
            const imgElement = imgs[image.index];
            if (!imgElement)
                continue;
            const inPicture = imgElement.parentElement?.tagName === "PICTURE";
            if (info.altText !== null) {
                const currentAlt = imgElement.getAttribute("alt");
                if (info.altText !== currentAlt) {
                    if (info.altText === "")
                        imgElement.removeAttribute("alt");
                    else
                        imgElement.setAttribute("alt", info.altText);
                    modified = true;
                }
            }
            if (info.tactileSource) {
                const originalSrc = imgElement.getAttribute("src");
                const originalRelative = decodeURIComponent(
                    new URL(originalSrc, docURL).pathname).substring(pubRoot.length);
                entries.push({ image, info, imgElement, originalRelative, inPicture });
            } else if (inPicture) {
                const picture = imgElement.parentElement;
                picture.parentNode.replaceChild(imgElement, picture);
                modified = true;
            }
            if (info.nonTactile) {
                const src = imgElement.getAttribute("src");
                const resolvedRelative = decodeURIComponent(
                    new URL(src, docURL).pathname).substring(pubRoot.length);
                nonTactilePaths.push(resolvedRelative);
            }
        }
        if (entries.length > 0 || modified)
            result.push({ docRelative, doc, entries });
    }
    return { modifications: result, nonTactilePaths };
}

function tactileDirFor(imagePaths) {
    if (imagePaths.length === 0)
        return "tactile";
    const dirs = imagePaths.map(p => {
        const lastSlash = p.lastIndexOf("/");
        return lastSlash >= 0 ? p.substring(0, lastSlash + 1) : "";
    });
    let common = dirs[0];
    for (const dir of dirs.slice(1)) {
        while (common && !dir.startsWith(common))
            common = common.substring(0, common.lastIndexOf("/", common.length - 2) + 1);
    }
    if (!common)
        return "tactile";
    const parent = common.substring(0, common.lastIndexOf("/", common.length - 2) + 1);
    return (parent || "") + "tactile";
}

function relativizePath(fromDoc, toFile) {
    const fromParts = fromDoc.split("/").slice(0, -1);
    const toParts = toFile.split("/");
    let common = 0;
    while (common < fromParts.length &&
           common < toParts.length &&
           fromParts[common] === toParts[common])
        common++;
    const ups = fromParts.length - common;
    return "../".repeat(ups) + toParts.slice(common).join("/");
}

function guessMediaType(name) {
    const ext = name.split(".").pop().toLowerCase();
    return {
        png: "image/png",
        jpg: "image/jpeg",
        jpeg: "image/jpeg",
        svg: "image/svg+xml",
        pdf: "application/pdf"
    }[ext];
}
