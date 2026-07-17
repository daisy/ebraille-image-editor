import { discoverPublication } from "./publication.js";
import { createOverlay, installKeyboard } from "./ui.js";
import { installPageLoader } from "./page-loader.js";

let started = false;

async function startImageEditor() {
    ensureEditorCSS();
    const publication = await discoverPublication();
    createOverlay(publication);
    if (!started) {
        installKeyboard(publication);
        installPageLoader();
        started = true;
    }
}

function ensureEditorCSS() {
    if (document.querySelector("link[data-image-editor]"))
        return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = new URL("image-editor/css/ui.css", window.location).href;
    link.dataset.imageEditor = "";
    document.head.append(link);
}

// create overlay and install keyboard handler
if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", startImageEditor);
else
    startImageEditor();

// recreate overlay whenever a new page is loaded
window.addEventListener(
    "image-editor-page-loaded",
    () => startImageEditor());
